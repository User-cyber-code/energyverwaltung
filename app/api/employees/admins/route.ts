import { apiRoute, parseBody } from "@/server/http/apiRoute";
import { adminAccountInput } from "@/server/services/inputs";

/** PUT /api/employees/admins – the owner creates (no id) or changes one of the further admin accounts. */
export const PUT = apiRoute(async ({ request, services, principal }) => {
  const link = await services.employees.saveAdmin(principal, await parseBody(request, adminAccountInput));
  return { body: { invitationLink: services.invitations.linkToShare(link), snapshot: await services.portal.snapshot(principal) } };
});
