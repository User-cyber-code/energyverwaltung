import { parseBody, publicApiRoute } from "@/server/http/apiRoute";
import { firstAdminInput } from "@/server/services/inputs";

/** POST /api/setup – creates the very first LORE account and signs it in (see SetupService). */
export const POST = publicApiRoute(async ({ request, services }) => {
  const adminId = await services.setup.createFirstAdmin(await parseBody(request, firstAdminInput));
  return { body: { ok: true }, sessionToken: await services.auth.sessionForUser(adminId) };
});
