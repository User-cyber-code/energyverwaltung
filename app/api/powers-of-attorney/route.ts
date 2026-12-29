/** POST /api/powers-of-attorney – signs a power of attorney for one site. */
import { apiRoute, mutate, parseBody } from "@/server/http/apiRoute";
import { powerOfAttorneyInput } from "@/server/services/inputs";

export const POST = apiRoute(async (ctx) => {
  const input = await parseBody(ctx.request, powerOfAttorneyInput);
  return mutate(ctx, () => ctx.services.powersOfAttorney.sign(ctx.principal, input));
});
