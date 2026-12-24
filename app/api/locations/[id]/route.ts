/** PUT / DELETE /api/locations/:id */
import { apiRoute, idParam, mutate, parseBody } from "@/server/http/apiRoute";
import { locationInput } from "@/server/services/inputs";

export const PUT = apiRoute(async (ctx) => {
  const input = await parseBody(ctx.request, locationInput);
  return mutate(ctx, () => ctx.services.locations.update(ctx.principal, idParam(ctx.params), input));
});

export const DELETE = apiRoute((ctx) => mutate(ctx, () => ctx.services.locations.remove(ctx.principal, idParam(ctx.params))));
