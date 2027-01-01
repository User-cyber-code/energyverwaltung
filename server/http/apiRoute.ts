/**
 * Shared plumbing for all API route handlers: resolves the caller, parses
 * input, maps errors to HTTP status codes and sets the session cookie.
 * A route file then contains only the one line of business it is about.
 */
import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "@/server/auth/sessionToken";
import { getConfig } from "@/server/config/env";
import { DomainError, ForbiddenError, ValidationError } from "@/server/core/errors";
import type { Principal } from "@/server/core/principal";
import type { Services } from "@/server/services";
import type { PortalSnapshot } from "@/shared/domain";
import { getServices } from "./runtime";

/** Context of a route that does not need a signed-in user (login endpoints). */
export type PublicRouteContext = {
  request: NextRequest;
  /** Dynamic route segments, e.g. { id: "12" }. */
  params: Record<string, string>;
  services: Services;
};

/** Context of an authenticated route. */
export type RouteContext = PublicRouteContext & { principal: Principal };

/** A file answered instead of JSON; `attachment` = the browser saves it instead of opening it. */
export type FileBody = { fileName: string; mediaType: string; bytes: Uint8Array | ReadableStream<Uint8Array>; attachment?: boolean };

/** What a handler may return: data for the JSON body (or a file) and optionally a new session. */
export type RouteResult = { body: unknown; sessionToken?: string | null; file?: FileBody };

/** Largest JSON body: a logo or signature as data URL fits, nothing bigger is ever sent. */
const MAX_JSON_BYTES = 3_000_000;
const TOO_LARGE = "Die Anfrage ist zu groß.";

type NextRouteContext = { params: Promise<Record<string, string>> };

/** Wraps a handler that requires a resolved principal (all portal endpoints). */
export function apiRoute(handler: (ctx: RouteContext) => Promise<RouteResult>) {
  return publicApiRoute(async (ctx) => {
    const token = ctx.request.cookies.get(SESSION_COOKIE)?.value;
    const principal = await ctx.services.auth.resolvePrincipal(token);
    return handler({ ...ctx, principal });
  });
}

/** Wraps a handler that runs without a principal (sign-in endpoints). */
export function publicApiRoute(handler: (ctx: PublicRouteContext) => Promise<RouteResult>) {
  return async (request: NextRequest, context: NextRouteContext): Promise<NextResponse> => {
    try {
      ensureSameSite(request);
      const services = await getServices();
      const params = (await context.params) ?? {};
      const result = await handler({ request, params, services });
      const response = result.file ? fileResponse(result.file) : NextResponse.json(result.body);
      return withSessionCookie(response, result.sessionToken);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/**
 * Refuses changes that another website triggers in the signed-in person's
 * browser. Browsers set Sec-Fetch-Site themselves; a website cannot forge it.
 */
function ensureSameSite(request: NextRequest): void {
  const isChange = request.method !== "GET" && request.method !== "HEAD";
  if (isChange && request.headers.get("sec-fetch-site") === "cross-site") throw new ForbiddenError("Diese Anfrage kam von einer fremden Website.");
}

/** Address of the caller as reported by the hosting provider; undefined when the portal runs without a proxy. */
export function clientIp(request: NextRequest): string | undefined {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || undefined;
}

/** Throws when the announced size of the request is above `maxBytes`. */
export function ensureAnnouncedSize(request: NextRequest, maxBytes: number): void {
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) throw new ValidationError(TOO_LARGE);
}

/** Reads the body as text and stops as soon as it is larger than allowed, whatever size was announced. */
async function readLimitedText(request: NextRequest): Promise<string> {
  ensureAnnouncedSize(request, MAX_JSON_BYTES);
  const chunks: Uint8Array[] = [];
  const reader = request.body?.getReader();
  let size = 0;
  for (let part = await reader?.read(); part && !part.done; part = await reader!.read()) {
    size += part.value.byteLength;
    if (size > MAX_JSON_BYTES) {
      await reader!.cancel(); // does not wait for the rest
      throw new ValidationError(TOO_LARGE);
    }
    chunks.push(part.value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Runs a mutation and answers with the caller's fresh portal snapshot – the
 * standard response of every write endpoint, so the UI never drifts from the database.
 */
export async function mutate(ctx: RouteContext, action: () => Promise<unknown>): Promise<RouteResult> {
  await action();
  return { body: { snapshot: await ctx.services.portal.snapshot(ctx.principal) } };
}

/** Resolves the principal behind a freshly issued token and returns its snapshot. */
export async function snapshotForToken(services: Services, token: string): Promise<PortalSnapshot> {
  return services.portal.snapshot(await services.auth.resolvePrincipal(token));
}

/** Parses the JSON body with a Zod schema; invalid input becomes a 400 with the first message. */
export async function parseBody<T extends z.ZodType>(request: NextRequest, schema: T): Promise<z.infer<T>> {
  return parseJson(schema, await readLimitedText(request));
}

/** Validates JSON text with a Zod schema; broken JSON becomes a 400 as well. */
export function parseJson<T extends z.ZodType>(schema: T, text: string): z.infer<T> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new ValidationError("Ungültige Anfrage.");
  }
  return parseWith(schema, value);
}

/** Validates any value with a Zod schema, throwing a ValidationError with a readable message. */
export function parseWith<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw new ValidationError(result.error.issues[0]?.message ?? "Ungültige Eingabe.");
  return result.data;
}

/** Reads the numeric `id` route segment. */
export function idParam(params: Record<string, string>): number {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ValidationError("Ungültige ID.");
  return id;
}

/** Sends a file; never cached, so a deleted file is gone at once. */
function fileResponse(file: FileBody): NextResponse {
  return new NextResponse(file.bytes instanceof Uint8Array ? Buffer.from(file.bytes) : file.bytes, {
    headers: {
      "Content-Type": file.mediaType,
      "Content-Disposition": `${file.attachment ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** Sets (token string) or clears (null) the session cookie; undefined leaves it untouched. */
function withSessionCookie(response: NextResponse, token: string | null | undefined): NextResponse {
  if (token === undefined) return response;
  response.cookies.set(SESSION_COOKIE, token ?? "", {
    httpOnly: true,
    sameSite: "lax",
    secure: getConfig().isProduction,
    path: "/",
    maxAge: token ? SESSION_MAX_AGE_SECONDS : 0,
  });
  return response;
}

/** Maps known errors to their status; unknown errors are logged and hidden. */
function errorResponse(error: unknown): NextResponse {
  if (error instanceof DomainError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error("[api] unexpected error", error);
  return NextResponse.json({ error: "Unerwarteter Fehler. Bitte später erneut versuchen." }, { status: 500 });
}
