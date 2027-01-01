import { apiRoute, parseBody, snapshotForToken } from "@/server/http/apiRoute";
import { accessViewInput } from "@/server/services/inputs";

/** POST /api/session/view – LORE staff sees the portal of the chosen (or open) customer as the customer, its admin or LORE. */
export const POST = apiRoute(async ({ request, services, principal }) => {
  const { accessMode, customerRole, tenantId } = await parseBody(request, accessViewInput);
  const token = await services.auth.switchView(principal, accessMode, customerRole, tenantId);
  return { body: { snapshot: await snapshotForToken(services, token) }, sessionToken: token };
});
