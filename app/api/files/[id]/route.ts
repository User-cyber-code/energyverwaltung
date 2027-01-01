/** GET /api/files/:id – a stored file of the caller's company, unpacked. DELETE – a document attached to a contract. */
import { apiRoute, idParam, mutate } from "@/server/http/apiRoute";

/** Opens a stored file. */
export const GET = apiRoute(async ({ params, services, principal }) => ({
  body: null,
  file: await services.readings.file(principal, idParam(params)),
}));

/** Deletes a document of a contract. */
export const DELETE = apiRoute((ctx) => mutate(ctx, () => ctx.services.contracts.removeDocument(ctx.principal, idParam(ctx.params))));
