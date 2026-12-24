/**
 * Customer documents (Rechnungen & Abrechnungen): upload, review status and
 * dispatch to the LORE team support.
 */
import { and, eq, inArray } from "drizzle-orm";
import { formatDate } from "@/server/core/format";
import { ensureAllowed, NotFoundError, ValidationError } from "@/server/core/errors";
import { capabilities, type Principal } from "@/server/core/principal";
import type { Database } from "@/server/db/client";
import { changeRequests, invoices, meterReadings, storedFiles } from "@/server/db/schema";
import type { Mailer } from "@/server/mail/Mailer";
import { DENIED } from "@/shared/permissions";
import { TEAM_SUPPORT } from "@/shared/support";
import { AuditLog } from "./AuditLog";
import type { InvoiceInput } from "./inputs";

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

  /** Loads a document of the principal's tenant or throws NotFoundError. */
  private async requireOwned(db: Database, principal: Principal, id: number) {
    const [row] = await db
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, id), eq(invoices.tenantId, principal.tenantId)));
    if (!row) throw new NotFoundError("Dokument nicht gefunden.");
    return row;
  }
}
