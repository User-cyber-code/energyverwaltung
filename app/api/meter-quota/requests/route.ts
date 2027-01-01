import { apiRoute, mutate, parseBody } from "@/server/http/apiRoute";
import { quotaRequestInput } from "@/server/services/inputs";

/** POST /api/meter-quota/requests – customer asks LORE for additional (paid) Zählpunkte. */
export const POST = apiRoute(async (ctx) => {
  const input = await parseBody(ctx.request, quotaRequestInput);
  return mutate(ctx, () => ctx.services.quota.request(ctx.principal, input));
});
