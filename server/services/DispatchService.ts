/**
 * The two one-click mails: a meter reading to the grid operator and a bill
 * (PDF attached) to the bookkeeping. Recipient and text are prepared, so
 * nobody types anything. Every mail is kept with its state: sent, reminded,
 * confirmed.
 */
import { and, desc, eq } from "drizzle-orm";
import { ConflictError, ensureAllowed, NotFoundError, ValidationError } from "@/server/core/errors";
import { formatDate } from "@/server/core/format";
import { capabilities, type Principal } from "@/server/core/principal";
import { visibleSites } from "@/server/core/visibility";
import type { Database } from "@/server/db/client";
import { MAX_LISTED } from "@/server/db/limits";
import { contracts, dispatches, invoices, legalEntities, meterReadings, tenants, users } from "@/server/db/schema";
import type { Mailer, OutgoingMail } from "@/server/mail/Mailer";
import { billMail, billRecipient, readingMail, reminderMail, type MailText } from "@/shared/dispatchText";
import { DISPATCH_REMINDER_DAYS, isEstimate, type DispatchDTO } from "@/shared/domain";
import { DENIED } from "@/shared/permissions";
import { AuditLog } from "./AuditLog";
import { ContractService } from "./ContractService";
import type { GridOperatorInput } from "./inputs";
import type { InvoiceService } from "./InvoiceService";
import { toMeterReadingDTO } from "./mappers";

type DispatchRow = typeof dispatches.$inferSelect;

const DAY_MS = 86_400_000;

export class DispatchService {
  constructor(
    private readonly db: Database,
    private readonly mailer: Mailer,
    private readonly invoiceService: InvoiceService,
    private readonly demoMode: boolean,
  ) {}

  /** Stores who receives the readings of a meter. */
  async saveGridOperator(principal: Principal, contractId: number, input: GridOperatorInput): Promise<void> {
    ensureAllowed(capabilities(principal).canRequestChanges, DENIED.noRequests);
    const contract = await ContractService.requireOwned(this.db, principal, contractId);
    await this.db.update(contracts).set(input).where(eq(contracts.id, contract.id));
    await AuditLog.record(this.db, principal, "Netzbetreiber hinterlegt", `${contract.meter} · ${input.gridOperator} · ${input.gridEmail}`);
  }

  /** Sends the latest real reading of a meter to its grid operator. */
  async sendReading(principal: Principal, contractId: number): Promise<void> {
    ensureAllowed(capabilities(principal).canRequestChanges, DENIED.noRequests);
    const contract = await ContractService.requireOwned(this.db, principal, contractId);
    if (!contract.gridEmail) throw new ValidationError("Bitte zuerst den Netzbetreiber mit E-Mail-Adresse eintragen.");
    const rows = await this.db.select().from(meterReadings).where(eq(meterReadings.contractId, contractId)).orderBy(desc(meterReadings.readOn), desc(meterReadings.id));
    const latest = rows.find((row) => !isEstimate(row.kind));
    if (!latest) throw new ValidationError("Für diesen Zähler gibt es noch keinen abgelesenen Zählerstand.");
    const [sent] = await this.db.select({ id: dispatches.id }).from(dispatches).where(and(eq(dispatches.readingId, latest.id), eq(dispatches.recipient, contract.gridEmail)));
    if (sent) throw new ConflictError("Dieser Zählerstand wurde bereits gesendet.");
    const mail = readingMail(await this.companyName(principal), contract, toMeterReadingDTO(latest));
    await this.send(principal, { kind: "zaehlerstand", contractId, readingId: latest.id }, contract.gridEmail, mail);
  }

  /** Sends a bill as PDF to the bookkeeping of the company that has to pay it. */
  async sendBill(principal: Principal, invoiceId: number): Promise<void> {
    ensureAllowed(capabilities(principal).canSendBills, DENIED.noArea);
    const pdf = await this.invoiceService.downloadPdf(principal, invoiceId); // checks tenant, rights and site
    const [invoice] = await this.db.select().from(invoices).where(eq(invoices.id, invoiceId));
    const recipient = await this.recipientOfBills(principal, invoice.site);
    if (!recipient) throw new ValidationError("Bitte zuerst unter Einstellungen die E-Mail-Adresse der Buchhaltung eintragen.");
    const mail = billMail(await this.companyName(principal), invoice);
    await this.send(principal, { kind: "rechnung", invoiceId, contractId: invoice.contractId }, recipient, mail, [
      { fileName: pdf.fileName, mediaType: pdf.mediaType, bytes: pdf.bytes },
    ]);
  }

  /** Repeats a mail nobody has answered. */
  async remind(principal: Principal, id: number): Promise<void> {
    const dispatch = await this.requireOpen(principal, id);
    const mail = reminderMail({ subject: dispatch.subject, text: dispatch.body }, formatDate(dispatch.sentAt));
    const attachments = dispatch.invoiceId ? [await this.invoiceService.downloadPdf(principal, dispatch.invoiceId)] : [];
    await this.deliver(principal, dispatch.recipient, mail, attachments);
    await this.db.update(dispatches).set({ remindedAt: new Date() }).where(eq(dispatches.id, id));
    await AuditLog.record(this.db, principal, "Erinnerung gesendet", `${dispatch.subject} · ${dispatch.recipient}`);
  }

  /** The recipient has answered. */
  async confirm(principal: Principal, id: number): Promise<void> {
    const dispatch = await this.requireOpen(principal, id);
    await this.db.update(dispatches).set({ status: "bestaetigt", confirmedAt: new Date() }).where(eq(dispatches.id, id));
    await AuditLog.record(this.db, principal, "Eingang bestätigt", `${dispatch.subject} · ${dispatch.recipient}`);
  }

  /** Mails sent so far, newest first, limited to what the caller may see. */
  async list(principal: Principal): Promise<DispatchDTO[]> {
    const caps = capabilities(principal);
    const isVisible = await visibleSites(this.db, principal);
    const rows = await this.db
      .select({ dispatch: dispatches, contractSite: contracts.site, invoiceSite: invoices.site })
      .from(dispatches)
      .leftJoin(contracts, eq(contracts.id, dispatches.contractId))
      .leftJoin(invoices, eq(invoices.id, dispatches.invoiceId))
      .where(eq(dispatches.tenantId, principal.tenantId))
      .orderBy(desc(dispatches.sentAt), desc(dispatches.id))
      .limit(MAX_LISTED);
    return rows
      .filter(({ dispatch, contractSite, invoiceSite }) => (dispatch.kind === "rechnung" ? caps.seesAccounting : caps.seesPortfolio) && isVisible(invoiceSite ?? contractSite ?? ""))
      .map(({ dispatch }) => DispatchService.toDTO(dispatch));
  }

  // ── Helpers ───────────────────────────────────────────────────────────

  /** What the portal shows of a sent mail. */
  private static toDTO(row: DispatchRow): DispatchDTO {
    const lastMail = row.remindedAt ?? row.sentAt;
    return {
      id: row.id,
      kind: row.kind,
      contractId: row.contractId,
      invoiceId: row.invoiceId,
      readingId: row.readingId,
      recipient: row.recipient,
      subject: row.subject,
      status: row.status,
      sentOn: formatDate(row.sentAt),
      remindedOn: row.remindedAt && formatDate(row.remindedAt),
      // Only the grid operator owes an answer; the bookkeeping just receives the bill.
      overdue: row.kind === "zaehlerstand" && row.status === "gesendet" && Date.now() - lastMail.getTime() > DISPATCH_REMINDER_DAYS * DAY_MS,
    };
  }

  /** Sends the mail and only then stores it, so the list never shows a mail that did not leave. */
  private async send(
    principal: Principal,
    about: Pick<typeof dispatches.$inferInsert, "kind" | "contractId" | "invoiceId" | "readingId">,
    recipient: string,
    mail: MailText,
    attachments: OutgoingMail["attachments"] = [],
  ): Promise<void> {
    await this.deliver(principal, recipient, mail, attachments);
    await this.db.insert(dispatches).values({ ...about, tenantId: principal.tenantId, recipient, subject: mail.subject, body: mail.text, createdBy: principal.userId });
    await AuditLog.record(this.db, principal, about.kind === "rechnung" ? "Rechnung gesendet" : "Zählerstand gesendet", `${mail.subject} · ${recipient}`);
  }

  /** Answers go to the person who pressed the button, not to the portal's mailbox. */
  private async deliver(principal: Principal, to: string, mail: MailText, attachments: OutgoingMail["attachments"]): Promise<void> {
    // Without a mail service nothing would arrive; only the demo may pretend.
    if (!this.mailer.delivers && !this.demoMode) throw new ValidationError("Der E-Mail-Versand ist noch nicht eingerichtet.");
    const [sender] = await this.db.select({ email: users.email }).from(users).where(eq(users.id, principal.userId));
    await this.mailer.send({ to, ...mail, attachments, replyTo: sender?.email });
  }

  /** Loads what billRecipient (shared/dispatchText.ts) needs. */
  private async recipientOfBills(principal: Principal, site: string): Promise<string> {
    const entities = await this.db.select().from(legalEntities).where(eq(legalEntities.tenantId, principal.tenantId));
    const [tenant] = await this.db.select({ billEmail: tenants.billEmail }).from(tenants).where(eq(tenants.id, principal.tenantId));
    return billRecipient(entities, tenant.billEmail, site);
  }

  /** Name of the caller's company for the mail text. */
  private async companyName(principal: Principal): Promise<string> {
    const [tenant] = await this.db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, principal.tenantId));
    return tenant.name;
  }

  /** A sent mail of the caller's company that is not confirmed yet. */
  private async requireOpen(principal: Principal, id: number): Promise<DispatchRow> {
    const [row] = await this.db.select().from(dispatches).where(and(eq(dispatches.id, id), eq(dispatches.tenantId, principal.tenantId)));
    if (!row) throw new NotFoundError("Versand nicht gefunden.");
    const caps = capabilities(principal);
    ensureAllowed(row.kind === "rechnung" ? caps.canSendBills : caps.canRequestChanges, DENIED.noArea);
    if (row.contractId) await ContractService.requireOwned(this.db, principal, row.contractId);
    if (row.status !== "gesendet") throw new ConflictError("Der Eingang ist bereits bestätigt.");
    return row;
  }
}
