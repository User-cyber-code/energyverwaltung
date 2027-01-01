import { apiRoute, mutate, parseBody } from "@/server/http/apiRoute";
import { contractInput } from "@/server/services/inputs";

/** POST /api/contracts – service team creates a contract. */
export const POST = apiRoute(async (ctx) => {
  const input = await parseBody(ctx.request, contractInput);
  return mutate(ctx, () => ctx.services.contracts.create(ctx.principal, input));
});
