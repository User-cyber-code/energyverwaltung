/** POST /api/session/admin-login – separate admin login of the settings page. */
import { parseBody, publicApiRoute, snapshotForToken } from "@/server/http/apiRoute";
import { credentialsInput } from "@/server/services/inputs";

export const POST = publicApiRoute(async ({ request, services }) => {
  const { email, password } = await parseBody(request, credentialsInput);
  const token = await services.auth.adminLogin(email, password);
  return { body: { snapshot: await snapshotForToken(services, token) }, sessionToken: token };
});
