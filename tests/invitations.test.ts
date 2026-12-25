/**
 * Invitation flow: LORE onboards a paying customer, the customer admin
 * invites the employee – nobody but the invited person knows the password.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { invitations, tenants } from "@/server/db/schema";
import { DEFAULT_EMPLOYEE_RIGHTS } from "@/shared/domain";
import { DENIED } from "@/shared/permissions";
import { allowUsers, createTestApp, expectError, type TestApp } from "./helpers";

/** Extracts the one-time token from the invitation e-mail text. */
function tokenFromMail(text: string): string {
  const match = text.match(/\/invite\/([A-Za-z0-9_-]+)/);
  if (!match) throw new Error("No invitation link in mail");
  return match[1];
}

const NEW_CUSTOMER = { company: "Hotel Seeblick GmbH", firstName: "Jana", lastName: "Berg", email: "jana.berg@seeblick.example", planId: "meters-100" as const };

describe("customer invitations (LORE onboarding)", () => {
  let app: TestApp;
  beforeAll(async () => {
    app = await createTestApp();
  });

  it("is reserved for the LORE service team", async () => {
    const error = await expectError(app.services.invitations.inviteCustomer(await app.as("admin"), NEW_CUSTOMER));
    expect(error.message).toBe(DENIED.serviceOnly);
  });

  it("creates a separate tenant and e-mails the admin a link to the portal and the app", async () => {
    await app.services.invitations.inviteCustomer(await app.as("service"), NEW_CUSTOMER);

    const [tenant] = await app.db.select().from(tenants).where(eq(tenants.name, NEW_CUSTOMER.company));
    expect(tenant.planId).toBe("meters-100");

    const mail = app.mailer.sent.at(-1)!;
    expect(mail.to).toBe(NEW_CUSTOMER.email);
    expect(mail.text).toContain("https://portal.example.test/invite/");
    expect(mail.text).toContain("https://portal.example.test/app");

    // The database only holds the hash, never the token from the e-mail.
    const token = tokenFromMail(mail.text);
    const stored = await app.db.select().from(invitations);
    expect(stored.some((row) => row.tokenHash === token)).toBe(false);
  });

  it("cannot sign in before the invitation is accepted", async () => {
    const error = await expectError(app.services.auth.loginWithPassword(NEW_CUSTOMER.email, "irgendein-passwort"));
    expect(error.status).toBe(401);
  });

  it("describes the link, then lets the admin choose a password and sign in to their own tenant", async () => {
    const token = tokenFromMail(app.mailer.sent.at(-1)!.text);
    expect(await app.services.invitations.describe(token)).toEqual({
      purpose: "invitation",
      firstName: "Jana",
      email: NEW_CUSTOMER.email,
      company: NEW_CUSTOMER.company,
    });

    const userId = await app.services.invitations.accept(token, "mein-eigenes-passwort");
    const principal = await app.services.auth.resolvePrincipal(await app.services.auth.sessionForUser(userId));
    expect(principal.accessMode).toBe("admin");
    const snapshot = await app.services.portal.snapshot(principal);
    expect(snapshot.company.name).toBe(NEW_CUSTOMER.company);
    expect(snapshot.contracts).toHaveLength(0); // no demo data leaks into the new tenant

    await app.services.auth.loginWithPassword(NEW_CUSTOMER.email, "mein-eigenes-passwort");
  });

  it("accepts each link only once", async () => {
    const token = tokenFromMail(app.mailer.sent.at(-1)!.text);
    const error = await expectError(app.services.invitations.accept(token, "noch-ein-passwort"));
    expect(error.status).toBe(404);
  });

  it("rejects unknown links and short passwords", async () => {
    expect((await expectError(app.services.invitations.describe("gefaelscht"))).status).toBe(404);
    expect((await expectError(app.services.invitations.accept("gefaelscht", "kurz"))).status).toBe(400);
  });

  it("refuses an e-mail address that already has an account", async () => {
    const error = await expectError(app.services.invitations.inviteCustomer(await app.as("service"), NEW_CUSTOMER));
    expect(error.status).toBe(409);
  });
});

describe("employee invitations", () => {
  it("sends an invitation when the admin leaves the password empty", async () => {
    const app = await createTestApp();
    await allowUsers(app, 5);
    await app.services.employees.save(await app.as("admin"), {
      firstName: "Tom",
      lastName: "Klein",
      email: "tom.klein@muster-immobilien.de",
      password: "",
      active: true,
      rights: DEFAULT_EMPLOYEE_RIGHTS,
    });

    const mail = app.mailer.sent.at(-1)!;
    expect(mail.to).toBe("tom.klein@muster-immobilien.de");
    const userId = await app.services.invitations.accept(tokenFromMail(mail.text), "tom-sein-passwort");
    const principal = await app.services.auth.resolvePrincipal(await app.services.auth.sessionForUser(userId));
    expect(principal.accessMode).toBe("customer");
    expect(principal.displayName).toBe("Tom Klein");
  });
});
