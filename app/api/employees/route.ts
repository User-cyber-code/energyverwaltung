import { apiRoute, parseBody } from "@/server/http/apiRoute";
import { employeeInput } from "@/server/services/inputs";

/** PUT /api/employees – create an employee (no id) or update one (with id), including its rights. */
export const PUT = apiRoute(async ({ request, services, principal }) => {
  const input = await parseBody(request, employeeInput);
  const link = await services.employees.save(principal, input);
  return { body: { invitationLink: services.invitations.linkToShare(link), snapshot: await services.portal.snapshot(principal) } };
});
