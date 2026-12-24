/** POST /api/invoices/:id/send – "One Click senden" to the legal entity's billing e-mail. */
import { apiRoute, idParam } from "@/server/http/apiRoute";

export const POST = apiRoute(async ({ params, services, principal }) => {
  const recipient = await services.invoices.send(principal, idParam(params));
  return { body: { recipient, snapshot: await services.portal.snapshot(principal) } };
});
