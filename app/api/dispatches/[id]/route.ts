/** POST /api/dispatches/:id – { action: "erinnern" } repeats the mail, { action: "bestaetigen" } records the answer. */
import { apiRoute, idParam, mutate, parseBody } from "@/server/http/apiRoute";
import { dispatchActionInput } from "@/server/services/inputs";

export const POST = apiRoute(async (ctx) => {
  const { action } = await parseBody(ctx.request, dispatchActionInput);
  const { dispatches } = ctx.services;
  const id = idParam(ctx.params);
  return mutate(ctx, () => (action === "erinnern" ? dispatches.remind(ctx.principal, id) : dispatches.confirm(ctx.principal, id)));
});
