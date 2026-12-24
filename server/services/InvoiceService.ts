/**
 * Customer documents (Rechnungen & Abrechnungen): upload, review status and
 * "One Click" dispatch to the responsible legal entity.
 */
import { and, eq } from "drizzle-orm";
import { formatDate } from "@/server/core/format";
import { ensureAllowed, NotFoundError, ValidationError } from "@/server/core/errors";
import { capabilities, type Principal } from "@/server/core/principal";
import type { Database } from "@/server/db/client";
import { invoices, legalEntities } from "@/server/db/schema";
import type { Mailer } from "@/server/mail/Mailer";
import { DENIED } from "@/shared/permissions";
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

  /** Service team: deletes a document. */
  async remove(principal: Principal, id: number): Promise<void> {
    ensureAllowed(capabilities(principal).isService, DENIED.serviceOnly);
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const invoice = await this.requireOwned(db, principal, id);
      await db.delete(invoices).where(eq(invoices.id, id));
      await AuditLog.record(db, principal, "Dokument gelöscht", invoice.file);
    });
  }

  /**
   * Sends the document to the billing e-mail of the legal entity that owns the
   * invoice's site and records the dispatch. Returns the recipient address.
   */
  async send(principal: Principal, id: number): Promise<string> {
    // Without a mail service nothing would arrive; only the demo may pretend.
    if (!this.mailer.delivers && !this.demoMode) throw new ValidationError("Der E-Mail-Versand ist noch nicht eingerichtet.");
    const invoice = await this.requireOwned(this.db, principal, id);
    const entities = await this.db.select().from(legalEntities).where(eq(legalEntities.tenantId, principal.tenantId));
    const recipient = entities.find((entity) => entity.sites.includes(invoice.site))?.email;
    if (!recipient) throw new ValidationError("Keine E-Mail hinterlegt");

    await this.mailer.send({
      to: recipient,
      subject: invoice.file,
      text: `Anbei erhalten Sie „${invoice.file}“ (${invoice.site}, ${invoice.amount}).`,
    });
    await AuditLog.record(this.db, principal, "Jahresabrechnung versendet", `${invoice.file} · ${recipient}`);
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
