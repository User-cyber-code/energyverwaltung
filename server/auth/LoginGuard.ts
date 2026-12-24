/**
 * Stops password guessing on the public login: after too many wrong attempts
 * an e-mail address is blocked for a while. Kept in memory (one server process);
 * a restart clears it.
 */
import { TooManyRequestsError } from "@/server/core/errors";

const MAX_FAILURES = 8;
const BLOCK_MS = 15 * 60_000;
/** Upper limit, so invented addresses cannot fill the memory. */
const MAX_ENTRIES = 5_000;

export class LoginGuard {
  private readonly failures = new Map<string, { count: number; since: number }>();

  /** Throws while the address is blocked. */
  check(email: string): void {
    const entry = this.current(email);
    if (entry && entry.count >= MAX_FAILURES) {
      throw new TooManyRequestsError("Zu viele falsche Anmeldungen. Bitte in 15 Minuten erneut versuchen.");
    }
  }

  /** Remembers a wrong password. */
  failed(email: string): void {
    const entry = this.current(email);
    if (entry) entry.count++;
    else {
      if (this.failures.size >= MAX_ENTRIES) this.failures.delete(this.failures.keys().next().value!);
      this.failures.set(LoginGuard.key(email), { count: 1, since: Date.now() });
    }
  }

  /** A correct login clears the counter. */
  succeeded(email: string): void {
    this.failures.delete(LoginGuard.key(email));
  }

  private current(email: string) {
    const entry = this.failures.get(LoginGuard.key(email));
    if (entry && Date.now() - entry.since > BLOCK_MS) {
      this.failures.delete(LoginGuard.key(email));
      return undefined;
    }
    return entry;
  }

  private static key(email: string): string {
    return email.trim().toLowerCase();
  }
}
