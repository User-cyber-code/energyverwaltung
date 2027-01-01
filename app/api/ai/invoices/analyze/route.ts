import { apiRoute, parseWith } from "@/server/http/apiRoute";
import { readForm, readOptionalUpload } from "@/server/http/uploads";
import { invoiceScenarioInput } from "@/server/services/inputs";

/** POST /api/ai/invoices/analyze – multipart: optional `file`, `scenario`. Returns extracted fields. */
export const POST = apiRoute(async ({ request, services, principal }) => {
  const form = await readForm(request);
  const scenario = parseWith(invoiceScenarioInput, form.get("scenario"));
  return { body: await services.ai.analyzeInvoice(principal, await readOptionalUpload(form), scenario) };
});
