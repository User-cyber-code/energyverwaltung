import { apiRoute, idParam, mutate } from "@/server/http/apiRoute";

/** DELETE /api/whatsapp/contacts/:id – the person may no longer send photos. */
export const DELETE = apiRoute((ctx) => mutate(ctx, () => ctx.services.whatsapp.removeContact(ctx.principal, idParam(ctx.params))));
