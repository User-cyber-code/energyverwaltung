import { apiRoute, parseBody } from "@/server/http/apiRoute";
import { inviteCustomerInput } from "@/server/services/inputs";

/** POST /api/invitations/customers – LORE invites a new customer company and its admin by e-mail. */
export const POST = apiRoute(async ({ request, services, principal }) => {
  const input = await parseBody(request, inviteCustomerInput);
  const link = await services.invitations.inviteCustomer(principal, input);
  return { body: { invitationLink: services.invitations.linkToShare(link), snapshot: await services.portal.snapshot(principal) } };
});
