/** POST /api/invoices – upload a document record. */
import { apiRoute, mutate, parseBody } from "@/server/http/apiRoute";
import { invoiceInput } from "@/server/services/inputs";

export const POST = apiRoute(async (ctx) => {
  const input = await parseBody(ctx.request, invoiceInput);
  return mutate(ctx, () => ctx.services.invoices.create(ctx.principal, input));
});
