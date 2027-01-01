import { apiRoute, mutate } from "@/server/http/apiRoute";
import { parseBodyWithFile } from "@/server/http/uploads";
import { invoiceImportInput } from "@/server/services/inputs";

/** POST /api/ai/invoices/import – stores the reviewed AI result and the document (multipart: `data`, `file`). */
export const POST = apiRoute(async (ctx) => {
  const { data, file } = await parseBodyWithFile(ctx.request, invoiceImportInput);
  return mutate(ctx, () => ctx.services.ai.importInvoice(ctx.principal, data, file));
});
