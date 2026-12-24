/** POST /api/session/login – e-mail/password sign-in for every account type (/login page). */
import { parseBody, publicApiRoute } from "@/server/http/apiRoute";
import { credentialsInput } from "@/server/services/inputs";

export const POST = publicApiRoute(async ({ request, services }) => {
  const { email, password } = await parseBody(request, credentialsInput);
  const token = await services.auth.loginWithPassword(email, password);
  return { body: { ok: true }, sessionToken: token };
});
