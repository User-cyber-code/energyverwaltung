import { clientIp, parseBody, publicApiRoute } from "@/server/http/apiRoute";
import { credentialsInput } from "@/server/services/inputs";

/** POST /api/session/login – e-mail/password sign-in for every account type (/login page). */
export const POST = publicApiRoute(async ({ request, services }) => {
  const { email, password } = await parseBody(request, credentialsInput);
  const token = await services.auth.loginWithPassword(email, password, clientIp(request));
  return { body: { ok: true }, sessionToken: token };
});
