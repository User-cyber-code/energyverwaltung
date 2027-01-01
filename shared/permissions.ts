/**
 * Single source of truth for "who may do what".
 *
 * The UI uses these flags to show the same hints/alerts as before; the backend
 * uses exactly the same functions to *enforce* them. Never duplicate a rule in
 * a component or a service – add it here.
 */
import type { AccessMode, CustomerRole, SessionDTO } from "./domain";

/** The minimal identity information the rules need. */
export type Actor = Pick<SessionDTO, "accessMode" | "customerRole" | "employeeRights">;

/** Pre-computed capabilities for one actor. */
export type Capabilities = {
  /** LORE staff: full access to every record. */
  isService: boolean;
  /** Customer admin: manages company profile and employee accounts. */
  isAdmin: boolean;
  /** May add, edit and delete contracts and edit the location data. */
  canDirectEdit: boolean;
  /** May upload documents (invoices, evidence, AI analysis). */
  canUpload: boolean;
  /** May confirm readings taken from a bill and thereby the bill itself. */
  canCheckReadings: boolean;
  /** May create, change and deactivate employee accounts. */
  canManageEmployees: boolean;
  /** Sees the overview with figures and deadlines. */
  seesDashboard: boolean;
  /** Sees contracts, meters and sites ("Portfolio"). */
  seesPortfolio: boolean;
  /** Sees bills, costs and LORE's own invoices ("Buchhaltung"). */
  seesAccounting: boolean;
  /** Sees company data and the activity log. */
  seesSettings: boolean;
  /** May have bills and letters read by the AI. */
  usesAi: boolean;
  /** May record meter readings by photo. */
  canReadMeters: boolean;
  /** May ask LORE to change something, and send readings to the grid operator. */
  canRequestChanges: boolean;
  /** May sign a power of attorney for the company; never LORE itself. */
  canSignForCompany: boolean;
  /** May send a bill to the bookkeeping with one click. */
  canSendBills: boolean;
  /** Sites the actor is limited to; null = all sites of the company. */
  locationIds: number[] | null;
};

const EDITING_ROLES: readonly CustomerRole[] = ["Administrator", "Bearbeiter"];
const UPLOADING_ROLES: readonly CustomerRole[] = ["Administrator", "Bearbeiter", "Buchhaltung / Prüfer"];

/** Computes all capabilities of an actor in one place. */
export function capabilitiesOf(actor: Actor): Capabilities {
  const isService = actor.accessMode === "service";
  const isAdmin = actor.accessMode === "admin";
  const privileged = isService || isAdmin;
  const rights = actor.employeeRights;
  /** True when the customer's role is one of these. */
  const has = (role: readonly CustomerRole[]) => role.includes(actor.customerRole);
  /** Areas are open to everybody except employees without the right. */
  const sees = (right: boolean | undefined) => privileged || (right ?? true);
  const canUpload = privileged || (rights ? rights.invoicesUpload : has(UPLOADING_ROLES));

  return {
    isService,
    isAdmin,
    canDirectEdit: privileged || (rights ? rights.contractsEdit : has(EDITING_ROLES)),
    canUpload,
    canCheckReadings: privileged,
    canManageEmployees: privileged,
    seesDashboard: sees(rights?.dashboard),
    seesPortfolio: sees(rights?.contractsView),
    seesAccounting: sees(rights?.invoicesView),
    seesSettings: sees(rights?.settingsView),
    usesAi: sees(rights?.aiUse),
    canReadMeters: privileged || (rights ? rights.meterPhotos : has(UPLOADING_ROLES)),
    canRequestChanges: privileged || (rights ? rights.requests || rights.contractsEdit : has(EDITING_ROLES)),
    canSignForCompany: isAdmin || (!isService && (rights ? rights.contractsEdit && rights.role === "Geschäftsführung" : actor.customerRole === "Administrator")),
    canSendBills: canUpload && sees(rights?.invoicesView),
    locationIds: privileged ? null : rights?.locationIds ?? null,
  };
}

/** True when the access mode belongs to LORE staff (cross-tenant, direct edits). */
export function isServiceMode(mode: AccessMode): boolean {
  return mode === "service";
}

/** User-facing messages for denied actions (identical in UI alert and API error). */
export const DENIED = {
  readOnly: "Ihre Rolle besitzt ausschließlich Leserechte.",
  newLocationByService: "Neue Standorte legt das LORE Service-Team nach Prüfung an.",
  invoiceReadOnly: "Das Dokument ist schreibgeschützt. Prüfstatus und Rechnungsdaten pflegt das LORE Service-Team.",
  noUpload: "Ihre Rolle darf keine Dokumente hochladen.",
  serviceOnly: "Diese Aktion ist dem LORE Service-Team vorbehalten.",
  checkByAdmin: "Zählerstände aus Rechnungen bestätigt der Administrator oder das LORE Service-Team.",
  customerOnly: "Diese Anfrage stellt der Kunde selbst.",
  noAi: "Ihre Rolle darf die KI-Auswertung nicht nutzen.",
  noArea: "Dieser Bereich ist für Ihre Rolle nicht freigegeben.",
  noMeterPhotos: "Ihre Rolle darf keine Zählerstände erfassen.",
  noSignature: "Eine Vollmacht unterschreiben nur Administratoren und die Geschäftsführung des Kunden.",
  noRequests: "Ihre Rolle darf keine Änderungsanfragen stellen.",
  ownerOnly: "Weitere Administratoren legt nur der Hauptzugang des Unternehmens oder LORE an.",
  adminOnly: "Nur der Kunden-Administrator und der LORE-Konzernzugang dürfen Mitarbeiterrechte verändern.",
} as const;
