/**
 * Enforces the limits of the customer's price plan (see shared/plans.ts):
 * the number of meters and the number of login accounts. The services call
 * these checks inside their transaction, right before they create a meter or
 * a user, so a limit can never be passed – not even by two requests at once
 * from the same browser.
 */
import { count, eq } from "drizzle-orm";
import { ConflictError } from "@/server/core/errors";
import type { Database } from "@/server/db/client";
import { contracts, plans, tenants, users } from "@/server/db/schema";
import type { MeterQuotaDTO } from "@/shared/domain";

export class PlanLimits {
  /** Loads the plan of a tenant. */
  static async planOf(db: Database, tenantId: number) {
    const [row] = await db
      .select({ plan: plans })
      .from(tenants)
      .innerJoin(plans, eq(plans.id, tenants.planId))
      .where(eq(tenants.id, tenantId));
    return row.plan;
  }

  /** Meters used and allowed: the plan's meters plus the extra ones LORE approved. */
  static async meterQuota(db: Database, tenantId: number): Promise<MeterQuotaDTO> {
    const [row] = await db
      .select({ included: plans.maxMeters, extra: tenants.extraMeters })
      .from(tenants)
      .innerJoin(plans, eq(plans.id, tenants.planId))
      .where(eq(tenants.id, tenantId));
    const [{ value }] = await db.select({ value: count() }).from(contracts).where(eq(contracts.tenantId, tenantId));
    return { used: value, included: row.included, extra: row.extra, max: row.included + row.extra };
  }

  /** True when `additional` more meters still fit into the quota. */
  static async hasMeterCapacity(db: Database, tenantId: number, additional = 1): Promise<boolean> {
    const quota = await PlanLimits.meterQuota(db, tenantId);
    return quota.used + additional <= quota.max;
  }

  /**
   * LORE approved a meter beyond the package: raises the extra (paid) meters
   * so that one more fits. Returns false when the package still had room.
   */
  static async makeRoomForOne(db: Database, tenantId: number): Promise<boolean> {
    const quota = await PlanLimits.meterQuota(db, tenantId);
    if (quota.used < quota.max) return false;
    await db.update(tenants).set({ extraMeters: quota.used + 1 - quota.included }).where(eq(tenants.id, tenantId));
    return true;
  }

  /** Throws when adding `additional` meters (= contracts) would exceed the quota. */
  static async assertMeterCapacity(db: Database, tenantId: number, additional = 1): Promise<void> {
    const quota = await PlanLimits.meterQuota(db, tenantId);
    if (quota.used + additional > quota.max) {
      throw new ConflictError(
        `Ihr Paket umfasst ${quota.max} Zählpunkte und alle sind belegt. Weitere Zählpunkte bitte bei LORE anfragen (kostenpflichtig).`,
      );
    }
  }

  /**
   * Throws when the company already has as many login accounts as the plan
   * allows. Every account of the tenant counts – admin, users, employees and
   * invited people who have not chosen a password yet – deactivated ones too,
   * because they can be switched on again at any time.
   */
  static async assertUserCapacity(db: Database, tenantId: number): Promise<void> {
    const plan = await PlanLimits.planOf(db, tenantId);
    const [{ value }] = await db.select({ value: count() }).from(users).where(eq(users.tenantId, tenantId));
    if (value >= plan.maxUsers) {
      throw new ConflictError(
        plan.maxUsers === 1 ? "Jeder Kunde hat genau einen Benutzerzugang." : `Ihr Tarif umfasst maximal ${plan.maxUsers} Benutzerzugänge.`,
      );
    }
  }
}
