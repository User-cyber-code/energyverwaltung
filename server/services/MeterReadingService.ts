/**
 * Meter readings from photos and bills.
 *
 * Photo of a meter:
 *   1. The AI reads the meter number(s) and the reading.
 *   2. The number is matched to one of the customer's meters (any building).
 *      If the user chose a meter and the number differs, nothing is stored
 *      until the user confirms it.
 *      Unknown number → nothing is stored; the portal asks "Ist das ein neuer
 *      Zähler?". After "Ja" (with the supply address) the meter is created –
 *      if the package still has room; otherwise the customer is told that
 *      more meters cost extra and can ask LORE for them (QuotaRequestService).
 *   3. The photo is compressed and stored with the meter; the reading is
 *      saved with today's date (or the date the customer entered).
 *   4. Consumption since the previous real reading is calculated. With no
 *      previous reading the value becomes the start value.
 *
 * Bill (PDF or photos of its pages):
 *   1. The AI reads meter, period, amount and every listed reading with its
 *      "Ableseart" (A–E: real or estimated).
 *   2. The bill is matched to the meter, compressed and stored; every reading
 *      is saved, and the bill appears under "Rechnungen".
 *   3. If the supplier billed an ESTIMATED reading while the customer's photos
 *      prove the real value, a change request for LORE is filed, so LORE can
 *      claim the correction from the supplier.
 */
import { and, asc, eq } from "drizzle-orm";
import type { DocumentAnalyzer, UploadedDocument } from "@/server/ai/DocumentAnalyzer";
import type { AttemptLimiter } from "@/server/auth/AttemptLimiter";
import { PlanLimits } from "@/server/billing/PlanLimits";
import { ensureAllowed, NotFoundError, ValidationError } from "@/server/core/errors";
import { capabilities, type Principal } from "@/server/core/principal";
import { ensureAccounting, ensureSiteVisible, visibleSites } from "@/server/core/visibility";
import type { Database } from "@/server/db/client";
import { contracts, invoices, meterReadings, storedFiles } from "@/server/db/schema";
import {
  billDateOrToday,
  actualValueOn,
  consumptionBetween,
  findMeter,
  germanFromIso,
  isoFromGerman,
  previousReading,
} from "@/server/portfolio/MeterReadings";
import { todayInGermany } from "@/server/portfolio/PortfolioFigures";
import type { CompressedFile, FileCompressor } from "@/server/storage/FileCompressor";
import { storeFile, unpackFile, type FileDownload } from "@/server/storage/storeFile";
import {
  isEstimate,
  needsCheck,
  READING_KIND_LABELS,
  type BillReadingCheck,
  type EnergyType,
  type ExtractedMeterPhoto,
  type BillReadingOutcome,
  type MatchedMeter,
  type MeterMismatch,
  type MeterQuotaDTO,
  type PhotoReadingOutcome,
  type ReadingCorrection,
  type ReadingFigures,
  type StorageInfo,
} from "@/shared/domain";
import { formatReading } from "@/shared/numbers";
import { DENIED } from "@/shared/permissions";
import { AuditLog } from "./AuditLog";
import type { ChangeRequestService } from "./ChangeRequestService";
import { ContractService } from "./ContractService";
import type { MeterUploadOptions, ReadingCheckInput, ReadingCorrectionInput } from "./inputs";
import { toMeterReadingDTO } from "./mappers";

type ContractRow = typeof contracts.$inferSelect;

/** An existing meter, or one the user confirmed as new (created when saving). */
type TargetMeter =
  | { kind: "existing"; contract: ContractRow }
  | { kind: "new"; site: string; address: string; type?: EnergyType; provider?: string };

type Target =
  | { status: "ok"; meter: TargetMeter }
  | MeterMismatch
  | { status: "unmatched"; addresses: string[] }
  | { status: "quota_full"; quota: MeterQuotaDTO };

/** "Strom"/"Gas" as read by the AI → the portal's energy type. */
function toEnergyType(energy: string): EnergyType {
  return /gas/i.test(energy) ? "Gas" : "Strom";
}
type ReadingRow = typeof meterReadings.$inferSelect;

/** A reading to insert or update (one per meter, day and source). */
type NewReading = Pick<ReadingRow, "contractId" | "readOn" | "value" | "unit" | "register" | "source" | "kind" | "usedForBilling" | "fileId">;

/** Differences below 1 kWh are rounding, not a wrong bill. */
const MIN_CORRECTION = 1;

/** Below this confidence (0–100) a reading that nobody has looked at is not booked. */
const SURE_CONFIDENCE = 80;

export class MeterReadingService {
  constructor(
    private readonly db: Database,
    private readonly analyzer: DocumentAnalyzer,
    private readonly compressor: FileCompressor,
    private readonly changeRequests: ChangeRequestService,
    private readonly aiLimiter: AttemptLimiter,
  ) {}

  /** Reads a meter photo with the AI and stores photo + reading with the matching meter. */
  async recordPhoto(principal: Principal, photo: UploadedDocument, options: MeterUploadOptions): Promise<PhotoReadingOutcome> {
    ensureAllowed(capabilities(principal).canReadMeters, DENIED.noMeterPhotos);
    if (!photo.mediaType.startsWith("image/")) throw new ValidationError("Bitte ein Foto des Zählers (JPG, PNG oder WebP) hochladen.");
    const extracted = await this.readPhoto(principal, photo);
    return this.bookPhoto(principal, photo, extracted, options);
  }

  /** Only reads the photo; nothing is stored. */
  async readPhoto(principal: Principal, photo: UploadedDocument): Promise<ExtractedMeterPhoto> {
    await this.aiLimiter.countAttempt(String(principal.tenantId));
    return this.analyzer.analyzeMeterPhoto(photo);
  }

  /**
   * Looks for reasons not to book what the AI read without asking somebody:
   * unknown meter, digits hard to read, or a value that does not fit the
   * meter's history. Returns the question for the portal, or null.
   */
  async doubtAbout(principal: Principal, extracted: ExtractedMeterPhoto): Promise<{ question: string; contract: ContractRow | null } | null> {
    const target = await this.target(principal, {}, extracted.meterNumbers);
    if (target.status !== "ok" || target.meter.kind !== "existing") {
      return { question: "Diese Zählernummer gehört zu keinem Ihrer Zählpunkte. Zu welchem Zähler gehört das Foto?", contract: null };
    }
    const { contract } = target.meter;
    if (extracted.confidence < SURE_CONFIDENCE) {
      return { question: "Die Ziffern sind schlecht zu erkennen. Bitte den Zählerstand mit dem Foto vergleichen.", contract };
    }
    const today = MeterReadingService.today();
    const previous = previousReading((await this.readingsOf(this.db, contract.id)).filter((r) => !isEstimate(r.kind)), today);
    const change = previous && consumptionBetween(previous, { readOn: today, value: extracted.reading });
    if (change?.warning) {
      return { question: `Der Stand ist kleiner als am ${germanFromIso(previous!.readOn)} (${formatReading(previous!.value)} ${extracted.unit}). Bitte mit dem Foto vergleichen.`, contract };
    }
    return null;
  }

  /** Stores photo and reading with the matching meter. */
  async bookPhoto(principal: Principal, photo: UploadedDocument, extracted: ExtractedMeterPhoto, options: MeterUploadOptions): Promise<PhotoReadingOutcome> {
    ensureAllowed(capabilities(principal).canReadMeters, DENIED.noMeterPhotos);
    const readOn = options.readOn ?? MeterReadingService.today();
    MeterReadingService.ensureNotFuture(readOn);
    const target = await this.target(principal, options, extracted.meterNumbers);
    if (target.status !== "ok") return { ...target, extracted };
    const compressed = await this.compressor.compress(photo);

    return this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const contract = await this.meterOf(db, principal, target.meter, {
        meter: extracted.meterNumbers[0] ?? "",
        type: toEnergyType(extracted.energy),
        provider: "",
      });
      const fileId = await storeFile(db, principal, contract.id, "meter_photo", compressed);
      const saved = await MeterReadingService.saveReading(db, principal, {
        contractId: contract.id,
        readOn,
        value: extracted.reading,
        unit: extracted.unit,
        register: extracted.register,
        source: "foto",
        kind: "foto",
        usedForBilling: null,
        fileId,
      });

      const figures = await this.figuresOf(db, saved);
      const { previous } = figures;

      await AuditLog.record(
        db,
        principal,
        previous ? "Zählerstand per Foto erfasst" : "Startwert per Foto erfasst",
        `${contract.meter} · ${contract.site} · ${formatReading(saved.value)} ${saved.unit}` +
          (previous ? ` · Verbrauch seit ${previous.readOn}: ${formatReading(figures.consumption ?? 0)} ${saved.unit}` : ""),
        { viaAi: true },
      );

      return {
        status: "saved",
        ...figures,
        meter: MeterReadingService.matched(contract),
        numberMatches: findMeter(extracted.meterNumbers, [contract]) !== null,
        createdMeter: target.meter.kind === "new",
        extracted,
        storage: MeterReadingService.storage([compressed]),
      };
    });
  }

  /** Corrects the day and/or value of a photo reading; returns the consumption calculated anew. */
  async correct(principal: Principal, readingId: number, input: ReadingCorrectionInput): Promise<ReadingFigures> {
    ensureAllowed(capabilities(principal).canReadMeters, DENIED.noMeterPhotos);
    if (input.readOn) MeterReadingService.ensureNotFuture(input.readOn);
    return this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const [found] = await db
        .select({ reading: meterReadings, contract: contracts })
        .from(meterReadings)
        .innerJoin(contracts, eq(contracts.id, meterReadings.contractId))
        .where(and(eq(meterReadings.id, readingId), eq(meterReadings.tenantId, principal.tenantId)));
      if (!found) throw new NotFoundError("Zählerstand nicht gefunden.");
      const { reading, contract } = found;
      await ensureSiteVisible(db, principal, contract.site, "Zählerstand nicht gefunden.");
      if (reading.source !== "foto") throw new ValidationError("Nur Zählerstände aus Zählerfotos können geändert werden.");
      const { readOn = reading.readOn, value = reading.value } = input;
      if (reading.readOn === readOn && reading.value === value) return this.figuresOf(db, reading);

      const history = await this.readingsOf(db, contract.id);
      if (history.some((r) => r.id !== readingId && r.source === "foto" && r.readOn === readOn)) {
        throw new ValidationError(`Für den ${germanFromIso(readOn)} ist bereits ein Zählerfoto gespeichert.`);
      }
      const [saved] = await db.update(meterReadings).set({ readOn, value }).where(eq(meterReadings.id, readingId)).returning();
      /** Reading as text for the history. */
      const describe = (r: ReadingRow) => `${germanFromIso(r.readOn)}: ${formatReading(r.value, 3)} ${r.unit}`;
      await AuditLog.record(db, principal, "Zählerstand korrigiert", `${contract.meter} · ${contract.site} · ${describe(reading)} → ${describe(saved)}`);
      return this.figuresOf(db, saved);
    });
  }

  /** The admin or LORE compared a billed reading with the bill: sets its kind and value and, if the bill is correct, closes the check. */
  async check(principal: Principal, readingId: number, input: ReadingCheckInput): Promise<void> {
    ensureAllowed(capabilities(principal).canCheckReadings, DENIED.checkByAdmin);
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const [found] = await db
        .select({ reading: meterReadings, meter: contracts.meter, invoiceId: storedFiles.invoiceId })
        .from(meterReadings)
        .innerJoin(contracts, eq(contracts.id, meterReadings.contractId))
        .leftJoin(storedFiles, eq(storedFiles.id, meterReadings.fileId))
        .where(and(eq(meterReadings.id, readingId), eq(meterReadings.tenantId, principal.tenantId)));
      if (!found) throw new NotFoundError("Zählerstand nicht gefunden.");
      if (found.reading.source !== "rechnung") throw new ValidationError("Nur Zählerstände aus Rechnungen werden geprüft.");
      await db.update(meterReadings).set({ kind: input.kind, value: input.value, checkedAt: new Date() }).where(eq(meterReadings.id, readingId));
      if (found.invoiceId) {
        await db.update(invoices).set({ state: input.billCorrect ? "Geprüft" : "In Prüfung" }).where(eq(invoices.id, found.invoiceId));
      }
      await AuditLog.record(
        db,
        principal,
        "Zählerstand geprüft",
        `${found.meter} · ${germanFromIso(found.reading.readOn)}: ${formatReading(input.value, 3)} ${found.reading.unit} · ${READING_KIND_LABELS[input.kind]} · ` +
          (input.billCorrect ? "Rechnung korrekt" : "Rechnung noch offen"),
      );
    });
  }

  /** Deletes a photo reading together with its photo. Readings of a bill go with the bill. */
  async remove(principal: Principal, readingId: number): Promise<void> {
    ensureAllowed(capabilities(principal).canReadMeters, DENIED.noMeterPhotos);
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const [reading] = await db
        .select()
        .from(meterReadings)
        .where(and(eq(meterReadings.id, readingId), eq(meterReadings.tenantId, principal.tenantId)));
      if (!reading) throw new NotFoundError("Zählerstand nicht gefunden.");
      await ContractService.requireOwned(db, principal, reading.contractId);
      if (reading.source !== "foto" && reading.fileId) throw new ValidationError("Dieser Zählerstand gehört zu einer Rechnung. Bitte die Rechnung löschen.");
      await db.delete(meterReadings).where(eq(meterReadings.id, readingId));
      if (reading.fileId) await db.delete(storedFiles).where(eq(storedFiles.id, reading.fileId));
      await AuditLog.record(db, principal, "Zählerstand gelöscht", `${germanFromIso(reading.readOn)} · ${formatReading(reading.value, 3)} ${reading.unit}`);
    });
  }

  /** Reads a bill, stores it with its meter and checks every billed reading. */
  async importBill(principal: Principal, pages: UploadedDocument[], options: MeterUploadOptions): Promise<BillReadingOutcome> {
    const caps = capabilities(principal);
    ensureAllowed(caps.canUpload, DENIED.noUpload);

    await this.aiLimiter.countAttempt(String(principal.tenantId));
    const extracted = await this.analyzer.analyzeBillReadings(pages);
    const target = await this.target(principal, options, [extracted.meterNumber, extracted.malo]);
    if (target.status !== "ok") return { ...target, extracted };
    const compressed = await Promise.all(pages.map((page) => this.compressor.compress(page)));

    return this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const contract = await this.meterOf(db, principal, target.meter, {
        meter: extracted.meterNumber,
        type: "Strom",
        provider: extracted.provider,
        malo: extracted.malo,
      });
      const [invoice] = await db
        .insert(invoices)
        .values({
          tenantId: principal.tenantId,
          file: pages[0].name,
          site: contract.site,
          date: billDateOrToday(extracted.invoiceDate),
          amount: extracted.amount || "0,00 €",
          state: caps.isService && !extracted.readings.some((r) => r.usedForBilling && needsCheck(r.kind)) ? "Geprüft" : "In Prüfung",
          contractId: contract.id,
        })
        .returning({ id: invoices.id });
      const fileIds: number[] = [];
      for (const file of compressed) fileIds.push(await storeFile(db, principal, contract.id, "bill", file, { invoiceId: invoice.id }));

      // The customer's own photos are the proof of the real values.
      const photos = (await this.readingsOf(db, contract.id)).filter((r) => r.source === "foto");
      const checks: BillReadingCheck[] = [];
      const corrections: ReadingCorrection[] = [];

      for (const billed of extracted.readings) {
        const readOn = isoFromGerman(billed.date);
        if (!readOn) continue;
        const { kind } = billed;
        const saved = await MeterReadingService.saveReading(db, principal, {
          contractId: contract.id,
          readOn,
          value: billed.value,
          unit: "kWh",
          register: billed.register,
          source: "rechnung",
          kind,
          usedForBilling: billed.usedForBilling,
          fileId: fileIds[0],
        });
        const reading = toMeterReadingDTO(saved);

        if (!isEstimate(kind)) {
          checks.push({
            reading,
            verdict: "echt",
            note: kind === "vorjahr" ? "Aus der Vorjahresrechnung übernommen – echte Ablesung." : "Echte Ablesung – keine Korrektur nötig.",
          });
          continue;
        }

        const actual = actualValueOn(readOn, photos);
        if (actual && billed.usedForBilling && Math.abs(actual.value - billed.value) >= MIN_CORRECTION) {
          const requestNumber = await this.changeRequests.file(db, principal, {
            contractNumber: contract.number,
            site: contract.site,
            fieldKey: null,
            field: "Zählerstand (Schätzung in Abrechnung)",
            oldValue: `${formatReading(billed.value)} kWh · ${READING_KIND_LABELS[kind]} · ${billed.date}`,
            newValue: `${formatReading(actual.value)} kWh`,
            reason:
              `${extracted.provider || "Der Versorger"} hat für den ${billed.date} einen geschätzten Zählerstand abgerechnet. ` +
              `${actual.basis} belegt den echten Wert. Bitte Rechnungskorrektur beim Versorger beantragen.`,
            urgency: "Dringend",
            evidence: pages[0].name,
            evidenceFileId: fileIds[0],
          });
          corrections.push({
            readOn: billed.date,
            billedValue: billed.value,
            actualValue: actual.value,
            difference: Math.round((billed.value - actual.value) * 10) / 10,
            basis: actual.basis,
            requestNumber,
          });
          checks.push({
            reading,
            verdict: "korrektur",
            note: `Geschätzt – echter Wert ${formatReading(actual.value)} kWh (${actual.basis}). Korrektur beantragt: ${requestNumber}.`,
          });
        } else {
          checks.push({
            reading,
            verdict: "schaetzung",
            note: !billed.usedForBilling
              ? "Geschätzt, aber nicht abgerechnet – keine Auswirkung."
              : actual
                ? "Geschätzt, stimmt aber mit Ihren Zählerfotos überein – keine Korrektur nötig."
                : "Geschätzt und abgerechnet – bitte ein Zählerfoto hochladen, damit LORE die Abrechnung prüfen kann.",
          });
        }
      }

      await AuditLog.record(
        db,
        principal,
        "Abrechnung durch KI geprüft",
        `${contract.meter} · ${contract.site} · ${checks.length} Zählerstände · ` +
          (corrections.length ? `${corrections.length} Korrektur(en) beantragt` : "keine Korrektur nötig"),
        { viaAi: true },
      );

      return {
        status: "saved",
        meter: MeterReadingService.matched(contract),
        createdMeter: target.meter.kind === "new",
        extracted,
        checks,
        corrections,
        storage: MeterReadingService.storage(compressed),
      };
    });
  }

  /** Returns a stored photo/bill of the caller's company, unpacked. */
  async file(principal: Principal, fileId: number): Promise<FileDownload> {
    const [row] = await this.db
      .select()
      .from(storedFiles)
      .where(and(eq(storedFiles.id, fileId), eq(storedFiles.tenantId, principal.tenantId)));
    if (!row) throw new NotFoundError("Datei nicht gefunden.");
    if (row.kind === "bill") ensureAccounting(principal);
    if (row.contractId) await ContractService.requireOwned(this.db, principal, row.contractId);
    // Files without a contract (inbox, powers of attorney …) are for people who see the whole company.
    else ensureAllowed(!capabilities(principal).locationIds, DENIED.noArea);
    return unpackFile(row);
  }

  // ── Helpers ───────────────────────────────────────────────────────────

  /**
   * Decides where the upload goes, before anything is stored:
   *  - the meter the user picked, if its number is on the file or the user confirmed it
   *    (otherwise "mismatch": ask the user);
   *  - the meter whose number the AI found;
   *  - a NEW meter, when the user confirmed it (only if the package has room);
   *  - otherwise "unmatched" (ask the user) or "quota_full" (offer the request).
   */
  private async target(principal: Principal, options: MeterUploadOptions, numbers: string[]): Promise<Target> {
    const isVisible = await visibleSites(this.db, principal);
    const rows = (await this.db.select().from(contracts).where(eq(contracts.tenantId, principal.tenantId))).filter((row) => isVisible(row.site));
    if (options.contractId !== undefined) {
      const chosen = rows.find((row) => row.id === options.contractId);
      if (!chosen) throw new NotFoundError("Zählpunkt nicht gefunden.");
      if (!options.confirmed && !findMeter(numbers, [chosen])) {
        const other = findMeter(numbers, rows);
        return { status: "mismatch", meter: MeterReadingService.matched(chosen), other: other && MeterReadingService.matched(other) };
      }
      return { status: "ok", meter: { kind: "existing", contract: chosen } };
    }
    const found = findMeter(numbers, rows);
    if (found) return { status: "ok", meter: { kind: "existing", contract: found } };

    if (!options.newMeterAddress) {
      return { status: "unmatched", addresses: [...new Set(rows.map((row) => row.address))].sort() };
    }
    const at = rows.find((row) => row.address === options.newMeterAddress);
    if (!at) throw new ValidationError("Bitte eine Ihrer Lieferadressen wählen.");
    if (!numbers[0]?.trim()) throw new ValidationError("Auf dem Dokument wurde keine Zählernummer erkannt.");
    if (!(await PlanLimits.hasMeterCapacity(this.db, principal.tenantId))) {
      return { status: "quota_full", quota: await PlanLimits.meterQuota(this.db, principal.tenantId) };
    }
    return {
      status: "ok",
      meter: { kind: "new", site: at.site, address: at.address, type: options.newMeterType, provider: options.newMeterProvider },
    };
  }

  /** The target meter inside the transaction – creating it first when it is new. */
  private async meterOf(
    db: Database,
    principal: Principal,
    meter: TargetMeter,
    read: { meter: string; type: EnergyType; provider: string; malo?: string },
  ): Promise<ContractRow> {
    if (meter.kind === "existing") return meter.contract;
    return ContractService.createSupplyPoint(db, principal, meter, {
      meter: read.meter.replace(/^nr\.?\s*/i, "").trim(),
      type: meter.type ?? read.type,
      provider: meter.provider || read.provider || "Noch nicht hinterlegt",
      malo: read.malo,
    });
  }

  /** Inserts the reading, or updates it if the same meter/day/source already exists. */
  static async saveReading(db: Database, principal: Principal, reading: NewReading): Promise<ReadingRow> {
    const [before] = await db
      .select({ fileId: meterReadings.fileId })
      .from(meterReadings)
      .where(and(eq(meterReadings.contractId, reading.contractId), eq(meterReadings.readOn, reading.readOn), eq(meterReadings.source, reading.source)));
    const values = { ...reading, tenantId: principal.tenantId, createdBy: principal.userId };
    const [row] = await db
      .insert(meterReadings)
      .values(values)
      .onConflictDoUpdate({
        target: [meterReadings.contractId, meterReadings.readOn, meterReadings.source],
        set: { value: values.value, unit: values.unit, register: values.register, kind: values.kind, usedForBilling: values.usedForBilling, fileId: values.fileId, checkedAt: null },
      })
      .returning();
    // A second photo of the same day replaces the first one.
    if (reading.source === "foto" && before?.fileId) await db.delete(storedFiles).where(eq(storedFiles.id, before.fileId));
    return row;
  }

  /** The reading with the consumption since the last REAL reading (estimates would distort it). */
  private async figuresOf(db: Database, reading: ReadingRow): Promise<ReadingFigures> {
    const history = await this.readingsOf(db, reading.contractId);
    const previous = previousReading(history.filter((r) => r.id !== reading.id && !isEstimate(r.kind)), reading.readOn);
    const figures = previous ? consumptionBetween(previous, reading) : { consumption: null, days: null, perDay: null, warning: null };
    return { reading: toMeterReadingDTO(reading), previous: previous ? toMeterReadingDTO(previous) : null, ...figures };
  }

  /** All readings of one meter, oldest first. */
  private readingsOf(db: Database, contractId: number): Promise<ReadingRow[]> {
    return db.select().from(meterReadings).where(eq(meterReadings.contractId, contractId)).orderBy(asc(meterReadings.readOn));
  }

  /** Meter summary shown in the result. */
  private static matched(contract: ContractRow): MatchedMeter {
    return { contractId: contract.id, meter: contract.meter, site: contract.site, address: contract.address, type: contract.type };
  }

  /** Total size before and after compression. */
  private static storage(files: CompressedFile[]): StorageInfo {
    return {
      originalBytes: files.reduce((sum, file) => sum + file.originalBytes, 0),
      storedBytes: files.reduce((sum, file) => sum + file.bytes.length, 0),
    };
  }

  /** Throws when a reading is dated after today. */
  static ensureNotFuture(readOn: string): void {
    if (readOn > MeterReadingService.today()) throw new ValidationError("Das Ablesedatum darf nicht in der Zukunft liegen.");
  }

  /** Today in Germany as YYYY-MM-DD. */
  private static today(): string {
    const { year, month, day } = todayInGermany();
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
}
