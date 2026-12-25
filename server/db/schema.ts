/**
 * Database schema (PostgreSQL, via Drizzle ORM).
 *
 * Multi-tenancy: every customer company is a `tenants` row and every business
 * table carries `tenant_id`. Services always filter by the tenant of the
 * signed-in user, so one customer can never read another customer's data.
 *
 * Row Level Security (`.enableRLS()`) is switched on for every table. The
 * portal's server connects as the table owner, which RLS does not restrict,
 * so nothing changes for the app. On Supabase it closes the automatic public
 * REST API (anon/authenticated keys), which would otherwise expose all rows.
 *
 * After changing this file run `npm run db:generate` to create a migration.
 */
import { relations } from "drizzle-orm";
import {
  boolean,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { SupplyPointInput } from "@/server/services/inputs";
import type { EmployeeRights, QuotaRequestStatus, ReadingKind, ReadingSource } from "@/shared/domain";

/** Raw bytes (Postgres `bytea`); used for the compressed uploads in `stored_files`. */
const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({ dataType: () => "bytea" });

// ── SaaS: plans, tenants, subscriptions ─────────────────────────────────────

/** A sellable price plan (limits are enforced by the services). */
export const plans = pgTable("plans", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  /** Price in euro cents per month, net. */
  monthlyPriceCents: integer("monthly_price_cents").notNull(),
  /** Zählpunkte (= supply contracts) the customer may manage. */
  maxMeters: integer("max_meters").notNull(),
  /** Login accounts of the customer company in total (admin, users, employees, open invitations). */
  maxUsers: integer("max_users").notNull(),
}).enableRLS();

/** A customer company (= one SaaS tenant). */
export const tenants = pgTable("tenants", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  /** Logo as data URL. Move to object storage (S3/R2) once logos get large. */
  logo: text("logo").notNull().default(""),
  planId: text("plan_id").notNull().references(() => plans.id),
  /** Zählpunkte LORE approved on top of the plan (paid extra, see meter_quota_requests). */
  extraMeters: integer("extra_meters").notNull().default(0),
  /** Marks the tenant that the demo reset button may wipe. */
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

/**
 * A customer asks for more Zählpunkte than the plan includes (they cost
 * extra). LORE approves or declines; an approval raises `tenants.extra_meters`.
 * `seen_at` is set when the customer has read LORE's answer.
 */
export const meterQuotaRequests = pgTable(
  "meter_quota_requests",
  {
    id: serial("id").primaryKey(),
    tenantId: integer("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    extraMeters: integer("extra_meters").notNull(),
    message: text("message").notNull().default(""),
    status: text("status").$type<QuotaRequestStatus>().notNull().default("offen"),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    decidedBy: integer("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    seenAt: timestamp("seen_at", { withTimezone: true }),
  },
  (t) => [index("meter_quota_requests_tenant_idx").on(t.tenantId)],
).enableRLS();

/** Invoices LORE sends to the tenant for the subscription. */
export const platformInvoices = pgTable("platform_invoices", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  number: text("number").notNull().unique(),
  issuedOn: date("issued_on", { mode: "date" }).notNull(),
  period: text("period").notNull(),
  service: text("service").notNull(),
  amountCents: integer("amount_cents").notNull(),
  state: text("state").notNull(),
}).enableRLS();

// ── Identity & access ───────────────────────────────────────────────────────

/**
 * customer       – regular customer user, permissions from `customer_role`
 * customer_admin – manages company profile and employee accounts
 * employee       – extra account created by the admin, permissions from `rights`
 * lore_staff     – LORE service team, works across tenants
 */
export const accountTypeEnum = pgEnum("account_type", ["customer", "customer_admin", "employee", "lore_staff"]);

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    /** NULL for LORE staff, who are not bound to one customer. */
    tenantId: integer("tenant_id").references(() => tenants.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    /** scrypt hash (see server/auth/password.ts). NULL = cannot log in with a password. */
    passwordHash: text("password_hash"),
    accountType: accountTypeEnum("account_type").notNull(),
    customerRole: text("customer_role").notNull().default("Administrator"),
    rights: jsonb("rights").$type<EmployeeRights>(),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("users_email_unique").on(t.email)],
).enableRLS();

/** What a one-time link is for. */
export type LinkPurpose = "invitation" | "password_reset";

/**
 * One-time links to choose a password (invitation or "Passwort vergessen").
 * The e-mail contains the random token, the database only its SHA-256 hash,
 * so a database leak cannot be used to log in.
 */
export const invitations = pgTable("invitations", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  purpose: text("purpose").$type<LinkPurpose>().notNull().default("invitation"),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

// ── Energy portfolio ────────────────────────────────────────────────────────

/** A legal entity (Gesellschaft) of the customer that receives energy bills. */
export const legalEntities = pgTable(
  "legal_entities",
  {
    id: serial("id").primaryKey(),
    tenantId: integer("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    address: text("address").notNull(),
    /** Names of the locations billed to this entity. */
    sites: text("sites").array().notNull().default([]),
    meters: integer("meters").notNull().default(0),
  },
  (t) => [index("legal_entities_tenant_idx").on(t.tenantId)],
).enableRLS();

/**
 * A building / object of the customer. Meters, contracts, monthly cost and the
 * next deadline are NOT stored here: they are calculated from `contracts`
 * (see server/portfolio/PortfolioFigures.ts), so they can never be out of date.
 */
export const locations = pgTable(
  "locations",
  {
    id: serial("id").primaryKey(),
    tenantId: integer("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    address: text("address").notNull().default(""),
    costCenter: text("cost_center").notNull().default(""),
    notes: text("notes").notNull().default(""),
    contact: text("contact").notNull().default(""),
    phone: text("phone").notNull().default(""),
    email: text("email").notNull().default(""),
  },
  (t) => [index("locations_tenant_idx").on(t.tenantId)],
).enableRLS();

/**
 * One supply contract = one meter (Zählpunkt).
 * Prices/dates are stored as entered text because the portal accepts values
 * such as "Offen" or "Aus Rechnung prüfen" until LORE has verified them.
 */
export const contracts = pgTable(
  "contracts",
  {
    id: serial("id").primaryKey(),
    tenantId: integer("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    number: text("number").notNull(),
    site: text("site").notNull(),
    address: text("address").notNull().default(""),
    type: text("type").notNull(),
    provider: text("provider").notNull().default(""),
    meter: text("meter").notNull(),
    malo: text("malo").notNull().default(""),
    price: text("price").notNull().default(""),
    base: text("base").notNull().default(""),
    consumption: text("consumption").notNull().default(""),
    cost: text("cost").notNull().default(""),
    start: text("start").notNull().default(""),
    end: text("end").notNull().default(""),
    cancellation: text("cancellation").notNull().default(""),
    status: text("status").notNull().default("Aktiv"),
  },
  (t) => [
    index("contracts_tenant_idx").on(t.tenantId),
    uniqueIndex("contracts_tenant_meter_unique").on(t.tenantId, t.meter),
  ],
).enableRLS();

/** Customer documents (annual bills, payment plans …). */
export const invoices = pgTable(
  "invoices",
  {
    id: serial("id").primaryKey(),
    tenantId: integer("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    file: text("file").notNull(),
    site: text("site").notNull().default(""),
    date: text("date").notNull(),
    amount: text("amount").notNull().default("0,00 €"),
    state: text("state").notNull().default("Neu"),
    /** The contract (meter) the bill belongs to; NULL if unknown or deleted. */
    contractId: integer("contract_id").references(() => contracts.id, { onDelete: "set null" }),
  },
  (t) => [index("invoices_tenant_idx").on(t.tenantId)],
).enableRLS();

/**
 * Uploaded files (meter photos, bills), stored compressed – see
 * server/storage/FileCompressor.ts. Kept in the database so a backup of the
 * database is a backup of everything. When the volume grows, `data` can move
 * to Supabase Storage / S3 without changing the services (only this table).
 */
export const storedFiles = pgTable(
  "stored_files",
  {
    id: serial("id").primaryKey(),
    tenantId: integer("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    /** The meter (contract) the file belongs to; NULL if the meter was deleted. */
    contractId: integer("contract_id").references(() => contracts.id, { onDelete: "set null" }),
    /** The bill this file (or page) belongs to; deleted together with it. */
    invoiceId: integer("invoice_id").references(() => invoices.id, { onDelete: "cascade" }),
    /** "meter_photo", "bill", "evidence" or "letter" (see server/storage/storeFile.ts). */
    kind: text("kind").notNull(),
    /** Shown next to the file; for a letter: its type and the values it changed. */
    note: text("note").notNull().default(""),
    fileName: text("file_name").notNull(),
    /** Media type after unpacking, e.g. "image/webp". */
    mediaType: text("media_type").notNull(),
    /** "identity" = bytes as stored, "br" = Brotli-packed (unpack on download). */
    encoding: text("encoding").notNull(),
    originalBytes: integer("original_bytes").notNull(),
    storedBytes: integer("stored_bytes").notNull(),
    data: bytea("data").notNull(),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("stored_files_tenant_idx").on(t.tenantId, t.contractId)],
).enableRLS();

/**
 * Meter readings (Zählerstände) – from the customer's photos and from the
 * supplier's bills. One row per meter, day and source; a bill imported twice
 * updates its rows instead of duplicating them.
 */
export const meterReadings = pgTable(
  "meter_readings",
  {
    id: serial("id").primaryKey(),
    tenantId: integer("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    contractId: integer("contract_id")
      .notNull()
      .references(() => contracts.id, { onDelete: "cascade" }),
    /** Day of the reading (YYYY-MM-DD). */
    readOn: date("read_on", { mode: "string" }).notNull(),
    /** Reading in the meter's unit (kWh for electricity, m³ for gas). */
    value: doublePrecision("value").notNull(),
    unit: text("unit").notNull().default("kWh"),
    /** OBIS register, e.g. "1.8.0" (consumption) – empty if not visible. */
    register: text("register").notNull().default(""),
    source: text("source").$type<ReadingSource>().notNull(),
    /** Who took the reading and whether it is real or estimated (see shared/domain.ts READING_KINDS). */
    kind: text("kind").$type<ReadingKind>().notNull(),
    /** Bills only: did the supplier use this reading for the invoice? NULL for photos. */
    usedForBilling: boolean("used_for_billing"),
    /** Set when the admin or LORE compared the reading with the bill and confirmed it. */
    checkedAt: timestamp("checked_at", { withTimezone: true }),
    fileId: integer("file_id").references(() => storedFiles.id, { onDelete: "set null" }),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("meter_readings_tenant_idx").on(t.tenantId, t.contractId),
    uniqueIndex("meter_readings_contract_day_source_unique").on(t.contractId, t.readOn, t.source),
  ],
).enableRLS();

/** A customer's request to change a critical contract field; LORE reviews and applies it. */
export const changeRequests = pgTable(
  "change_requests",
  {
    id: serial("id").primaryKey(),
    tenantId: integer("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    number: text("number").notNull(),
    contractNumber: text("contract_number").notNull(),
    site: text("site").notNull(),
    /** Machine key of the contract field (e.g. "price"); NULL for "new meter" requests. */
    fieldKey: text("field_key"),
    field: text("field").notNull(),
    oldValue: text("old_value").notNull(),
    newValue: text("new_value").notNull(),
    reason: text("reason").notNull(),
    urgency: text("urgency").notNull(),
    /** File name of the attached proof; the file itself is `evidenceFileId`. */
    evidence: text("evidence").notNull().default(""),
    evidenceFileId: integer("evidence_file_id").references(() => storedFiles.id, { onDelete: "set null" }),
    /** What LORE wants to know from the customer (status "Rückfrage"). */
    question: text("question").notNull().default(""),
    /** Data of a requested new meter; NULL for changes of an existing contract. */
    supplyPoint: jsonb("supply_point").$type<SupplyPointInput>(),
    assignee: text("assignee").notNull(),
    status: text("status").notNull(),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("change_requests_tenant_idx").on(t.tenantId)],
).enableRLS();

/** Append-only history: who changed what and when. */
export const auditEntries = pgTable(
  "audit_entries",
  {
    id: serial("id").primaryKey(),
    tenantId: integer("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    actorUserId: integer("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    detail: text("detail").notNull(),
    actor: text("actor").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_entries_tenant_idx").on(t.tenantId, t.createdAt)],
).enableRLS();

export const tenantRelations = relations(tenants, ({ one }) => ({
  plan: one(plans, { fields: [tenants.planId], references: [plans.id] }),
}));
