/**
 * Stateless, tamper-proof session tokens: base64url(JSON payload) + "." +
 * HMAC-SHA256 signature with SESSION_SECRET. The token only identifies the
 * user; permissions are re-read from the database on every request, so
 * deactivating a user takes effect immediately.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { AccessMode, CustomerRole } from "@/shared/domain";

export const SESSION_COOKIE = "lore_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12;

export type SessionPayload = {
  /** User id. */
  uid: number;
  /** Tenant the user works on (relevant for LORE staff). */
  tid: number;
  /** Mark of the password the session was opened with (see passwordFingerprint). */
  pwd?: string;
  /** LORE staff only: the portal is shown as the customer or its admin sees it. */
  view?: Exclude<AccessMode, "service">;
  /** Demo mode or customer view: the chosen customer role. */
  role?: CustomerRole;
  /** Expiry as UNIX seconds. */
  exp: number;
};

/** Creates a signed token for the payload (expiry is added automatically). */
export function signSession(payload: Omit<SessionPayload, "exp">, secret: string, now = Date.now()): string {
  const full: SessionPayload = { ...payload, exp: Math.floor(now / 1000) + SESSION_MAX_AGE_SECONDS };
  const body = Buffer.from(JSON.stringify(full)).toString("base64url");
  return `${body}.${sign(body, secret)}`;
}

/** Returns the payload of a valid, unexpired token, otherwise null. */
export function verifySession(token: string | undefined, secret: string, now = Date.now()): SessionPayload | null {
  if (!token) return null;
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;

  const expected = Buffer.from(sign(body, secret));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString()) as SessionPayload;
    return payload.exp * 1000 > now ? payload : null;
  } catch {
    return null;
  }
}

/** HMAC-SHA256 of the token body. */
function sign(body: string, secret: string): string {
  return createHmac("sha256", secret).update(body).digest("base64url");
}
