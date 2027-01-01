import { apiRoute, mutate, parseBody } from "@/server/http/apiRoute";
import { locationInput } from "@/server/services/inputs";

/** POST /api/locations – service team adds a location. */
export const POST = apiRoute(async (ctx) => {
  const input = await parseBody(ctx.request, locationInput);
  return mutate(ctx, () => ctx.services.locations.create(ctx.principal, input));
});
