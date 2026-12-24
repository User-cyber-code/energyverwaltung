/** PUT /api/change-requests/:id/supply-point – corrects a "new meter" request until LORE has approved it. */
import { apiRoute, idParam, mutate } from "@/server/http/apiRoute";
import { parseBodyWithFile } from "@/server/http/uploads";
import { supplyPointInput } from "@/server/services/inputs";

export const PUT = apiRoute(async (ctx) => {
  const { data, file } = await parseBodyWithFile(ctx.request, supplyPointInput);
  return mutate(ctx, () => ctx.services.changeRequests.reviseSupplyPoint(ctx.principal, idParam(ctx.params), data, file));
});
