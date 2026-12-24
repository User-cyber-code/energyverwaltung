/** POST /api/meter-readings/:id/check { kind, value, billCorrect } – the admin or LORE confirms a reading taken from a bill. */
import { apiRoute, idParam, mutate, parseBody } from "@/server/http/apiRoute";
import { readingCheckInput } from "@/server/services/inputs";

export const POST = apiRoute(async (ctx) => {
  const input = await parseBody(ctx.request, readingCheckInput);
  return mutate(ctx, () => ctx.services.readings.check(ctx.principal, idParam(ctx.params), input));
});
