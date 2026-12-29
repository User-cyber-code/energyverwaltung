/**
 * Field catalogues for the generic record editor and for change requests.
 *
 * The UI renders forms from these lists and the backend whitelists incoming
 * fields with the same lists, so a customer can never write a field the form
 * did not offer them.
 */
import type { ContractDTO, InvoiceDTO, LocationFieldsDTO } from "./domain";

export type RecordKind = "contract" | "location" | "invoice";

type FieldList<T> = readonly (readonly [keyof T & string, string])[];

export const CONTRACT_FIELDS: FieldList<ContractDTO> = [
  ["number", "Vertragsnummer"],
  ["site", "Standort"],
  ["address", "Lieferadresse"],
  ["type", "Energieart"],
  ["provider", "Anbieter"],
  ["meter", "Zählernummer"],
  ["malo", "MaLo-ID"],
  ["price", "Arbeitspreis"],
  ["base", "Grundpreis"],
  ["consumption", "Jahresverbrauch"],
  ["cost", "Monatlicher Abschlag"],
  ["start", "Vertragsbeginn"],
  ["end", "Vertragsende"],
  ["cancellation", "Kündigungsfrist"],
  ["cancellationState", "Kündigungsstatus"],
  ["gridOperator", "Netzbetreiber"],
  ["gridEmail", "E-Mail Netzbetreiber"],
  ["status", "Status"],
];

/** Location form. Meters, cost and deadline are calculated from the contracts and not editable. */
export const LOCATION_FIELDS: FieldList<LocationFieldsDTO> = [
  ["name", "Objekt / Standort"],
  ["address", "Adresse"],
  ["usage", "Nutzung"],
  ["areaM2", "Fläche in m²"],
  ["costCenter", "Kostenstelle"],
  ["notes", "Interne Notiz"],
  ["contact", "Ansprechpartner"],
  ["phone", "Telefon"],
  ["email", "E-Mail"],
];

export const INVOICE_FIELDS: FieldList<InvoiceDTO> = [
  ["file", "Dokumentname"],
  ["site", "Standort"],
  ["date", "Dokumentdatum"],
  ["amount", "Betrag"],
  ["state", "Prüfstatus"],
];

/** Location fields a customer may change directly (contact & internal data only). */
export const CUSTOMER_LOCATION_KEYS = ["name", "usage", "areaM2", "costCenter", "notes", "contact", "phone", "email"] as const;

/** Invoice fields a customer may set when uploading a new document. */
export const CUSTOMER_INVOICE_KEYS = ["file", "site", "date"] as const;

/** Contract fields a request can change once LORE approves it. */
export type ChangeableContractField = Exclude<keyof ContractDTO, "id" | "number" | "address" | "type">;

/** Fields offered in "Änderung bei LORE anfragen". */
export const REQUESTABLE_FIELDS = ["provider", "price", "base", "cost", "consumption", "start", "end", "cancellation", "cancellationState", "meter", "malo"] as const satisfies readonly ChangeableContractField[];
export type RequestableField = (typeof REQUESTABLE_FIELDS)[number];

/** Label of a contract field ("price" → "Arbeitspreis"). */
export function contractFieldLabel(key: keyof ContractDTO): string {
  return CONTRACT_FIELDS.find(([field]) => field === key)?.[1] ?? key;
}

/** Human readable singular name of a record kind ("Vertrag", "Standort", "Dokument"). */
export function recordKindTitle(kind: RecordKind): string {
  return kind === "contract" ? "Vertrag" : kind === "location" ? "Standort" : "Dokument";
}
