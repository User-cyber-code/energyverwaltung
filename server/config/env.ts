/**
 * The ONLY place that reads environment variables.
 *
 * Every secret (database URL, session secret, Anthropic API key) is validated
 * here once and handed to the rest of the server as a typed object. See
 * `.env.example` for documentation of each variable.
 */
import { z } from "zod";
import type { SmtpSettings } from "@/server/mail/SmtpMailer";
import type { ContactDTO } from "@/shared/domain";

const DEV_SESSION_SECRET = "dev-only-insecure-session-secret-change-me-0123456789";

const DEMO_CONTACT: ContactDTO = { name: "Sarah Klein", role: "Energieberaterin", phone: "030 23125 014", email: "service@lore-energy.de" };

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().optional().transform((v) => v || undefined),
  DATABASE_SSL_CA: z.string().optional().transform((v) => v || undefined),
  DATABASE_POOL_SIZE: z.coerce.number().int().min(1).max(200).default(10),
  PGLITE_DATA_DIR: z.string().default(".data/pglite"),
  SESSION_SECRET: z.string().optional().transform((v) => v || undefined),
  DEMO_MODE: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v !== "false"),
  ANTHROPIC_API_KEY: z.string().optional().transform((v) => v || undefined),
  ANTHROPIC_MODEL: z.string().default("claude-haiku-5-5"),
  GEMINI_API_KEY: z.string().optional().transform((v) => v?.trim() || undefined),
  GEMINI_MODEL: z.string().default("gemini-3.5-flash-lite"),
  GHOSTSCRIPT_PATH: z.string().optional().transform((v) => v || undefined),
  PUBLIC_APP_URL: z.string().optional().transform((v) => v || undefined).pipe(z.string().url().optional()),
  /** Set by Render.com; used when PUBLIC_APP_URL is empty. */
  RENDER_EXTERNAL_URL: z.string().url().optional(),
  CONTACT_NAME: z.string().default(""),
  CONTACT_ROLE: z.string().default(""),
  CONTACT_PHONE: z.string().default(""),
  CONTACT_EMAIL: z.string().default(""),
  RESEND_API_KEY: z.string().optional().transform((v) => v || undefined),
  SMTP_HOST: z.string().optional().transform((v) => v || undefined),
  SMTP_PORT: z.coerce.number().int().positive().default(465),
  SMTP_USER: z.string().optional().transform((v) => v || undefined),
  /** Google shows its app password in groups of four; the spaces are not part of it. */
  SMTP_PASSWORD: z.string().optional().transform((v) => v?.replace(/\s/g, "") || undefined),
  MAIL_FROM: z.string().optional().transform((v) => v || undefined),
  WHATSAPP_ACCESS_TOKEN: z.string().optional().transform((v) => v?.trim() || undefined),
  WHATSAPP_APP_SECRET: z.string().optional().transform((v) => v?.trim() || undefined),
  WHATSAPP_VERIFY_TOKEN: z.string().optional().transform((v) => v?.trim() || undefined),
  WHATSAPP_GRAPH_VERSION: z.string().regex(/^v\d+\.\d+$/).default("v23.0"),
  PLAY_STORE_URL: z.string().optional().transform((v) => v || undefined),
  APP_STORE_URL: z.string().optional().transform((v) => v || undefined),
  ANDROID_APK_URL: z.string().optional().transform((v) => v || undefined),
  ANDROID_PACKAGE: z.string().default("de.loreenergy.lore_energieportal"),
  ANDROID_CERT_SHA256: z.string().optional().transform((v) => v || undefined),
  IOS_APP_ID: z.string().optional().transform((v) => v || undefined),
});

/** Proves to Android/iOS that invitation links may open the native app. */
export type NativeAppIdentity = {
  androidPackage: string;
  /** SHA-256 fingerprint of the Play signing certificate (Play Console → App integrity). */
  androidCertSha256: string | undefined;
  /** "<TeamID>.<bundle id>" from the Apple Developer account. */
  iosAppId: string | undefined;
};

/** Access data of the WhatsApp Cloud API (Meta for Developers → your app → WhatsApp). */
export type WhatsAppSettings = {
  accessToken: string | undefined;
  /** Proves that a webhook call comes from Meta; without it every call is refused. */
  appSecret: string | undefined;
  /** Freely chosen text, entered once at Meta when the webhook is set up. */
  verifyToken: string | undefined;
  graphVersion: string;
};

/** Where users can get the mobile app (each link is optional until published). */
export type AppDownloadLinks = {
  playStoreUrl: string | undefined;
  appStoreUrl: string | undefined;
  androidApkUrl: string | undefined;
};

export type AppConfig = {
  isProduction: boolean;
  databaseUrl: string | undefined;
  /** Path to the database server's CA certificate (Supabase: "Download certificate"); enables full TLS verification. */
  databaseSslCaPath: string | undefined;
  /** Connections one server keeps open to PostgreSQL. */
  databasePoolSize: number;
  pgliteDataDir: string;
  sessionSecret: string;
  demoMode: boolean;
  anthropicApiKey: string | undefined;
  anthropicModel: string;
  /** Google Gemini; used only when no Anthropic key is set. */
  geminiApiKey: string | undefined;
  geminiModel: string;
  /** Contact person shown to every customer; null = the box is hidden. */
  contact: ContactDTO | null;
  /** Ghostscript executable (gswin64c.exe / gs) for shrinking PDFs; undefined = Brotli only. */
  ghostscriptPath: string | undefined;
  /** Public address of the portal, used in invitation e-mails. */
  publicAppUrl: string;
  /** Mailbox used for sending (TLS port); preferred over Resend. Without both, e-mails are only written to the log. */
  smtp: SmtpSettings | undefined;
  /** Resend.com API key. */
  resendApiKey: string | undefined;
  mailFrom: string;
  whatsapp: WhatsAppSettings;
  appDownloads: AppDownloadLinks;
  nativeApp: NativeAppIdentity;
};

let cached: AppConfig | null = null;

/**
 * Parses and validates `process.env` once and returns the typed configuration.
 * Throws at start-up in production when a required secret is missing, so a
 * misconfigured deployment fails loudly instead of running insecurely.
 */
export function getConfig(): AppConfig {
  if (cached) return cached;
  const env = envSchema.parse(process.env);
  const isProduction = env.NODE_ENV === "production";

  if (isProduction && (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32)) {
    throw new Error("SESSION_SECRET must be set to at least 32 characters in production.");
  }

  cached = {
    isProduction,
    databaseUrl: env.DATABASE_URL,
    databaseSslCaPath: env.DATABASE_SSL_CA,
    databasePoolSize: env.DATABASE_POOL_SIZE,
    pgliteDataDir: env.PGLITE_DATA_DIR,
    sessionSecret: env.SESSION_SECRET ?? DEV_SESSION_SECRET,
    demoMode: env.DEMO_MODE,
    anthropicApiKey: env.ANTHROPIC_API_KEY,
    anthropicModel: env.ANTHROPIC_MODEL,
    geminiApiKey: env.GEMINI_API_KEY,
    geminiModel: env.GEMINI_MODEL,
    contact: env.CONTACT_NAME
      ? { name: env.CONTACT_NAME, role: env.CONTACT_ROLE, phone: env.CONTACT_PHONE, email: env.CONTACT_EMAIL }
      : env.DEMO_MODE !== false
        ? DEMO_CONTACT
        : null,
    ghostscriptPath: env.GHOSTSCRIPT_PATH,
    publicAppUrl: (env.PUBLIC_APP_URL ?? env.RENDER_EXTERNAL_URL ?? "http://localhost:3000").replace(/\/$/, ""),
    smtp:
      env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASSWORD
        ? { host: env.SMTP_HOST, port: env.SMTP_PORT, user: env.SMTP_USER, password: env.SMTP_PASSWORD }
        : undefined,
    resendApiKey: env.RESEND_API_KEY,
    mailFrom: env.MAIL_FROM ?? `LORE Energy <${env.SMTP_USER ?? "portal@lore-energy.de"}>`,
    whatsapp: {
      accessToken: env.WHATSAPP_ACCESS_TOKEN,
      appSecret: env.WHATSAPP_APP_SECRET,
      verifyToken: env.WHATSAPP_VERIFY_TOKEN,
      graphVersion: env.WHATSAPP_GRAPH_VERSION,
    },
    appDownloads: {
      playStoreUrl: env.PLAY_STORE_URL,
      appStoreUrl: env.APP_STORE_URL,
      androidApkUrl: env.ANDROID_APK_URL,
    },
    nativeApp: {
      androidPackage: env.ANDROID_PACKAGE,
      androidCertSha256: env.ANDROID_CERT_SHA256,
      iosAppId: env.IOS_APP_ID,
    },
  };
  return cached;
}

/** Test helper: replaces the configuration for the duration of a test. */
export function overrideConfigForTests(patch: Partial<AppConfig>): void {
  cached = { ...getConfig(), ...patch };
}
