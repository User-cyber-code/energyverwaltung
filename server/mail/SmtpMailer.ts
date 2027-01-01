/**
 * Sends e-mails through a normal mailbox (Gmail, IONOS, Strato …) over SMTP
 * with TLS from the first byte (port 465). Small on purpose: one recipient,
 * plain text and attached files – exactly what the portal sends.
 */
import { randomUUID } from "node:crypto";
import { connect, type ConnectionOptions } from "node:tls";
import type { Mailer, OutgoingMail } from "./Mailer";

const TIMEOUT_MS = 20_000;
const CRLF = "\r\n";

export type SmtpSettings = { host: string; port: number; user: string; password: string };

/** Base64 of a text, as SMTP wants user name, password and contents. */
const base64 = (value: string) => Buffer.from(value, "utf8").toString("base64");
/** Header values must not contain line breaks (header injection). */
const oneLine = (value: string) => value.replace(/[\r\n]+/g, " ").trim();
/** Encodes a header text such as "Müller" (RFC 2047), in pieces of at most 75 characters. */
const encodeHeader = (value: string) =>
  (oneLine(value).match(/.{1,14}/gu) ?? [""]).map((part) => `=?UTF-8?B?${base64(part)}?=`).join(`${CRLF} `);

/** "LORE Energy <a@b.de>" → its name and address. */
function parseAddress(value: string): { name: string; address: string } {
  const match = oneLine(value).match(/^(.*)<([^<>]+)>$/);
  return match ? { name: match[1].trim(), address: match[2].trim() } : { name: "", address: oneLine(value) };
}

/** Base64 content of a part in lines of 76 characters. */
const base64Lines = (bytes: Buffer) => bytes.toString("base64").match(/.{1,76}/g) ?? [];

/** The text of the mail as one MIME part. */
const textPart = (text: string) => ["Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64", "", ...base64Lines(Buffer.from(text, "utf8"))];

/** The complete message: headers, then the text alone or, with files, one part for each. */
export function buildMessage(from: string, mail: OutgoingMail): string {
  const sender = parseAddress(from);
  return [
    `From: ${sender.name ? `${encodeHeader(sender.name)} ` : ""}<${sender.address}>`,
    `To: <${oneLine(mail.to)}>`,
    `Subject: ${encodeHeader(mail.subject)}`,
    `Date: ${new Date().toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${randomUUID()}@${sender.address.split("@")[1]}>`,
    ...(mail.replyTo ? [`Reply-To: <${oneLine(mail.replyTo)}>`] : []),
    "MIME-Version: 1.0",
    ...(mail.attachments?.length ? multipart(mail.text, mail.attachments) : textPart(mail.text)),
  ].join(CRLF);
}

/** Text and files, separated by a random boundary. */
function multipart(text: string, attachments: NonNullable<OutgoingMail["attachments"]>): string[] {
  const boundary = randomUUID();
  const files = attachments.flatMap((file) => [
    `--${boundary}`,
    `Content-Type: ${oneLine(file.mediaType)}`,
    "Content-Transfer-Encoding: base64",
    `Content-Disposition: attachment; filename*=UTF-8''${encodeURIComponent(oneLine(file.fileName))}`,
    "",
    ...base64Lines(Buffer.from(file.bytes)),
  ]);
  return [`Content-Type: multipart/mixed; boundary="${boundary}"`, "", `--${boundary}`, ...textPart(text), ...files, `--${boundary}--`];
}

export class SmtpMailer implements Mailer {
  readonly delivers = true;

  constructor(
    private readonly settings: SmtpSettings,
    private readonly from: string,
    /** Extra TLS options, used by the test's own server. */
    private readonly tls: ConnectionOptions = {},
  ) {}

  /** Runs the SMTP dialogue; throws when the server refuses any step. */
  async send(mail: OutgoingMail): Promise<void> {
    const { host, port, user, password } = this.settings;
    const recipient = oneLine(mail.to);
    if (/[<>\s]/.test(recipient)) throw new Error("SMTP: invalid recipient address");

    const socket = connect({ host, port, servername: host, ...this.tls });
    socket.setTimeout(TIMEOUT_MS, () => socket.destroy(new Error("SMTP: timeout")));
    socket.on("error", () => undefined); // reported through readReplies; a late reset after QUIT is harmless
    const replies = readReplies(socket);
    /** Sends a line and checks the reply code; `label` keeps secrets out of the error. */
    const step = async (line: string | null, expected: number, label: string) => {
      if (line !== null) socket.write(line + CRLF);
      const reply = await replies.next();
      const text = reply.done ? "connection closed" : reply.value;
      if (!text.startsWith(String(expected))) throw new Error(`SMTP ${label}: ${text}`);
    };
    try {
      await step(null, 220, "greeting");
      await step("EHLO localhost", 250, "EHLO");
      await step(`AUTH PLAIN ${base64(`\0${user}\0${password}`)}`, 235, "login");
      await step(`MAIL FROM:<${parseAddress(this.from).address}>`, 250, "sender");
      await step(`RCPT TO:<${recipient}>`, 250, "recipient");
      await step("DATA", 354, "data");
      await step(`${buildMessage(this.from, mail)}${CRLF}.`, 250, "message");
      socket.write(`QUIT${CRLF}`);
    } finally {
      socket.end();
    }
  }
}

/** Yields complete server replies; a line "250-…" announces that more lines follow. */
async function* readReplies(stream: AsyncIterable<Buffer>): AsyncGenerator<string, void> {
  let buffer = "";
  for await (const chunk of stream) {
    buffer += chunk.toString("utf8");
    for (let end = buffer.match(/^\d{3}(?: .*)?\r?\n/m); end; end = buffer.match(/^\d{3}(?: .*)?\r?\n/m)) {
      const length = end.index! + end[0].length;
      yield buffer.slice(0, length).trim();
      buffer = buffer.slice(length);
    }
  }
}
