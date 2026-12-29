/** PUT /api/whatsapp/contacts – releases a person for the WhatsApp number (no id) or changes the entry. */
import { apiRoute, mutate, parseBody } from "@/server/http/apiRoute";
import { whatsAppContactInput } from "@/server/services/inputs";

export const PUT = apiRoute(async (ctx) => {
  const input = await parseBody(ctx.request, whatsAppContactInput);
  return mutate(ctx, () => ctx.services.whatsapp.saveContact(ctx.principal, input));
});
