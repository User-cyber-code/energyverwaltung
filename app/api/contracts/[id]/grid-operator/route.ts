import { apiRoute, idParam, mutate, parseBody } from "@/server/http/apiRoute";
import { gridOperatorInput } from "@/server/services/inputs";

/** PUT /api/contracts/:id/grid-operator – who receives the readings of this meter. */
export const PUT = apiRoute(async (ctx) => {
  const input = await parseBody(ctx.request, gridOperatorInput);
  return mutate(ctx, () => ctx.services.dispatches.saveGridOperator(ctx.principal, idParam(ctx.params), input));
});
