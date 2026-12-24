/**
 * Single source of truth for "who may do what".
 *
 * The UI uses these flags to show the same hints/alerts as before; the backend
 * uses exactly the same functions to *enforce* them. Never duplicate a rule in
 * a component or a service – add it here.
 */
import type { AccessMode, CustomerRole, EmployeeRights, SessionDTO } from "./domain";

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
};

const EDITING_ROLES: readonly CustomerRole[] = ["Administrator", "Bearbeiter"];
const UPLOADING_ROLES: readonly CustomerRole[] = ["Administrator", "Bearbeiter", "Buchhaltung / Prüfer"];

/** Computes all capabilities of an actor in one place. */
export function capabilitiesOf(actor: Actor): Capabilities {
  const isService = actor.accessMode === "service";
  const isAdmin = actor.accessMode === "admin";
  const privileged = isService || isAdmin;
  const rights: EmployeeRights | null = actor.employeeRights;

  return {
    isService,
    isAdmin,
    canDirectEdit: privileged || (rights ? rights.contractsEdit : EDITING_ROLES.includes(actor.customerRole)),
    canUpload: privileged || (rights ? rights.invoicesUpload : UPLOADING_ROLES.includes(actor.customerRole)),
    canCheckReadings: privileged,
    canManageEmployees: privileged,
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
  adminOnly: "Nur der Kunden-Administrator und der LORE-Konzernzugang dürfen Mitarbeiterrechte verändern.",
} as const;
