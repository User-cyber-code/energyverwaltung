/**
 * Invitations: how a new person gets access without anybody knowing their
 * password.
 *
 *  1. LORE invites a new customer (company + admin), or the customer admin
 *     invites an employee.
 *  2. The person receives an e-mail with a one-time link (valid 7 days) to
 *     /invite/<token> plus the link to the mobile app download page.
 *  3. They choose their own password and are signed in — in the browser or,
 *     via app link, directly inside the mobile app.
 */
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { hashPassword } from "@/server/auth/password";
import type { AppConfig } from "@/server/config/env";
import { ConflictError, ensureAllowed, NotFoundError, ValidationError } from "@/server/core/errors";
import { capabilities, type Principal } from "@/server/core/principal";
import type { Database } from "@/server/db/client";
import { invitations, tenants, users } from "@/server/db/schema";
import type { Mailer } from "@/server/mail/Mailer";
import { DENIED } from "@/shared/permissions";
import type { InviteCustomerInput } from "./inputs";

const VALID_DAYS = 7;
const MIN_PASSWORD_LENGTH = 8;
const INVALID_LINK = "Dieser Einladungslink ist ungültig oder abgelaufen. Bitte fordern Sie eine neue Einladung an.";

/** The person an invitation is for. */
export type InvitedUser = { id: number; email: string; firstName: string; tenantId: number | null };

/** What the /invite page shows before the password is set. */
export type InvitationDetails = { firstName: string; email: string; company: string };

export class InvitationService {
  constructor(
    private readonly db: Database,
    private readonly mailer: Mailer,
    private readonly config: AppConfig,
  ) {}

  /**
   * Creates a one-time token for `user` and e-mails the link. Runs on the
   * caller's transaction (`db`), so a failed e-mail rolls the account back.
   * Returns the link; see `linkToShare` for when the UI may show it.
   */
  async inviteUser(db: Database, invitedBy: Principal | null, user: InvitedUser): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    await db.insert(invitations).values({
      userId: user.id,
      tokenHash: InvitationService.hash(token),
      expiresAt: new Date(Date.now() + VALID_DAYS * 24 * 60 * 60 * 1000),
      createdBy: invitedBy?.userId ?? null,
    });

    const company = await this.companyName(db, user.tenantId);
    const link = `${this.config.publicAppUrl}/invite/${token}`;
    await this.mailer.send({
      to: user.email,
      subject: `Ihr Zugang zum LORE Energieportal${company ? ` – ${company}` : ""}`,
      text: [
        `Hallo ${user.firstName},`,
        "",
        `${invitedBy ? `${invitedBy.displayName} hat` : "LORE Energy hat"} Ihnen einen Zugang zum LORE Energieportal${company ? ` für ${company}` : ""} eingerichtet.`,
        "",
        "1. Passwort festlegen und anmelden:",
        link,
        "",
        "2. Optional: App für Android oder iPhone installieren:",
        `${this.config.publicAppUrl}/app`,
        "",
        `Der Link ist ${VALID_DAYS} Tage gültig und kann nur einmal verwendet werden.`,
        "",
        "Ihr LORE Service-Team",
      ].join("\n"),
    });
    return link;
  }

  /**
   * LORE only: creates a new customer (tenant on the chosen plan) with its
   * customer admin and sends the admin the invitation. The admin is the
   * first of the plan's user accounts.
   */
  async inviteCustomer(principal: Principal, input: InviteCustomerInput): Promise<string> {
    ensureAllowed(capabilities(principal).isService, DENIED.serviceOnly);
    return this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      await InvitationService.assertEmailFree(db, input.email);
      const [tenant] = await db
        .insert(tenants)
        .values({ name: input.company, planId: input.planId })
        .returning({ id: tenants.id });
      const [admin] = await db
        .insert(users)
        .values({
          tenantId: tenant.id,
          email: input.email,
          firstName: input.firstName,
          lastName: input.lastName,
          accountType: "customer_admin",
        })
        .returning();
      return this.inviteUser(db, principal, admin);
    });
  }

  /**
   * The link for the inviting person to pass on themselves – only while no
   * e-mail service is configured. With one, it goes to the invited person alone.
   */
  linkToShare(link: string | undefined): string | undefined {
    return this.mailer.delivers ? undefined : link;
  }

  /** Returns who the link is for, or throws when it is unknown/used/expired. */
  async describe(token: string): Promise<InvitationDetails> {
    const { user } = await this.requireOpen(this.db, token);
    return { firstName: user.firstName, email: user.email, company: await this.companyName(this.db, user.tenantId) };
  }

  /** Sets the chosen password, activates the account and returns the user id to sign in. */
  async accept(token: string, password: string): Promise<number> {
    if (password.length < MIN_PASSWORD_LENGTH) {
      throw new ValidationError(`Das Passwort muss mindestens ${MIN_PASSWORD_LENGTH} Zeichen haben.`);
    }
    return this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const { invitation, user } = await this.requireOpen(db, token);
      await db.update(users).set({ passwordHash: await hashPassword(password), active: true }).where(eq(users.id, user.id));
      await db.update(invitations).set({ acceptedAt: new Date() }).where(eq(invitations.id, invitation.id));
      return user.id;
    });
  }

  /** E-mail addresses are the login name and must be unique across the platform. */
  static async assertEmailFree(db: Database, email: string): Promise<void> {
    const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (taken) throw new ConflictError("Diese E-Mail-Adresse wird bereits verwendet.");
  }

  /** Tokens are stored as SHA-256 hashes only. */
  private static hash(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  /** Loads an unused, unexpired invitation together with its user. */
  private async requireOpen(db: Database, token: string) {
    const [row] = await db
      .select({ invitation: invitations, user: users })
      .from(invitations)
      .innerJoin(users, eq(users.id, invitations.userId))
      .where(
        and(
          eq(invitations.tokenHash, InvitationService.hash(token)),
          isNull(invitations.acceptedAt),
          gt(invitations.expiresAt, new Date()),
        ),
      )
      .limit(1);
    if (!row) throw new NotFoundError(INVALID_LINK);
    return row;
  }

  /** Company name shown in the e-mail and on the invitation page. */
  private async companyName(db: Database, tenantId: number | null): Promise<string> {
    if (!tenantId) return "";
    const [tenant] = await db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    return tenant?.name ?? "";
  }
}
