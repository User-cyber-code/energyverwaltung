/** POST /api/ai/invoices/analyze – multipart: optional `file`, `scenario`. Returns extracted fields. */
import { apiRoute, parseWith } from "@/server/http/apiRoute";
import { readOptionalUpload } from "@/server/http/uploads";
import { invoiceScenarioInput } from "@/server/services/inputs";

export const POST = apiRoute(async ({ request, services, principal }) => {
  const form = await request.formData();
  const scenario = parseWith(invoiceScenarioInput, form.get("scenario"));
  return { body: await services.ai.analyzeInvoice(principal, await readOptionalUpload(form), scenario) };
});
