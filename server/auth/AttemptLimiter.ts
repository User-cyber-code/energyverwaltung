/**
 * Limits how often something may be tried per e-mail address: wrong passwords
 * on the login, reset links on "Passwort vergessen". Kept in memory (one
 * server process); a restart clears it.
 */
import { TooManyRequestsError } from "@/server/core/errors";

const BLOCK_MS = 15 * 60_000;
/** Upper limit, so invented addresses cannot fill the memory. */
const MAX_ENTRIES = 5_000;

export class AttemptLimiter {
  private readonly attempts = new Map<string, { count: number; since: number }>();

  /**
   * @param maxAttempts Attempts allowed within 15 minutes.
   * @param message Shown while the address is blocked.
   */
  constructor(
    private readonly maxAttempts: number,
    private readonly message: string,
  ) {}

  /** Throws while the address is blocked. */
  ensureNotBlocked(email: string): void {
    const entry = this.currentEntry(email);
    if (entry && entry.count >= this.maxAttempts) throw new TooManyRequestsError(this.message);
  }

  /** Counts one more attempt. */
  countAttempt(email: string): void {
    const entry = this.currentEntry(email);
    if (entry) entry.count++;
    else {
      if (this.attempts.size >= MAX_ENTRIES) this.attempts.delete(this.attempts.keys().next().value!);
      this.attempts.set(AttemptLimiter.keyOf(email), { count: 1, since: Date.now() });
    }
  }

  /** Forgets the attempts, e.g. after a correct login. */
  clearAttempts(email: string): void {
    this.attempts.delete(AttemptLimiter.keyOf(email));
  }

  /** The counter of an address; one older than 15 minutes is dropped. */
  private currentEntry(email: string) {
    const entry = this.attempts.get(AttemptLimiter.keyOf(email));
    if (entry && Date.now() - entry.since > BLOCK_MS) {
      this.clearAttempts(email);
      return undefined;
    }
    return entry;
  }

  private static keyOf(email: string): string {
    return email.trim().toLowerCase();
  }
}
