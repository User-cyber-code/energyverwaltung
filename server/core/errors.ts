/**
 * Typed business errors. Services throw these; the HTTP layer
 * (server/http/apiRoute.ts) turns them into status codes and the German
 * message the UI shows in its alert.
 */
const DOMAIN_ERROR = Symbol.for("lore.DomainError");

export class DomainError extends Error {
  /** Global marker: Next.js may bundle this module twice, so class identity alone is not reliable. */
  readonly [DOMAIN_ERROR] = true;

  /** `message` is shown to the user as it is. */
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = new.target.name;
  }

  /**
   * Makes `instanceof` work across bundle copies: any marked error is a
   * DomainError, and a subclass matches by its HTTP status (each is unique).
   */
  static [Symbol.hasInstance](value: unknown): boolean {
    if (typeof value !== "object" || value === null || !(DOMAIN_ERROR in value)) return false;
    return this === DomainError || (value as DomainError).status === STATUS_OF.get(this);
  }
}

/** The input is invalid (HTTP 400). */
export class ValidationError extends DomainError {
  /** `message` is shown to the user as it is. */
  constructor(message: string) {
    super(message, 400);
  }
}

/** No valid session (HTTP 401). */
export class UnauthorizedError extends DomainError {
  /** `message` is shown to the user as it is. */
  constructor(message = "Bitte melden Sie sich an.") {
    super(message, 401);
  }
}

/** Signed in, but not allowed to do this (HTTP 403). */
export class ForbiddenError extends DomainError {
  /** `message` is shown to the user as it is. */
  constructor(message: string) {
    super(message, 403);
  }
}

/** The record does not exist in the caller's tenant (HTTP 404). */
export class NotFoundError extends DomainError {
  /** `message` is shown to the user as it is. */
  constructor(message = "Datensatz nicht gefunden.") {
    super(message, 404);
  }
}

/** The request conflicts with existing data or a plan limit (HTTP 409). */
export class ConflictError extends DomainError {
  /** `message` is shown to the user as it is. */
  constructor(message: string) {
    super(message, 409);
  }
}

/** Too many attempts in a short time (HTTP 429). */
export class TooManyRequestsError extends DomainError {
  /** `message` is shown to the user as it is. */
  constructor(message: string) {
    super(message, 429);
  }
}

/** Throws a ForbiddenError with `message` unless `condition` is true. */
export function ensureAllowed(condition: boolean, message: string): asserts condition {
  if (!condition) throw new ForbiddenError(message);
}

/** HTTP status per error class, used by `DomainError[Symbol.hasInstance]`. */
const STATUS_OF = new Map<unknown, number>([
  [ValidationError, 400],
  [UnauthorizedError, 401],
  [ForbiddenError, 403],
  [NotFoundError, 404],
  [ConflictError, 409],
  [TooManyRequestsError, 429],
]);
