/** Demo-only operations (button "Demodaten zurücksetzen"). */
import { eq } from "drizzle-orm";
import { ForbiddenError } from "@/server/core/errors";
import type { Principal } from "@/server/core/principal";
import type { Database } from "@/server/db/client";
import { tenants } from "@/server/db/schema";
import { resetDemoTenant } from "@/server/db/seed";

export class DemoService {
  constructor(private readonly db: Database) {}

  /** Restores the demo tenant to the seed state. Refused outside demo mode or for real tenants. */
  async reset(principal: Principal): Promise<void> {
    const [tenant] = await this.db.select({ isDemo: tenants.isDemo }).from(tenants).where(eq(tenants.id, principal.tenantId));
    if (!principal.demoMode || !tenant?.isDemo) {
      throw new ForbiddenError("Das Zurücksetzen ist nur im Demo-Modus möglich.");
    }
    await resetDemoTenant(this.db, principal.tenantId);
  }
}
