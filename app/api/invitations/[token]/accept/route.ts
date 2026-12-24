/** POST /api/invitations/:token/accept – set the own password and sign in. */
import { parseBody, publicApiRoute } from "@/server/http/apiRoute";
import { acceptInvitationInput } from "@/server/services/inputs";

export const POST = publicApiRoute(async ({ request, params, services }) => {
  const { password } = await parseBody(request, acceptInvitationInput);
  const userId = await services.invitations.accept(params.token ?? "", password);
  return { body: { ok: true }, sessionToken: await services.auth.sessionForUser(userId) };
});
