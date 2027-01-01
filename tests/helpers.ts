/**
 * Test harness: a fresh in-memory Postgres (PGlite) with migrations and demo
 * seed, wired to the real services – only the mailer is captured.
 */
import { DemoDocumentAnalyzer } from "@/server/ai/DemoDocumentAnalyzer";
import type { DocumentAnalyzer } from "@/server/ai/DocumentAnalyzer";
import type { AppConfig } from "@/server/config/env";
import type { Principal } from "@/server/core/principal";
import { createPgliteDatabase, type Database } from "@/server/db/client";
import { meterReadings, plans, storedFiles, users } from "@/server/db/schema";
import { eq } from "drizzle-orm";
import type { Mailer, OutgoingMail } from "@/server/mail/Mailer";
import { createServices, type Services } from "@/server/services";
import { OfflineWhatsAppGateway, type WhatsAppGateway } from "@/server/whatsapp/WhatsAppGateway";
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
  databasePoolSize: 10,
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
  whatsapp: { accessToken: undefined, appSecret: undefined, verifyToken: undefined, graphVersion: "v23.0" },
  appDownloads: { playStoreUrl: undefined, appStoreUrl: undefined, androidApkUrl: undefined },
  nativeApp: { androidPackage: "de.loreenergy.lore_energieportal", androidCertSha256: undefined, iosAppId: undefined },
};

/** Creates an isolated application instance on a brand-new database (optionally with a scripted AI). */
export async function createTestApp(
  configPatch: Partial<AppConfig> = {},
  analyzer: DocumentAnalyzer = new DemoDocumentAnalyzer(),
  whatsapp: WhatsAppGateway = new OfflineWhatsAppGateway(),
): Promise<TestApp> {
  const config = { ...TEST_CONFIG, ...configPatch };
  const db = await createPgliteDatabase();
  // The tests create their own readings, files and employees; the demo's examples would only be in the way.
  await db.delete(meterReadings);
  await db.delete(storedFiles);
  await db.delete(users).where(eq(users.accountType, "employee"));
  const mailer = new CapturingMailer();
  const services = createServices({ db, config, mailer, analyzer, whatsapp });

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

/** Sets how many accounts the plans allow. */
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
