/**
 * The HTTP interface as an attacker sees it: every address of /api is called
 * without a login, from a foreign website and with the ids of another customer.
 * New routes are picked up automatically.
 */
import { readFileSync } from "node:fs";
import { eq, getTableColumns, getTableName } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it } from "vitest";
import { hashPassword } from "@/server/auth/password";
import { overrideConfigForTests } from "@/server/config/env";
import * as schema from "@/server/db/schema";
import { DEMO_USERS } from "@/server/db/seed";
import { createTestApp, type TestApp } from "./helpers";

type Handler = (request: NextRequest, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
type Call = { method: string; path: string; cookie?: string; body?: unknown; headers?: Record<string, string> };

const METHODS = ["GET", "POST", "PUT", "DELETE"];
const PASSWORD = "sicheres-passwort";
/** Open without a login on purpose; the webhook checks Meta's signature instead (whatsapp.test.ts). */
const PUBLIC = [
  "/api/invitations/[token]",
  "/api/invitations/[token]/accept",
  "/api/password-reset",
  "/api/session/admin-login",
  "/api/session/demo",
  "/api/session/login",
  "/api/session/logout",
  "/api/setup",
  "/api/whatsapp/webhook",
];

/** "/api/contracts/[id]" → its handlers by HTTP method. */
const routes = new Map(
  Object.entries(import.meta.glob("../app/api/**/route.ts", { eager: true }) as Record<string, Record<string, Handler>>).map(([file, handlers]) => [
    file.replace("../app", "").replace("/route.ts", ""),
    handlers,
  ]),
);
/** Every method of every route. */
const endpoints = [...routes].flatMap(([path, handlers]) => METHODS.filter((method) => handlers[method]).map((method) => ({ method, path })));

/** Calls a handler the way Next.js does; `path` is an address such as /api/contracts/7. */
async function call({ method, path, cookie, body, headers }: Call): Promise<Response> {
  const parts = path.split("/");
  for (const [pattern, handlers] of routes) {
    const names = pattern.split("/");
    if (names.length !== parts.length || !names.every((name, i) => name === parts[i] || name.startsWith("["))) continue;
    if (!handlers[method]) continue;
    const params = Object.fromEntries(names.flatMap((name, i) => (name.startsWith("[") ? [[name.slice(1, -1), parts[i]]] : [])));
    const request = new NextRequest(`https://portal.example.test${path}`, {
      method,
      headers: { ...(cookie ? { cookie: `lore_session=${cookie}` } : {}), ...headers },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    return handlers[method](request, { params: Promise.resolve(params) });
  }
  throw new Error(`No route for ${method} ${path}`);
}

describe("API", () => {
  let app: TestApp;
  let adminCookie: string;
  let serviceCookie: string;
  /** The other customer and one row of every kind that belongs to it. */
  let foreign: { tenantId: number; contract: number; location: number; invoice: number; file: number; photo: number; billed: number; request: number; quota: number; dispatch: number; mandate: number; contact: number; message: number; employee: number };

  /** Everything stored for the other customer, to prove that nothing changed. */
  const foreignData = async () => {
    const rows: Record<string, unknown> = {};
    for (const table of Object.values(schema)) {
      if (!(table instanceof PgTable)) continue;
      const { id, tenantId } = getTableColumns(table) as Partial<Pick<typeof schema.contracts, "id" | "tenantId">>;
      if (id && tenantId) rows[getTableName(table)] = await app.db.select().from(table).where(eq(tenantId, foreign.tenantId)).orderBy(id);
    }
    return rows;
  };

  beforeAll(async () => {
    app = await createTestApp({ demoMode: false });
    overrideConfigForTests({ demoMode: false });
    (globalThis as { __loreServices?: unknown }).__loreServices = Promise.resolve(app.services);
    await app.db.update(schema.users).set({ passwordHash: await hashPassword(PASSWORD) });
    adminCookie = await app.services.auth.loginWithPassword(DEMO_USERS.admin.email, PASSWORD);
    serviceCookie = await app.services.auth.loginWithPassword(DEMO_USERS.service.email, PASSWORD);

    const first = async (query: Promise<{ id: number }[]>) => (await query)[0].id;
    const [{ planId }] = await app.db.select().from(schema.tenants).limit(1);
    const tenantId = await first(app.db.insert(schema.tenants).values({ name: "Andere GmbH", planId }).returning());
    const t = { tenantId };
    const site = "Fremdes Haus";
    const location = await first(app.db.insert(schema.locations).values({ ...t, name: site, address: "Nebenweg 1, Kassel" }).returning());
    const contract = await first(app.db.insert(schema.contracts).values({ ...t, number: "X-1", site, type: "Strom", meter: "FREMD1", gridEmail: "netz@example.com" }).returning());
    const invoice = await first(app.db.insert(schema.invoices).values({ ...t, file: "Fremde Rechnung", site, date: "01.10.2026", amount: "1 €", state: "Neu" }).returning());
    const data = Buffer.from("geheim");
    const fileValues = { ...t, contractId: contract, fileName: "geheim.pdf", mediaType: "application/pdf", encoding: "identity", originalBytes: 6, storedBytes: 6, data };
    const file = await first(app.db.insert(schema.storedFiles).values({ ...fileValues, kind: "letter" }).returning());
    await app.db.insert(schema.storedFiles).values({ ...fileValues, kind: "bill", invoiceId: invoice });
    const reading = { ...t, contractId: contract, value: 100, unit: "kWh", register: "" };
    foreign = {
      tenantId, contract, location, invoice, file,
      photo: await first(app.db.insert(schema.meterReadings).values({ ...reading, readOn: "2026-10-01", source: "foto", kind: "foto" }).returning()),
      billed: await first(app.db.insert(schema.meterReadings).values({ ...reading, readOn: "2026-10-02", source: "rechnung", kind: "unbekannt" }).returning()),
      request: await first(app.db.insert(schema.changeRequests).values({ ...t, number: "AN-X", contractNumber: "X-1", site, field: "Anbieter", oldValue: "a", newValue: "b", reason: "", urgency: "Normal", evidence: "", assignee: "LORE", status: "Eingereicht" }).returning()),
      quota: await first(app.db.insert(schema.meterQuotaRequests).values({ ...t, extraMeters: 5 }).returning()),
      dispatch: await first(app.db.insert(schema.dispatches).values({ ...t, kind: "zaehlerstand", contractId: contract, recipient: "netz@example.com", subject: "Stand", body: "" }).returning()),
      mandate: await first(app.db.insert(schema.powersOfAttorney).values({ ...t, locationId: location, fileId: file, signerName: "A", signerRole: "B" }).returning()),
      contact: await first(app.db.insert(schema.whatsappContacts).values({ ...t, name: "Fremd", role: "Hausmeister", phone: "4915100000001" }).returning()),
      message: await first(app.db.insert(schema.whatsappMessages).values({ ...t, messageId: "fremd-1", sender: "Fremd", phone: "4915100000001", status: "rueckfrage" }).returning()),
      employee: await first(app.db.insert(schema.users).values({ ...t, email: "fremd@example.com", firstName: "F", lastName: "R", accountType: "employee" }).returning()),
    };
  });

  it("refuses every address without a login", async () => {
    expect(endpoints.length).toBeGreaterThan(55);
    for (const { method, path } of endpoints.filter((endpoint) => !PUBLIC.includes(endpoint.path))) {
      const answer = await call({ method, path: path.replace("[id]", "1"), body: method === "GET" ? undefined : {} });
      expect(answer.status, `${method} ${path}`).toBe(401);
    }
  });

  it("refuses forged and manipulated session cookies", async () => {
    const [payload, signature] = adminCookie.split(".");
    const changed = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, "base64url").toString()), uid: 1 })).toString("base64url");
    for (const cookie of [`${changed}.${signature}`, `${payload}.`, payload, "x.y", `${payload}.${signature.slice(0, -2)}AA`]) {
      expect((await call({ method: "GET", path: "/api/portal", cookie })).status, cookie.slice(0, 12)).toBe(401);
    }
    expect((await call({ method: "GET", path: "/api/portal", cookie: adminCookie })).status).toBe(200);
  });

  it("refuses changes started by a foreign website", async () => {
    const headers = { "sec-fetch-site": "cross-site" };
    for (const { method, path } of endpoints.filter((endpoint) => endpoint.method !== "GET" && endpoint.path !== "/api/whatsapp/webhook")) {
      const answer = await call({ method, path: path.replace("[id]", "1"), cookie: adminCookie, headers, body: {} });
      expect(answer.status, `${method} ${path}`).toBe(403);
    }
  });

  it("never lets a customer or the LORE view of one customer reach another customer's data", async () => {
    const terms = { address: "Nebenweg 1", type: "Strom", meter: "NEU1", provider: "EVD" };
    const f = foreign;
    const attacks: Omit<Call, "cookie">[] = [
      { method: "PUT", path: `/api/contracts/${f.contract}`, body: { ...terms, number: "X", site: "Fremdes Haus" } },
      { method: "DELETE", path: `/api/contracts/${f.contract}` },
      { method: "PUT", path: `/api/contracts/${f.contract}/grid-operator`, body: { gridOperator: "N", gridEmail: "angriff@example.com" } },
      { method: "POST", path: `/api/contracts/${f.contract}/send-reading` },
      { method: "PUT", path: `/api/locations/${f.location}`, body: { name: "Übernommen" } },
      { method: "DELETE", path: `/api/locations/${f.location}` },
      { method: "GET", path: `/api/files/${f.file}` },
      { method: "DELETE", path: `/api/files/${f.file}` },
      { method: "GET", path: `/api/invoices/${f.invoice}/pdf` },
      { method: "PUT", path: `/api/invoices/${f.invoice}`, body: { file: "Übernommen" } },
      { method: "DELETE", path: `/api/invoices/${f.invoice}` },
      { method: "POST", path: `/api/invoices/${f.invoice}/send` },
      { method: "POST", path: `/api/invoices/${f.invoice}/send-bill` },
      { method: "PUT", path: `/api/meter-readings/${f.photo}`, body: { value: 1 } },
      { method: "DELETE", path: `/api/meter-readings/${f.photo}` },
      { method: "POST", path: `/api/meter-readings/${f.billed}/check`, body: { kind: "kunde", value: 1, billCorrect: true } },
      { method: "DELETE", path: `/api/change-requests/${f.request}` },
      { method: "POST", path: `/api/change-requests/${f.request}/advance` },
      { method: "POST", path: `/api/change-requests/${f.request}/question`, body: { question: "?" } },
      { method: "PUT", path: `/api/change-requests/${f.request}/supply-point`, body: terms },
      { method: "POST", path: "/api/change-requests", body: { contractId: f.contract, field: "provider", newValue: "x" } },
      { method: "POST", path: "/api/change-requests/offers", body: { contractIds: [f.contract] } },
      { method: "POST", path: `/api/dispatches/${f.dispatch}`, body: { action: "bestaetigen" } },
      { method: "POST", path: "/api/powers-of-attorney", body: { locationId: f.location, signerName: "A", signerRole: "B", signature: "data:image/png;base64,AAAA" } },
      { method: "DELETE", path: `/api/powers-of-attorney/${f.mandate}` },
      { method: "PUT", path: "/api/whatsapp/contacts", body: { id: f.contact, name: "X", role: "Hausmeister", phone: "0151 23456789" } },
      { method: "DELETE", path: `/api/whatsapp/contacts/${f.contact}` },
      { method: "POST", path: `/api/whatsapp/messages/${f.message}`, body: { contractId: f.contract } },
      { method: "DELETE", path: `/api/whatsapp/messages/${f.message}` },
      { method: "PUT", path: "/api/employees", body: { id: f.employee, firstName: "X", lastName: "Y", email: "x@example.com", password: "", active: true, rights: { role: "Buchhaltung", dashboard: true, contractsView: true, contractsEdit: false, invoicesView: true, invoicesUpload: true, aiUse: true, settingsView: false, meterPhotos: false, requests: false, locationIds: null } } },
      { method: "POST", path: `/api/meter-quota/requests/${f.quota}/dismiss` },
    ];
    // Every address with an id has to be in the list above; /decide belongs to LORE, which decides for all customers.
    const attacked = new Set(attacks.map(({ method, path }) => `${method} ${path.replace(/\/\d+/, "/[id]")}`));
    const withId = endpoints.filter(({ path }) => path.includes("[id]") && !path.endsWith("/decide")).map(({ method, path }) => `${method} ${path}`);
    expect(withId.filter((endpoint) => !attacked.has(endpoint))).toEqual([]);

    const before = await foreignData();
    for (const attack of attacks) {
      for (const [who, cookie] of Object.entries({ admin: adminCookie, service: serviceCookie })) {
        const answer = await call({ ...attack, cookie });
        const text = await answer.text();
        expect([403, 404], `${who}: ${attack.method} ${attack.path} → ${answer.status} ${text.slice(0, 120)}`).toContain(answer.status);
        expect(text).not.toContain("geheim");
      }
    }
    expect(await foreignData()).toEqual(before);
  });

  it("shows nothing of another customer in the portal data", async () => {
    const text = await (await call({ method: "GET", path: "/api/portal", cookie: adminCookie })).text();
    expect(text).not.toMatch(/Andere GmbH|FREMD1|Fremde Rechnung|fremd@example\.com|scrypt\$/);
  });

  it("keeps LORE's own actions away from customers", async () => {
    for (const [method, path, body] of [
      ["POST", `/api/meter-quota/requests/${foreign.quota}/decide`, { approve: true }],
      ["POST", "/api/session/tenant", { tenantId: foreign.tenantId }],
      ["POST", "/api/session/view", { accessMode: "service", tenantId: foreign.tenantId }],
      ["POST", "/api/session/demo", { accessMode: "service" }],
      ["POST", "/api/invitations/customers", { company: "X", firstName: "A", lastName: "B", email: "neu@example.com", planId: "meters-20" }],
      ["POST", "/api/password-reset/customer-link", undefined],
      ["PUT", "/api/whatsapp/number", { number: "", phoneId: "" }],
      ["POST", "/api/demo/reset", undefined],
    ] as const) {
      expect((await call({ method, path, body, cookie: adminCookie })).status, path).toBe(403);
    }
  });

  it("answers broken, oversized and hostile input with a clear error", async () => {
    const status = async (body: unknown, path = "/api/contracts", method = "POST") => (await call({ method, path, body, cookie: serviceCookie })).status;
    expect(await status("{kaputt")).toBe(400);
    expect(await status("null")).toBe(400);
    expect(await status({ number: { $gt: "" }, site: [], meter: 1 })).toBe(400);
    expect(await status("x".repeat(3_000_001))).toBe(400);
    for (const id of ["0", "-1", "1.5", "abc", "1;drop table users"]) expect(await status(undefined, `/api/contracts/${encodeURIComponent(id)}`, "DELETE"), id).toBe(400);
    const injection = "'; DROP TABLE users; --";
    expect((await call({ method: "POST", path: "/api/session/login", body: { email: `a${injection}@example.com`, password: injection } })).status).toBeGreaterThanOrEqual(400);
    expect((await app.db.select().from(schema.users)).length).toBeGreaterThan(0);
  });

  it("sets a login cookie that scripts cannot read and clears it on logout", async () => {
    const login = await call({ method: "POST", path: "/api/session/login", body: { email: DEMO_USERS.admin.email, password: PASSWORD } });
    expect(login.status).toBe(200);
    expect(login.headers.get("set-cookie")).toMatch(/lore_session=.+HttpOnly.*SameSite=lax/i);
    expect((await call({ method: "POST", path: "/api/session/logout" })).headers.get("set-cookie")).toMatch(/Max-Age=0/i);
  });

  it("has a route for every request the portal sends", () => {
    const source = readFileSync("frontend/api/portalApi.ts", "utf8");
    const used = [...source.matchAll(/request<[^(]*>\("(\w+)", ["`]([^"`]+)["`]/g)].map(([, method, path]) => ({ method, path: path.replace(/\$\{[^}]*\}+/g, "1") }));
    expect(used.length).toBeGreaterThan(45);
    const patterns = endpoints.map(({ method, path }) => new RegExp(`^${method} ${path.replace(/\[\w+\]/g, "[^/]+")}$`));
    expect(used.filter(({ method, path }) => !patterns.some((pattern) => pattern.test(`${method} ${path}`)))).toEqual([]);
  });
});
