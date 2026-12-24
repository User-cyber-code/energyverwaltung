/** POST /api/ai/invoices/import – stores the reviewed AI result. */
import { apiRoute, mutate, parseBody } from "@/server/http/apiRoute";
import { invoiceImportInput } from "@/server/services/inputs";

export const POST = apiRoute(async (ctx) => {
  const input = await parseBody(ctx.request, invoiceImportInput);
  return mutate(ctx, () => ctx.services.ai.importInvoice(ctx.principal, input));
});
