/**
 * Database connection factory.
 *
 * - DATABASE_URL set   → real PostgreSQL via node-postgres (production), e.g.
 *   Supabase – see docs/SUPABASE.md.
 * - DATABASE_URL empty → embedded PGlite (Postgres compiled to WebAssembly),
 *   stored in PGLITE_DATA_DIR, migrated and seeded automatically. This makes
 *   `npm run dev` work without installing a database.
 */
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import { getConfig, type AppConfig } from "@/server/config/env";
import * as schema from "./schema";
import { seedDemoData } from "./seed";

/** Drizzle database type shared by both drivers. */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

/** A transaction handle; services accept `Database` so they also work inside transactions. */
export type DbExecutor = Database;

/** Resolved from the project root so it also works inside the Next.js server bundle. */
export const MIGRATIONS_FOLDER = path.join(process.cwd(), "server", "db", "migrations");

/**
 * Kept on `globalThis` because Next.js may load this module more than once
 * (pages and route handlers are separate bundles). Two PGlite instances on
 * the same folder would not see each other's writes.
 */
const holder = globalThis as typeof globalThis & { __loreDatabase?: Promise<Database> };

/** Returns the process-wide database connection, creating it on first use. */
export function getDb(): Promise<Database> {
  holder.__loreDatabase ??= connect();
  return holder.__loreDatabase;
}

/** Opens the configured database; for PGlite also migrates and seeds it. */
async function connect(): Promise<Database> {
  const config = getConfig();
  if (config.databaseUrl) return drizzlePg(createPgPool(config), { schema }) as unknown as Database;
  return createPgliteDatabase(config.pgliteDataDir);
}

/**
 * Connection pool for a real PostgreSQL server (used by the app and by
 * `npm run db:migrate`).
 *
 * TLS: a database on the local machine is reached without TLS; every other
 * host (Supabase, Neon, RDS …) is always encrypted. With DATABASE_SSL_CA the
 * server certificate is verified against that CA as well (recommended for
 * production); without it the connection is encrypted but the certificate is
 * not checked, because Supabase signs with its own CA that Node does not know.
 */
export function createPgPool(config: Pick<AppConfig, "databaseUrl" | "databaseSslCaPath" | "databasePoolSize">): Pool {
  const url = new URL(config.databaseUrl!);
  const isLocal = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  const ssl = isLocal
    ? false
    : config.databaseSslCaPath
      ? { ca: readFileSync(config.databaseSslCaPath, "utf8") }
      : { rejectUnauthorized: false };
  // `sslmode` in the URL would override the setting above, so it is removed.
  url.searchParams.delete("sslmode");
  return new Pool({ connectionString: url.toString(), ssl, max: config.databasePoolSize, connectionTimeoutMillis: 15_000 });
}

/**
 * Creates a PGlite database (on disk, or in memory when `dataDir` is undefined),
 * applies all migrations and seeds demo data when the database is empty.
 * Used for local development and for the automated tests.
 */
export async function createPgliteDatabase(dataDir?: string): Promise<Database> {
  if (dataDir) mkdirSync(dataDir, { recursive: true }); // PGlite does not create parent folders
  const client = dataDir ? new PGlite(dataDir) : new PGlite();
  const db = drizzlePglite(client, { schema });
  await migratePglite(db, { migrationsFolder: MIGRATIONS_FOLDER });
  const database = db as unknown as Database;
  await seedDemoData(database);
  return database;
}
