/** POST /api/change-requests/:id/question – service team asks the customer; the request becomes "Rückfrage". */
import { apiRoute, idParam, mutate, parseBody } from "@/server/http/apiRoute";
import { requestQuestionInput } from "@/server/services/inputs";

export const POST = apiRoute(async (ctx) => {
  const { question } = await parseBody(ctx.request, requestQuestionInput);
  return mutate(ctx, () => ctx.services.changeRequests.ask(ctx.principal, idParam(ctx.params), question));
});
