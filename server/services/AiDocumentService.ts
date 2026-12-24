/**
 * KI-Center use cases: analyse an uploaded document, then – after the user
 * reviewed the extracted values – import them into the portfolio.
 *
 * Import rules (unchanged from the original portal):
 * - Legal entity: named on the bill, else the one of the contract; an unknown name creates one.
 * - The contract is found by meter number, MaLo-ID or address (shared/billMatch.ts).
 * - Unknown meter → new contract (+ location if needed). Customers' AI
 *   contracts start as "Klärfall" until LORE has checked them.
 * - A meter reading (with its day) is stored in the meter's reading history.
 * - Estimated or unclear readings keep the bill "In Prüfung" until the admin or LORE has checked them.
 * - A plain meter photo is stored as photo reading, not as a bill.
 * - The document is compressed and stored with that contract; everything is audited.
 */
import { and, eq } from "drizzle-orm";
import type { DocumentAnalyzer, UploadedDocument } from "@/server/ai/DocumentAnalyzer";
import { DEMO_FILE_NAMES } from "@/server/ai/DemoDocumentAnalyzer";
import { PlanLimits } from "@/server/billing/PlanLimits";
import { formatDate } from "@/server/core/format";
import { ensureAllowed, NotFoundError, ValidationError } from "@/server/core/errors";
import { capabilities, type Principal } from "@/server/core/principal";
import type { Database } from "@/server/db/client";
import { contracts, invoices, legalEntities, locations, tenants } from "@/server/db/schema";
import { isoFromGerman } from "@/server/portfolio/MeterReadings";
import type { FileCompressor } from "@/server/storage/FileCompressor";
import { storeFile } from "@/server/storage/storeFile";
import { contractOfBill, entityOfBill } from "@/shared/billMatch";
import { needsCheck, type ExtractedInvoice, type ExtractedLetter, type InvoiceScenario, type LetterType } from "@/shared/domain";
import { parseReadingWithUnit } from "@/shared/numbers";
import { DENIED } from "@/shared/permissions";
import { addressKey } from "@/shared/text";
import { AuditLog } from "./AuditLog";
import { ContractService } from "./ContractService";
import type { InvoiceImportInput, LetterImportInput } from "./inputs";
import { MeterReadingService } from "./MeterReadingService";

export type InvoiceAnalysis = { fileName: string; data: ExtractedInvoice };
export type LetterAnalysis = { fileName: string; result: ExtractedLetter };

export class AiDocumentService {
  constructor(
    private readonly db: Database,
    private readonly analyzer: DocumentAnalyzer,
    private readonly compressor: FileCompressor,
  ) {}

  /** Step 2 of the invoice wizard: let the AI read the bill. */
  async analyzeInvoice(principal: Principal, file: UploadedDocument | null, scenario: InvoiceScenario): Promise<InvoiceAnalysis> {
    ensureAllowed(capabilities(principal).canUpload, DENIED.noUpload);
    const data = await this.analyzer.analyzeInvoice({ file, scenario });
    return { fileName: file?.name ?? DEMO_FILE_NAMES.invoice[scenario], data };
  }

  /** Recognise a supplier letter. */
  async analyzeLetter(principal: Principal, file: UploadedDocument | null, declaredType: LetterType): Promise<LetterAnalysis> {
    ensureAllowed(capabilities(principal).canUpload, DENIED.noUpload);
    const result = await this.analyzer.analyzeLetter({ file, declaredType });
    return { fileName: file?.name ?? DEMO_FILE_NAMES.letter, result };
  }

  /** Step 3 of the invoice wizard: store the reviewed values in one transaction. */
  async importInvoice(principal: Principal, input: InvoiceImportInput, file: UploadedDocument | null = null): Promise<void> {
    const caps = capabilities(principal);
    ensureAllowed(caps.canUpload, DENIED.noUpload);
    const reading = AiDocumentService.readingOf(input.data);
    const compressed = file && (await this.compressor.compress(file));

    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const tenantId = principal.tenantId;

      const entities = await db.select().from(legalEntities).where(eq(legalEntities.tenantId, tenantId));
      const rows = await db.select().from(contracts).where(eq(contracts.tenantId, tenantId));
      const known = input.contractId ? rows.find((row) => row.id === input.contractId) : contractOfBill(input.data, rows, entities);
      if (input.contractId && !known) throw new NotFoundError("Vertrag nicht gefunden.");
      const matchedEntity = entityOfBill(input.data.companyName, known, entities);
      if (!known && !input.data.meter) throw new ValidationError("Kein passender Vertrag gefunden. Bitte die Zählernummer eintragen.");
      if (!known && !matchedEntity && !input.data.companyName && entities.length > 0) {
        throw new ValidationError("Bitte unter „Gesellschaft“ eintragen, wem die Rechnung gehört (Rechnungsempfänger).");
      }
      // The building of the contract wins over the wording on the bill.
      const data = { ...input.data, site: known?.site || input.data.site || (await AiDocumentService.siteAt(db, tenantId, input.data.address)) };

      const created = known ? null : await this.createContractFromInvoice(db, principal, data, matchedEntity?.email ?? data.email);
      const contractId = (known ?? created)!.id;

      const isPhoto = data.readingKind === "foto" && reading !== null;
      const fileName = input.fileName || `Jahresabrechnung ${data.type} 2025`;
      const invoice = isPhoto
        ? null
        : (
            await db
              .insert(invoices)
              .values({
                tenantId,
                file: fileName,
                site: data.site,
                date: formatDate(new Date()),
                amount: data.amount,
                state: caps.isService && !(reading && needsCheck(data.readingKind)) ? "Geprüft" : "In Prüfung",
                contractId,
              })
              .returning({ id: invoices.id })
          )[0];
      const fileId = compressed && (await storeFile(db, principal, contractId, isPhoto ? "meter_photo" : "bill", compressed, invoice?.id));
      if (reading) {
        await MeterReadingService.saveReading(db, principal, {
          ...reading,
          contractId,
          register: "",
          source: isPhoto ? "foto" : "rechnung",
          kind: data.readingKind,
          usedForBilling: null,
          fileId,
        });
      }

      if (matchedEntity) {
        await db
          .update(legalEntities)
          .set({
            meters: matchedEntity.meters + (created ? 1 : 0),
            sites: matchedEntity.sites.includes(data.site) ? matchedEntity.sites : [...matchedEntity.sites, data.site],
          })
          .where(eq(legalEntities.id, matchedEntity.id));
      } else if (data.companyName || created) {
        // The first bill of a customer may show no name: then it is the customer's own company.
        const name = data.companyName || (await db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, tenantId)))[0].name;
        await db.insert(legalEntities).values({
          tenantId,
          code: `GE-${String(entities.length + 1).padStart(3, "0")}`,
          name,
          email: data.email,
          address: data.address,
          sites: [data.site],
          meters: 1,
        });
      }

      const entityName = matchedEntity?.name || data.companyName || data.site;
      await AuditLog.record(
        db,
        principal,
        isPhoto ? "Zählerstand per Foto erfasst" : matchedEntity || !data.companyName ? "Rechnung durch KI zugeordnet" : "Gesellschaft durch KI angelegt",
        `${entityName} · ${fileName}${created ? ` · Zählpunkt ${data.meter} ergänzt` : ""}${reading ? ` · Zählerstand ${data.reading} am ${data.readingDate}` : ""}`,
        { viaAi: true },
      );
    });
  }

  /** Stores the outcome of a recognised supplier letter in the history. */
  async importLetter(principal: Principal, input: LetterImportInput): Promise<void> {
    ensureAllowed(capabilities(principal).canUpload, DENIED.noUpload);
    await AuditLog.record(this.db, principal, `${input.type} durch KI erkannt`, `${input.site} · ${input.summary}`, { viaAi: true });
  }

  /** Name of the building when the bill does not give one: the location at this address, else the address itself. */
  private static async siteAt(db: Database, tenantId: number, address: string): Promise<string> {
    if (!address) throw new ValidationError("Bitte den Standort oder die Lieferadresse eintragen.");
    const rows = await db.select({ name: locations.name, address: locations.address }).from(locations).where(eq(locations.tenantId, tenantId));
    return rows.find((row) => addressKey(row.address) === addressKey(address))?.name ?? address;
  }

  /** The reviewed reading ready to store, or null if the field is empty. */
  private static readingOf(data: ExtractedInvoice): { value: number; unit: string; readOn: string } | null {
    if (!data.reading) return null;
    const parsed = parseReadingWithUnit(data.reading);
    if (!parsed) throw new ValidationError("Bitte den Zählerstand als Zahl eingeben, z. B. 63.438,1 kWh.");
    const readOn = isoFromGerman(data.readingDate);
    if (!readOn || Number.isNaN(Date.parse(readOn))) throw new ValidationError("Bitte das Ablesedatum des Zählerstands eintragen.");
    MeterReadingService.ensureNotFuture(readOn);
    return { value: parsed.value, unit: parsed.unit ?? (data.type === "Gas" ? "m³" : "kWh"), readOn };
  }

  /** Creates the contract for an unknown meter and its location (or bumps the location counters). */
  private async createContractFromInvoice(
    db: Database,
    principal: Principal,
    data: ExtractedInvoice,
    entityEmail: string,
  ): Promise<{ id: number }> {
    const tenantId = principal.tenantId;
    await PlanLimits.assertMeterCapacity(db, tenantId);
    const number = await ContractService.nextNumber(db, tenantId, "KI");

    const [contract] = await db.insert(contracts).values({
      tenantId,
      number,
      site: data.site,
      address: data.address,
      type: data.type,
      provider: data.provider,
      meter: data.meter,
      malo: data.malo,
      price: "Aus Rechnung prüfen",
      base: "Aus Rechnung prüfen",
      consumption: data.consumption || "Offen",
      cost: "Neu berechnen",
      start: "01.01.2025",
      end: "31.12.2025",
      cancellation: "Prüfung erforderlich",
      status: capabilities(principal).isService ? "Aktiv" : "Klärfall",
    }).returning({ id: contracts.id });

    // A new location is created only when the bill names an unknown one; its
    // meters, cost and deadline are calculated from the contract just added.
    const [location] = await db
      .select({ id: locations.id })
      .from(locations)
      .where(and(eq(locations.tenantId, tenantId), eq(locations.name, data.site)));
    if (!location) {
      await db.insert(locations).values({
        tenantId,
        name: data.site,
        address: data.address,
        costCenter: "KI-NEU",
        notes: "Automatisch aus Jahresabrechnung erkannt",
        contact: "Noch nicht hinterlegt",
        phone: "",
        email: entityEmail,
      });
    }
    return contract;
  }
}
