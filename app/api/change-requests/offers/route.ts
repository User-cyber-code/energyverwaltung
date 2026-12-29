/** POST /api/change-requests/offers – the customer asks LORE for offers for several contracts. */
import { apiRoute, mutate, parseBody } from "@/server/http/apiRoute";
import { offerRequestInput } from "@/server/services/inputs";

export const POST = apiRoute(async (ctx) => {
  const { contractIds } = await parseBody(ctx.request, offerRequestInput);
  return mutate(ctx, () => ctx.services.changeRequests.requestOffers(ctx.principal, contractIds));
});
