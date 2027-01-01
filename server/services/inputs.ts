/**
 * Validation schemas for every request body. Route handlers parse with these
 * before calling a service, so services receive clean, typed input.
 */
import type { LetterField } from "@/shared/letterChanges";
import { ALL_YEARS } from "@/shared/invoiceYears";
import { isoFromGerman } from "@/server/portfolio/MeterReadings";
import { DEFAULT_PLAN_ID, PLAN_IDS } from "@/shared/plans";
import { parseGermanNumber } from "@/shared/numbers";
import { normalizePhone } from "@/shared/phone";
import { REQUESTABLE_FIELDS } from "@/shared/recordFields";
import { z } from "zod";
import {
  MIN_PASSWORD_LENGTH,
  ACCESS_MODES,
  CANCELLATION_STATES,
  CUSTOMER_ROLES,
  EMPLOYEE_ROLES,
  ENERGY_TYPES,
  INVOICE_SCENARIOS,
  LETTER_TYPES,
  READING_KINDS,
  REQUEST_URGENCIES,
  WHATSAPP_ROLES,
} from "@/shared/domain";

const text = z.string().trim().max(500).default("");
/** Required, trimmed text field with a German error message. */
const requiredText = (message: string) => z.string().trim().min(1, message).max(500);
const EMAIL_MESSAGE = "Bitte eine gültige E-Mail-Adresse eintragen.";
/** E-mail address, or empty while it is not known yet. */
const optionalEmail = z.union([z.literal(""), z.string().trim().toLowerCase().email(EMAIL_MESSAGE)]).default("");
/** Sites a person is limited to; null = all sites. */
const locationIds = z.array(z.number().int().positive()).max(5000).nullable().default(null);

/** Prices, consumption and dates: the same for a contract and a new meter. */
const contractTerms = { price: text, base: text, consumption: text, cost: text, start: text, end: text, cancellation: text };

export const contractInput = z.object({
  number: requiredText("Bitte eine Vertragsnummer eintragen."),
  site: requiredText("Bitte einen Standort eintragen."),
  address: text,
  type: z.string().trim().default("Strom"),
  provider: text,
  meter: requiredText("Bitte eine Zählernummer eintragen."),
  malo: text,
  ...contractTerms,
  status: z.string().trim().default("Aktiv"),
  cancellationState: z.enum(CANCELLATION_STATES).default("Nicht gekündigt"),
  gridOperator: text,
  gridEmail: optionalEmail,
});
export type ContractInput = z.infer<typeof contractInput>;

export const locationInput = z.object({
  name: requiredText("Bitte einen Objektnamen eintragen."),
  address: text,
  costCenter: text,
  notes: text,
  contact: text,
  phone: text,
  email: text,
  /** Entered as text ("1.250,5"); empty = unknown. */
  areaM2: z
    .union([z.number(), z.string()])
    .nullish()
    .transform((value) => (typeof value === "string" ? parseGermanNumber(value) : value ?? null))
    .refine((value) => value === null || (value > 0 && value < 10_000_000), "Bitte die Fläche in m² als Zahl eintragen."),
  usage: text,
});
export type LocationInput = z.infer<typeof locationInput>;

export const invoiceInput = z.object({
  file: requiredText("Bitte einen Dokumentnamen eintragen."),
  site: text,
  date: text,
  amount: text,
  state: z.string().trim().default("Neu"),
});
export type InvoiceInput = z.infer<typeof invoiceInput>;

export const supplyPointInput = z.object({
  /** An address the company already has, or a new one. */
  address: requiredText("Bitte die Lieferadresse eintragen."),
  /** Name of the building for a new address; empty = the address itself. */
  site: text,
  type: z.enum(ENERGY_TYPES),
  meter: requiredText("Bitte die Zählernummer eintragen."),
  provider: requiredText("Bitte den Anbieter eintragen."),
  malo: text,
  contractNumber: text,
  ...contractTerms,
  note: z.string().trim().max(2000).default(""),
});
export type SupplyPointInput = z.infer<typeof supplyPointInput>;

export const requestQuestionInput = z.object({
  question: z.string().trim().min(1, "Bitte die Rückfrage eintragen.").max(2000),
});

/** ~1 MB image encoded as data URL is ≈ 1.4 M characters. */
const MAX_LOGO_DATA_URL = 1_450_000;

export const companyProfileInput = z.object({
  name: requiredText("Bitte einen Unternehmensnamen eintragen."),
  logo: z
    .string()
    .max(MAX_LOGO_DATA_URL, "Das Logo darf maximal 1 MB groß sein.")
    .refine((v) => v === "" || /^data:image\/(png|jpeg|webp);base64,/.test(v), "Bitte ein PNG-, JPG- oder WebP-Logo auswählen."),
  billEmail: optionalEmail,
});
export type CompanyProfileInput = z.infer<typeof companyProfileInput>;

const EMPLOYEE_MESSAGE =
  `Bitte Vorname, Nachname, eine gültige E-Mail-Adresse und ein Passwort mit mindestens ${MIN_PASSWORD_LENGTH} Zeichen eintragen.`;

export const employeeInput = z.object({
  /** Set when editing an existing employee; missing for a new one. */
  id: z.number().int().positive().optional(),
  firstName: z.string().trim().min(1, EMPLOYEE_MESSAGE),
  lastName: z.string().trim().min(1, EMPLOYEE_MESSAGE),
  email: z.string().trim().toLowerCase().email(EMPLOYEE_MESSAGE),
  /** Empty when editing = keep the current password. */
  password: z.string().max(200).default(""),
  active: z.boolean(),
  rights: z.object({
    dashboard: z.boolean(),
    contractsView: z.boolean(),
    contractsEdit: z.boolean(),
    invoicesView: z.boolean(),
    invoicesUpload: z.boolean(),
    aiUse: z.boolean(),
    settingsView: z.boolean(),
    role: z.enum(EMPLOYEE_ROLES),
    locationIds,
    meterPhotos: z.boolean(),
    requests: z.boolean(),
  }),
});
export type EmployeeInput = z.infer<typeof employeeInput>;

/** A further admin account of the company. */
export const adminAccountInput = employeeInput.omit({ rights: true, password: true });
export type AdminAccountInput = z.infer<typeof adminAccountInput>;

// ── WhatsApp ────────────────────────────────────────────────────────────────

/** LORE assigns the customer's own number. */
export const whatsAppNumberInput = z.object({
  number: z.string().trim().max(40),
  /** "Phone number ID" from Meta; digits only. */
  phoneId: z.string().trim().regex(/^\d*$/, "Die Phone Number ID von Meta besteht nur aus Ziffern."),
});
export type WhatsAppNumberInput = z.infer<typeof whatsAppNumberInput>;

/** Somebody who may send photos by WhatsApp. */
export const whatsAppContactInput = z.object({
  id: z.number().int().positive().optional(),
  name: requiredText("Bitte den Namen eintragen."),
  role: z.enum(WHATSAPP_ROLES),
  /** "0151 23456789" and "+49 151 23456789" both become "4915123456789". */
  phone: z.string().transform(normalizePhone).refine((phone) => /^\d{8,15}$/.test(phone), "Bitte eine gültige Handynummer eintragen."),
  locationIds,
  active: z.boolean().default(true),
});
export type WhatsAppContactInput = z.infer<typeof whatsAppContactInput>;

/** Answer to a question of the inbox: which meter, and for a meter photo the checked value. */
export const whatsAppAnswerInput = z.object({
  contractId: z.number().int().positive({ error: "Bitte einen Zählpunkt wählen." }),
  value: z.number().min(0).optional(),
});
export type WhatsAppAnswerInput = z.infer<typeof whatsAppAnswerInput>;

/** Demo: which sample photo arrives from whom. */
export const whatsAppSampleInput = z.object({ contactId: z.number().int().positive(), isClear: z.boolean() });

// ── One-click mails, change requests, powers of attorney ────────────────────

/** Grid operator of a meter. */
export const gridOperatorInput = z.object({
  gridOperator: requiredText("Bitte den Netzbetreiber eintragen."),
  gridEmail: z.string().trim().toLowerCase().email(EMAIL_MESSAGE),
});
export type GridOperatorInput = z.infer<typeof gridOperatorInput>;

/** What the user does with a mail that was sent. */
export const dispatchActionInput = z.object({ action: z.enum(["erinnern", "bestaetigen"]) });

/** The customer asks LORE to change one value of a contract. */
export const contractChangeInput = z.object({
  contractId: z.coerce.number().int().positive(),
  field: z.enum(REQUESTABLE_FIELDS),
  newValue: requiredText("Bitte den neuen Wert eintragen.").max(300),
  reason: z.string().trim().max(2000).default(""),
  urgency: z.enum(REQUEST_URGENCIES).default("Normal"),
});
export type ContractChangeInput = z.infer<typeof contractChangeInput>;

/** Contracts LORE should get offers for. */
export const offerRequestInput = z.object({ contractIds: z.array(z.number().int().positive()).min(1).max(500) });
export type OfferRequestInput = z.infer<typeof offerRequestInput>;

const MAX_SIGNATURE_DATA_URL = 400_000;

/** A power of attorney signed on the screen. */
export const powerOfAttorneyInput = z.object({
  locationId: z.number().int().positive({ error: "Bitte ein Objekt wählen." }),
  signerName: requiredText("Bitte den Namen der unterschreibenden Person eintragen.").max(120),
  signerRole: requiredText("Bitte die Funktion eintragen, z. B. Geschäftsführung.").max(120),
  signature: z
    .string()
    .max(MAX_SIGNATURE_DATA_URL)
    .regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/, "Bitte im Feld unterschreiben."),
});
export type PowerOfAttorneyInput = z.infer<typeof powerOfAttorneyInput>;

export const extractedInvoiceInput = z.object({
  /** Not needed when the contract is known (see entityOfBill). */
  companyName: text,
  email: text,
  /** Bills rarely name the building; empty = taken from the known meter or address. */
  site: text,
  address: text,
  /** May be empty when the address already leads to one contract. */
  meter: text,
  malo: text,
  provider: text,
  type: z.string().trim().default("Strom"),
  invoiceDate: text,
  amount: text,
  consumption: text,
  reading: text,
  readingDate: text,
  readingKind: z.enum(READING_KINDS).default("unbekannt"),
  period: text,
});

export const invoiceImportInput = z.object({
  fileName: text,
  data: extractedInvoiceInput,
  /** Contract the user chose instead of the suggested one. */
  contractId: z.number().int().positive().optional(),
});
export type InvoiceImportInput = z.infer<typeof invoiceImportInput>;

/** Empty or a German date such as "31.12.2026". */
const optionalGermanDate = text.refine((value) => value === "" || isoFromGerman(value) !== null, "Bitte das Datum als TT.MM.JJJJ eintragen.");

/** New contract values from a supplier letter; empty = unchanged. */
const letterChangesInput = z.object({
  price: text,
  base: text,
  cost: text,
  start: optionalGermanDate,
  end: optionalGermanDate,
  cancellation: text,
  meter: text,
} satisfies Record<LetterField, z.ZodType>);

export const letterImportInput = z.object({
  type: z.enum(LETTER_TYPES),
  effectiveFrom: text,
  contractId: z.number({ error: "Bitte den Vertrag wählen, zu dem das Schreiben gehört." }).int().positive(),
  changes: letterChangesInput,
});
export type LetterImportInput = z.infer<typeof letterImportInput>;

export const invoiceScenarioInput = z.enum(INVOICE_SCENARIOS).catch("existing");
export const letterTypeInput = z.enum(LETTER_TYPES).catch("Preisanpassung");

/** Access switch: demo users, or the view LORE staff chooses. */
export const accessViewInput = z.object({
  accessMode: z.enum(ACCESS_MODES),
  customerRole: z.enum(CUSTOMER_ROLES).optional(),
  /** LORE staff: the customer to look at; empty = the one that is open. */
  tenantId: z.number().int().positive().optional(),
});

/** Year of the ZIP download: "2026" or all years. */
export const invoiceYearInput = z.union([z.literal(ALL_YEARS), z.string().regex(/^\d{4}$/)], { error: "Ungültiges Jahr." });

/** "Passwort vergessen". */
export const passwordResetInput = z.object({
  email: z.string().trim().toLowerCase().max(300).email("Bitte eine gültige E-Mail-Adresse eintragen."),
});

export const credentialsInput = z.object({
  email: z.string().trim(),
  password: z.string(),
});

const INVITE_MESSAGE = "Bitte Firmenname, Vorname, Nachname und eine gültige E-Mail-Adresse eintragen.";

/** LORE invites a new customer company with its admin. */
export const inviteCustomerInput = z.object({
  company: z.string().trim().min(1, INVITE_MESSAGE).max(200),
  firstName: z.string().trim().min(1, INVITE_MESSAGE).max(100),
  lastName: z.string().trim().min(1, INVITE_MESSAGE).max(100),
  email: z.string().trim().toLowerCase().email(INVITE_MESSAGE),
  /** One of the plans in shared/plans.ts; the default plan when left out. */
  planId: z.enum(PLAN_IDS).default(DEFAULT_PLAN_ID),
});
export type InviteCustomerInput = z.infer<typeof inviteCustomerInput>;

/** First start: the first LORE account (see SetupService). */
export const firstAdminInput = z.object({
  firstName: requiredText("Bitte Vorname eintragen."),
  lastName: requiredText("Bitte Nachname eintragen."),
  email: z.string().trim().toLowerCase().email("Bitte eine gültige E-Mail-Adresse eintragen."),
  password: z.string().min(MIN_PASSWORD_LENGTH, `Das Passwort muss mindestens ${MIN_PASSWORD_LENGTH} Zeichen haben.`).max(200),
});
export type FirstAdminInput = z.infer<typeof firstAdminInput>;

/** The person behind an invitation or password link chooses a password. */
export const acceptInvitationInput = z.object({
  password: z.string().max(200),
});

/** LORE opens another customer's area. */
export const switchTenantInput = z.object({
  tenantId: z.number().int().positive(),
});

/** Day of a reading (YYYY-MM-DD). */
const readingDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ungültiges Ablesedatum.").refine((day) => !Number.isNaN(Date.parse(day)), "Ungültiges Ablesedatum.");

/** Corrects the day and/or the value of a photo reading. */
export const readingCorrectionInput = z
  .object({
    readOn: readingDay.optional(),
    value: z.number({ error: "Bitte den Zählerstand als Zahl eingeben." }).min(0, "Der Zählerstand darf nicht negativ sein.").max(999_999_999, "Der Zählerstand ist zu groß.").optional(),
  })
  .refine((input) => input.readOn !== undefined || input.value !== undefined, "Es wurde nichts geändert.");
export type ReadingCorrectionInput = z.infer<typeof readingCorrectionInput>;

/** The admin or LORE compared a billed reading with the bill. */
export const readingCheckInput = z.object({
  kind: z.enum(READING_KINDS),
  value: z.number({ error: "Bitte den Zählerstand als Zahl eingeben." }).min(0).max(999_999_999),
  /** The whole bill is correct → its state becomes "Geprüft". */
  billCorrect: z.boolean(),
});
export type ReadingCheckInput = z.infer<typeof readingCheckInput>;

/** Optional fields sent with a meter photo or bill upload (multipart form). */
export const meterUploadOptions = z.object({
  /** Meter chosen by the user (opened from its contract, or picked from the list). */
  contractId: z.coerce.number().int().positive().optional(),
  /** "true" = the user was told that the number differs and wants the chosen meter anyway. */
  confirmed: z.literal("true").optional(),
  /**
   * The user confirmed "Ja, das ist ein neuer Zähler": create it at this
   * existing supply address (with the number the AI read) before saving.
   */
  newMeterAddress: z.string().trim().min(1).max(300).optional(),
  newMeterType: z.enum(ENERGY_TYPES).optional(),
  newMeterProvider: z.string().trim().max(200).optional(),
  /** Day of the reading (YYYY-MM-DD); defaults to today. */
  readOn: readingDay.optional(),
});
export type MeterUploadOptions = z.infer<typeof meterUploadOptions>;

/** Customer asks LORE for additional (paid) meters. */
export const quotaRequestInput = z.object({
  extraMeters: z.coerce
    .number({ error: "Bitte die Anzahl der zusätzlichen Zählpunkte angeben." })
    .int("Bitte eine ganze Zahl angeben.")
    .min(1, "Mindestens 1 Zählpunkt.")
    .max(500, "Höchstens 500 Zählpunkte auf einmal."),
  message: z.string().trim().max(1000).default(""),
});
export type QuotaRequestInput = z.infer<typeof quotaRequestInput>;

/** LORE's decision on such a request. */
export const quotaDecisionInput = z.object({ approve: z.boolean() });
