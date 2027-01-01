import { apiRoute, idParam, mutate } from "@/server/http/apiRoute";

/** POST /api/change-requests/:id/advance – service team sets the next status. */
export const POST = apiRoute((ctx) => mutate(ctx, () => ctx.services.changeRequests.advance(ctx.principal, idParam(ctx.params))));
