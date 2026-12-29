/** PUT /api/whatsapp/number – LORE assigns the customer's own WhatsApp number. */
import { apiRoute, mutate, parseBody } from "@/server/http/apiRoute";
import { whatsAppNumberInput } from "@/server/services/inputs";

export const PUT = apiRoute(async (ctx) => {
  const input = await parseBody(ctx.request, whatsAppNumberInput);
  return mutate(ctx, () => ctx.services.whatsapp.saveNumber(ctx.principal, input));
});
