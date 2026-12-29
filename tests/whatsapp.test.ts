/** WhatsApp inbox: certain photos are booked, uncertain ones wait for an answer, strangers get nothing. */
import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { UploadedDocument } from "@/server/ai/DocumentAnalyzer";
import { drawSampleMeterPhoto } from "@/server/ai/sampleMeterPhoto";
import { storedFiles, tenants } from "@/server/db/schema";
import { isSignedByMeta, parseWebhook, type IncomingMessage } from "@/server/whatsapp/webhook";
import type { WhatsAppGateway } from "@/server/whatsapp/WhatsAppGateway";
import { normalizePhone } from "@/shared/phone";
import { createTestApp, expectError, type TestApp } from "./helpers";

const PHONE_ID = "1234567890";
const CARETAKER = "4915100000001";

/** WhatsApp without a network: returns prepared files and keeps the answers. */
class FakeGateway implements WhatsAppGateway {
  readonly connected = true;
  readonly answers: string[] = [];
  file: UploadedDocument | null = null;
  downloads = 0;
  async downloadMedia() {
    this.downloads++;
    return this.file!;
  }
  async sendText(_from: string, _to: string, text: string) {
    this.answers.push(text);
  }
}

let app: TestApp;
let gateway: FakeGateway;
const message = (patch: Partial<IncomingMessage> = {}): IncomingMessage => ({
  phoneId: PHONE_ID,
  messageId: crypto.randomUUID(),
  from: CARETAKER,
  text: "Bitte erfassen",
  media: { id: "1", fileName: "foto.jpg" },
  ...patch,
});
const inbox = async () => (await app.services.portal.snapshot(await app.as("admin"))).whatsapp.messages;

/** A fresh portal; only for the groups that store something. */
const freshApp = async () => {
  gateway = new FakeGateway();
  app = await createTestApp({}, undefined, gateway);
  await app.db.update(tenants).set({ whatsappPhoneId: PHONE_ID });
};

describe("receiving", () => {
  beforeEach(freshApp, 60_000);

  it("books a clear meter photo once, although Meta delivers it twice", async () => {
    gateway.file = await drawSampleMeterPhoto("DE000145782933", 45210);
    const once = message();
    await app.services.whatsapp.receive(once);
    await app.services.whatsapp.receive(once);
    const messages = await inbox();
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ status: "zugeordnet", sender: "Jan Berger, Hausmeister", fileUrl: null });
    expect(gateway.answers).toEqual([expect.stringContaining("Erfasst: 45.210 kWh, Zähler DE000145782933, Objekt: Wohnpark Elbufer")]);
    const { readings, audit } = await app.services.portal.snapshot(await app.as("admin"));
    expect(readings).toHaveLength(1);
    expect(audit[0].actor).toContain("Jan Berger (WhatsApp)");
  });

  it("asks when the meter belongs to another site than the sender's", async () => {
    gateway.file = await drawSampleMeterPhoto("DE000992481022", 500); // City Fitness Leipzig
    await app.services.whatsapp.receive(message());
    expect((await inbox())[0]).toMatchObject({ status: "rueckfrage", contractId: null });
  });

  it("does not load files of strangers or for unknown numbers", async () => {
    await app.services.whatsapp.receive(message({ from: "4917099999999" }));
    await app.services.whatsapp.receive(message({ phoneId: "999" }));
    expect(gateway.downloads).toBe(0);
    expect(await inbox()).toMatchObject([{ status: "unbekannt", text: "" }]);
  });

  it("explains itself when only text arrives", async () => {
    await app.services.whatsapp.receive(message({ media: null }));
    expect(gateway.answers[0]).toContain("Foto des Zählers");
  });
});

describe("answering a question", () => {
  beforeEach(freshApp, 60_000);

  it("books a value below the last one only after a person confirmed it", async () => {
    gateway.file = await drawSampleMeterPhoto("DE000145782933", 45210);
    const admin = await app.as("admin");
    const { contracts } = await app.services.portal.snapshot(admin);
    const contract = contracts.find((c) => c.meter === "DE000145782933")!;
    await app.services.readings.recordPhoto(admin, gateway.file, { readOn: "2026-01-10" });
    gateway.file = await drawSampleMeterPhoto("DE000145782933", 4521);
    await app.services.whatsapp.receive(message());
    const [waiting] = await inbox();
    expect(waiting).toMatchObject({ status: "rueckfrage", contractId: contract.id, question: expect.stringContaining("kleiner") });
    expect((await app.services.portal.snapshot(admin)).readings).toHaveLength(1);

    await app.services.whatsapp.resolve(admin, waiting.id, { contractId: contract.id, value: 45321 });
    const after = await app.services.portal.snapshot(admin);
    expect(after.readings.map((r) => r.value)).toEqual([45210, 45321]);
    expect(after.whatsapp.messages[0]).toMatchObject({ status: "zugeordnet", fileUrl: null });
    expect(await app.db.select().from(storedFiles).where(eq(storedFiles.kind, "inbox"))).toHaveLength(0);
    expect((await expectError(app.services.whatsapp.resolve(admin, waiting.id, { contractId: contract.id }))).status).toBe(409);
  });

  it("throws the file away when the message is dismissed", async () => {
    gateway.file = await drawSampleMeterPhoto("UNBEKANNT1", 1);
    await app.services.whatsapp.receive(message());
    await app.services.whatsapp.dismiss(await app.as("admin"), (await inbox())[0].id);
    expect((await inbox())[0].status).toBe("erledigt");
    expect(await app.db.select().from(storedFiles)).toHaveLength(0);
  });
});

describe("setting up", () => {
  it("lets only LORE assign the number and only admins manage contacts", async () => {
    await freshApp();
    const customer = await app.as("customer");
    expect((await expectError(app.services.whatsapp.saveNumber(await app.as("admin"), { number: "1", phoneId: "2" }))).status).toBe(403);
    expect((await expectError(app.services.whatsapp.saveContact(customer, { name: "X", role: "Hausmeister", phone: "49151", locationIds: null, active: true }))).status).toBe(403);
    expect((await app.services.portal.snapshot(customer)).whatsapp.contacts).toEqual([]);
  }, 60_000);

  it("understands the usual spellings of a phone number", () => {
    for (const phone of ["0151 234-56789", "+49 151 23456789", "0049 151 23456789", "+49 (0)151 23456789"]) expect(normalizePhone(phone)).toBe("4915123456789");
  });
});

describe("webhook", () => {
  const body = JSON.stringify({
    entry: [{ changes: [{ value: { metadata: { phone_number_id: PHONE_ID }, messages: [{ id: "wamid.1", from: CARETAKER, type: "image", image: { id: "77", caption: "Keller" } }] } }] }],
  });

  it("accepts only calls signed with the app secret", () => {
    const signature = `sha256=${createHmac("sha256", "geheim").update(body).digest("hex")}`;
    expect(isSignedByMeta(body, signature, "geheim")).toBe(true);
    expect(isSignedByMeta(`${body} `, signature, "geheim")).toBe(false);
    expect(isSignedByMeta(body, signature, "anderes")).toBe(false);
    expect(isSignedByMeta(body, null, "geheim")).toBe(false);
  });

  it("reads messages and ignores everything else", () => {
    expect(parseWebhook(body)).toEqual([{ phoneId: PHONE_ID, messageId: "wamid.1", from: CARETAKER, text: "Keller", media: { id: "77", fileName: "Foto aus WhatsApp.jpg" } }]);
    expect(parseWebhook("kein json")).toEqual([]);
    expect(parseWebhook(JSON.stringify({ entry: [{ changes: [{ value: { statuses: [{}] } }] }] }))).toEqual([]);
  });
});
