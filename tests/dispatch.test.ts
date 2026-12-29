/** One-click mails, change requests to LORE and powers of attorney. */
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { drawSampleMeterPhoto } from "@/server/ai/sampleMeterPhoto";
import { dispatches } from "@/server/db/schema";
import { buildMessage } from "@/server/mail/SmtpMailer";
import { createTestApp, expectError, type TestApp } from "./helpers";

let app: TestApp;
const METER = "DE000145782933";
const contractOf = async (meter: string) => (await app.services.portal.snapshot(await app.as("admin"))).contracts.find((c) => c.meter === meter)!;

beforeAll(async () => {
  app = await createTestApp();
}, 60_000);

describe("reading to the grid operator", () => {
  it("sends the latest real reading once, reminds and confirms", async () => {
    const admin = await app.as("admin");
    const { id } = await contractOf(METER);
    expect((await expectError(app.services.dispatches.sendReading(admin, id))).message).toContain("noch keinen abgelesenen");
    await app.services.readings.recordPhoto(admin, await drawSampleMeterPhoto(METER, 45210), { readOn: "2026-12-01" });
    await app.services.dispatches.sendReading(admin, id);
    expect(app.mailer.sent.at(-1)).toMatchObject({ to: "zaehlerstand@netz-hamburg.example", replyTo: "admin@muster-immobilien.de", subject: `Zählerstand ${METER} zum 01.12.2026` });
    expect(app.mailer.sent.at(-1)!.text).toContain("Zählerstand: 45.210 kWh");
    expect((await expectError(app.services.dispatches.sendReading(admin, id))).status).toBe(409);

    await app.db.update(dispatches).set({ sentAt: new Date(Date.now() - 20 * 86_400_000) });
    const [late] = (await app.services.portal.snapshot(admin)).dispatches;
    expect(late).toMatchObject({ overdue: true, status: "gesendet" });
    await app.services.dispatches.remind(admin, late.id);
    expect(app.mailer.sent.at(-1)!.subject).toMatch(/^Erinnerung: /);
    expect((await app.services.portal.snapshot(admin)).dispatches[0].overdue).toBe(false);
    await app.services.dispatches.confirm(admin, late.id);
    expect((await expectError(app.services.dispatches.remind(admin, late.id))).status).toBe(409);
  });

  it("asks for the grid operator when none is known", async () => {
    const { id } = await contractOf("DE000533902718");
    expect((await expectError(app.services.dispatches.sendReading(await app.as("admin"), id))).message).toContain("Netzbetreiber");
  });
});

describe("bill to the bookkeeping", () => {
  it("attaches the PDF and uses the company that is billed for the site", async () => {
    const admin = await app.as("admin");
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const contract = await contractOf(METER);
    await app.services.readings.importBill(admin, [{ name: "Rechnung.pdf", mediaType: "application/pdf", bytes: await pdf.save() }], { contractId: contract.id, confirmed: "true" });
    const { invoices } = await app.services.portal.snapshot(admin);
    await app.services.dispatches.sendBill(admin, invoices.at(-1)!.id);
    const mail = app.mailer.sent.at(-1)!;
    expect(mail.to).toBe("abrechnung@muster-immobilien.de");
    expect(mail.attachments).toMatchObject([{ mediaType: "application/pdf" }]);
    expect((await expectError(app.services.dispatches.sendBill(admin, invoices[0].id))).status).toBe(404); // sample bill without a file
  });

  it("builds a mail with an attachment and no header injection", () => {
    const mail = buildMessage("LORE <a@example.com>", {
      to: "b@example.com",
      subject: "Rechnung",
      text: "Hallo",
      replyTo: "c@example.com\r\nBcc: x@example.com",
      attachments: [{ fileName: "Müller.pdf", mediaType: "application/pdf", bytes: new Uint8Array([1, 2, 3]) }],
    });
    expect(mail).toContain("multipart/mixed");
    expect(mail).toContain("filename*=UTF-8''M%C3%BCller.pdf");
    expect(mail).toContain("AQID");
    expect(mail).not.toMatch(/^Bcc:/m);
  });
});

describe("requests to LORE", () => {
  it("writes a requested value into the contract once LORE takes it over", async () => {
    const service = await app.as("service");
    const contract = await contractOf(METER);
    await app.services.changeRequests.requestChange(await app.as("admin"), { contractId: contract.id, field: "cancellationState", newValue: "Gekündigt", reason: "Umzug", urgency: "Normal" });
    const [request] = (await app.services.portal.snapshot(service)).changeRequests;
    for (let step = 0; step < 3; step++) await app.services.changeRequests.advance(service, request.id);
    expect((await contractOf(METER)).cancellationState).toBe("Gekündigt");
  });

  it("bundles several contracts into one request for offers", async () => {
    const admin = await app.as("admin");
    const { contracts } = await app.services.portal.snapshot(admin);
    await app.services.changeRequests.requestOffers(admin, contracts.slice(0, 3).map((c) => c.id));
    const { changeRequests } = await app.services.portal.snapshot(admin);
    expect(changeRequests[0]).toMatchObject({ field: "Angebote einholen", site: "Mehrere Objekte", contractNumber: "3 Verträge" });
    await app.services.changeRequests.withdraw(admin, changeRequests[0].id);
  });
});

describe("power of attorney", () => {
  it("is signed by the customer, stored as PDF and can be revoked", async () => {
    const admin = await app.as("admin");
    const { locations } = await app.services.portal.snapshot(admin);
    const signature = `data:image/png;base64,${(await sharp({ create: { width: 300, height: 100, channels: 4, background: "#0f1c2a" } }).png().toBuffer()).toString("base64")}`;
    const input = { locationId: locations[0].id, signerName: "Şule Müller", signerRole: "Geschäftsführung", signature };
    for (const who of [await app.as("service"), await app.as("customer", "Leser"), { ...admin, loreStaff: true }]) {
      expect((await expectError(app.services.powersOfAttorney.sign(who, input))).status).toBe(403);
    }
    await app.services.powersOfAttorney.sign(admin, input);
    expect((await expectError(app.services.powersOfAttorney.sign(admin, input))).status).toBe(409);
    const [signed] = (await app.services.portal.snapshot(admin)).powersOfAttorney;
    const file = await app.services.readings.file(admin, Number(signed.fileUrl!.split("/").at(-1)));
    expect(Buffer.from(file.bytes).subarray(0, 5).toString()).toBe("%PDF-");
    await app.services.powersOfAttorney.revoke(admin, signed.id);
    expect((await app.services.portal.snapshot(admin)).powersOfAttorney[0].revokedOn).not.toBeNull();
    await app.services.powersOfAttorney.sign(admin, input);
  });
});
