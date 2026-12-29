/**
 * The complete SaaS journey in production mode (DEMO_MODE=false), step by
 * step, on an empty platform:
 *
 *   1. LORE signs in before any customer exists → empty customer overview.
 *   2. LORE invites a customer on the plan "bis 40 Zählpunkte".
 *   3. The admin opens the e-mail link, chooses a password → own dashboard.
 *   4. The admin cannot create more accounts than the plan allows.
 *   5. LORE sees the customer with its usage and can open its area.
 *   6. Only LORE can look at the portal in the customer view.
 */
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { hashPassword, passwordFingerprint } from "@/server/auth/password";
import { signSession } from "@/server/auth/sessionToken";
import { actorLabel, capabilities } from "@/server/core/principal";
import { tenants, users } from "@/server/db/schema";
import { DEFAULT_EMPLOYEE_RIGHTS } from "@/shared/domain";
import { USERS_PER_CUSTOMER } from "@/shared/plans";
import { allowUsers, createTestApp, expectError, TEST_CONFIG, type TestApp } from "./helpers";

const LORE = { email: "inhaberin@lore-energy.example", password: "Lore-Start-2026!" };
const CUSTOMER = {
  company: "Stadtwerke Beispiel GmbH",
  firstName: "Lena",
  lastName: "Vogel",
  email: "lena.vogel@stadtwerke-beispiel.example",
  planId: "meters-40" as const,
};
const ADMIN_PASSWORD = "Mein-Passwort-123";

/** Extracts the one-time token from the last e-mail sent to `to`. */
function tokenFor(app: TestApp, to: string): string {
  const mail = [...app.mailer.sent].reverse().find((m) => m.to === to);
  const match = mail?.text.match(/\/invite\/([A-Za-z0-9_-]+)/);
  if (!match) throw new Error(`No invitation e-mail for ${to}`);
  return match[1];
}

describe("SaaS onboarding from an empty platform", () => {
  let app: TestApp;

  /** Signs in with e-mail and password and returns the principal. */
  const login = async (email: string, password: string) =>
    app.services.auth.resolvePrincipal(await app.services.auth.loginWithPassword(email, password));

  beforeAll(async () => {
    app = await createTestApp({ demoMode: false });
    // An empty platform: remove the demo customer, keep only the plans.
    await app.db.delete(users);
    await app.db.delete(tenants);
    await app.db.insert(users).values({
      email: LORE.email,
      firstName: "Inhaberin",
      lastName: "LORE",
      passwordHash: await hashPassword(LORE.password),
      accountType: "lore_staff",
      tenantId: null,
    });
  });

  it("1. lets LORE sign in before the first customer exists", async () => {
    const snapshot = await app.services.portal.snapshot(await login(LORE.email, LORE.password));
    expect(snapshot.session.accessMode).toBe("service");
    expect(snapshot.customers).toEqual([]);
    expect(snapshot.contracts).toEqual([]);
  });

  it("2. invites the customer on the chosen plan", async () => {
    await app.services.invitations.inviteCustomer(await login(LORE.email, LORE.password), CUSTOMER);
    const mail = app.mailer.sent.at(-1)!;
    expect(mail.to).toBe(CUSTOMER.email);
    expect(mail.subject).toContain(CUSTOMER.company);
    // The admin cannot sign in until a password is chosen via the link.
    expect((await expectError(login(CUSTOMER.email, ADMIN_PASSWORD))).status).toBe(401);
  });

  it("3. opens the admin's own dashboard after the password is chosen", async () => {
    const token = tokenFor(app, CUSTOMER.email);
    const userId = await app.services.invitations.accept(token, ADMIN_PASSWORD);
    const principal = await app.services.auth.resolvePrincipal(await app.services.auth.sessionForUser(userId));

    const snapshot = await app.services.portal.snapshot(principal);
    expect(snapshot.session).toMatchObject({ accessMode: "admin", displayName: "Lena Vogel" });
    expect(snapshot.company.name).toBe(CUSTOMER.company);
    expect(snapshot.plan).toMatchObject({ maxMeters: 40, maxUsers: USERS_PER_CUSTOMER });
    expect(snapshot.usersInUse).toBe(1);
    expect(snapshot.dashboard).toMatchObject({ monthlyCost: "0 €", deadlines: [] });
    expect(snapshot.customers).toEqual([]); // customers never see other customers

    // The link works only once; afterwards the normal login is used.
    expect((await expectError(app.services.invitations.accept(token, ADMIN_PASSWORD))).status).toBe(404);
    expect((await login(CUSTOMER.email, ADMIN_PASSWORD)).tenantId).toBe(principal.tenantId);
  });

  it("4. refuses an account beyond the plan", async () => {
    await allowUsers(app, 1);
    const error = await expectError(
      app.services.employees.save(await login(CUSTOMER.email, ADMIN_PASSWORD), {
        firstName: "Zu",
        lastName: "Viel",
        email: "zu.viel@stadtwerke-beispiel.example",
        password: "",
        active: true,
        rights: DEFAULT_EMPLOYEE_RIGHTS,
      }),
    );
    expect(error.status).toBe(409);
    expect(error.message).toContain("maximal 1 Benutzerzugänge");
    await allowUsers(app, USERS_PER_CUSTOMER);
  });

  it("5. shows LORE the customer with its usage and opens its area", async () => {
    const lore = await login(LORE.email, LORE.password);
    const [customer] = (await app.services.portal.snapshot(lore)).customers;
    expect(customer).toMatchObject({
      name: CUSTOMER.company,
      planName: "Managed Service · 40 Zählpunkte",
      users: 1,
      maxUsers: USERS_PER_CUSTOMER,
      meters: 0,
      maxMeters: 40,
      admin: { name: "Lena Vogel", status: "Aktiv" },
    });
    const opened = await app.services.auth.resolvePrincipal(await app.services.auth.switchTenant(lore, customer.id));
    expect((await app.services.portal.snapshot(opened)).company.name).toBe(CUSTOMER.company);
  });

  it("6. lets only LORE look at the portal as the customer, with the customer's rights", async () => {
    const { auth, portal, quota } = app.services;
    const lore = await login(LORE.email, LORE.password);
    const view = async (who: typeof lore, ...args: [mode: "customer" | "admin" | "service", role?: "Leser"]) => auth.resolvePrincipal(await auth.switchView(who, ...args));

    const asAdmin = await view(lore, "admin");
    const snapshot = await portal.snapshot(asAdmin);
    expect(snapshot.session).toMatchObject({ accessMode: "admin", canSwitchView: true, displayName: "Inhaberin LORE" });
    expect(snapshot.customers).toEqual([]);
    expect((await expectError(quota.decide(asAdmin, 1, true))).status).toBe(403);
    expect((await expectError(auth.switchTenant(asAdmin, 1))).status).toBe(403);
    expect(actorLabel(asAdmin)).toBe("Inhaberin LORE · LORE Service-Team (Kundenansicht)");

    const asReader = await view(asAdmin, "customer", "Leser");
    expect(capabilities(asReader)).toMatchObject({ isService: false, canDirectEdit: false, canUpload: false });
    expect(capabilities(await view(asReader, "service")).isService).toBe(true);

    const customer = await login(CUSTOMER.email, ADMIN_PASSWORD);
    expect((await portal.snapshot(customer)).session.canSwitchView).toBe(false);
    expect((await expectError(auth.switchView(customer, "service"))).status).toBe(403);
    // LORE can name the customer directly; an unknown one is refused, and a customer cannot name another one.
    const chosen = await auth.resolvePrincipal(await auth.switchView(lore, "customer", undefined, customer.tenantId));
    expect((await portal.snapshot(chosen)).company.name).toBe(CUSTOMER.company);
    expect((await expectError(auth.switchView(lore, "admin", undefined, 9999))).status).toBe(404);
    expect((await expectError(auth.switchView(customer, "admin", undefined, 9999))).status).toBe(403);
    // Even a session that asks for a view cannot change a customer's own role.
    const [{ passwordHash }] = await app.db.select().from(users).where(eq(users.id, customer.userId));
    const forged = signSession({ uid: customer.userId, pwd: passwordFingerprint(passwordHash), tid: customer.tenantId, view: "customer", role: "Leser" }, TEST_CONFIG.sessionSecret);
    expect((await auth.resolvePrincipal(forged)).accessMode).toBe("admin");
  });
});
