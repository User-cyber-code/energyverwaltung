/**
 * Next.js can load a server module twice (page bundle + route-handler bundle).
 * Errors thrown by one copy must still be recognised by the other.
 */
import { expect, it, vi } from "vitest";

it("recognises domain errors from a second copy of the module", async () => {
  const first = await import("@/server/core/errors");
  vi.resetModules();
  const second = await import("@/server/core/errors");
  expect(second.NotFoundError).not.toBe(first.NotFoundError);

  const error = new second.NotFoundError("weg");
  expect(error instanceof first.DomainError).toBe(true);
  expect(error instanceof first.NotFoundError).toBe(true);
  expect(error instanceof first.UnauthorizedError).toBe(false);
  expect(new Error("weg") instanceof first.DomainError).toBe(false);
});
