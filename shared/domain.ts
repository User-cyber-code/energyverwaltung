/**
 * Domain vocabulary shared by frontend and backend.
 *
 * Everything here is plain data (no database or React imports), so both sides
 * describe the same objects with the same names. The *DTO types travel over
 * HTTP; the database rows live in `server/db/schema.ts`.
 */

import type { ChangeableContractField } from "./recordFields";

// ── Enumerations ────────────────────────────────────────────────────────────

/** Which portal the current user works in (the three demo access modes). */
export const ACCESS_MODES = ["customer", "admin", "service"] as const;
export type AccessMode = (typeof ACCESS_MODES)[number];

/** Role of a regular customer user inside the customer portal. */
/** Shortest password anybody may choose. Accounts with an older, shorter one can still sign in. */
export const MIN_PASSWORD_LENGTH = 12;

export const CUSTOMER_ROLES = ["Administrator", "Bearbeiter", "Leser", "Buchhaltung / Prüfer"] as const;
export type CustomerRole = (typeof CUSTOMER_ROLES)[number];

export const ENERGY_TYPES = ["Strom", "Gas", "Wärmepumpe", "Allgemeinstrom"] as const;
export type EnergyType = (typeof ENERGY_TYPES)[number];

export const CONTRACT_STATUSES = ["Aktiv", "Optimierung möglich", "Kündigung prüfen", "Klärfall"] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

export const INVOICE_STATES = ["Neu", "In Prüfung", "Geprüft"] as const;
export type InvoiceState = (typeof INVOICE_STATES)[number];

/** Life cycle of a change request, in the order the service team advances it. */
export const REQUEST_STATUSES = ["Eingereicht", "In Prüfung", "Rückfrage", "Freigegeben", "Übernommen"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** True until LORE has approved the request: it can still be corrected or withdrawn. */
export function isRequestOpen(status: RequestStatus): boolean {
  return status !== "Freigegeben" && status !== "Übernommen";
}

/** The status LORE sets next. "Rückfrage" is never next: LORE sets it by asking a question. */
export function nextRequestStatus(status: RequestStatus): RequestStatus {
  return ({ Eingereicht: "In Prüfung", "In Prüfung": "Freigegeben", Rückfrage: "Freigegeben", Freigegeben: "Übernommen", Übernommen: "Übernommen" } as const)[status];
}

export const REQUEST_URGENCIES = ["Normal", "Dringend", "Kritisch"] as const;
export type RequestUrgency = (typeof REQUEST_URGENCIES)[number];

export const LETTER_TYPES = [
  "Preisanpassung",
  "Kündigungsbestätigung",
  "Vertragsbestätigung",
  "Zählerwechsel",
  "Sonstiges Versorgerschreiben",
] as const;
export type LetterType = (typeof LETTER_TYPES)[number];

/** Whether a contract has been cancelled ("Kündigungsstatus"). */
export const CANCELLATION_STATES = ["Nicht gekündigt", "Kündigung eingereicht", "Gekündigt"] as const;
export type CancellationState = (typeof CANCELLATION_STATES)[number];

/** Kinds of use of a building; the analysis compares only sites with the same use. */
export const SITE_USAGES = ["Wohnen", "Filiale", "Büro", "Gewerbe", "Gastronomie", "Lager", "Sonstiges"] as const;

/** Demo scenarios offered by the AI invoice dialog when no real AI key is configured. */
export const INVOICE_SCENARIOS = ["existing", "new"] as const;
export type InvoiceScenario = (typeof INVOICE_SCENARIOS)[number];

// ── Employee rights ─────────────────────────────────────────────────────────

/** Roles an employee account can start with; "Individuell" = rights chosen one by one. */
export const EMPLOYEE_ROLES = ["Geschäftsführung", "Buchhaltung", "Hausmeister", "Standortleitung", "Individuell"] as const;
export type EmployeeRole = (typeof EMPLOYEE_ROLES)[number];

/** Fine-grained rights a customer admin grants to an employee account. */
export type EmployeeRights = {
  dashboard: boolean;
  contractsView: boolean;
  contractsEdit: boolean;
  invoicesView: boolean;
  invoicesUpload: boolean;
  aiUse: boolean;
  settingsView: boolean;
  /** Preset the rights came from; only a label, the flags decide. */
  role: EmployeeRole;
  /** Sites the employee may see; null = all sites of the company. */
  locationIds: number[] | null;
  /** May photograph meters (portal and WhatsApp). */
  meterPhotos: boolean;
  /** May file change requests with LORE ("Bearbeiten: Beschränkt"). */
  requests: boolean;
};

/** Accounts created before the roles existed lack the newer keys: they follow from the older rights. */
export function completeRights(stored: Partial<EmployeeRights>): EmployeeRights {
  const rights = { ...DEFAULT_EMPLOYEE_RIGHTS, ...stored };
  return {
    ...rights,
    role: stored.role ?? "Individuell",
    meterPhotos: stored.meterPhotos ?? rights.invoicesUpload,
    requests: stored.requests ?? rights.contractsEdit,
  };
}

export const DEFAULT_EMPLOYEE_RIGHTS: EmployeeRights = {
  dashboard: true,
  contractsView: true,
  contractsEdit: false,
  invoicesView: true,
  invoicesUpload: true,
  aiUse: true,
  settingsView: false,
  role: "Individuell",
  locationIds: null,
  meterPhotos: true,
  requests: false,
};

/** What each role may do at first; the admin can still change every single right. */
export const ROLE_RIGHTS: Record<Exclude<EmployeeRole, "Individuell">, Omit<EmployeeRights, "role" | "locationIds">> = {
  Geschäftsführung: { dashboard: true, contractsView: true, contractsEdit: true, invoicesView: true, invoicesUpload: true, aiUse: true, settingsView: true, meterPhotos: true, requests: true },
  Buchhaltung: { dashboard: true, contractsView: true, contractsEdit: false, invoicesView: true, invoicesUpload: true, aiUse: true, settingsView: false, meterPhotos: false, requests: false },
  Hausmeister: { dashboard: false, contractsView: true, contractsEdit: false, invoicesView: false, invoicesUpload: false, aiUse: false, settingsView: false, meterPhotos: true, requests: false },
  Standortleitung: { dashboard: true, contractsView: true, contractsEdit: false, invoicesView: false, invoicesUpload: false, aiUse: false, settingsView: false, meterPhotos: true, requests: true },
};

// ── Data transfer objects (what the API returns) ────────────────────────────

/** The signed-in user as seen by the UI. Never contains secrets. */
export type SessionDTO = {
  /** Own account, e.g. to find oneself in the list of admins. */
  userId: number;
  accessMode: AccessMode;
  customerRole: CustomerRole;
  displayName: string;
  /** Present only for employee accounts; restricts what the user may do. */
  employeeRights: EmployeeRights | null;
  demoMode: boolean;
  /** May choose between customer, admin and LORE view (LORE staff and the demo). */
  canSwitchView: boolean;
};

export type CompanyProfileDTO = {
  name: string;
  logo: string;
  /** Where the one-click bill mail goes ("buchhaltung@…"). Empty = not set yet. */
  billEmail: string;
};

/** Figures of a location, calculated from its contracts (never entered by hand). */
export type LocationFigures = {
  /** Zählpunkte = all contracts of the location. */
  meters: number;
  /** Contracts running today. */
  contracts: number;
  /** Monthly instalments of the running contracts, e.g. "8.420 €". */
  cost: string;
  /** Days to the next notice date or contract end, e.g. "18 Tage" ("–" if none). */
  deadline: string;
  /** True when that deadline is 30 days away or closer. */
  risk: boolean;
};

/** The editable data of a location (what the location form saves). */
export type LocationFieldsDTO = {
  id: number;
  name: string;
  address: string;
  costCenter: string;
  notes: string;
  contact: string;
  phone: string;
  email: string;
  /** Floor area in m²; null = not entered yet. */
  areaM2: number | null;
  /** One of SITE_USAGES, or empty. */
  usage: string;
};

export type LocationDTO = LocationFieldsDTO & LocationFigures;

/** Prices, consumption and dates of a contract, as the texts people typed in. */
export type ContractTerms = {
  price: string;
  base: string;
  consumption: string;
  cost: string;
  start: string;
  end: string;
  cancellation: string;
};

export type ContractDTO = ContractTerms & {
  id: number;
  /** Business contract number shown to users, e.g. "LF-2026-1048". */
  number: string;
  site: string;
  address: string;
  type: string;
  provider: string;
  meter: string;
  malo: string;
  status: string;
  cancellationState: CancellationState;
  /** Grid operator who receives the meter readings, and its address. */
  gridOperator: string;
  gridEmail: string;
};

export type InvoiceDTO = {
  id: number;
  file: string;
  site: string;
  date: string;
  amount: string;
  state: string;
  /** The contract the bill belongs to, if known. */
  contractId: number | null;
  /** The stored document (several entries for photographed pages); empty for entries without a file. */
  files: { id: number; fileName: string; originalBytes: number; storedBytes: number }[];
};

/** Form "Neuen Zählpunkt & Vertrag hinzufügen". */
export type SupplyPointFields = ContractTerms & {
  address: string;
  /** Name of the building when the address is new. */
  site: string;
  type: string;
  meter: string;
  malo: string;
  provider: string;
  contractNumber: string;
  note: string;
};

export type ChangeRequestDTO = {
  id: number;
  /** Business request number, e.g. "AN-2026-014". */
  number: string;
  contractNumber: string;
  site: string;
  field: string;
  oldValue: string;
  newValue: string;
  reason: string;
  urgency: RequestUrgency;
  /** File name of the proof; `evidenceFileId` opens it (null = no file stored). */
  evidence: string;
  evidenceFileId: number | null;
  /** LORE's question to the customer, empty if there is none. */
  question: string;
  /** Changed contract field; null for new meters and bill corrections. */
  fieldKey: ChangeableContractField | null;
  /** Everything entered for a new meter; null otherwise. */
  supplyPoint: SupplyPointFields | null;
  assignee: string;
  status: RequestStatus;
  createdAt: string;
};

export type AuditEntryDTO = {
  id: number;
  title: string;
  detail: string;
  actor: string;
  time: string;
};

export type LegalEntityDTO = {
  id: number;
  code: string;
  name: string;
  email: string;
  address: string;
  sites: string[];
  meters: number;
};

/** What every account of a company has. */
export type AccountDTO = {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  active: boolean;
};

/** An employee account as shown to admins. The password hash never leaves the server. */
export type EmployeeDTO = AccountDTO & {
  rights: EmployeeRights;
};

/** An admin account of the company: the owner and up to MAX_EXTRA_ADMINS further ones. */
export type AdminAccountDTO = AccountDTO & {
  /** The first admin account of the company; cannot be changed or switched off here. */
  isOwner: boolean;
};

/** An invoice LORE issued to the customer (the SaaS subscription bill). */
export type PlatformInvoiceDTO = {
  id: string;
  date: string;
  period: string;
  service: string;
  amount: string;
  state: string;
};

export type PlanDTO = {
  id: string;
  name: string;
  monthlyPrice: string;
  maxMeters: number;
  /** Login accounts the customer company may have in total. */
  maxUsers: number;
};

/** One entry of "Fristen & Handlungsbedarf" on the dashboard. */
export type DeadlineDTO = {
  contractId: number;
  title: "Kündigungsfrist" | "Vertragsende";
  site: string;
  /** Energy type of the contract, e.g. "Strom". */
  type: string;
  /** The date as stored in the contract, e.g. "31.12.2026". */
  date: string;
  days: number;
  /** red ≤ 30 days, amber ≤ 90 days, blue later. */
  tone: "red" | "amber" | "blue";
};

/** One month of the consumption chart. */
export type ConsumptionPointDTO = { label: string; kwh: number };

/** Dashboard figures, calculated by the server from the contracts. */
export type DashboardDTO = {
  /** Sum of the monthly instalments of the running contracts, e.g. "13.214 €". */
  monthlyCost: string;
  runningContracts: number;
  /** Running contracts whose instalment is not known yet ("Offen", "Neu berechnen"). */
  contractsWithoutCost: number;
  lastSixMonths: ConsumptionPointDTO[];
  thisYear: ConsumptionPointDTO[];
  /** The next deadline of every contract, soonest first. */
  deadlines: DeadlineDTO[];
};

/** Everything the portal UI needs, returned by GET /api/portal and by every mutation. */
/** One paying customer, as LORE sees it in the customer overview. */
export type CustomerSummaryDTO = {
  id: number;
  name: string;
  planName: string;
  monthlyPrice: string;
  /** Zählpunkte in use and the plan limit, e.g. 9 of 50. */
  meters: number;
  maxMeters: number;
  /** Login accounts in use (incl. open invitations) and the plan limit. */
  users: number;
  maxUsers: number;
  locations: number;
  openChangeRequests: number;
  admin: { name: string; email: string; status: "Aktiv" | "Einladung offen" | "Deaktiviert" } | null;
  since: string;
};

/** The customer's contact person at LORE. */
export type ContactDTO = { name: string; role: string; phone: string; email: string };

/** A document stored with a contract. `note` tells what a supplier letter changed; empty for other documents. */
export type ContractFileDTO = { id: number; contractId: number; fileName: string; note: string };

// ── WhatsApp inbox ──────────────────────────────────────────────────────────

/** Who sends photos to the customer's WhatsApp number. */
export const WHATSAPP_ROLES = ["Hausmeister", "Standortleitung", "Buchhaltung", "Geschäftsführung", "Mitarbeiter"] as const;
export type WhatsAppRole = (typeof WHATSAPP_ROLES)[number];

/**
 * zugeordnet – booked with a meter ("Sicher zugeordnet")
 * rueckfrage – waits until somebody confirms the uncertain data
 * unbekannt  – sender is not released; nothing was read or stored
 * erledigt   – nothing to book (plain text) or closed by a person
 */
export type WhatsAppStatus = "zugeordnet" | "rueckfrage" | "unbekannt" | "erledigt";

/** What the AI read from the file; kept so that a confirmation needs no second AI call. */
export type WhatsAppRecognised = ExtractedMeterPhoto;

export type WhatsAppContactDTO = {
  id: number;
  name: string;
  role: WhatsAppRole;
  phone: string;
  /** Sites the person is responsible for; null = all. */
  locationIds: number[] | null;
  active: boolean;
};

export type WhatsAppMessageDTO = {
  id: number;
  sender: string;
  text: string;
  status: WhatsAppStatus;
  question: string;
  reply: string;
  recognised: WhatsAppRecognised | null;
  contractId: number | null;
  readingId: number | null;
  /** Download link of the photo or PDF, null if none. */
  fileUrl: string | null;
  fileName: string;
  /** "29.12.2026, 09:14" */
  receivedAt: string;
};

export type WhatsAppDTO = {
  /** The customer's own number; empty until LORE has assigned one. */
  number: string;
  /** Meta's id of the number, LORE only. */
  phoneId: string;
  /** The server has the access data for WhatsApp (or runs as demo). */
  ready: boolean;
  contacts: WhatsAppContactDTO[];
  messages: WhatsAppMessageDTO[];
};

// ── One-click mails and powers of attorney ──────────────────────────────────

/** "zaehlerstand" = reading to the grid operator, "rechnung" = bill to the bookkeeping. */
export type DispatchKind = "zaehlerstand" | "rechnung";
export type DispatchStatus = "gesendet" | "bestaetigt";

export type DispatchDTO = {
  id: number;
  kind: DispatchKind;
  contractId: number | null;
  invoiceId: number | null;
  readingId: number | null;
  recipient: string;
  subject: string;
  status: DispatchStatus;
  /** "29.12.2026" */
  sentOn: string;
  remindedOn: string | null;
  /** No confirmation for DISPATCH_REMINDER_DAYS days: a reminder is due. */
  overdue: boolean;
};

/** Days without an answer after which the portal suggests a reminder. */
export const DISPATCH_REMINDER_DAYS = 14;

export type PowerOfAttorneyDTO = {
  id: number;
  locationId: number;
  signerName: string;
  signerRole: string;
  signedOn: string;
  revokedOn: string | null;
  fileUrl: string | null;
};

// ── LORE Intelligence ───────────────────────────────────────────────────────

/** One site in the comparison of similar sites. */
export type BenchmarkSiteDTO = {
  locationId: number;
  name: string;
  /** Yearly energy cost per m², from the instalments of the running contracts. */
  euroPerM2: number;
  /** Yearly consumption per m²; null when no contract states a consumption. */
  kwhPerM2: number | null;
  /** Clearly above the similar sites. */
  isOutlier: boolean;
};

/** Sites with the same use, compared with each other. */
export type BenchmarkGroupDTO = { usage: string; sites: BenchmarkSiteDTO[] };

export type HintTopic = "Vergleich" | "Grundlast" | "Abschlag" | "Tarif" | "Zuordnung" | "PV und Speicher";

/** Something worth checking; never a promise of savings. */
export type HintDTO = {
  /** Stable key for the list. */
  id: string;
  topic: HintTopic;
  title: string;
  text: string;
  contractId: number | null;
  locationId: number | null;
};

/** Contracts that can be tendered together. */
export type PurchaseBundleDTO = {
  type: string;
  contractIds: number[];
  yearlyKwh: number;
  /** Average working price weighted by consumption, e.g. "31,2 ct/kWh"; empty if unknown. */
  averagePrice: string;
  /** Closest deadline of the bundle, e.g. "31.03.2027". */
  nextDeadline: string;
};

export type IntelligenceDTO = {
  benchmark: BenchmarkGroupDTO[];
  /** Sites that cannot be compared yet because area or use is missing. */
  incompleteLocationIds: number[];
  hints: HintDTO[];
  purchase: PurchaseBundleDTO[];
};

export type PortalSnapshot = {
  session: SessionDTO;
  /** LORE staff only: all customers (empty for customer accounts). */
  customers: CustomerSummaryDTO[];
  company: CompanyProfileDTO;
  plan: PlanDTO;
  /** Login accounts of this company counted against plan.maxUsers. */
  usersInUse: number;
  dashboard: DashboardDTO;
  locations: LocationDTO[];
  contracts: ContractDTO[];
  /** Contact person at LORE; null until one is configured. */
  contact: ContactDTO | null;
  /** Documents and supplier letters stored with the contracts. */
  contractFiles: ContractFileDTO[];
  invoices: InvoiceDTO[];
  changeRequests: ChangeRequestDTO[];
  audit: AuditEntryDTO[];
  entities: LegalEntityDTO[];
  employees: EmployeeDTO[];
  /** Admin accounts, the owner first (only for admins and LORE). */
  admins: AdminAccountDTO[];
  whatsapp: WhatsAppDTO;
  /** One-click mails sent so far, newest first. */
  dispatches: DispatchDTO[];
  powersOfAttorney: PowerOfAttorneyDTO[];
  intelligence: IntelligenceDTO;
  platformInvoices: PlatformInvoiceDTO[];
  /** All meter readings of the company, oldest first. */
  readings: MeterReadingDTO[];
  /** Zählpunkte used / allowed (plan + approved extra). */
  meterQuota: MeterQuotaDTO;
  /** Customer: its own requests for extra meters. LORE: the open requests of all customers. */
  quotaRequests: QuotaRequestDTO[];
};

// ── AI document recognition ─────────────────────────────────────────────────

/** Fields the AI extracts from an annual energy bill (all user-editable before import). */
export type ExtractedInvoice = {
  companyName: string;
  email: string;
  site: string;
  address: string;
  meter: string;
  malo: string;
  provider: string;
  type: string;
  /** Date printed on the bill; empty if none. */
  invoiceDate: string;
  amount: string;
  /** Energy used in the billing period – never the figure on the meter. */
  consumption: string;
  /** Figure on the meter, e.g. "63.438,1 kWh"; empty if the document shows none. */
  reading: string;
  /** Day of that reading, "31.12.2025". */
  readingDate: string;
  /** Real or estimated, as printed on the bill; "foto" if the document is just a meter photo. */
  readingKind: ReadingKind;
  period: string;
};

/** Result of recognising a supplier letter (price change, cancellation, meter swap …). */
export type ExtractedLetter = {
  type: string;
  confidence: number;
  company: string;
  site: string;
  /** Supply address, never the supplier's own. */
  address: string;
  /** Meter the letter is about; for a meter swap the old one. */
  meter: string;
  /** Meter swap only: number of the new meter. */
  newMeter: string;
  malo: string;
  /** "Strom", "Gas" …; empty if unclear. */
  energy: string;
  provider: string;
  effectiveFrom: string;
  /** Prices as printed, with their unit; shared/letterChanges.ts converts them. */
  newWorkPrice: string;
  newBasePrice: string;
  newInstalment: string;
  contractStart: string;
  contractEnd: string;
  /** Last day to give notice. */
  noticeDate: string;
};

// ── Meter readings (Zählerstände) from photos and bills ─────────────────────

/** Where a reading came from: the customer's photo or the supplier's bill. */
export type ReadingSource = "foto" | "rechnung";

/**
 * Who took the reading. Bills print this as "Ableseart", in words or letters.
 * The letters differ between suppliers; a common set is:
 *   A = Kundenwert (customer)          → kunde
 *   B = abgelesen vom Netzbetreiber/MSB → netzbetreiber
 *   C = berechnet (Lastprofil)          → berechnet   (estimate!)
 *   D = aus der Vorjahresrechnung       → vorjahr
 *   E = geschätzt                       → geschaetzt  (estimate!)
 * Our own photos are "foto" – always a real reading.
 */
export const READING_KINDS = ["foto", "kunde", "netzbetreiber", "vorjahr", "berechnet", "geschaetzt", "unbekannt"] as const;
export type ReadingKind = (typeof READING_KINDS)[number];

/** Label shown in the portal for each kind. */
export const READING_KIND_LABELS: Record<ReadingKind, string> = {
  foto: "Zählerfoto",
  kunde: "Kundenablesung",
  netzbetreiber: "Netzbetreiber-Ablesung",
  vorjahr: "Aus Vorjahresrechnung",
  berechnet: "Berechnet (Schätzung)",
  geschaetzt: "Geschätzt",
  unbekannt: "Ableseart unbekannt",
};

/** True for values the supplier calculated or estimated instead of reading the meter. */
export function isEstimate(kind: ReadingKind): boolean {
  return kind === "berechnet" || kind === "geschaetzt";
}

/** Estimated or unclear readings must be checked by the admin or LORE before the bill counts as correct. */
export function needsCheck(kind: ReadingKind): boolean {
  return isEstimate(kind) || kind === "unbekannt";
}

/** One stored meter reading. */
export type MeterReadingDTO = {
  id: number;
  contractId: number;
  /** "21.10.2026" */
  readOn: string;
  value: number;
  unit: string;
  register: string;
  source: ReadingSource;
  kind: ReadingKind;
  /** true for "berechnet"/"geschaetzt" – such values may need a correction. */
  isEstimate: boolean;
  /** Bills only: used by the supplier for the invoice; null for photos. */
  usedForBilling: boolean | null;
  /** Day the admin or LORE confirmed the reading ("24.12.2026"); null = not confirmed. */
  checkedOn: string | null;
  /** Download link of the photo/bill (`/api/files/<id>`), null if none. */
  fileUrl: string | null;
};

/** What the AI reads from a meter photo. */
export type ExtractedMeterPhoto = {
  /** Every number on the meter that can identify it (Zählernummer, Eigentumsnummer, serial …). */
  meterNumbers: string[];
  /** The reading, e.g. 10092 or 67030.7 (decimal digits of analog meters included). */
  reading: number;
  unit: "kWh" | "m³";
  /** OBIS register shown next to the value, e.g. "1.8.0"; empty for analog meters. */
  register: string;
  /** "Strom" or "Gas". */
  energy: string;
  /** e.g. "Landis+Gyr E320 (digital)" or "DZG Drehstromzähler (analog)". */
  model: string;
  /** How sure the AI is that the digits are right (0–100). */
  confidence: number;
};

/** One reading listed in a bill ("Ihrer Rechnung liegen folgende Informationen zugrunde"). */
export type ExtractedBillReading = {
  /** "21.10.2026" */
  date: string;
  value: number;
  register: string;
  /** Ableseart, translated with the bill's own legend. */
  kind: ReadingKind;
  usedForBilling: boolean;
};

/** What the AI reads from a final/annual bill (Schlussrechnung / Jahresabrechnung). */
export type ExtractedBillReadings = {
  meterNumber: string;
  malo: string;
  provider: string;
  /** Date printed on the bill; empty if none. */
  invoiceDate: string;
  /** "06.12.2025 – 21.10.2026" */
  period: string;
  /** Rechnungsbetrag / Zahlbetrag, e.g. "845,20 €". */
  amount: string;
  /** Billed consumption, e.g. "7.700 kWh". */
  consumption: string;
  readings: ExtractedBillReading[];
};

/** The meter a photo or bill was assigned to. */
export type MatchedMeter = { contractId: number; meter: string; site: string; address: string; type: string };

/** Storage note shown after an upload: "132 KB → 31 KB". */
export type StorageInfo = { originalBytes: number; storedBytes: number };

/** A reading and what was consumed since the one before. */
export type ReadingFigures = {
  reading: MeterReadingDTO;
  /** The reading before this one, null = this is the first (start value). */
  previous: MeterReadingDTO | null;
  /** Consumption since `previous` in the meter's unit; null for the first reading. */
  consumption: number | null;
  days: number | null;
  /** Average per day since `previous`. */
  perDay: number | null;
  /** Plausibility warning, e.g. a value lower than before. */
  warning: string | null;
};

/**
 * The user chose a meter, but the file shows another number – nothing was stored.
 * `other` = the customer's meter that does have this number, if any.
 */
export type MeterMismatch = { status: "mismatch"; meter: MatchedMeter; other: MatchedMeter | null };

/** Result of uploading a meter photo. */
export type PhotoReadingOutcome =
  | (ReadingFigures & {
      status: "saved";
      meter: MatchedMeter;
      /** The number on the photo is the stored number (false = the user confirmed the meter by hand). */
      numberMatches: boolean;
      /** The meter was unknown and has just been added (confirmed by the user). */
      createdMeter: boolean;
      extracted: ExtractedMeterPhoto;
      storage: StorageInfo;
    })
  | (MeterMismatch & { extracted: ExtractedMeterPhoto })
  /** No meter of the customer matches the numbers on the photo – nothing was stored. */
  | { status: "unmatched"; extracted: ExtractedMeterPhoto; addresses: string[] }
  /** The user confirmed a NEW meter, but all meters of the package are in use – nothing was stored. */
  | { status: "quota_full"; extracted: ExtractedMeterPhoto; quota: MeterQuotaDTO };

/** How one bill reading was judged. */
export type BillReadingCheck = {
  reading: MeterReadingDTO;
  /** "echt" = real reading; "korrektur" = estimate and we have a real value; "schaetzung" = estimate, no real value yet. */
  verdict: "echt" | "korrektur" | "schaetzung";
  /** Text for the customer, e.g. "Echte Ablesung – keine Korrektur nötig." */
  note: string;
};

/** A correction LORE should claim from the supplier. */
export type ReadingCorrection = {
  readOn: string;
  billedValue: number;
  /** Our real value for that day (from photos, interpolated if needed). */
  actualValue: number;
  difference: number;
  basis: string;
  /** Number of the change request filed for LORE, e.g. "AN-2026-004". */
  requestNumber: string;
};

/** Result of uploading a bill. */
export type BillReadingOutcome =
  | {
      status: "saved";
      meter: MatchedMeter;
      /** The meter was unknown and has just been added (confirmed by the user). */
      createdMeter: boolean;
      extracted: ExtractedBillReadings;
      checks: BillReadingCheck[];
      corrections: ReadingCorrection[];
      storage: StorageInfo;
    }
  | (MeterMismatch & { extracted: ExtractedBillReadings })
  | { status: "unmatched"; extracted: ExtractedBillReadings; addresses: string[] }
  | { status: "quota_full"; extracted: ExtractedBillReadings; quota: MeterQuotaDTO };

// ── Meter quota: Zählpunkte of the plan + approved extra ones ───────────────

/** How many Zählpunkte the company uses and may use. */
export type MeterQuotaDTO = {
  used: number;
  /** Included in the plan (users × 20). */
  included: number;
  /** Approved by LORE on top of the plan (paid extra). */
  extra: number;
  /** included + extra */
  max: number;
};

export type QuotaRequestStatus = "offen" | "genehmigt" | "abgelehnt";

/** A request for additional (paid) Zählpunkte. */
export type QuotaRequestDTO = {
  id: number;
  tenantId: number;
  company: string;
  extraMeters: number;
  message: string;
  status: QuotaRequestStatus;
  requestedBy: string;
  /** "21.12.2026, 18:05" */
  createdAt: string;
  decidedAt: string | null;
  /** The customer has dismissed LORE's answer. */
  seen: boolean;
};
