import { beforeAll, describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { signSession, verifySession, SESSION_MAX_AGE_SECONDS } from "@/server/auth/sessionToken";
import { DEFAULT_EMPLOYEE_RIGHTS } from "@/shared/domain";
import { allowUsers, createTestApp, expectError, type TestApp } from "./helpers";

const SECRET = "x".repeat(40);

describe("password hashing", () => {
  it("verifies the right password and rejects a wrong one", async () => {
    const hash = await hashPassword("sehr-geheim-123");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("sehr-geheim-123", hash)).toBe(true);
    expect(await verifyPassword("falsch", hash)).toBe(false);
    expect(await verifyPassword("egal", null)).toBe(false);
  });
});

describe("session tokens", () => {
  it("round-trips a payload", () => {
    const token = signSession({ uid: 7, tid: 1, role: "Leser" }, SECRET);
    expect(verifySession(token, SECRET)).toMatchObject({ uid: 7, tid: 1, role: "Leser" });
  });

  it("rejects a tampered token and a wrong secret", () => {
    const token = signSession({ uid: 7, tid: 1 }, SECRET);
    const [body, signature] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ uid: 1, tid: 1, exp: 9999999999 })).toString("base64url");
    expect(verifySession(`${forged}.${signature}`, SECRET)).toBeNull();
    expect(verifySession(`${body}.${signature}`, "y".repeat(40))).toBeNull();
  });

  it("expires", () => {
    const issuedAt = Date.now();
    const token = signSession({ uid: 7, tid: 1 }, SECRET, issuedAt);
    expect(verifySession(token, SECRET, issuedAt + (SESSION_MAX_AGE_SECONDS + 1) * 1000)).toBeNull();
  });
});

describe("AuthService", () => {
  let app: TestApp;
  beforeAll(async () => {
    app = await createTestApp();
  });

  it("falls back to the demo customer when no session exists (demo mode)", async () => {
    const principal = await app.services.auth.resolvePrincipal(undefined);
    expect(principal).toMatchObject({ accessMode: "customer", customerRole: "Administrator", displayName: "Max Mustermann" });
  });

  it("switches demo access modes and customer roles", async () => {
    expect((await app.as("service")).accessMode).toBe("service");
    expect((await app.as("admin")).accessMode).toBe("admin");
    expect((await app.as("customer", "Leser")).customerRole).toBe("Leser");
  });

  it("lets an employee created by the admin sign in with their password", async () => {
    await allowUsers(app, 5);
    const admin = await app.as("admin");
    await app.services.employees.save(admin, {
      firstName: "Lena",
      lastName: "Schulz",
      email: "lena.schulz@muster-immobilien.de",
      password: "sicheres-passwort",
      active: true,
      rights: DEFAULT_EMPLOYEE_RIGHTS,
    });

    const token = await app.services.auth.loginWithPassword("Lena.Schulz@muster-immobilien.de", "sicheres-passwort");
    const principal = await app.services.auth.resolvePrincipal(token);
    expect(principal.displayName).toBe("Lena Schulz");
    expect(principal.employeeRights).toEqual(DEFAULT_EMPLOYEE_RIGHTS);

    expect((await expectError(app.services.auth.loginWithPassword("lena.schulz@muster-immobilien.de", "falsch"))).status).toBe(401);
  });

  it("blocks an address after eight wrong passwords, but no other address", async () => {
    const wrong = () => expectError(app.services.auth.loginWithPassword("niemand@example.com", "falsch-falsch"));
    for (let i = 0; i < 8; i++) expect((await wrong()).status).toBe(401);
    expect((await wrong()).status).toBe(429);
    await expect(app.services.auth.loginWithPassword("lena.schulz@muster-immobilien.de", "sicheres-passwort")).resolves.toBeTypeOf("string");
  });

  it("locks a deactivated employee out immediately, even with a valid session", async () => {
    const admin = await app.as("admin");
    const token = await app.services.auth.loginWithPassword("lena.schulz@muster-immobilien.de", "sicheres-passwort");
    const [lena] = (await app.services.portal.snapshot(admin)).employees;
    await app.services.employees.save(admin, {
      id: lena.id,
      firstName: "Lena",
      lastName: "Schulz",
      email: "lena.schulz@muster-immobilien.de",
      password: "",
      active: false,
      rights: DEFAULT_EMPLOYEE_RIGHTS,
    });
    // Demo mode would fall back to the demo customer, so check the identity instead of an error.
    expect((await app.services.auth.resolvePrincipal(token)).displayName).toBe("Max Mustermann");
  });
});

describe("AuthService in production mode", () => {
  it("requires a session and disables the demo switch", async () => {
    const app = await createTestApp({ demoMode: false });
    expect((await expectError(app.services.auth.resolvePrincipal(undefined))).status).toBe(401);
    expect((await expectError(app.services.auth.demoSwitch("service", undefined, 1))).status).toBe(403);
    expect((await expectError(app.services.auth.adminLogin("admin@muster-immobilien.de", "beliebig123"))).status).toBe(401);
  });
});
