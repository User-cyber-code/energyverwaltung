/**
 * Password hashing with scrypt (Node built-in, memory-hard, no native addon).
 * Stored format: "scrypt$<salt-base64>$<hash-base64>".
 */
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;
const KEY_LENGTH = 64;
/** Valid format, but no password leads to it: used to spend the same time on unknown accounts. */
export const UNUSABLE_HASH = `scrypt$${Buffer.alloc(16).toString("base64")}$${Buffer.alloc(KEY_LENGTH).toString("base64")}`;

/** Hashes a plain password with a fresh random salt. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LENGTH);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

/**
 * Short mark of the stored hash, kept in every session: after a password
 * change it no longer fits, so all sessions opened before are signed out.
 */
export function passwordFingerprint(stored: string | null): string {
  return createHash("sha256").update(stored ?? "").digest("base64url").slice(0, 16);
}

/** Checks a plain password against a stored hash in constant time. */
export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  const [scheme, saltB64, hashB64] = stored.split("$");
  if (scheme !== "scrypt" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = await scrypt(password, Buffer.from(saltB64, "base64"), expected.length);
  return timingSafeEqual(actual, expected);
}
