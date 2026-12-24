/** PUT /api/meter-readings/:id { readOn?, value? } – corrects day and/or value of a photo reading. Returns { figures, snapshot }. */
import { apiRoute, idParam, parseBody } from "@/server/http/apiRoute";
import { readingCorrectionInput } from "@/server/services/inputs";

export const PUT = apiRoute(async ({ request, services, principal, params }) => {
  const input = await parseBody(request, readingCorrectionInput);
  const figures = await services.readings.correct(principal, idParam(params), input);
  return { body: { figures, snapshot: await services.portal.snapshot(principal) } };
});
