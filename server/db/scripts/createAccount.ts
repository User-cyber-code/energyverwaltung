/**
 * `npm run account:create -- …` – onboarding from the command line.
 *
 *   New customer (tenant + customer admin):
 *     npm run account:create -- --company "Nordstern GmbH" --email admin@nordstern.de \
 *       --first Anna --last Weber --password "<initial password>"
 *
 *   LORE staff member (cross-tenant access):
 *     npm run account:create -- --staff --email name@lore-energy.de --first Sarah --last Klein --password "…"
 *
 * The customer admin then signs in at /login and creates their employee
 * account in "Einstellungen → Mitarbeiter & Rechte".
 */
import "./loadEnv";
import { parseArgs } from "node:util";
import { hashPassword } from "@/server/auth/password";
import { DEFAULT_PLAN_ID } from "@/shared/plans";
import { getDb } from "@/server/db/client";
import { tenants, users } from "@/server/db/schema";
import { seedPlans } from "@/server/db/seed";

const { values } = parseArgs({
  options: {
    company: { type: "string" },
    plan: { type: "string", default: DEFAULT_PLAN_ID },
    staff: { type: "boolean", default: false },
    email: { type: "string" },
    first: { type: "string" },
    last: { type: "string" },
    password: { type: "string" },
  },
});

/** Validates the arguments and creates tenant and/or user in one transaction. */
async function main(): Promise<void> {
  const { company, plan, staff, email, first, last, password } = values;
  if (!email || !first || !last || !password || (!staff && !company)) {
    throw new Error("Pflicht: --email --first --last --password und entweder --company oder --staff.");
  }
  if (password.length < 12) throw new Error("Das Startpasswort muss mindestens 12 Zeichen haben.");

  const db = await getDb();
  await seedPlans(db);
  const passwordHash = await hashPassword(password);
  const user = { email: email.toLowerCase(), firstName: first, lastName: last, passwordHash };

  await db.transaction(async (tx) => {
    if (staff) {
      await tx.insert(users).values({ ...user, tenantId: null, accountType: "lore_staff" });
      return;
    }
    const [tenant] = await tx.insert(tenants).values({ name: company!, planId: plan! }).returning({ id: tenants.id });
    await tx.insert(users).values({ ...user, tenantId: tenant.id, accountType: "customer_admin" });
  });
  console.log(staff ? `LORE-Zugang für ${email} angelegt.` : `Kunde "${company}" mit Admin ${email} angelegt.`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
