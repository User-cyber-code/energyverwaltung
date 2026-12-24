/** POST /api/meter-quota/requests/:id/decide – LORE approves ({ approve: true }) or declines. */
import { apiRoute, idParam, mutate, parseBody } from "@/server/http/apiRoute";
import { quotaDecisionInput } from "@/server/services/inputs";

export const POST = apiRoute(async (ctx) => {
  const { approve } = await parseBody(ctx.request, quotaDecisionInput);
  return mutate(ctx, () => ctx.services.quota.decide(ctx.principal, idParam(ctx.params), approve));
});
