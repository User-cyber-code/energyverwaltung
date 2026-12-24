/**
 * Test harness: a fresh in-memory Postgres (PGlite) with migrations and demo
 * seed, wired to the real services – only the mailer is captured.
 */
import { DemoDocumentAnalyzer } from "@/server/ai/DemoDocumentAnalyzer";
import type { DocumentAnalyzer } from "@/server/ai/DocumentAnalyzer";
import type { AppConfig } from "@/server/config/env";
import type { Principal } from "@/server/core/principal";
import { createPgliteDatabase, type Database } from "@/server/db/client";
import { plans } from "@/server/db/schema";
import type { Mailer, OutgoingMail } from "@/server/mail/Mailer";
import { createServices, type Services } from "@/server/services";
import type { AccessMode, CustomerRole } from "@/shared/domain";

export class CapturingMailer implements Mailer {
  delivers = false;
  readonly sent: OutgoingMail[] = [];
  async send(mail: OutgoingMail): Promise<void> {
    this.sent.push(mail);
  }
}

export type TestApp = {
  db: Database;
  services: Services;
  mailer: CapturingMailer;
  config: AppConfig;
  /** Signs in as a demo user and returns the resulting principal. */
  as(mode: AccessMode, role?: CustomerRole): Promise<Principal>;
};

export const TEST_CONFIG: AppConfig = {
  isProduction: false,
  databaseUrl: undefined,
  databaseSslCaPath: undefined,
  pgliteDataDir: "",
  sessionSecret: "test-secret-test-secret-test-secret-1234",
  demoMode: true,
  anthropicApiKey: undefined,
  anthropicModel: "claude-haiku-5-5",
  geminiApiKey: undefined,
  geminiModel: "gemini-3.5-flash-lite",
  contact: null,
  ghostscriptPath: undefined,
  publicAppUrl: "https://portal.example.test",
  smtp: undefined,
  resendApiKey: undefined,
  mailFrom: "LORE <test@example.test>",
  appDownloads: { playStoreUrl: undefined, appStoreUrl: undefined, androidApkUrl: undefined },
  nativeApp: { androidPackage: "de.loreenergy.lore_energieportal", androidCertSha256: undefined, iosAppId: undefined },
};

/** Creates an isolated application instance on a brand-new database (optionally with a scripted AI). */
export async function createTestApp(
  configPatch: Partial<AppConfig> = {},
  analyzer: DocumentAnalyzer = new DemoDocumentAnalyzer(),
): Promise<TestApp> {
  const config = { ...TEST_CONFIG, ...configPatch };
  const db = await createPgliteDatabase();
  const mailer = new CapturingMailer();
  const services = createServices({ db, config, mailer, analyzer });

  return {
    db,
    services,
    mailer,
    config,
    async as(mode, role) {
      const anonymous = await services.auth.resolvePrincipal(undefined);
      const token = await services.auth.demoSwitch(mode, role, anonymous.tenantId);
      return services.auth.resolvePrincipal(token);
    },
  };
}

/** Plans have one user; accounts created before that rule (or by a later plan) need more seats. */
export async function allowUsers(app: TestApp, maxUsers: number): Promise<void> {
  await app.db.update(plans).set({ maxUsers });
}

/** Awaits a promise that must reject and returns the error. */
export async function expectError(promise: Promise<unknown>): Promise<Error & { status?: number }> {
  try {
    await promise;
  } catch (error) {
    return error as Error & { status?: number };
  }
  throw new Error("Expected the operation to fail, but it succeeded.");
}
