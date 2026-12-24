/** DELETE /api/change-requests/:id – withdraws a request until LORE has approved it. */
import { apiRoute, idParam, mutate } from "@/server/http/apiRoute";

export const DELETE = apiRoute((ctx) => mutate(ctx, () => ctx.services.changeRequests.withdraw(ctx.principal, idParam(ctx.params))));
