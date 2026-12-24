/** POST /api/meter-quota/requests/:id/dismiss – customer hides LORE's answer after reading it. */
import { apiRoute, idParam, mutate } from "@/server/http/apiRoute";

export const POST = apiRoute((ctx) => mutate(ctx, () => ctx.services.quota.dismiss(ctx.principal, idParam(ctx.params))));
