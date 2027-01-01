import { apiRoute, idParam, mutate } from "@/server/http/apiRoute";

/** DELETE /api/change-requests/:id – withdraws a request until LORE has approved it. */
export const DELETE = apiRoute((ctx) => mutate(ctx, () => ctx.services.changeRequests.withdraw(ctx.principal, idParam(ctx.params))));
