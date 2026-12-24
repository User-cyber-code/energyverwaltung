/** E-mail over a normal mailbox: a small TLS server plays the provider and records the dialogue. */
import { createServer, type Server } from "node:tls";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createDocumentAnalyzer } from "@/server/ai/createDocumentAnalyzer";
import { createMailer, ReportingMailer } from "@/server/mail/Mailer";
import { buildMessage, SmtpMailer } from "@/server/mail/SmtpMailer";
import { expectError, TEST_CONFIG } from "./helpers";
import { TLS_CERT, TLS_KEY } from "./fixtures/tls";

const MAIL = { to: "eva@example.com", subject: "Ihr Zugang – Müller GmbH, Straße 5", text: "Hallo Eva,\nhttps://portal.example.test/invite/abc\n.\nGrüße" };
const FROM = "LORE Energy <absender@example.com>";
const decode = (value: string) => Buffer.from(value, "base64").toString("utf8");

let server: Server | undefined;
afterEach(() => server?.close());

/** Starts the fake provider; it accepts exactly one password. */
async function provider(password: string): Promise<{ port: number; lines: string[] }> {
  const lines: string[] = [];
  server = createServer({ key: TLS_KEY, cert: TLS_CERT }, (socket) => {
    let inData = false;
    let rest = "";
    socket.on("error", () => undefined);
    socket.write("220 ready\r\n");
    socket.on("data", (chunk) => {
      const parts = (rest + chunk.toString()).split("\r\n");
      rest = parts.pop()!;
      for (const line of parts) {
        lines.push(line);
        if (inData) {
          if (line === ".") { inData = false; socket.write("250 queued\r\n"); }
        } else if (line.startsWith("EHLO")) socket.write("250-hello\r\n250-SIZE 100\r\n250 AUTH PLAIN\r\n");
        else if (line.startsWith("AUTH")) socket.write(decode(line.slice(11)) === `\0absender@example.com\0${password}` ? "235 ok\r\n" : "535 5.7.8 rejected\r\n");
        else if (line === "DATA") { inData = true; socket.write("354 go\r\n"); }
        else if (line !== "QUIT") socket.write("250 ok\r\n");
      }
    });
  });
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  return { port: (server.address() as AddressInfo).port, lines };
}

const mailerFor = (port: number, password: string) =>
  new SmtpMailer({ host: "127.0.0.1", port, user: "absender@example.com", password }, FROM, { rejectUnauthorized: false, servername: "localhost" });

describe("SmtpMailer", () => {
  it("signs in and delivers the complete text with umlauts", async () => {
    const { port, lines } = await provider("geheim");
    await mailerFor(port, "geheim").send(MAIL);
    expect(lines).toContain("MAIL FROM:<absender@example.com>");
    expect(lines).toContain("RCPT TO:<eva@example.com>");
    const body = lines.slice(lines.indexOf("", lines.indexOf("DATA")) + 1, lines.lastIndexOf("."));
    expect(decode(body.join(""))).toBe(MAIL.text);
  });

  it("reports a wrong password clearly and never puts it into the error", async () => {
    const { port } = await provider("geheim");
    const technical = await expectError(mailerFor(port, "falsches-passwort").send(MAIL));
    expect(technical.message).toContain("535");
    expect(technical.message).not.toContain("falsches-passwort");
    const shown = await expectError(new ReportingMailer(mailerFor(port, "falsch")).send(MAIL));
    expect(shown.message).toContain("E-Mail konnte nicht gesendet werden");
  });

  it("does not let a value add its own header or recipient", async () => {
    const message = buildMessage(FROM, { ...MAIL, subject: "Hallo\r\nBcc: x@example.com" });
    expect(message.split("\r\n").some((line) => line.startsWith("Bcc"))).toBe(false);
    await expectError(mailerFor(1, "x").send({ ...MAIL, to: "a@example.com>\r\nRCPT TO:<b@example.com" }));
  });

  it("is chosen when a mailbox is configured", () => {
    expect(createMailer(TEST_CONFIG).delivers).toBe(false);
    expect(createMailer({ ...TEST_CONFIG, smtp: { host: "smtp.example.com", port: 465, user: "a", password: "b" } }).delivers).toBe(true);
  });
});

describe("AI without a key", () => {
  it("returns sample values only in the demo; real operation refuses", async () => {
    const photo = { name: "zaehler.jpg", mediaType: "image/jpeg", bytes: new Uint8Array([1]) };
    await expect(createDocumentAnalyzer(TEST_CONFIG).analyzeMeterPhoto(photo)).resolves.toBeTruthy();
    const error = await expectError(createDocumentAnalyzer({ ...TEST_CONFIG, demoMode: false }).analyzeMeterPhoto(photo));
    expect(error.message).toContain("noch nicht eingerichtet");
  });
});
