/**
 * Employee accounts: the customer admin grants colleagues access to the
 * portal with fine-grained rights – as many as the plan's user limit allows
 * (shared/plans.ts). Leaving the password empty for a new employee sends an
 * invitation e-mail instead (recommended); the employee then chooses their
 * own password.
 */
import { and, asc, eq, ne } from "drizzle-orm";
import { hashPassword } from "@/server/auth/password";
import { PlanLimits } from "@/server/billing/PlanLimits";
import { ConflictError, ensureAllowed, NotFoundError, ValidationError } from "@/server/core/errors";
import { capabilities, type Principal } from "@/server/core/principal";
import type { Database } from "@/server/db/client";
import { tenants, users } from "@/server/db/schema";
import { MIN_PASSWORD_LENGTH } from "@/shared/domain";
import { DENIED } from "@/shared/permissions";
import { MAX_EXTRA_ADMINS } from "@/shared/plans";
import { AuditLog } from "./AuditLog";
import type { InvitationService } from "./InvitationService";
import type { AdminAccountInput, EmployeeInput } from "./inputs";


/** The company's first admin account is its owner. */
export async function ownerIdOf(db: Database, tenantId: number): Promise<number | null> {
  const [owner] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.tenantId, tenantId), eq(users.accountType, "customer_admin")))
    .orderBy(asc(users.id))
    .limit(1);
  return owner?.id ?? null;
}

export class EmployeeService {
  constructor(
    private readonly db: Database,
    private readonly invitations: InvitationService,
  ) {}

  /**
   * Creates an employee account (input without `id`) or updates the employee
   * with `id`. New account: checks the plan's user limit; with a password it
   * can sign in at once, without one an invitation e-mail is sent.
   * Update: an empty password keeps the current one.
   * Returns the invitation link when one was created.
   */
  async save(principal: Principal, input: EmployeeInput): Promise<string | undefined> {
    ensureAllowed(capabilities(principal).canManageEmployees, DENIED.adminOnly);

    return this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const current = input.id ? await this.requireAccount(db, principal, input.id, "employee") : undefined;

      const setsPassword = input.password.length > 0;
      if (setsPassword && input.password.length < MIN_PASSWORD_LENGTH) {
        throw new ValidationError(
          `Bitte Vorname, Nachname, eine gültige E-Mail-Adresse und ein Passwort mit mindestens ${MIN_PASSWORD_LENGTH} Zeichen eintragen.`,
        );
      }
      await this.assertEmailFree(db, input.email, current?.id);

      const values = {
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email,
        active: input.active,
        rights: input.rights,
        ...(setsPassword ? { passwordHash: await hashPassword(input.password) } : {}),
      };

      let link: string | undefined;
      if (current) {
        await db.update(users).set(values).where(eq(users.id, current.id));
      } else {
        await PlanLimits.assertUserCapacity(db, principal.tenantId);
        const [created] = await db
          .insert(users)
          .values({ ...values, tenantId: principal.tenantId, accountType: "employee" })
          .returning();
        if (!setsPassword) link = await this.invitations.inviteUser(db, principal, created);
      }
      await AuditLog.record(db, principal, "Mitarbeiterzugang gespeichert", `${input.firstName} ${input.lastName} · ${input.email}`);
      return link;
    });
  }

  /**
   * Creates or changes one of the further admin accounts. Only the owner of
   * the company and LORE may do this, at most MAX_EXTRA_ADMINS times. New
   * admins always choose their password with the link from the invitation.
   */
  async saveAdmin(principal: Principal, input: AdminAccountInput): Promise<string | undefined> {
    ensureAllowed(capabilities(principal).canManageEmployees, DENIED.ownerOnly);
    return this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      // Locks the company, so two requests at once cannot pass the limit together.
      await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.id, principal.tenantId)).for("update");
      const ownerId = await ownerIdOf(db, principal.tenantId);
      ensureAllowed(capabilities(principal).isService || principal.userId === ownerId, DENIED.ownerOnly);
      await this.assertEmailFree(db, input.email, input.id);

      const values = { firstName: input.firstName, lastName: input.lastName, email: input.email, active: input.active };
      let link: string | undefined;
      if (input.id) {
        if (input.id === ownerId) throw new ValidationError("Der Hauptzugang kann hier nicht geändert werden.");
        await this.requireAccount(db, principal, input.id, "customer_admin");
        await db.update(users).set(values).where(eq(users.id, input.id));
      } else {
        const admins = await db
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.tenantId, principal.tenantId), eq(users.accountType, "customer_admin")));
        if (admins.length > MAX_EXTRA_ADMINS) throw new ConflictError(`Es sind höchstens ${MAX_EXTRA_ADMINS} weitere Administratoren möglich.`);
        await PlanLimits.assertUserCapacity(db, principal.tenantId);
        const [created] = await db.insert(users).values({ ...values, tenantId: principal.tenantId, accountType: "customer_admin" }).returning();
        link = await this.invitations.inviteUser(db, principal, created);
      }
      await AuditLog.record(db, principal, "Administratorzugang gespeichert", `${input.firstName} ${input.lastName} · ${input.email}`);
      return link;
    });
  }

  /** Loads an account of the caller's own company; other ids and other kinds of account are "not found". */
  private async requireAccount(db: Database, principal: Principal, id: number, accountType: "employee" | "customer_admin") {
    const [account] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, id), eq(users.tenantId, principal.tenantId), eq(users.accountType, accountType)))
      .limit(1);
    if (!account) throw new NotFoundError("Zugang nicht gefunden.");
    return account;
  }

  /** E-mail addresses are the login name and must be unique across the platform. */
  private async assertEmailFree(db: Database, email: string, exceptUserId?: number): Promise<void> {
    const condition = exceptUserId ? and(eq(users.email, email), ne(users.id, exceptUserId)) : eq(users.email, email);
    const [taken] = await db.select({ id: users.id }).from(users).where(condition).limit(1);
    if (taken) throw new ConflictError("Diese E-Mail-Adresse wird bereits verwendet.");
  }
}
