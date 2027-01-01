/** POST /api/whatsapp/messages/:id – answers a question and books the file; DELETE – closes the message without booking. */
import { apiRoute, idParam, mutate, parseBody } from "@/server/http/apiRoute";
import { whatsAppAnswerInput } from "@/server/services/inputs";

/** Answers the open question of a message. */
export const POST = apiRoute(async (ctx) => {
  const input = await parseBody(ctx.request, whatsAppAnswerInput);
  return mutate(ctx, () => ctx.services.whatsapp.resolve(ctx.principal, idParam(ctx.params), input));
});

/** Discards a message with its file. */
export const DELETE = apiRoute((ctx) => mutate(ctx, () => ctx.services.whatsapp.dismiss(ctx.principal, idParam(ctx.params))));
