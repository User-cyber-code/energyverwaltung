/**
 * Writes the "Änderungshistorie". Every mutating service calls `record` inside
 * the same transaction as the change itself, so history and data never diverge.
 */
import { actorLabel, type Principal } from "@/server/core/principal";
import type { Database } from "@/server/db/client";
import { auditEntries } from "@/server/db/schema";

export class AuditLog {
  /** Appends one history entry attributed to the principal. */
  static async record(
    db: Database,
    principal: Principal,
    title: string,
    detail: string,
    options: { viaAi?: boolean } = {},
  ): Promise<void> {
    await db.insert(auditEntries).values({
      tenantId: principal.tenantId,
      actorUserId: principal.userId,
      title,
      detail,
      actor: actorLabel(principal, options),
    });
  }
}
