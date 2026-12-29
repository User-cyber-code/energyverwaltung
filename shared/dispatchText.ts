/** Texts of the one-click mails: the portal shows them before sending, the server sends exactly these. */
import type { ContractDTO, InvoiceDTO, MeterReadingDTO } from "./domain";
import { formatReading } from "./numbers";

export type MailText = { subject: string; text: string };

type MeterData = Pick<ContractDTO, "meter" | "malo" | "address" | "site" | "type">;

/** Greeting and signature around the message. */
function letter(company: string, lines: string[]): string {
  return ["Guten Tag,", "", ...lines, "", "Freundliche Grüße", company].join("\n");
}

/** Reading for the grid operator. */
export function readingMail(company: string, contract: MeterData, reading: Pick<MeterReadingDTO, "readOn" | "value" | "unit">): MailText {
  return {
    subject: `Zählerstand ${contract.meter} zum ${reading.readOn}`,
    text: letter(company, [
      "hiermit übermitteln wir Ihnen den aktuellen Zählerstand:",
      "",
      `Zählernummer: ${contract.meter}`,
      ...(contract.malo ? [`Marktlokation: ${contract.malo}`] : []),
      `Energieart: ${contract.type}`,
      `Verbrauchsstelle: ${contract.address || contract.site}`,
      `Zählerstand: ${formatReading(reading.value, 3)} ${reading.unit}`,
      `Ablesedatum: ${reading.readOn}`,
      "",
      "Bitte bestätigen Sie uns kurz den Eingang.",
    ]),
  };
}

/** Who gets the bills of a site: the company billed for it, else the address in the company profile. */
export function billRecipient(entities: { sites: string[]; email: string }[], companyBillEmail: string, site: string): string {
  return entities.find((entity) => entity.sites.includes(site) && entity.email.includes("@"))?.email ?? companyBillEmail;
}

/** Bill for the bookkeeping. */
export function billMail(company: string, invoice: Pick<InvoiceDTO, "file" | "site" | "date" | "amount">): MailText {
  return {
    subject: `${invoice.file}: ${invoice.site}`,
    text: letter(company, [
      "im Anhang erhalten Sie die folgende Rechnung als PDF:",
      "",
      `Dokument: ${invoice.file}`,
      `Objekt: ${invoice.site}`,
      `Datum: ${invoice.date}`,
      `Betrag: ${invoice.amount}`,
    ]),
  };
}

/** The same mail once more, because nobody has answered. */
export function reminderMail(mail: MailText, sentOn: string): MailText {
  return {
    subject: `Erinnerung: ${mail.subject}`,
    text: `Guten Tag,\n\nauf unsere Nachricht vom ${sentOn} haben wir noch keine Antwort erhalten. Bitte bestätigen Sie uns den Eingang. Hier noch einmal unsere Nachricht:\n\n${mail.text}`,
  };
}
