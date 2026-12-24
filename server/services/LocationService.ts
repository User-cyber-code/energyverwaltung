/**
 * Locations / objects (Standorte). Customers with edit rights may change only
 * contact and internal fields; the service team manages everything.
 */
import { and, eq } from "drizzle-orm";
import { ensureAllowed, NotFoundError } from "@/server/core/errors";
import { capabilities, type Principal } from "@/server/core/principal";
import type { Database } from "@/server/db/client";
import { locations } from "@/server/db/schema";
import { DENIED } from "@/shared/permissions";
import { CUSTOMER_LOCATION_KEYS } from "@/shared/recordFields";
import { AuditLog } from "./AuditLog";
import type { LocationInput } from "./inputs";

export class LocationService {
  constructor(private readonly db: Database) {}

  /** Service team: adds a new location. */
  async create(principal: Principal, input: LocationInput): Promise<void> {
    const caps = capabilities(principal);
    ensureAllowed(caps.canDirectEdit, DENIED.readOnly);
    ensureAllowed(caps.isService, DENIED.newLocationByService);
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      await db.insert(locations).values({ ...input, tenantId: principal.tenantId });
      await AuditLog.record(db, principal, "Standort hinzugefügt", input.name);
    });
  }

  /**
   * Updates a location. For customers only the whitelisted contact/internal
   * fields are applied; all other submitted fields are ignored.
   */
  async update(principal: Principal, id: number, input: LocationInput): Promise<void> {
    const caps = capabilities(principal);
    ensureAllowed(caps.canDirectEdit, DENIED.readOnly);
    const changes = caps.isService ? input : LocationService.pickCustomerFields(input);
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      await this.requireOwned(db, principal, id);
      await db.update(locations).set(changes).where(eq(locations.id, id));
      await AuditLog.record(db, principal, "Standort geändert", input.name);
    });
  }

  /** Service team: deletes a location. */
  async remove(principal: Principal, id: number): Promise<void> {
    ensureAllowed(capabilities(principal).isService, DENIED.serviceOnly);
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const location = await this.requireOwned(db, principal, id);
      await db.delete(locations).where(eq(locations.id, id));
      await AuditLog.record(db, principal, "Standort gelöscht", location.name);
    });
  }

  /** Keeps only the fields a customer may change directly. */
  static pickCustomerFields(input: LocationInput): Partial<LocationInput> {
    return Object.fromEntries(CUSTOMER_LOCATION_KEYS.map((key) => [key, input[key]]));
  }

  /** Loads a location of the principal's tenant or throws NotFoundError. */
  private async requireOwned(db: Database, principal: Principal, id: number) {
    const [row] = await db
      .select()
      .from(locations)
      .where(and(eq(locations.id, id), eq(locations.tenantId, principal.tenantId)));
    if (!row) throw new NotFoundError("Standort nicht gefunden.");
    return row;
  }
}
