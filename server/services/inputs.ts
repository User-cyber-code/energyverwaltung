/**
 * Validation schemas for every request body. Route handlers parse with these
 * before calling a service, so services receive clean, typed input.
 */
import type { LetterField } from "@/shared/letterChanges";
import { ALL_YEARS } from "@/shared/invoiceYears";
import { isoFromGerman } from "@/server/portfolio/MeterReadings";
import { DEFAULT_PLAN_ID, PLAN_IDS } from "@/shared/plans";
import { z } from "zod";
import {
  ACCESS_MODES,
  CUSTOMER_ROLES,
  ENERGY_TYPES,
  INVOICE_SCENARIOS,
  LETTER_TYPES,
  READING_KINDS,
} from "@/shared/domain";

const text = z.string().trim().max(500).default("");
/** Required, trimmed text field with a German error message. */
const requiredText = (message: string) => z.string().trim().min(1, message).max(500);

export const contractInput = z.object({
  number: requiredText("Bitte eine Vertragsnummer eintragen."),
  site: requiredText("Bitte einen Standort eintragen."),
  address: text,
  type: z.string().trim().default("Strom"),
  provider: text,
  meter: requiredText("Bitte eine Zählernummer eintragen."),
  malo: text,
  price: text,
  base: text,
  consumption: text,
  cost: text,
  start: text,
  end: text,
  cancellation: text,
  status: z.string().trim().default("Aktiv"),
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
  price: text,
  base: text,
  consumption: text,
  cost: text,
  start: text,
  end: text,
  cancellation: text,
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
});
export type CompanyProfileInput = z.infer<typeof companyProfileInput>;

const EMPLOYEE_MESSAGE =
  "Bitte Vorname, Nachname, eine gültige E-Mail-Adresse und ein Passwort mit mindestens 8 Zeichen eintragen.";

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
  }),
});
export type EmployeeInput = z.infer<typeof employeeInput>;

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
  password: z.string().min(12, "Das Passwort muss mindestens 12 Zeichen haben.").max(200),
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
