/** PUT /api/meter-readings/:id { readOn?, value? } – corrects day and/or value of a photo reading. Returns { figures, snapshot }. DELETE – removes it with its photo. */
import { apiRoute, idParam, mutate, parseBody } from "@/server/http/apiRoute";
import { readingCorrectionInput } from "@/server/services/inputs";

/** Corrects day or value of a photo reading. */
export const PUT = apiRoute(async ({ request, services, principal, params }) => {
  const input = await parseBody(request, readingCorrectionInput);
  const figures = await services.readings.correct(principal, idParam(params), input);
  return { body: { figures, snapshot: await services.portal.snapshot(principal) } };
});

/** Deletes a photo reading. */
export const DELETE = apiRoute((ctx) => mutate(ctx, () => ctx.services.readings.remove(ctx.principal, idParam(ctx.params))));
