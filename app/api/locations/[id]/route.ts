/** PUT / DELETE /api/locations/:id */
import { apiRoute, idParam, mutate, parseBody } from "@/server/http/apiRoute";
import { locationInput } from "@/server/services/inputs";

/** Changes a site. */
export const PUT = apiRoute(async (ctx) => {
  const input = await parseBody(ctx.request, locationInput);
  return mutate(ctx, () => ctx.services.locations.update(ctx.principal, idParam(ctx.params), input));
});

/** Deletes a site. */
export const DELETE = apiRoute((ctx) => mutate(ctx, () => ctx.services.locations.remove(ctx.principal, idParam(ctx.params))));
