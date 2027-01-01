/** PUT / DELETE /api/invoices/:id – the service team edits, whoever may upload may also delete. */
import { apiRoute, idParam, mutate, parseBody } from "@/server/http/apiRoute";
import { invoiceInput } from "@/server/services/inputs";

/** Changes a bill. */
export const PUT = apiRoute(async (ctx) => {
  const input = await parseBody(ctx.request, invoiceInput);
  return mutate(ctx, () => ctx.services.invoices.update(ctx.principal, idParam(ctx.params), input));
});

/** Deletes a bill with its files and readings. */
export const DELETE = apiRoute((ctx) => mutate(ctx, () => ctx.services.invoices.remove(ctx.principal, idParam(ctx.params))));
