/**
 * Which sites a caller may see. Employees can be limited to single sites
 * (e.g. a caretaker): every service that loads a contract, meter, bill or
 * file asks here, so the limit holds for reading, changing and downloading.
 */
import { and, eq, inArray } from "drizzle-orm";
import { ensureAllowed, NotFoundError } from "@/server/core/errors";
import { capabilities, type Principal } from "@/server/core/principal";
import type { Database } from "@/server/db/client";
import { locations } from "@/server/db/schema";
import { DENIED } from "@/shared/permissions";

/** Tells for a site name whether the caller may see it. */
export type SiteFilter = (site: string) => boolean;

/** Builds the filter for the caller; people without a limit see every site. */
export async function visibleSites(db: Database, principal: Principal): Promise<SiteFilter> {
  const { locationIds } = capabilities(principal);
  if (!locationIds) return () => true;
  const rows = await db
    .select({ name: locations.name })
    .from(locations)
    .where(and(eq(locations.tenantId, principal.tenantId), inArray(locations.id, locationIds)));
  const names = new Set(rows.map((row) => row.name));
  return (site) => names.has(site);
}

/** Throws "not found" for a site the caller may not see, so its existence is not revealed either. */
export async function ensureSiteVisible(db: Database, principal: Principal, site: string, message = "Datensatz nicht gefunden."): Promise<void> {
  if (!(await visibleSites(db, principal))(site)) throw new NotFoundError(message);
}

/** Throws unless the caller may see bills and costs. */
export function ensureAccounting(principal: Principal): void {
  ensureAllowed(capabilities(principal).seesAccounting, DENIED.noArea);
}
