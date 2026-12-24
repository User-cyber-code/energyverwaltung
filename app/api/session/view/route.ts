/** POST /api/session/view – LORE staff sees the open customer's portal as the customer, its admin or LORE. */
import { apiRoute, parseBody, snapshotForToken } from "@/server/http/apiRoute";
import { accessViewInput } from "@/server/services/inputs";

export const POST = apiRoute(async ({ request, services, principal }) => {
  const { accessMode, customerRole } = await parseBody(request, accessViewInput);
  const token = await services.auth.switchView(principal, accessMode, customerRole);
  return { body: { snapshot: await snapshotForToken(services, token) }, sessionToken: token };
});
