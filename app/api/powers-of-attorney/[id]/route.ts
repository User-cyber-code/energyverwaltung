import { apiRoute, idParam, mutate } from "@/server/http/apiRoute";

/** DELETE /api/powers-of-attorney/:id – revokes it; the signed document stays as proof. */
export const DELETE = apiRoute((ctx) => mutate(ctx, () => ctx.services.powersOfAttorney.revoke(ctx.principal, idParam(ctx.params))));
