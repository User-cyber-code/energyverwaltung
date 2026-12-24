/** POST /api/invoices/:id/send – tells the LORE team support about the document. */
import { apiRoute, idParam } from "@/server/http/apiRoute";

export const POST = apiRoute(async ({ params, services, principal }) => {
  const recipient = await services.invoices.send(principal, idParam(params));
  return { body: { recipient, snapshot: await services.portal.snapshot(principal) } };
});
