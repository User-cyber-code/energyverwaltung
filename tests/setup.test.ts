/** First start: the first LORE account is created in the browser – once, and only locally. */
import { describe, expect, it } from "vitest";
import { tenants, users } from "@/server/db/schema";
import { createTestApp, expectError } from "./helpers";

const ADMIN = { firstName: "Erste", lastName: "Admin", email: "erste.admin@example.com", password: "Start-Passwort-1" };
const CUSTOMER = { company: "Beispiel GmbH", firstName: "Eva", lastName: "Muster", email: "eva@example.com", planId: "meters-20" as const };
const LOCAL = { demoMode: false, publicAppUrl: "http://localhost:3100" };

/** An application without any account. */
async function emptyApp(config: Parameters<typeof createTestApp>[0]) {
  const app = await createTestApp(config);
  await app.db.delete(users);
  await app.db.delete(tenants);
  return app;
}

describe("first set-up", () => {
  it("creates one LORE account that starts with no customers, then closes", async () => {
    const { services } = await emptyApp(LOCAL);
    expect(await services.setup.isOpen()).toBe(true);

    const token = await services.auth.sessionForUser(await services.setup.createFirstAdmin(ADMIN));
    const snapshot = await services.portal.snapshot(await services.auth.resolvePrincipal(token));
    expect(snapshot.session.accessMode).toBe("service");
    expect(snapshot.customers).toEqual([]);

    expect(await services.setup.isOpen()).toBe(false);
    expect((await expectError(services.setup.createFirstAdmin({ ...ADMIN, email: "zweite@example.com" }))).status).toBe(403);
    await expect(services.auth.loginWithPassword(ADMIN.email, ADMIN.password)).resolves.toBeTruthy();
  });

  it("stays closed on a public address and in demo mode", async () => {
    for (const config of [{ ...LOCAL, publicAppUrl: "https://portal.example.test" }, { ...LOCAL, demoMode: true }]) {
      const { services } = await emptyApp(config);
      expect(await services.setup.isOpen()).toBe(false);
      expect((await expectError(services.setup.createFirstAdmin(ADMIN))).status).toBe(403);
    }
  });

  it("shows the invitation link only while no e-mail service is configured", async () => {
    for (const delivers of [false, true]) {
      const { services, mailer } = await emptyApp(LOCAL);
      mailer.delivers = delivers;
      const token = await services.auth.sessionForUser(await services.setup.createFirstAdmin(ADMIN));
      const link = await services.invitations.inviteCustomer(await services.auth.resolvePrincipal(token), CUSTOMER);
      expect(services.invitations.linkToShare(link)).toBe(delivers ? undefined : link);
    }
  });
});
