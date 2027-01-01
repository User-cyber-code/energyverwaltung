import { apiRoute, mutate, parseBody } from "@/server/http/apiRoute";
import { whatsAppSampleInput } from "@/server/services/inputs";

/** POST /api/whatsapp/sample – demo only: a sample photo arrives from the chosen contact. */
export const POST = apiRoute(async (ctx) => {
  const { contactId, isClear } = await parseBody(ctx.request, whatsAppSampleInput);
  return mutate(ctx, () => ctx.services.whatsapp.receiveSample(ctx.principal, contactId, isClear));
});
