/**
 * The authenticated caller of a request. Built once per request by
 * AuthService.resolvePrincipal and passed explicitly to every service method,
 * so each method knows *who* acts and *for which tenant*.
 */
import type { AccessMode, CustomerRole, EmployeeRights, SessionDTO } from "@/shared/domain";
import { capabilitiesOf, type Capabilities } from "@/shared/permissions";

/** Tenant id of a LORE session before the first customer exists (ids start at 1). */
export const NO_TENANT = 0;

export type Principal = {
  userId: number;
  /**
   * Tenant whose data is being accessed (for LORE staff: the tenant they are
   * working on). NO_TENANT for LORE staff while the platform has no customer yet.
   */
  tenantId: number;
  accessMode: AccessMode;
  customerRole: CustomerRole;
  displayName: string;
  employeeRights: EmployeeRights | null;
  demoMode: boolean;
  /** The account belongs to LORE, whatever view (accessMode) is chosen. */
  loreStaff: boolean;
};

/** Capabilities of the principal (delegates to the shared permission rules). */
export function capabilities(principal: Principal): Capabilities {
  return capabilitiesOf(principal);
}

/** The session information that is safe to send to the browser. */
export function toSessionDTO(principal: Principal): SessionDTO {
  return {
    userId: principal.userId,
    accessMode: principal.accessMode,
    customerRole: principal.customerRole,
    displayName: principal.displayName,
    employeeRights: principal.employeeRights,
    demoMode: principal.demoMode,
    canSwitchView: principal.demoMode || principal.loreStaff,
  };
}

/**
 * Text written into the audit log's "actor" column, e.g.
 * "Max Mustermann · Kunde" or "Sarah Klein · LORE Service-Team · KI-Assistent".
 * LORE staff in a customer view stay recognisable as LORE.
 */
export function actorLabel(principal: Principal, options: { viaAi?: boolean } = {}): string {
  const base =
    principal.accessMode === "service"
      ? `${principal.displayName} · LORE Service-Team`
      : principal.loreStaff
        ? `${principal.displayName} · LORE Service-Team (Kundenansicht)`
      : principal.accessMode === "admin"
        ? "Kunden-Admin"
        : `${principal.displayName} · Kunde`;
  return options.viaAi ? `${base} · KI-Assistent` : base;
}
