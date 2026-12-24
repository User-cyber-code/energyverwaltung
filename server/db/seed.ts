/**
 * Demo data: the sample portfolio that used to be hard-coded in the UI.
 *
 * `seedDemoData` runs on an empty database; `resetDemoTenant` restores the
 * demo tenant to this state (button "Demodaten zurücksetzen").
 */
import { and, eq } from "drizzle-orm";
import { PLAN_CATALOG, type PlanId } from "@/shared/plans";
import type { Database } from "./client";
import {
  auditEntries,
  changeRequests,
  contracts,
  invoices,
  legalEntities,
  locations,
  meterReadings,
  plans,
  platformInvoices,
  storedFiles,
  meterQuotaRequests,
  tenants,
  users,
} from "./schema";

export const DEMO_TENANT_NAME = "Muster Immobilien GmbH";
const DEMO_PLAN_ID: PlanId = "meters-100";
export const DEMO_USERS = {
  customer: { email: "max@muster-immobilien.de", firstName: "Max", lastName: "Mustermann" },
  admin: { email: "admin@muster-immobilien.de", firstName: "Kunden", lastName: "Admin" },
  service: { email: "sarah.klein@lore-energy.de", firstName: "Sarah", lastName: "Klein" },
} as const;

/** Inserts or updates every plan of the catalogue (idempotent). */
export async function seedPlans(db: Database): Promise<void> {
  for (const plan of PLAN_CATALOG) {
    await db.insert(plans).values(plan).onConflictDoUpdate({ target: plans.id, set: plan });
  }
}

/** Creates plans, the demo tenant, its users and portfolio – only if no tenant exists yet. */
export async function seedDemoData(db: Database): Promise<void> {
  await seedPlans(db);
  const existing = await db.select({ id: tenants.id }).from(tenants).limit(1);
  if (existing.length > 0) return;

  await db.transaction(async (tx) => {
    const [tenant] = await tx
      .insert(tenants)
      .values({ name: DEMO_TENANT_NAME, planId: DEMO_PLAN_ID, isDemo: true })
      .returning({ id: tenants.id });

    await tx.insert(users).values([
      { ...DEMO_USERS.customer, tenantId: tenant.id, accountType: "customer", customerRole: "Administrator" },
      { ...DEMO_USERS.admin, tenantId: tenant.id, accountType: "customer_admin" },
      { ...DEMO_USERS.service, tenantId: null, accountType: "lore_staff" },
    ]);
    await insertDemoPortfolio(tx as unknown as Database, tenant.id);
  });
}

/**
 * Wipes all business data and employee accounts of the demo tenant and
 * re-inserts the sample portfolio. Demo login users are kept.
 */
export async function resetDemoTenant(db: Database, tenantId: number): Promise<void> {
  await db.transaction(async (tx) => {
    // Readings and stored photos/bills first: they point at the contracts.
    for (const table of [meterReadings, storedFiles, meterQuotaRequests, auditEntries, changeRequests, invoices, contracts, locations, legalEntities, platformInvoices]) {
      await tx.delete(table).where(eq(table.tenantId, tenantId));
    }
    await tx.delete(users).where(and(eq(users.tenantId, tenantId), eq(users.accountType, "employee")));
    await tx.update(tenants).set({ name: DEMO_TENANT_NAME, logo: "", planId: DEMO_PLAN_ID, extraMeters: 0 }).where(eq(tenants.id, tenantId));
    await tx
      .update(users)
      .set({ customerRole: "Administrator" })
      .where(eq(users.email, DEMO_USERS.customer.email));
    await insertDemoPortfolio(tx as unknown as Database, tenantId);
  });
}

/** Inserts the sample locations, contracts, documents, requests and history. */
async function insertDemoPortfolio(db: Database, tenantId: number): Promise<void> {
  const t = { tenantId };

  // Only the editable data – meters, cost and deadlines follow from the contracts below.
  await db.insert(locations).values([
    { ...t, name: "Wohnpark Wesertor", address: "Mönchebergstraße 12–18, Kassel", costCenter: "KST-1001", notes: "Hauptobjekt Nordhessen", contact: "Anna Weber", phone: "0561 220 18 40", email: "anna.weber@muster-immobilien.de" },
    { ...t, name: "WEG Hannoversche Straße 87", address: "34266 Niestetal", costCenter: "KST-1002", notes: "WEG-Verwaltung", contact: "Max Mustermann", phone: "0561 123 45 67", email: "max@muster-immobilien.de" },
    { ...t, name: "Seniorenresidenz Aue", address: "Frankfurter Straße 211, Kassel", costCenter: "KST-2001", notes: "Pflegeportfolio", contact: "Julia Berg", phone: "0561 880 72 10", email: "julia.berg@seniorenresidenz.de" },
    { ...t, name: "Bäckerei Filialverbund Nord", address: "7 Standorte · Region Nordhessen", costCenter: "KST-3001", notes: "Filialverbund mit sieben Standorten", contact: "Daniel Koch", phone: "0561 410 29 60", email: "daniel.koch@baeckerei-nord.de" },
    { ...t, name: "City Fitness Kassel", address: "Königsplatz 32, Kassel", costCenter: "KST-4001", notes: "Gewerbemieter, Strom über Eigentümer", contact: "Leonie Schulz", phone: "0561 702 33 15", email: "leonie.schulz@cityfitness-kassel.de" },
  ]);

  await db.insert(contracts).values([
    { ...t, number: "LF-2026-1048", site: "Wohnpark Wesertor", address: "Mönchebergstraße 12, Kassel", type: "Strom", provider: "LichtBlick", meter: "DE000145782933", malo: "DE0009824715500000000000000456712", price: "24,18 ct", base: "14,90 €", consumption: "84.200 kWh", cost: "1.712 €", start: "01.01.2025", end: "31.12.2026", cancellation: "30.09.2026", status: "Optimierung möglich" },
    { ...t, number: "LF-2026-0872", site: "WEG Hannoversche Straße 87", address: "Hannoversche Straße 87, Niestetal", type: "Wärmepumpe", provider: "E.ON", meter: "DE000285901447", malo: "DE0003675291800000000000000124789", price: "21,04 ct", base: "12,50 €", consumption: "61.480 kWh", cost: "1.090 €", start: "01.07.2025", end: "30.06.2027", cancellation: "31.03.2027", status: "Aktiv" },
    { ...t, number: "LF-2025-2141", site: "Seniorenresidenz Aue", address: "Frankfurter Straße 211, Kassel", type: "Gas", provider: "Vattenfall", meter: "DE700381024155", malo: "DE7002198301200000000000000782145", price: "8,72 ct", base: "19,80 €", consumption: "392.100 kWh", cost: "2.920 €", start: "01.04.2025", end: "31.03.2027", cancellation: "31.12.2026", status: "Aktiv" },
    { ...t, number: "LF-2026-1190", site: "City Fitness Kassel", address: "Königsplatz 32, Kassel", type: "Strom", provider: "EnBW", meter: "DE000992481022", malo: "DE0005720184600000000000000349821", price: "25,62 ct", base: "16,40 €", consumption: "72.640 kWh", cost: "1.568 €", start: "01.02.2026", end: "31.01.2028", cancellation: "31.10.2027", status: "Aktiv" },
    { ...t, number: "LF-2026-1204", site: "Bäckerei Filialverbund Nord", address: "Holländische Straße 74, Kassel", type: "Strom", provider: "eprimo", meter: "DE000447120983", malo: "DE0001124763900000000000000567320", price: "26,11 ct", base: "13,90 €", consumption: "48.390 kWh", cost: "1.066 €", start: "01.03.2026", end: "28.02.2027", cancellation: "30.11.2026", status: "Kündigung prüfen" },
    { ...t, number: "LF-2025-1842", site: "Wohnpark Wesertor", address: "Mönchebergstraße 14, Kassel", type: "Gas", provider: "Mainova", meter: "DE700871244908", malo: "DE7007736412900000000000000981234", price: "9,04 ct", base: "18,20 €", consumption: "226.800 kWh", cost: "1.728 €", start: "01.10.2025", end: "30.09.2027", cancellation: "30.06.2027", status: "Aktiv" },
    { ...t, number: "LF-2026-1318", site: "Seniorenresidenz Aue", address: "Frankfurter Straße 211, Kassel", type: "Strom", provider: "E.ON", meter: "DE000335791047", malo: "DE0000981267400000000000000765412", price: "27,30 ct", base: "17,90 €", consumption: "118.470 kWh", cost: "2.714 €", start: "01.05.2026", end: "30.04.2027", cancellation: "31.01.2027", status: "Klärfall" },
    { ...t, number: "LF-2025-2297", site: "WEG Hannoversche Straße 87", address: "Hannoversche Straße 87, Niestetal", type: "Allgemeinstrom", provider: "LichtBlick", meter: "DE000610298114", malo: "DE0004218697300000000000000213498", price: "23,89 ct", base: "14,90 €", consumption: "19.820 kWh", cost: "412 €", start: "01.01.2026", end: "31.12.2027", cancellation: "30.09.2027", status: "Aktiv" },
    { ...t, number: "LF-2026-1402", site: "Bäckerei Filialverbund Nord", address: "Leipziger Straße 168, Kassel", type: "Gas", provider: "Vattenfall", meter: "DE700661903472", malo: "DE7002381904500000000000000671248", price: "8,95 ct", base: "20,40 €", consumption: "142.300 kWh", cost: "1.084 €", start: "01.06.2026", end: "31.05.2027", cancellation: "28.02.2027", status: "Aktiv" },
  ]);

  await db.insert(invoices).values([
    { ...t, file: "Jahresabrechnung Strom 2025", site: "Wohnpark Wesertor", date: "12.02.2026", amount: "74.280,22 €", state: "Geprüft" },
    { ...t, file: "Jahresabrechnung Wärmepumpe 2025", site: "WEG Hannoversche Straße 87", date: "28.01.2026", amount: "31.844,90 €", state: "Geprüft" },
    { ...t, file: "Abschlagsplan Gas 2026", site: "Seniorenresidenz Aue", date: "14.01.2026", amount: "9.870,00 €", state: "Neu" },
  ]);

  await db.insert(legalEntities).values([
    { ...t, code: "GE-001", name: "Muster Immobilien GmbH", email: "abrechnung@muster-immobilien.de", address: "Friedrichsplatz 8, 34117 Kassel", sites: ["Wohnpark Wesertor", "WEG Hannoversche Straße 87"], meters: 4 },
    { ...t, code: "GE-002", name: "Seniorenresidenz Aue GmbH", email: "buchhaltung@seniorenresidenz-aue.de", address: "Frankfurter Straße 211, 34134 Kassel", sites: ["Seniorenresidenz Aue"], meters: 2 },
    { ...t, code: "GE-003", name: "Bäckerei Nord Betriebs GmbH", email: "abrechnung@baeckerei-nord.de", address: "Holländische Straße 74, 34127 Kassel", sites: ["Bäckerei Filialverbund Nord"], meters: 2 },
  ]);

  // Times are Europe/Berlin summer time (UTC+2), stored as UTC.
  await db.insert(changeRequests).values([
    { ...t, number: "AN-2026-014", contractNumber: "LF-2026-1048", site: "Wohnpark Wesertor", fieldKey: "price", field: "Arbeitspreis", oldValue: "24,18 ct/kWh", newValue: "22,91 ct/kWh", reason: "Neue Vertragsbestätigung des Versorgers liegt vor.", urgency: "Dringend", evidence: "Vertragsbestaetigung_LichtBlick.pdf", assignee: "Sarah Klein", status: "In Prüfung", createdAt: new Date("2026-08-31T14:42:00Z") },
    { ...t, number: "AN-2026-013", contractNumber: "LF-2026-0872", site: "WEG Hannoversche Straße 87", fieldKey: "meter", field: "Zählernummer", oldValue: "DE000285901447", newValue: "DE000285901449", reason: "Zählerwechsel laut Übergabeprotokoll.", urgency: "Normal", evidence: "Zaehlerwechsel_Protokoll.pdf", assignee: "LORE Service-Team", status: "Eingereicht", createdAt: new Date("2026-08-30T08:15:00Z") },
  ]);

  await db.insert(auditEntries).values([
    { ...t, title: "Kontaktdaten geändert", detail: "Ansprechpartner Wohnpark Wesertor", actor: "Max Mustermann · Kunde", createdAt: new Date("2026-08-29T07:31:00Z") },
    { ...t, title: "Dokument hochgeladen", detail: "Vertragsbestätigung LichtBlick", actor: "Max Mustermann · Kunde", createdAt: new Date("2026-08-31T14:42:00Z") },
    { ...t, title: "Änderungsantrag in Prüfung", detail: "AN-2026-014 · Arbeitspreis · Wohnpark Wesertor", actor: "Sarah Klein · LORE Service-Team", createdAt: new Date("2026-08-31T15:05:00Z") },
  ]);

  await db.insert(platformInvoices).values([
    { ...t, number: "LR-2026-1208", issuedOn: new Date("2026-12-01"), period: "Dezember 2026", service: "Managed Service · bis 50 Zählpunkte", amountCents: 9900, state: "Bezahlt" },
    { ...t, number: "LR-2026-1104", issuedOn: new Date("2026-11-01"), period: "November 2026", service: "Managed Service · bis 50 Zählpunkte", amountCents: 9900, state: "Bezahlt" },
    { ...t, number: "LR-2026-1002", issuedOn: new Date("2026-10-01"), period: "Oktober 2026", service: "Managed Service · bis 50 Zählpunkte", amountCents: 9900, state: "Bezahlt" },
  ]);
}
