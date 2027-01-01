/**
 * WhatsApp as the entrance for energy documents. Every customer has an own
 * number; people the customer released (caretaker, site manager …) send a
 * meter photo or a PDF to it.
 *
 *  - Everything certain → booked at once, the sender gets a confirmation.
 *  - Anything uncertain → nothing is booked; the file waits in the portal
 *    until somebody answers the question (see MeterReadingService.doubtAbout).
 *  - Unknown sender     → nothing is read or stored except the number.
 */
import { and, asc, desc, eq, ne } from "drizzle-orm";
import type { UploadedDocument } from "@/server/ai/DocumentAnalyzer";
import { drawSampleMeterPhoto } from "@/server/ai/sampleMeterPhoto";
import { ConflictError, DomainError, ensureAllowed, NotFoundError, ValidationError } from "@/server/core/errors";
import { formatDateTime } from "@/server/core/format";
import { capabilities, type Principal } from "@/server/core/principal";
import { visibleSites } from "@/server/core/visibility";
import type { Database } from "@/server/db/client";
import { contracts, meterReadings, storedFiles, tenants, whatsappContacts, whatsappMessages } from "@/server/db/schema";
import type { FileCompressor } from "@/server/storage/FileCompressor";
import { storeFile, unpackFile } from "@/server/storage/storeFile";
import type { IncomingMessage } from "@/server/whatsapp/webhook";
import type { WhatsAppGateway } from "@/server/whatsapp/WhatsAppGateway";
import { ROLE_RIGHTS, type WhatsAppDTO, type WhatsAppRecognised, type WhatsAppStatus } from "@/shared/domain";
import { formatReading } from "@/shared/numbers";
import { DENIED } from "@/shared/permissions";
import { formatPhone } from "@/shared/phone";
import { AuditLog } from "./AuditLog";
import { ContractService } from "./ContractService";
import { ownerIdOf } from "./EmployeeService";
import type { WhatsAppAnswerInput, WhatsAppContactInput, WhatsAppNumberInput } from "./inputs";
import type { MeterReadingService } from "./MeterReadingService";

type TenantRow = typeof tenants.$inferSelect;
type ContactRow = typeof whatsappContacts.$inferSelect;
type MessageRow = typeof whatsappMessages.$inferSelect;

/** What happened to a message; becomes the row in `whatsapp_messages`. */
type Outcome = {
  status: WhatsAppStatus;
  reply: string;
  question?: string;
  recognised?: WhatsAppRecognised;
  contractId?: number | null;
  readingId?: number;
  /** The file has to wait in the inbox. */
  keepFile?: boolean;
};

const PORTAL_LIMIT = 200;
const UNKNOWN_SAMPLE_METER = "1ESY1160000000";
const HOW_TO = "Bitte senden Sie ein Foto des Zählers oder ein PDF. Zählernummer und Zählerstand müssen gut lesbar sein.";
const ASK_IN_PORTAL = "Danke, das Bild ist angekommen. Wir prüfen es noch und tragen den Zählerstand danach ein.";

export class WhatsAppService {
  constructor(
    private readonly db: Database,
    private readonly gateway: WhatsAppGateway,
    private readonly readings: MeterReadingService,
    private readonly compressor: FileCompressor,
    private readonly demoMode: boolean,
  ) {}

  // ── Receiving ─────────────────────────────────────────────────────────

  /** Handles one message from Meta. Repeated deliveries of the same message are ignored. */
  async receive(message: IncomingMessage): Promise<void> {
    if (!message.phoneId) return;
    const [tenant] = await this.db.select().from(tenants).where(eq(tenants.whatsappPhoneId, message.phoneId));
    if (!tenant) return;
    const { media } = message;
    await this.handle(tenant, message, media && (() => this.gateway.downloadMedia(media.id, media.fileName)));
  }

  /**
   * Demo only: a sample photo "arrives" from one of the contacts, without
   * WhatsApp. A clear one shows a meter of the contact's sites; the other one
   * shows a meter nobody knows, so the portal has to ask.
   */
  async receiveSample(principal: Principal, contactId: number, isClear: boolean): Promise<void> {
    if (!this.demoMode) throw new ConflictError("Beispielnachrichten gibt es nur in der Demo.");
    const contact = await this.requireContact(principal, contactId);
    const [tenant] = await this.db.select().from(tenants).where(eq(tenants.id, principal.tenantId));
    const message: IncomingMessage = { phoneId: "", messageId: `demo-${crypto.randomUUID()}`, from: contact.phone, text: "Zählerfoto. Bitte erfassen.", media: null };
    await this.handle(tenant, message, () => (isClear ? this.samplePhoto(tenant, contact) : drawSampleMeterPhoto(UNKNOWN_SAMPLE_METER, 12345)));
  }

  /** A photo of an electricity meter at one of the contact's sites, a little above its last reading. */
  private async samplePhoto(tenant: TenantRow, contact: ContactRow): Promise<UploadedDocument> {
    const isVisible = await visibleSites(this.db, await this.principalOf(tenant, contact));
    const meters = (await this.db.select().from(contracts).where(eq(contracts.tenantId, tenant.id)).orderBy(asc(contracts.id))).filter(({ site }) => isVisible(site));
    const meter = meters.find(({ type }) => type !== "Gas") ?? meters[0];
    if (!meter) throw new ValidationError("An den Objekten dieses Kontakts gibt es noch keinen Zähler.");
    const [last] = await this.db.select().from(meterReadings).where(eq(meterReadings.contractId, meter.id)).orderBy(desc(meterReadings.value)).limit(1);
    return drawSampleMeterPhoto(meter.meter, Math.round(last?.value ?? 45_000) + 310);
  }

  /** Reserves the message id, decides what to do, stores the result and answers the sender. */
  private async handle(tenant: TenantRow, message: IncomingMessage, loadFile: (() => Promise<UploadedDocument>) | null): Promise<void> {
    const [contact] = await this.db
      .select()
      .from(whatsappContacts)
      .where(and(eq(whatsappContacts.tenantId, tenant.id), eq(whatsappContacts.phone, message.from), eq(whatsappContacts.active, true)));
    const [row] = await this.db
      .insert(whatsappMessages)
      .values({
        tenantId: tenant.id,
        messageId: message.messageId,
        contactId: contact?.id ?? null,
        sender: contact ? `${contact.name}, ${contact.role}` : formatPhone(message.from),
        phone: message.from,
        text: contact ? message.text : "",
        status: "rueckfrage",
        question: "Wird gerade gelesen.",
      })
      .onConflictDoNothing({ target: whatsappMessages.messageId })
      .returning();
    if (!row) return; // delivered before

    const outcome = await this.outcomeOf(tenant, contact, loadFile, row);
    await this.db
      .update(whatsappMessages)
      .set({
        status: outcome.status,
        reply: outcome.reply,
        question: outcome.question ?? "",
        recognised: outcome.recognised ?? null,
        contractId: outcome.contractId ?? null,
        readingId: outcome.readingId ?? null,
      })
      .where(eq(whatsappMessages.id, row.id));
    await this.answer(tenant, message.from, outcome.reply);
  }

  /** Decides what a message means; every failure ends as a question in the portal, never as a lost file. */
  private async outcomeOf(tenant: TenantRow, contact: ContactRow | undefined, loadFile: (() => Promise<UploadedDocument>) | null, row: MessageRow): Promise<Outcome> {
    if (!contact) return { status: "unbekannt", reply: "Diese Nummer ist noch nicht freigegeben. Bitte wenden Sie sich an Ihre Verwaltung." };
    if (!loadFile) return { status: "erledigt", reply: HOW_TO };
    let file: UploadedDocument;
    try {
      file = await loadFile();
    } catch (error) {
      if (!(error instanceof DomainError)) console.error("[whatsapp] file not loaded", error);
      return { status: "erledigt", reply: error instanceof DomainError ? error.message : "Die Datei konnte nicht geladen werden. Bitte noch einmal senden." };
    }
    const principal = await this.principalOf(tenant, contact);
    try {
      const outcome = file.mediaType.startsWith("image/") ? await this.bookMeterPhoto(principal, file) : await this.bookBill(principal, file);
      if (outcome.keepFile) await this.keepFile(principal, row, file);
      return outcome;
    } catch (error) {
      if (!(error instanceof DomainError)) console.error("[whatsapp] file not read", error);
      await this.keepFile(principal, row, file);
      const reason = error instanceof DomainError ? error.message : "Die Datei konnte nicht gelesen werden.";
      return { status: "rueckfrage", reply: ASK_IN_PORTAL, question: `${reason} Zu welchem Zählpunkt gehört die Datei?` };
    }
  }

  /** Books a meter photo when nothing speaks against it. */
  private async bookMeterPhoto(principal: Principal, photo: UploadedDocument): Promise<Outcome> {
    const recognised = await this.readings.readPhoto(principal, photo);
    const doubt = await this.readings.doubtAbout(principal, recognised);
    if (doubt) {
      return { status: "rueckfrage", reply: ASK_IN_PORTAL, question: doubt.question, recognised, contractId: doubt.contract?.id, keepFile: true };
    }
    const booked = await this.readings.bookPhoto(principal, photo, recognised, {});
    if (booked.status !== "saved") throw new ValidationError("Der Zählerstand konnte nicht zugeordnet werden.");
    return {
      status: "zugeordnet",
      reply: WhatsAppService.confirmation(booked.reading.value, booked.reading.unit, booked.meter),
      recognised,
      contractId: booked.meter.contractId,
      readingId: booked.reading.id,
    };
  }

  /** Books a bill (PDF) when its meter is known. */
  private async bookBill(principal: Principal, file: UploadedDocument): Promise<Outcome> {
    const booked = await this.readings.importBill(principal, [file], {});
    if (booked.status !== "saved") {
      return { status: "rueckfrage", reply: ASK_IN_PORTAL, question: "Dieses Dokument gehört zu keinem bekannten Zähler. Zu welchem Zählpunkt gehört es?", keepFile: true };
    }
    return {
      status: "zugeordnet",
      reply: `Die Rechnung für ${booked.meter.site} (Zähler ${booked.meter.meter}) ist im Portfolio hinterlegt.`,
      contractId: booked.meter.contractId,
    };
  }

  /** "Erfasst: 12.345 kWh, Zähler 44721, Objekt: …" */
  private static confirmation(value: number, unit: string, at: { meter: string; site: string }): string {
    return `Erfasst: ${formatReading(value)} ${unit}, Zähler ${at.meter}, Objekt: ${at.site}. Der Zählerstand ist im Portfolio hinterlegt.`;
  }

  /** Keeps the file for the person who answers the question. */
  private async keepFile(principal: Principal, row: MessageRow, file: UploadedDocument): Promise<void> {
    const compressed = await this.compressor.compress(file);
    const fileId = await storeFile(this.db, principal, null, "inbox", compressed);
    await this.db.update(whatsappMessages).set({ fileId }).where(eq(whatsappMessages.id, row.id));
  }

  /** Sends the answer; a failure must not undo what was booked. */
  private async answer(tenant: TenantRow, to: string, text: string): Promise<void> {
    if (!tenant.whatsappPhoneId || !text) return;
    await this.gateway.sendText(tenant.whatsappPhoneId, to, text).catch((error) => console.error("[whatsapp] answer not sent", error));
  }

  /** The sender as caller of the services: sees only the assigned sites and may only record. */
  private async principalOf(tenant: TenantRow, contact: ContactRow): Promise<Principal> {
    const userId = await ownerIdOf(this.db, tenant.id);
    if (!userId) throw new NotFoundError("Kunde nicht gefunden.");
    return {
      userId,
      tenantId: tenant.id,
      accessMode: "customer",
      customerRole: "Leser",
      displayName: `${contact.name} (WhatsApp)`,
      employeeRights: { ...ROLE_RIGHTS.Hausmeister, invoicesUpload: true, role: "Hausmeister", locationIds: contact.locationIds ?? null },
      demoMode: this.demoMode,
      loreStaff: false,
    };
  }

  // ── Answering a question in the portal ────────────────────────────────

  /** Books a waiting file with the meter (and value) a person confirmed. */
  async resolve(principal: Principal, messageId: number, input: WhatsAppAnswerInput): Promise<void> {
    ensureAllowed(capabilities(principal).canReadMeters, DENIED.noMeterPhotos);
    const message = await this.requireWaiting(principal, messageId);
    const contract = await ContractService.requireOwned(this.db, principal, input.contractId);
    const file = await this.waitingFile(message);
    const chosen = { contractId: contract.id, confirmed: "true" as const };
    let readingId: number | null = null;
    let reply = `Das Dokument ist bei ${contract.site} hinterlegt.`;

    if (message.recognised) {
      const reading = input.value ?? message.recognised.reading;
      const booked = await this.readings.bookPhoto(principal, file, { ...message.recognised, reading }, { ...chosen, readOn: WhatsAppService.dayOf(message.receivedAt) });
      if (booked.status !== "saved") throw new ValidationError("Der Zählerstand konnte nicht gebucht werden.");
      readingId = booked.reading.id;
      reply = WhatsAppService.confirmation(booked.reading.value, booked.reading.unit, booked.meter);
    } else {
      // Not readable as a meter: keep it as a document of the contract.
      await storeFile(this.db, principal, contract.id, "evidence", await this.compressor.compress(file));
      await AuditLog.record(this.db, principal, "Dokument aus WhatsApp zugeordnet", `${message.sender} · ${contract.meter} · ${contract.site}`);
    }
    await this.close(message, { status: "zugeordnet", question: "", contractId: contract.id, readingId, reply });
    const [tenant] = await this.db.select().from(tenants).where(eq(tenants.id, principal.tenantId));
    await this.answer(tenant, message.phone, reply);
  }

  /** Closes a message without booking anything (wrong photo, spam). */
  async dismiss(principal: Principal, messageId: number): Promise<void> {
    ensureAllowed(capabilities(principal).canReadMeters, DENIED.noMeterPhotos);
    const message = await this.requireOwned(principal, messageId);
    if (message.status !== "rueckfrage" && message.status !== "unbekannt") throw new ConflictError("Diese Nachricht ist bereits erledigt.");
    await this.close(message, { status: "erledigt", question: "" });
    await AuditLog.record(this.db, principal, "WhatsApp-Nachricht verworfen", message.sender);
  }

  /** Saves the final state and removes the waiting copy of the file. */
  private async close(message: MessageRow, values: Partial<typeof whatsappMessages.$inferInsert>): Promise<void> {
    await this.db.update(whatsappMessages).set({ ...values, fileId: null }).where(eq(whatsappMessages.id, message.id));
    if (message.fileId) await this.db.delete(storedFiles).where(eq(storedFiles.id, message.fileId));
  }

  /** The file behind a question. */
  private async waitingFile(message: MessageRow): Promise<UploadedDocument> {
    const [row] = message.fileId ? await this.db.select().from(storedFiles).where(eq(storedFiles.id, message.fileId)) : [];
    if (!row) throw new NotFoundError("Zu dieser Nachricht ist keine Datei gespeichert.");
    const { fileName, mediaType, bytes } = unpackFile(row);
    return { name: fileName, mediaType, bytes };
  }

  /** Day of arrival in Germany (YYYY-MM-DD): the day the meter was read. */
  private static dayOf(date: Date): string {
    return date.toLocaleDateString("en-CA", { timeZone: "Europe/Berlin" });
  }

  // ── Setting up ────────────────────────────────────────────────────────

  /** LORE assigns the customer's own WhatsApp number. */
  async saveNumber(principal: Principal, input: WhatsAppNumberInput): Promise<void> {
    ensureAllowed(capabilities(principal).isService, DENIED.serviceOnly);
    if (input.phoneId) {
      const [taken] = await this.db.select({ id: tenants.id }).from(tenants).where(and(eq(tenants.whatsappPhoneId, input.phoneId), ne(tenants.id, principal.tenantId)));
      if (taken) throw new ConflictError("Diese WhatsApp-Nummer gehört bereits einem anderen Kunden.");
    }
    await this.db.update(tenants).set({ whatsappNumber: input.number, whatsappPhoneId: input.phoneId || null }).where(eq(tenants.id, principal.tenantId));
    await AuditLog.record(this.db, principal, "WhatsApp-Nummer zugeordnet", input.number || "entfernt");
  }

  /** Releases a person for the number, or changes the entry with `id`. */
  async saveContact(principal: Principal, input: WhatsAppContactInput): Promise<void> {
    ensureAllowed(capabilities(principal).canManageEmployees, DENIED.adminOnly);
    const { id, ...values } = input;
    if (id) await this.requireContact(principal, id);
    const [taken] = await this.db
      .select({ id: whatsappContacts.id })
      .from(whatsappContacts)
      .where(and(eq(whatsappContacts.tenantId, principal.tenantId), eq(whatsappContacts.phone, input.phone), ...(id ? [ne(whatsappContacts.id, id)] : [])));
    if (taken) throw new ConflictError("Diese Handynummer ist bereits eingetragen.");
    if (id) await this.db.update(whatsappContacts).set(values).where(eq(whatsappContacts.id, id));
    else await this.db.insert(whatsappContacts).values({ ...values, tenantId: principal.tenantId });
    await AuditLog.record(this.db, principal, "WhatsApp-Kontakt gespeichert", `${input.name} · ${input.role}`);
  }

  /** Takes the release back; earlier messages stay. */
  async removeContact(principal: Principal, id: number): Promise<void> {
    ensureAllowed(capabilities(principal).canManageEmployees, DENIED.adminOnly);
    const contact = await this.requireContact(principal, id);
    await this.db.delete(whatsappContacts).where(eq(whatsappContacts.id, id));
    await AuditLog.record(this.db, principal, "WhatsApp-Kontakt gelöscht", contact.name);
  }

  // ── Reading ───────────────────────────────────────────────────────────

  /** Number, contacts and messages for the portal; phone numbers only for people who manage them. */
  async overview(principal: Principal, tenant: TenantRow): Promise<WhatsAppDTO> {
    const caps = capabilities(principal);
    const isVisible = await visibleSites(this.db, principal);
    const contacts = caps.canManageEmployees
      ? await this.db.select().from(whatsappContacts).where(eq(whatsappContacts.tenantId, tenant.id)).orderBy(whatsappContacts.name)
      : [];
    const rows = caps.canReadMeters
      ? await this.db
          .select({ message: whatsappMessages, site: contracts.site, fileName: storedFiles.fileName })
          .from(whatsappMessages)
          .leftJoin(contracts, eq(contracts.id, whatsappMessages.contractId))
          .leftJoin(storedFiles, eq(storedFiles.id, whatsappMessages.fileId))
          .where(eq(whatsappMessages.tenantId, tenant.id))
          .orderBy(desc(whatsappMessages.receivedAt), desc(whatsappMessages.id))
          .limit(PORTAL_LIMIT)
      : [];
    return {
      number: tenant.whatsappNumber,
      phoneId: caps.isService ? tenant.whatsappPhoneId ?? "" : "",
      ready: this.gateway.connected || this.demoMode,
      contacts: contacts.map(({ id, name, role, phone, locationIds, active }) => ({ id, name, role, phone: formatPhone(phone), locationIds, active })),
      messages: rows
        .filter(({ site }) => (site ? isVisible(site) : !caps.locationIds))
        .map(({ message, fileName }) => ({
          id: message.id,
          sender: message.sender,
          text: message.text,
          status: message.status,
          question: message.question,
          reply: message.reply,
          recognised: message.recognised,
          contractId: message.contractId,
          readingId: message.readingId,
          fileUrl: message.fileId ? `/api/files/${message.fileId}` : null,
          fileName: fileName ?? "",
          receivedAt: formatDateTime(message.receivedAt),
        })),
    };
  }

  // ── Helpers ───────────────────────────────────────────────────────────

  /** Loads a contact of the caller's company or answers "not found". */
  private async requireContact(principal: Principal, id: number): Promise<ContactRow> {
    const [contact] = await this.db
      .select()
      .from(whatsappContacts)
      .where(and(eq(whatsappContacts.id, id), eq(whatsappContacts.tenantId, principal.tenantId)));
    if (!contact) throw new NotFoundError("WhatsApp-Kontakt nicht gefunden.");
    return contact;
  }

  /** A message the caller may see. */
  private async requireOwned(principal: Principal, id: number): Promise<MessageRow> {
    const [message] = await this.db
      .select()
      .from(whatsappMessages)
      .where(and(eq(whatsappMessages.id, id), eq(whatsappMessages.tenantId, principal.tenantId)));
    if (!message) throw new NotFoundError("Nachricht nicht gefunden.");
    if (message.contractId) await ContractService.requireOwned(this.db, principal, message.contractId);
    else if (capabilities(principal).locationIds) throw new NotFoundError("Nachricht nicht gefunden.");
    return message;
  }

  /** Loads a message that still waits for an answer. */
  private async requireWaiting(principal: Principal, id: number): Promise<MessageRow> {
    const message = await this.requireOwned(principal, id);
    if (message.status !== "rueckfrage") throw new ConflictError("Diese Nachricht ist bereits erledigt.");
    return message;
  }
}
