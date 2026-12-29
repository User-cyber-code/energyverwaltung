/**
 * Customer documents (Rechnungen & Abrechnungen): upload, review status,
 * download as PDF or ZIP and dispatch to the LORE team support.
 */
import { Readable } from "node:stream";
import { and, asc, eq, inArray } from "drizzle-orm";
import { formatDate } from "@/server/core/format";
import { ensureAllowed, NotFoundError, ValidationError } from "@/server/core/errors";
import { capabilities, type Principal } from "@/server/core/principal";
import { ensureAccounting, ensureSiteVisible, visibleSites } from "@/server/core/visibility";
import type { Database } from "@/server/db/client";
import { changeRequests, invoices, meterReadings, storedFiles } from "@/server/db/schema";
import type { Mailer } from "@/server/mail/Mailer";
import { isoFromGerman } from "@/server/portfolio/MeterReadings";
import { combineToPdf } from "@/server/storage/combineToPdf";
import { createZip, type ZipEntry } from "@/server/storage/createZip";
import { unpackFile, type FileDownload } from "@/server/storage/storeFile";
import { ALL_YEARS, filterInvoicesByYear } from "@/shared/invoiceYears";
import { DENIED } from "@/shared/permissions";
import { TEAM_SUPPORT } from "@/shared/support";
import { AuditLog } from "./AuditLog";
import type { InvoiceInput } from "./inputs";

type InvoiceRow = typeof invoices.$inferSelect;

/** A file that is written while it is being downloaded. */
export type StreamedDownload = { fileName: string; mediaType: string; bytes: ReadableStream<Uint8Array> };

export class InvoiceService {
  constructor(
    private readonly db: Database,
    private readonly mailer: Mailer,
    private readonly demoMode: boolean,
  ) {}

  /**
   * Adds a document. Customers with upload rights set only name, site and
   * date; amount and review status are reserved for the service team.
   */
  async create(principal: Principal, input: InvoiceInput): Promise<void> {
    const caps = capabilities(principal);
    ensureAllowed(caps.canUpload, DENIED.noUpload);
    const values = caps.isService
      ? input
      : { file: input.file, site: input.site, date: input.date || formatDate(new Date()), amount: "0,00 €", state: "Neu" };
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      await ensureSiteVisible(db, principal, values.site, "Bitte eines Ihrer Objekte als Standort wählen.");
      await db.insert(invoices).values({ ...values, tenantId: principal.tenantId });
      await AuditLog.record(db, principal, "Dokument hinzugefügt", values.file);
    });
  }

  /** Service team: edits document data and review status. */
  async update(principal: Principal, id: number, input: InvoiceInput): Promise<void> {
    ensureAllowed(capabilities(principal).isService, DENIED.invoiceReadOnly);
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      await this.requireOwned(db, principal, id);
      await db.update(invoices).set(input).where(eq(invoices.id, id));
      await AuditLog.record(db, principal, "Dokument geändert", input.file);
    });
  }

  /**
   * Deletes a bill with its file, the readings taken from it and correction
   * requests LORE has not started yet. The contract itself stays.
   */
  async remove(principal: Principal, id: number): Promise<void> {
    ensureAllowed(capabilities(principal).canUpload, DENIED.noUpload);
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const invoice = await this.requireOwned(db, principal, id);
      const files = (await db.select({ id: storedFiles.id }).from(storedFiles).where(eq(storedFiles.invoiceId, id))).map((file) => file.id);
      if (files.length) {
        await db.delete(meterReadings).where(inArray(meterReadings.fileId, files));
        await db.delete(changeRequests).where(and(inArray(changeRequests.evidenceFileId, files), eq(changeRequests.status, "Eingereicht")));
      }
      await db.delete(invoices).where(eq(invoices.id, id)); // its files go with it (cascade)
      await AuditLog.record(db, principal, "Dokument gelöscht", invoice.file);
    });
  }

  /** Tells the LORE team support about the document and records it. Returns the recipient address. */
  async send(principal: Principal, id: number): Promise<string> {
    if (TEAM_SUPPORT.placeholder && !this.demoMode) throw new ValidationError("Die Support-Adresse ist ein Platzhalter und wird später eingetragen.");
    // Without a mail service nothing would arrive; only the demo may pretend.
    if (!this.mailer.delivers && !this.demoMode) throw new ValidationError("Der E-Mail-Versand ist noch nicht eingerichtet.");
    const invoice = await this.requireOwned(this.db, principal, id);
    const recipient = TEAM_SUPPORT.email;

    await this.mailer.send({
      to: recipient,
      subject: invoice.file,
      text: `Im Portal liegt „${invoice.file}“ (${invoice.site}, ${invoice.amount}).`,
    });
    await AuditLog.record(this.db, principal, "Dokument an Team-Support gemeldet", `${invoice.file} · ${recipient}`);
    return recipient;
  }

  /** The bill as one PDF; photographed pages are put together. */
  async downloadPdf(principal: Principal, id: number): Promise<FileDownload> {
    const invoice = await this.requireOwned(this.db, principal, id);
    const files = await this.loadFiles(id);
    if (files.length === 0) throw new NotFoundError("Zu dieser Rechnung ist keine Datei gespeichert.");
    const bytes = await combineToPdf(files);
    if (!bytes) throw new ValidationError("Diese Rechnung lässt sich nicht als PDF zusammenstellen. Bitte die Seiten einzeln öffnen.");
    return { fileName: `${InvoiceService.downloadName(invoice)}.pdf`, mediaType: "application/pdf", bytes };
  }

  /** All bills of a year (or of every year) that have a file, as ZIP with one PDF per bill. */
  async downloadArchive(principal: Principal, year: string): Promise<StreamedDownload> {
    ensureAccounting(principal);
    const withFile = this.db.select({ id: storedFiles.invoiceId }).from(storedFiles).where(eq(storedFiles.tenantId, principal.tenantId));
    const rows = await this.db
      .select()
      .from(invoices)
      .where(and(eq(invoices.tenantId, principal.tenantId), inArray(invoices.id, withFile)))
      .orderBy(asc(invoices.id));
    const isVisible = await visibleSites(this.db, principal);
    const chosen = filterInvoicesByYear(rows, year).filter((row) => isVisible(row.site));
    if (chosen.length === 0) throw new NotFoundError("Für diese Auswahl ist keine Rechnung mit Datei gespeichert.");
    return {
      fileName: `Rechnungen_${year === ALL_YEARS ? "alle_Jahre" : year}.zip`,
      mediaType: "application/zip",
      bytes: Readable.toWeb(Readable.from(createZip(this.archiveEntries(chosen)))) as ReadableStream<Uint8Array>,
    };
  }

  /** Loads one bill after the other; pages that cannot become a PDF are added as they are. */
  private async *archiveEntries(rows: InvoiceRow[]): AsyncGenerator<ZipEntry> {
    const used = new Set<string>();
    /** Two bills may have the same name: the second one gets "(2)". */
    const uniqueName = (name: string, extension: string) => {
      let result = `${name}${extension}`;
      for (let copy = 2; used.has(result.toLowerCase()); copy++) result = `${name} (${copy})${extension}`;
      used.add(result.toLowerCase());
      return result;
    };
    for (const invoice of rows) {
      const name = InvoiceService.downloadName(invoice);
      const files = await this.loadFiles(invoice.id);
      const pdf = await combineToPdf(files);
      if (pdf) yield { name: uniqueName(name, ".pdf"), bytes: pdf };
      else for (const file of files) yield { name: uniqueName(name, file.fileName.match(/\.\w+$/)?.[0] ?? ""), bytes: file.bytes };
    }
  }

  /** The stored pages of a bill in their order, unpacked. */
  private async loadFiles(invoiceId: number): Promise<FileDownload[]> {
    const rows = await this.db.select().from(storedFiles).where(eq(storedFiles.invoiceId, invoiceId)).orderBy(asc(storedFiles.id));
    return rows.map(unpackFile);
  }

  /** File name without extension: "2026-02-12 Wohnpark Elbufer Jahresabrechnung". */
  private static downloadName({ date, site, file }: InvoiceRow): string {
    return [isoFromGerman(date), site, file.replace(/\.(pdf|jpe?g|png|webp)$/i, "")]
      .filter(Boolean)
      .join(" ")
      .replace(/[\\/:*?"<>|\p{Cc}]+/gu, "-")
      .slice(0, 150)
      .trim();
  }

  /** Loads a document of the principal's tenant or throws NotFoundError. */
  private async requireOwned(db: Database, principal: Principal, id: number) {
    ensureAccounting(principal);
    const [row] = await db
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, id), eq(invoices.tenantId, principal.tenantId)));
    if (!row) throw new NotFoundError("Dokument nicht gefunden.");
    await ensureSiteVisible(db, principal, row.site, "Dokument nicht gefunden.");
    return row;
  }
}
