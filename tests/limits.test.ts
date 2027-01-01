/** Limits against guessing passwords, costs by the AI and oversized logos. */
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { AttemptLimiter } from "@/server/auth/AttemptLimiter";
import { hashPassword } from "@/server/auth/password";
import { attemptLimits, tenants, users } from "@/server/db/schema";
import { DEMO_USERS } from "@/server/db/seed";
import { createTestApp, expectError, type TestApp } from "./helpers";

const PASSWORD = "richtiges-passwort";

describe("limits", () => {
  let app: TestApp;
  beforeAll(async () => {
    app = await createTestApp({ demoMode: false });
    await app.db.update(users).set({ passwordHash: await hashPassword(PASSWORD) });
  });

  it("does not let parallel attempts slip through and survives a restart", async () => {
    const limiter = new AttemptLimiter(app.db, "test", 3, "genug");
    const results = await Promise.allSettled(Array.from({ length: 10 }, () => limiter.countAttempt("Person@Example.com")));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(3);
    const afterRestart = new AttemptLimiter(app.db, "test", 3, "genug");
    expect((await expectError(afterRestart.countAttempt(" person@example.com "))).status).toBe(429);
    await afterRestart.countAttempt("andere@example.com");
    await new AttemptLimiter(app.db, "other", 3, "genug").countAttempt("person@example.com");
  });

  it("starts again after 15 minutes and never stores the address itself", async () => {
    await app.db.update(attemptLimits).set({ startedAt: new Date(Date.now() - 16 * 60_000) });
    await new AttemptLimiter(app.db, "test", 3, "genug").countAttempt("person@example.com");
    for (const { key } of await app.db.select().from(attemptLimits)) expect(key).not.toContain("example.com");
  });

  it("blocks an account after eight wrong passwords, even for the right one", async () => {
    const { auth } = app.services;
    const { email } = DEMO_USERS.admin;
    for (let i = 0; i < 8; i++) expect((await expectError(auth.loginWithPassword(email, "falsch"))).status).toBe(401);
    expect((await expectError(auth.loginWithPassword(email, PASSWORD))).status).toBe(429);
    await expect(auth.loginWithPassword(DEMO_USERS.customer.email, PASSWORD)).resolves.toBeTypeOf("string");
  });

  it("blocks a computer that tries many different accounts", async () => {
    await app.db.delete(attemptLimits);
    const limiter = new AttemptLimiter(app.db, "login-ip", 1000, "");
    for (let i = 0; i < 200; i++) await limiter.countAttempt("203.0.113.7");
    expect((await expectError(app.services.auth.loginWithPassword(DEMO_USERS.customer.email, PASSWORD, "203.0.113.7"))).status).toBe(429);
    await expect(app.services.auth.loginWithPassword(DEMO_USERS.customer.email, PASSWORD, "203.0.113.8")).resolves.toBeTypeOf("string");
  });

  it("limits the documents one customer may have read by the AI", async () => {
    const admin = await app.services.auth.resolvePrincipal(await app.services.auth.loginWithPassword(DEMO_USERS.customer.email, PASSWORD));
    const limiter = new AttemptLimiter(app.db, "ai", 1000, "");
    for (let i = 0; i < 200; i++) await limiter.countAttempt(String(admin.tenantId));
    const photo = { name: "zaehler.png", mediaType: "image/png", bytes: new Uint8Array([1]) };
    expect((await expectError(app.services.readings.recordPhoto(admin, photo, {}))).status).toBe(429);
    expect((await expectError(app.services.ai.analyzeInvoice(admin, null, "existing"))).status).toBe(429);
  });

  it("shrinks the logo and refuses files that are no picture", async () => {
    const admin = await app.services.auth.resolvePrincipal(await app.services.auth.loginWithPassword(DEMO_USERS.customer.email, PASSWORD));
    const big = await sharp({ create: { width: 1600, height: 800, channels: 3, background: "#007f73" } }).png().toBuffer();
    const profile = { name: "Muster Immobilien GmbH", billEmail: "" };
    await app.services.company.updateProfile(admin, { ...profile, logo: `data:image/png;base64,${big.toString("base64")}` });
    const [{ logo }] = await app.db.select({ logo: tenants.logo }).from(tenants).where(eq(tenants.id, admin.tenantId));
    const stored = await sharp(Buffer.from(logo.split(",")[1], "base64")).metadata();
    expect([stored.format, stored.width, stored.height]).toEqual(["webp", 256, 128]);
    const fake = { ...profile, logo: `data:image/png;base64,${Buffer.from("<script>").toString("base64")}` };
    expect((await expectError(app.services.company.updateProfile(admin, fake))).status).toBe(400);
  });
});
