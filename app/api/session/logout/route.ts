/** POST /api/session/logout – clears the session cookie. */
import { publicApiRoute } from "@/server/http/apiRoute";

export const POST = publicApiRoute(async () => ({ body: { ok: true }, sessionToken: null }));
