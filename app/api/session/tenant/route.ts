import { apiRoute, parseBody, snapshotForToken } from "@/server/http/apiRoute";
import { switchTenantInput } from "@/server/services/inputs";

/** POST /api/session/tenant – LORE staff switches to another customer's area. */
export const POST = apiRoute(async ({ request, services, principal }) => {
  const { tenantId } = await parseBody(request, switchTenantInput);
  const token = await services.auth.switchTenant(principal, tenantId);
  return { body: { snapshot: await snapshotForToken(services, token) }, sessionToken: token };
});
