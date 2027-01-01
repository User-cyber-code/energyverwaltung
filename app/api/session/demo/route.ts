import { parseBody, publicApiRoute, snapshotForToken } from "@/server/http/apiRoute";
import { accessViewInput } from "@/server/services/inputs";
import { SESSION_COOKIE } from "@/server/auth/sessionToken";

/** POST /api/session/demo – demo access switch (Kunde / Admin / LORE, plus customer role). */
export const POST = publicApiRoute(async ({ request, services }) => {
  const input = await parseBody(request, accessViewInput);
  const current = await services.auth.resolvePrincipal(request.cookies.get(SESSION_COOKIE)?.value);
  const token = await services.auth.demoSwitch(input.accessMode, input.customerRole, current.tenantId);
  return { body: { snapshot: await snapshotForToken(services, token) }, sessionToken: token };
});
