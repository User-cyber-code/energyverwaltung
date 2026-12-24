/** POST /api/locations – service team adds a location. */
import { apiRoute, mutate, parseBody } from "@/server/http/apiRoute";
import { locationInput } from "@/server/services/inputs";

export const POST = apiRoute(async (ctx) => {
  const input = await parseBody(ctx.request, locationInput);
  return mutate(ctx, () => ctx.services.locations.create(ctx.principal, input));
});
