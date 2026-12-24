/**
 * `npm run db:seed` – writes the plan catalogue. With DEMO_MODE=true it also
 * creates the demo tenant "Muster Immobilien GmbH" (only if no tenant exists).
 */
import "./loadEnv";
import { getConfig } from "@/server/config/env";
import { getDb } from "@/server/db/client";
import { seedDemoData, seedPlans } from "@/server/db/seed";

/** Seeds plans and, in demo mode, the demo data. */
async function main(): Promise<void> {
  const db = await getDb();
  if (getConfig().demoMode) await seedDemoData(db);
  else await seedPlans(db);
  console.log("Seed abgeschlossen.");
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
