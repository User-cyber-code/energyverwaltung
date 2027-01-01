/** PUT / DELETE /api/contracts/:id – edits or deletes a contract. */
import { apiRoute, idParam, mutate, parseBody } from "@/server/http/apiRoute";
import { contractInput } from "@/server/services/inputs";

/** Changes a contract. */
export const PUT = apiRoute(async (ctx) => {
  const input = await parseBody(ctx.request, contractInput);
  return mutate(ctx, () => ctx.services.contracts.update(ctx.principal, idParam(ctx.params), input));
});

/** Deletes a contract. */
export const DELETE = apiRoute((ctx) => mutate(ctx, () => ctx.services.contracts.remove(ctx.principal, idParam(ctx.params))));
