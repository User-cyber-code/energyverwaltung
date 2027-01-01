/**
 * Outgoing e-mail. The portal depends only on the `Mailer` interface.
 *   SMTP_HOST/USER/PASSWORD set → a normal mailbox (Gmail, IONOS, …)
 *   RESEND_API_KEY set          → Resend.com (needs an own domain)
 *   neither                     → written to the server log, nothing is sent
 */
import type { AppConfig } from "@/server/config/env";
import { ConflictError } from "@/server/core/errors";
import { SmtpMailer } from "./SmtpMailer";

export type OutgoingMail = {
  to: string;
  subject: string;
  text: string;
  /** Files sent along, e.g. a bill as PDF. */
  attachments?: { fileName: string; mediaType: string; bytes: Uint8Array }[];
  /** Where the recipient's answer goes; without it, to the sender's mailbox. */
  replyTo?: string;
};

export interface Mailer {
  /** False while e-mails are only logged; the UI then shows the link instead. */
  readonly delivers: boolean;
  /** Sends one e-mail or throws. */
  send(mail: OutgoingMail): Promise<void>;
}

/** Development mailer: writes the e-mail to the server log instead of sending it. */
export class LogMailer implements Mailer {
  readonly delivers = false;

  /** Writes the mail (including links) to the server log instead of sending it. */
  async send(mail: OutgoingMail): Promise<void> {
    const files = (mail.attachments ?? []).map((file) => `\n[attachment] ${file.fileName}`).join("");
    console.info(`[mail] to=${mail.to} subject="${mail.subject}"\n${mail.text}${files}`);
  }
}

/** Production mailer using the Resend HTTP API (https://resend.com/docs/api-reference). */
export class ResendMailer implements Mailer {
  readonly delivers = true;

  constructor(
    private readonly apiKey: string,
    private readonly from: string,
  ) {}

  /** Posts the mail to Resend; throws when the provider rejects it. */
  async send(mail: OutgoingMail): Promise<void> {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: this.from,
        to: [mail.to],
        subject: mail.subject,
        text: mail.text,
        ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
        attachments: mail.attachments?.map((file) => ({ filename: file.fileName, content: Buffer.from(file.bytes).toString("base64") })),
      }),
    });
    if (!response.ok) throw new Error(`Resend answered ${response.status}`);
  }
}

/** Turns technical delivery failures into a message for the user; details go to the log. */
export class ReportingMailer implements Mailer {
  readonly delivers: boolean;

  /** `inner` does the actual sending. */
  constructor(private readonly inner: Mailer) {
    this.delivers = inner.delivers;
  }

  /** Sends the mail; a failure becomes a message the user understands. */
  async send(mail: OutgoingMail): Promise<void> {
    try {
      await this.inner.send(mail);
    } catch (error) {
      console.error("[mail] delivery failed", error);
      throw new ConflictError("Die E-Mail konnte nicht gesendet werden. Es wurde nichts gespeichert. Bitte E-Mail-Adresse und E-Mail-Einstellungen prüfen.");
    }
  }
}

/** Returns the mailer for the current configuration. */
export function createMailer(config: AppConfig): Mailer {
  if (config.smtp) return new ReportingMailer(new SmtpMailer(config.smtp, config.mailFrom));
  if (config.resendApiKey) return new ReportingMailer(new ResendMailer(config.resendApiKey, config.mailFrom));
  return new LogMailer();
}
