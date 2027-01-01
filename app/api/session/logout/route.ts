import { publicApiRoute } from "@/server/http/apiRoute";

/** POST /api/session/logout – clears the session cookie. */
export const POST = publicApiRoute(async () => ({ body: { ok: true }, sessionToken: null }));
