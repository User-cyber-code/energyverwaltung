/**
 * "Passwort vergessen": a person gets a one-time link and chooses a new
 * password on the same page as after an invitation (/invite/<token>).
 *
 *  - With an e-mail service everybody requests the link on /forgot-password.
 *    The answer is the same for unknown addresses, so nobody can find out who
 *    has an account.
 *  - LORE can create the link for the admin of the open customer, e.g. while
 *    no e-mail service is configured.
 */
import { and, eq } from "drizzle-orm";
import { AttemptLimiter } from "@/server/auth/AttemptLimiter";
import { ensureAllowed, NotFoundError, ValidationError } from "@/server/core/errors";
import { capabilities, type Principal } from "@/server/core/principal";
import type { Database } from "@/server/db/client";
import { users } from "@/server/db/schema";
import type { Mailer } from "@/server/mail/Mailer";
import { DENIED } from "@/shared/permissions";
import { AuditLog } from "./AuditLog";
import { RESET_LINK_HOURS, type InvitationService } from "./InvitationService";

/** Reset links per address within 15 minutes. */
const MAX_REQUESTS = 3;

type UserRow = typeof users.$inferSelect;

/** The link LORE passes on; `link` is missing when it was sent by e-mail. */
export type CustomerResetLink = { name: string; email: string; link: string | undefined };

export class PasswordResetService {
  private readonly limiter: AttemptLimiter;

  /** Sets up the limit of links per address. */
  constructor(
    private readonly db: Database,
    private readonly mailer: Mailer,
    private readonly invitations: InvitationService,
  ) {
    this.limiter = new AttemptLimiter(db, "reset", MAX_REQUESTS, "Für diese Adresse wurden bereits mehrere Links angefordert. Bitte in 15 Minuten erneut versuchen.");
  }

  /** Throws when no link can be requested now. Never tells whether the address has an account. */
  async ensureCanRequest(email: string): Promise<void> {
    if (!this.mailer.delivers) {
      throw new ValidationError("Der E-Mail-Versand ist noch nicht eingerichtet. Bitte wenden Sie sich an das LORE Service-Team, es erstellt Ihnen einen Link.");
    }
    await this.limiter.countAttempt(email);
  }

  /** E-mails a reset link if an active account has this address; otherwise does nothing. */
  async sendResetLink(email: string): Promise<void> {
    const [user] = await this.db.select().from(users).where(and(eq(users.email, email), eq(users.active, true))).limit(1);
    if (user) await this.db.transaction((tx) => this.createAndSendLink(tx as unknown as Database, null, user));
  }

  /** LORE only: creates a reset link for the admin of the open customer. */
  async createLinkForCustomerAdmin(principal: Principal): Promise<CustomerResetLink> {
    ensureAllowed(capabilities(principal).isService, DENIED.serviceOnly);
    return this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const [admin] = await db
        .select()
        .from(users)
        .where(and(eq(users.tenantId, principal.tenantId), eq(users.accountType, "customer_admin"), eq(users.active, true)))
        .limit(1);
      if (!admin) throw new NotFoundError("Dieser Kunde hat keinen aktiven Administrator.");
      const link = await this.createAndSendLink(db, principal, admin);
      await AuditLog.record(db, principal, "Passwort-Link erstellt", `${admin.firstName} ${admin.lastName} · ${admin.email}`);
      return { name: `${admin.firstName} ${admin.lastName}`, email: admin.email, link: this.invitations.linkToShare(link) };
    });
  }

  /** Creates the link and e-mails it to the account's own address (without a mail service it would only end up in the server log). */
  private async createAndSendLink(db: Database, createdBy: Principal | null, user: UserRow): Promise<string> {
    const link = await this.invitations.createPasswordLink(db, user.id, "password_reset", createdBy);
    if (!this.mailer.delivers) return link;
    await this.mailer.send({
      to: user.email,
      subject: "Neues Passwort für das LORE Energieportal",
      text: [
        `Hallo ${user.firstName},`,
        "",
        "über diesen Link legen Sie ein neues Passwort fest:",
        link,
        "",
        `Der Link ist ${RESET_LINK_HOURS} Stunden gültig und kann nur einmal verwendet werden.`,
        "Haben Sie das nicht angefordert? Dann ignorieren Sie diese E-Mail. Ihr Passwort bleibt unverändert.",
        "",
        "Ihr LORE Service-Team",
      ].join("\n"),
    });
    return link;
  }
}
