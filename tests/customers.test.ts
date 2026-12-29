/** LORE customer overview and switching between customers. */
import { beforeAll, describe, expect, it } from "vitest";
import { DENIED } from "@/shared/permissions";
import { DEFAULT_PLAN_ID, PLAN_CATALOG, USERS_PER_CUSTOMER } from "@/shared/plans";
import { createTestApp, expectError, type TestApp } from "./helpers";

describe("LORE customer overview", () => {
  let app: TestApp;
  let seeblickId: number;

  beforeAll(async () => {
    app = await createTestApp();
    await app.services.invitations.inviteCustomer(await app.as("service"), {
      company: "Hotel Seeblick GmbH",
      firstName: "Jana",
      lastName: "Berg",
      email: "jana.berg@seeblick.example",
      planId: "meters-40",
    });
  });

  it("lists every customer with usage and admin status for LORE", async () => {
    const { customers } = await app.services.portal.snapshot(await app.as("service"));
    expect(customers.map((c) => c.name)).toEqual(["Hotel Seeblick GmbH", "Muster Immobilien GmbH"]);

    const [seeblick, muster] = customers;
    seeblickId = seeblick.id;
    expect(seeblick).toMatchObject({ meters: 0, maxMeters: 40, users: 1, maxUsers: USERS_PER_CUSTOMER });
    expect(seeblick.admin).toEqual({ name: "Jana Berg", email: "jana.berg@seeblick.example", status: "Einladung offen" });
    expect(muster).toMatchObject({ meters: 13, maxMeters: 100, maxUsers: USERS_PER_CUSTOMER });
  });

  it("hides the customer list from customer accounts", async () => {
    expect((await app.services.portal.snapshot(await app.as("admin"))).customers).toEqual([]);
    expect((await app.services.portal.snapshot(await app.as("customer"))).customers).toEqual([]);
  });

  it("lets LORE open another customer's area", async () => {
    const token = await app.services.auth.switchTenant(await app.as("service"), seeblickId);
    const snapshot = await app.services.portal.snapshot(await app.services.auth.resolvePrincipal(token));
    expect(snapshot.company.name).toBe("Hotel Seeblick GmbH");
    expect(snapshot.contracts).toHaveLength(0);
  });

  it("never lets a customer switch into another customer's area", async () => {
    const error = await expectError(app.services.auth.switchTenant(await app.as("admin"), seeblickId));
    expect(error.message).toBe(DENIED.serviceOnly);
  });

  it("rejects unknown customers", async () => {
    expect((await expectError(app.services.auth.switchTenant(await app.as("service"), 99999))).status).toBe(404);
  });
});

describe("plans", () => {
  it("differ only in the number of meters", async () => {
    expect(PLAN_CATALOG.map((p) => [p.maxUsers, p.maxMeters])).toEqual([20, 40, 100, 200, 500].map((maxMeters) => [USERS_PER_CUSTOMER, maxMeters]));
    expect(DEFAULT_PLAN_ID).toBe("meters-20");
  });

  it("a new customer on the start plan has 20 meters and room for employees", async () => {
    const app = await createTestApp();
    await app.services.invitations.inviteCustomer(await app.as("service"), {
      company: "Kleine Praxis GmbH",
      firstName: "Ole",
      lastName: "Brandt",
      email: "ole.brandt@praxis.example",
      planId: DEFAULT_PLAN_ID,
    });
    const customer = (await app.services.portal.snapshot(await app.as("service"))).customers.find((c) => c.name === "Kleine Praxis GmbH");
    expect(customer).toMatchObject({ maxUsers: USERS_PER_CUSTOMER, maxMeters: 20, users: 1 });
  });
});
