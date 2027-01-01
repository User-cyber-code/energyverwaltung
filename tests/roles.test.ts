/** Who sees and may do what: roles, assigned sites, owner and further admins. */
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Principal } from "@/server/core/principal";
import { users } from "@/server/db/schema";
import { completeRights, DEFAULT_EMPLOYEE_RIGHTS, ROLE_RIGHTS, type EmployeeRights } from "@/shared/domain";
import { createTestApp, expectError, type TestApp } from "./helpers";

let app: TestApp;
let siteId: (name: string) => number;

/** Creates an employee with these rights and returns them as caller. */
async function employee(name: string, rights: EmployeeRights): Promise<Principal> {
  const admin = await app.as("admin");
  const email = `${name.toLowerCase()}@example.com`;
  await app.services.employees.save(admin, { firstName: name, lastName: "Test", email, password: "geheim-123456", active: true, rights });
  return app.services.auth.resolvePrincipal(await app.services.auth.loginWithPassword(email, "geheim-123456"));
}

beforeAll(async () => {
  app = await createTestApp();
  const { locations } = await app.services.portal.snapshot(await app.as("admin"));
  siteId = (name) => locations.find((l) => l.name === name)!.id;
}, 60_000);

describe("employee roles", () => {
  it("shows a caretaker only the assigned site and no bills", async () => {
    const caretaker = await employee("Hausmeister", { ...ROLE_RIGHTS.Hausmeister, role: "Hausmeister", locationIds: [siteId("Wohnpark Elbufer")] });
    const snapshot = await app.services.portal.snapshot(caretaker);
    expect(snapshot.locations.map((l) => l.name)).toEqual(["Wohnpark Elbufer"]);
    expect(new Set(snapshot.contracts.map((c) => c.site))).toEqual(new Set(["Wohnpark Elbufer"]));
    expect(snapshot).toMatchObject({ invoices: [], platformInvoices: [], employees: [], admins: [], audit: [], entities: [] });
    expect(snapshot.changeRequests.every((r) => r.site === "Wohnpark Elbufer")).toBe(true);
  });

  it("refuses other sites, bills and edits on the server as well", async () => {
    const all = await app.services.portal.snapshot(await app.as("admin"));
    const caretaker = await app.services.auth.resolvePrincipal(await app.services.auth.loginWithPassword("hausmeister@example.com", "geheim-123456"));
    const other = all.contracts.find((c) => c.site === "City Fitness Leipzig")!;
    const photo = { name: "digital.png", mediaType: "image/png", bytes: new Uint8Array([1]) };
    expect((await expectError(app.services.readings.recordPhoto(caretaker, photo, { contractId: other.id }))).status).toBe(404);
    expect((await expectError(app.services.invoices.downloadPdf(caretaker, all.invoices[0].id))).status).toBe(403);
    expect((await expectError(app.services.invoices.downloadArchive(caretaker, "alle"))).status).toBe(403);
    expect((await expectError(app.services.contracts.remove(caretaker, all.contracts[0].id))).status).toBe(403);
    expect((await expectError(app.services.dispatches.sendReading(caretaker, all.contracts[0].id))).status).toBe(403);
  });

  it("lets a site manager ask LORE for changes at the own site only", async () => {
    const manager = await employee("Leitung", { ...ROLE_RIGHTS.Standortleitung, role: "Standortleitung", locationIds: [siteId("City Fitness Leipzig")] });
    const { contracts } = await app.services.portal.snapshot(manager);
    const number = await app.services.changeRequests.requestChange(manager, { contractId: contracts[0].id, field: "cost", newValue: "1.500 €", reason: "", urgency: "Normal" });
    expect(number).toMatch(/^AN-\d{4}-\d{3}$/);
    const all = await app.services.portal.snapshot(await app.as("admin"));
    const other = all.contracts.find((c) => c.site === "Wohnpark Elbufer")!;
    const refused = app.services.changeRequests.requestChange(manager, { contractId: other.id, field: "cost", newValue: "1 €", reason: "", urgency: "Normal" });
    expect((await expectError(refused)).status).toBe(404);
  });

  it("keeps a limited employee's sites after a site is renamed", async () => {
    const service = await app.as("service");
    const { locations } = await app.services.portal.snapshot(service);
    const { id, meters, contracts, cost, deadline, risk, ...fields } = locations.find((l) => l.name === "City Fitness Leipzig")!;
    await app.services.locations.update(service, id, { ...fields, name: "Fitness Leipzig" });
    const after = await app.services.portal.snapshot(await app.services.auth.resolvePrincipal(await app.services.auth.loginWithPassword("leitung@example.com", "geheim-123456")));
    expect(after.locations[0]).toMatchObject({ name: "Fitness Leipzig", meters, contracts, cost, deadline, risk });
  });

  it("reads rights stored before the roles existed", () => {
    expect(completeRights({ invoicesUpload: false, contractsEdit: true })).toMatchObject({ role: "Individuell", locationIds: null, meterPhotos: false, requests: true });
    expect(completeRights({})).toEqual(DEFAULT_EMPLOYEE_RIGHTS);
  });
});

describe("owner and further admins", () => {
  const input = (n: number) => ({ firstName: "Admin", lastName: String(n), email: `admin${n}@example.com`, active: true });

  it("lets the owner invite two more admins, not three", async () => {
    const owner = await app.as("admin");
    expect(await app.services.employees.saveAdmin(owner, input(1))).toContain("/invite/");
    await app.services.employees.saveAdmin(owner, input(2));
    expect((await expectError(app.services.employees.saveAdmin(owner, input(3)))).status).toBe(409);
    const { admins } = await app.services.portal.snapshot(owner);
    expect(admins.map((a) => a.isOwner)).toEqual([true, false, false]);
  });

  it("lets a further admin create employees but no admins, and never change the owner", async () => {
    const owner = await app.as("admin");
    const { admins } = await app.services.portal.snapshot(owner);
    const second = { ...owner, userId: admins[1].id };
    expect((await expectError(app.services.employees.saveAdmin(second, { ...input(2), id: admins[2].id }))).status).toBe(403);
    expect((await expectError(app.services.employees.saveAdmin(owner, { ...input(9), id: admins[0].id }))).status).toBe(400);
    await app.services.employees.save(second, { firstName: "Neu", lastName: "Test", email: "neu@example.com", password: "geheim-123456", active: true, rights: DEFAULT_EMPLOYEE_RIGHTS });
    expect(await app.db.select().from(users).where(eq(users.email, "neu@example.com"))).toHaveLength(1);
  });
});
