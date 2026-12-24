/**
 * First start on an empty platform: whoever installs the portal creates the
 * first LORE account in the browser (/setup) instead of on the command line.
 *
 * Open only while (1) no LORE account exists and (2) the portal runs locally
 * (PUBLIC_APP_URL = localhost). On a public address a stranger could otherwise
 * claim the platform first; there `npm run account:create -- --staff` is used.
 */
import { eq, sql } from "drizzle-orm";
import { hashPassword } from "@/server/auth/password";
import type { AppConfig } from "@/server/config/env";
import { ForbiddenError } from "@/server/core/errors";
import type { Database } from "@/server/db/client";
import { users } from "@/server/db/schema";
import type { FirstAdminInput } from "./inputs";
import { InvitationService } from "./InvitationService";

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];
/** Any fixed number; makes two simultaneous set-ups run one after the other. */
const SETUP_LOCK = 734_201;

export class SetupService {
  constructor(
    private readonly db: Database,
    private readonly config: AppConfig,
  ) {}

  /** True while the first LORE account may still be created in the browser. */
  async isOpen(db: Database = this.db): Promise<boolean> {
    if (this.config.demoMode || !LOCAL_HOSTS.includes(new URL(this.config.publicAppUrl).hostname)) return false;
    const [staff] = await db.select({ id: users.id }).from(users).where(eq(users.accountType, "lore_staff")).limit(1);
    return !staff;
  }

  /** Creates the first LORE account and returns its id to sign in. */
  async createFirstAdmin(input: FirstAdminInput): Promise<number> {
    return this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      await db.execute(sql`select pg_advisory_xact_lock(${SETUP_LOCK})`);
      if (!(await this.isOpen(db))) throw new ForbiddenError("Die Einrichtung ist bereits abgeschlossen. Bitte melden Sie sich an.");
      await InvitationService.assertEmailFree(db, input.email);
      const [admin] = await db
        .insert(users)
        .values({
          tenantId: null,
          email: input.email,
          firstName: input.firstName,
          lastName: input.lastName,
          passwordHash: await hashPassword(input.password),
          accountType: "lore_staff",
        })
        .returning({ id: users.id });
      return admin.id;
    });
  }
}
