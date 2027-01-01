/**
 * Limits how often something may be tried within 15 minutes: wrong passwords,
 * reset links, documents read by the (paid) AI.
 *
 * The counters are stored in the database, so they survive a restart and hold
 * for all servers together when the portal runs on more than one. Only a hash
 * of the e-mail or IP address is stored, never the address itself.
 */
import { createHash } from "node:crypto";
import { eq, inArray, lt, sql } from "drizzle-orm";
import { TooManyRequestsError } from "@/server/core/errors";
import type { Database } from "@/server/db/client";
import { attemptLimits } from "@/server/db/schema";

const WINDOW_MINUTES = 15;
/** Share of the calls that also remove old counters, so the table stays small without a scheduled job. */
const CLEAN_UP_SHARE = 0.01;

/** SQL condition: the stored counter belongs to an earlier 15 minutes. */
const isExpired = sql`${attemptLimits.startedAt} < now() - make_interval(mins => ${sql.raw(String(WINDOW_MINUTES))})`;

export class AttemptLimiter {
  /**
   * @param name Separates the counters of different limiters, e.g. "login".
   * @param maxAttempts Attempts allowed within 15 minutes.
   * @param message Shown while the subject is blocked.
   */
  constructor(
    private readonly db: Database,
    private readonly name: string,
    private readonly maxAttempts: number,
    private readonly message: string,
  ) {}

  /**
   * Counts one attempt and throws when it is one too many. Counting and
   * checking happen in one SQL statement, so many requests sent at the same
   * moment cannot slip through together.
   */
  async countAttempt(subject: string): Promise<void> {
    if (Math.random() < CLEAN_UP_SHARE) await this.removeOldCounters();
    const [counter] = await this.db
      .insert(attemptLimits)
      .values({ key: this.keyOf(subject), count: 1 })
      .onConflictDoUpdate({
        target: attemptLimits.key,
        set: {
          count: sql`case when ${isExpired} then 1 else ${attemptLimits.count} + 1 end`,
          startedAt: sql`case when ${isExpired} then now() else ${attemptLimits.startedAt} end`,
        },
      })
      .returning({ count: attemptLimits.count });
    if (counter.count > this.maxAttempts) throw new TooManyRequestsError(this.message);
  }

  /** Forgets the attempts, e.g. after a correct login. */
  async clearAttempts(subject: string): Promise<void> {
    await this.db.delete(attemptLimits).where(eq(attemptLimits.key, this.keyOf(subject)));
  }

  /** Deletes counters that no longer block anybody; rows another request is using are left alone. */
  private async removeOldCounters(): Promise<void> {
    const old = this.db
      .select({ key: attemptLimits.key })
      .from(attemptLimits)
      .where(lt(attemptLimits.startedAt, sql`now() - interval '1 day'`))
      .limit(1000)
      .for("update", { skipLocked: true });
    await this.db.delete(attemptLimits).where(inArray(attemptLimits.key, old));
  }

  /** Database key of a subject: readable name of the limiter plus a hash of the address. */
  private keyOf(subject: string): string {
    return `${this.name}:${createHash("sha256").update(subject.trim().toLowerCase()).digest("base64url")}`;
  }
}
