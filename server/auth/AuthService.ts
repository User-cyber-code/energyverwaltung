/**
 * Authentication: who is the caller, and how do they sign in?
 *
 * - Production: users sign in with e-mail + password (/login).
 * - Demo mode: the access switch in the top bar signs the browser in as one of
 *   the seeded demo users, exactly like the former localStorage demo.
 */
import { asc, eq } from "drizzle-orm";
import type { AppConfig } from "@/server/config/env";
import { ForbiddenError, NotFoundError, UnauthorizedError, ValidationError } from "@/server/core/errors";
import { NO_TENANT, type Principal } from "@/server/core/principal";
import type { Database } from "@/server/db/client";
import { tenants, users } from "@/server/db/schema";
import { DEMO_USERS } from "@/server/db/seed";
import { completeRights, CUSTOMER_ROLES, type AccessMode, type CustomerRole } from "@/shared/domain";
import { DENIED } from "@/shared/permissions";
import { AttemptLimiter } from "./AttemptLimiter";
import { passwordFingerprint, UNUSABLE_HASH, verifyPassword } from "./password";
import { signSession, verifySession, type SessionPayload } from "./sessionToken";

type UserRow = typeof users.$inferSelect;

/** Wrong passwords per e-mail address within 15 minutes. */
const MAX_WRONG_PASSWORDS = 8;
/** Logins per IP address within 15 minutes; high enough for an office that shares one address. */
const MAX_LOGINS_PER_IP = 200;
const LOGIN_BLOCKED = "Zu viele falsche Anmeldungen. Bitte in 15 Minuten erneut versuchen.";
const INVALID_LOGIN = "E-Mail-Adresse oder Passwort ist nicht korrekt.";

export class AuthService {
  private readonly loginLimiter: AttemptLimiter;
  /** Stops one computer from trying one password on many accounts. */
  private readonly ipLimiter: AttemptLimiter;

  /** Sets up the two login limits: per account and per computer. */
  constructor(
    private readonly db: Database,
    private readonly config: AppConfig,
  ) {
    this.loginLimiter = new AttemptLimiter(db, "login", MAX_WRONG_PASSWORDS, LOGIN_BLOCKED);
    this.ipLimiter = new AttemptLimiter(db, "login-ip", MAX_LOGINS_PER_IP, LOGIN_BLOCKED);
  }

  /**
   * Turns the session cookie into a Principal. Without a valid session the
   * demo falls back to the demo customer; production throws UnauthorizedError.
   */
  async resolvePrincipal(token: string | undefined): Promise<Principal> {
    const session = verifySession(token, this.config.sessionSecret);
    if (session) {
      const user = await this.findUser(session.uid);
      // A session opened with an older password is no longer valid.
      if (user?.active && session.pwd === passwordFingerprint(user.passwordHash)) return this.toPrincipal(user, session.tid, session.role, session.view);
    }
    if (this.config.demoMode) {
      const demoUser = await this.findUserByEmail(DEMO_USERS.customer.email);
      if (demoUser) return this.toPrincipal(demoUser, demoUser.tenantId!, undefined);
    }
    throw new UnauthorizedError();
  }

  /** Verifies e-mail + password and returns a session token. `ip` = address of the caller, if known. */
  async loginWithPassword(email: string, password: string, ip?: string): Promise<string> {
    return this.signIn(email, password, ip, () => true);
  }

  /** Checks login limits, password and account; `allowed` can exclude account types. */
  private async signIn(email: string, password: string, ip: string | undefined, allowed: (user: UserRow) => boolean): Promise<string> {
    if (ip) await this.ipLimiter.countAttempt(ip);
    // Counted before the check, so parallel guesses cannot get past the limit.
    await this.loginLimiter.countAttempt(email);
    const user = await this.findUserByEmail(email);
    // Unknown addresses are checked against a hash nobody knows: the answer takes equally long.
    const isCorrect = await verifyPassword(password, user?.passwordHash ?? UNUSABLE_HASH);
    if (!user || !isCorrect || !user.active || !allowed(user)) throw new UnauthorizedError(INVALID_LOGIN);
    await this.loginLimiter.clearAttempts(email);
    return this.issueToken(user, await this.tenantFor(user));
  }

  /**
   * The separate admin login of the settings page. Only customer admins and
   * LORE staff may pass. In demo mode any password with ≥ 6 characters
   * signs in as the demo admin (as described in the login dialog).
   */
  async adminLogin(email: string, password: string, ip?: string): Promise<string> {
    if (!email.includes("@") || password.length < 6) {
      throw new ValidationError("Bitte eine gültige E-Mail-Adresse und mindestens 6 Zeichen als Passwort eingeben.");
    }
    if (this.config.demoMode) {
      const admin = await this.requireUserByEmail(DEMO_USERS.admin.email);
      return this.issueToken(admin, admin.tenantId!);
    }
    return this.signIn(email, password, ip, (user) => user.accountType === "customer_admin" || user.accountType === "lore_staff");
  }

  /**
   * LORE staff only: opens another customer's area. The new session carries
   * the chosen tenant; customer accounts are always bound to their own.
   */
  async switchTenant(principal: Principal, tenantId: number): Promise<string> {
    if (principal.accessMode !== "service") throw new ForbiddenError(DENIED.serviceOnly);
    await this.requireTenant(tenantId);
    const user = await this.findUser(principal.userId);
    if (!user?.active) throw new UnauthorizedError();
    return this.issueToken(user, tenantId);
  }

  /** Throws unless the customer exists. */
  private async requireTenant(tenantId: number): Promise<void> {
    const [tenant] = await this.db.select({ id: tenants.id }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    if (!tenant) throw new NotFoundError("Kunde nicht gefunden.");
  }

  /**
   * LORE staff only: shows the portal of the chosen (or open) customer as the customer, its
   * admin or LORE sees it. Rights shrink with the view on the server, too; the
   * account stays the same, so LORE can always switch back.
   */
  async switchView(principal: Principal, mode: AccessMode, role: CustomerRole = "Administrator", tenantId = principal.tenantId): Promise<string> {
    if (!principal.loreStaff) throw new ForbiddenError(DENIED.serviceOnly);
    if (tenantId !== principal.tenantId) await this.requireTenant(tenantId);
    if (mode !== "service" && tenantId === NO_TENANT) throw new ValidationError("Bitte zuerst einen Kunden einladen.");
    const user = await this.findUser(principal.userId);
    if (!user?.active) throw new UnauthorizedError();
    return mode === "service"
      ? this.issueToken(user, tenantId)
      : this.issueToken(user, tenantId, mode === "customer" ? role : undefined, mode);
  }

  /** Signs a user in right after they chose their password with a one-time link. */
  async sessionForUser(userId: number): Promise<string> {
    const user = await this.findUser(userId);
    if (!user?.active) throw new UnauthorizedError(INVALID_LOGIN);
    return this.issueToken(user, await this.tenantFor(user));
  }

  /** Demo only: signs in as the demo user of the chosen access mode (and customer role). */
  async demoSwitch(mode: AccessMode, role: CustomerRole | undefined, tenantId: number): Promise<string> {
    if (!this.config.demoMode) throw new ForbiddenError("Der Demo-Zugriffsmodus ist im Echtbetrieb deaktiviert.");
    if (role && !CUSTOMER_ROLES.includes(role)) throw new ValidationError("Unbekannte Kundenrolle.");
    const user = await this.requireUserByEmail(DEMO_USERS[mode].email);
    return this.issueToken(user, tenantId, mode === "customer" ? role : undefined);
  }

  /** Creates the signed session token for a user. */
  private issueToken(user: UserRow, tenantId: number, role?: CustomerRole, view?: SessionPayload["view"]): string {
    return signSession({ uid: user.id, tid: tenantId, pwd: passwordFingerprint(user.passwordHash), ...(role ? { role } : {}), ...(view ? { view } : {}) }, this.config.sessionSecret);
  }

  /**
   * Customer users belong to one tenant; LORE staff start on the first tenant,
   * or on NO_TENANT while there is none (they then only see the empty
   * customer overview and can invite the first customer).
   */
  private async tenantFor(user: UserRow): Promise<number> {
    if (user.tenantId) return user.tenantId;
    const [first] = await this.db.select({ id: tenants.id }).from(tenants).orderBy(asc(tenants.id)).limit(1);
    return first?.id ?? NO_TENANT;
  }

  /** Maps a user row to the Principal used by all services. */
  private toPrincipal(user: UserRow, sessionTenantId: number, chosenRole?: CustomerRole, view?: SessionPayload["view"]): Principal {
    const loreStaff = user.accountType === "lore_staff";
    const accessMode: AccessMode =
      loreStaff ? view ?? "service" : user.accountType === "customer_admin" ? "admin" : "customer";
    const customerRole = ((this.config.demoMode || loreStaff) && chosenRole) || (user.customerRole as CustomerRole);
    return {
      userId: user.id,
      tenantId: user.tenantId ?? sessionTenantId,
      accessMode,
      customerRole,
      displayName: `${user.firstName} ${user.lastName}`,
      employeeRights: user.accountType === "employee" ? completeRights(user.rights ?? {}) : null,
      demoMode: this.config.demoMode,
      loreStaff,
    };
  }

  /** Loads a user by id. */
  private async findUser(id: number): Promise<UserRow | undefined> {
    const [user] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    return user;
  }

  /** Loads a user by e-mail (case-insensitive by storing lower-case). */
  private async findUserByEmail(email: string): Promise<UserRow | undefined> {
    const [user] = await this.db.select().from(users).where(eq(users.email, email.trim().toLowerCase())).limit(1);
    return user;
  }

  /** Loads a user by e-mail or fails (used for the seeded demo users). */
  private async requireUserByEmail(email: string): Promise<UserRow> {
    const user = await this.findUserByEmail(email);
    if (!user) throw new UnauthorizedError("Demo-Benutzer fehlt. Bitte Datenbank neu initialisieren.");
    return user;
  }
}
