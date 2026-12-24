/**
 * Employee accounts: the customer admin grants colleagues access to the
 * portal with fine-grained rights – as many as the plan's user limit allows
 * (shared/plans.ts). Leaving the password empty for a new employee sends an
 * invitation e-mail instead (recommended); the employee then chooses their
 * own password.
 */
import { and, eq, ne } from "drizzle-orm";
import { hashPassword } from "@/server/auth/password";
import { PlanLimits } from "@/server/billing/PlanLimits";
import { ConflictError, ensureAllowed, NotFoundError, ValidationError } from "@/server/core/errors";
import { capabilities, type Principal } from "@/server/core/principal";
import type { Database } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { DENIED } from "@/shared/permissions";
import { AuditLog } from "./AuditLog";
import type { InvitationService } from "./InvitationService";
import type { EmployeeInput } from "./inputs";

const MIN_PASSWORD_LENGTH = 8;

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
      const current = input.id ? await this.requireEmployee(db, principal, input.id) : undefined;

      const setsPassword = input.password.length > 0;
      if (setsPassword && input.password.length < MIN_PASSWORD_LENGTH) {
        throw new ValidationError(
          "Bitte Vorname, Nachname, eine gültige E-Mail-Adresse und ein Passwort mit mindestens 8 Zeichen eintragen.",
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

  /** Loads an employee of the caller's own company; other ids are "not found". */
  private async requireEmployee(db: Database, principal: Principal, id: number) {
    const [employee] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, id), eq(users.tenantId, principal.tenantId), eq(users.accountType, "employee")))
      .limit(1);
    if (!employee) throw new NotFoundError("Mitarbeiter nicht gefunden.");
    return employee;
  }

  /** E-mail addresses are the login name and must be unique across the platform. */
  private async assertEmailFree(db: Database, email: string, exceptUserId?: number): Promise<void> {
    const condition = exceptUserId ? and(eq(users.email, email), ne(users.id, exceptUserId)) : eq(users.email, email);
    const [taken] = await db.select({ id: users.id }).from(users).where(condition).limit(1);
    if (taken) throw new ConflictError("Diese E-Mail-Adresse wird bereits verwendet.");
  }
}
