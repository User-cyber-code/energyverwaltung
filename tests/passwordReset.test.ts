/** "Passwort vergessen" and the password link LORE creates for a customer. */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { hashPassword } from "@/server/auth/password";
import { invitations, users } from "@/server/db/schema";
import { DEMO_USERS } from "@/server/db/seed";
import { DENIED } from "@/shared/permissions";
import { createTestApp, expectError, type TestApp } from "./helpers";

const { email: EMAIL } = DEMO_USERS.admin;
const OLD_PASSWORD = "altes-passwort";
const NEW_PASSWORD = "neues-passwort";

describe("password reset", () => {
  let app: TestApp;
  /** Token of the newest e-mail. */
  const lastToken = () => app.mailer.sent.at(-1)!.text.match(/\/invite\/([\w-]+)/)![1];

  beforeEach(async () => {
    app = await createTestApp({ demoMode: false });
    app.mailer.delivers = true;
    await app.db.update(users).set({ passwordHash: await hashPassword(OLD_PASSWORD) }).where(eq(users.email, EMAIL));
  });

  it("replaces the password once and signs out sessions opened before", async () => {
    const { auth, invitations: links, passwordReset } = app.services;
    const oldSession = await auth.loginWithPassword(EMAIL, OLD_PASSWORD);
    await passwordReset.sendResetLink(EMAIL);
    const firstLink = lastToken();
    await passwordReset.sendResetLink(EMAIL);
    const token = lastToken();
    expect(app.mailer.sent.at(-1)!.to).toBe(EMAIL);
    expect(await links.describe(token)).toMatchObject({ purpose: "password_reset", email: EMAIL });
    // Requesting a link changes nothing yet.
    expect((await auth.resolvePrincipal(oldSession)).accessMode).toBe("admin");

    const newSession = await auth.sessionForUser(await links.accept(token, NEW_PASSWORD));
    expect((await auth.resolvePrincipal(newSession)).accessMode).toBe("admin");
    expect((await expectError(auth.resolvePrincipal(oldSession))).status).toBe(401);
    expect((await expectError(auth.loginWithPassword(EMAIL, OLD_PASSWORD))).status).toBe(401);
    await auth.loginWithPassword(EMAIL, NEW_PASSWORD);
    // Neither this link nor an older one works again.
    for (const used of [token, firstLink]) expect((await expectError(links.accept(used, "drittes-passwort"))).status).toBe(404);
  });

  it("does not send anything to unknown or deactivated accounts", async () => {
    await app.services.passwordReset.sendResetLink("niemand@example.com");
    expect(app.mailer.sent).toHaveLength(0);
    await app.services.passwordReset.sendResetLink(EMAIL);
    const token = lastToken();
    await app.db.update(users).set({ active: false }).where(eq(users.email, EMAIL));
    // A link sent before the account was deactivated must not reopen it.
    expect((await expectError(app.services.invitations.accept(token, NEW_PASSWORD))).status).toBe(404);
    await app.services.passwordReset.sendResetLink(EMAIL);
    expect(app.mailer.sent).toHaveLength(1);
  });

  it("answers the same for every address: limit after three requests, hint without e-mail service", async () => {
    for (const email of [EMAIL, "niemand@example.com"]) {
      for (let i = 0; i < 3; i++) await app.services.passwordReset.ensureCanRequest(email);
      await expect(app.services.passwordReset.ensureCanRequest(email)).rejects.toThrow("in 15 Minuten");
    }
    app.mailer.delivers = false;
    await expect(app.services.passwordReset.ensureCanRequest(EMAIL)).rejects.toThrow("LORE Service-Team");
  });

  it("expires after 24 hours", async () => {
    await app.services.passwordReset.sendResetLink(EMAIL);
    const [link] = await app.db.select().from(invitations);
    expect(Math.round((link.expiresAt.getTime() - Date.now()) / 3_600_000)).toBe(24);
    await app.db.update(invitations).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await expectError(app.services.invitations.describe(lastToken()))).status).toBe(404);
  });

  it("lets only LORE create a link for the customer's admin; it is shown only without e-mail service", async () => {
    const demo = await createTestApp();
    const lore = await demo.as("service");
    expect((await expectError(demo.services.passwordReset.createLinkForCustomerAdmin(await demo.as("admin")))).message).toBe(DENIED.serviceOnly);
    const { link, email } = await demo.services.passwordReset.createLinkForCustomerAdmin(lore);
    expect(email).toBe(EMAIL);
    expect(link).toContain("https://portal.example.test/invite/");
    demo.mailer.delivers = true;
    expect((await demo.services.passwordReset.createLinkForCustomerAdmin(lore)).link).toBeUndefined();
    expect((await demo.services.portal.snapshot(lore)).audit[0].title).toBe("Passwort-Link erstellt");
  });
});
