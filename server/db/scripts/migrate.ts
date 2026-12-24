/**
 * `npm run db:migrate` – applies all SQL migrations in server/db/migrations.
 * PostgreSQL when DATABASE_URL is set, otherwise the local PGlite database.
 */
import "./loadEnv";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { getConfig } from "@/server/config/env";
import { createPgliteDatabase, createPgPool, MIGRATIONS_FOLDER } from "@/server/db/client";

/** Runs the migrations against the configured database. */
async function main(): Promise<void> {
  const config = getConfig();
  if (!config.databaseUrl) {
    await createPgliteDatabase(config.pgliteDataDir); // migrates (and seeds demo data)
    console.log(`PGlite migriert: ${config.pgliteDataDir}`);
    return;
  }
  const pool = createPgPool(config);
  try {
    await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS_FOLDER });
    console.log("PostgreSQL migriert.");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
