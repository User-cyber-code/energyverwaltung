/** GET /api/files/:id – a stored meter photo or bill of the caller's company, unpacked. */
import { apiRoute, idParam } from "@/server/http/apiRoute";

export const GET = apiRoute(async ({ params, services, principal }) => ({
  body: null,
  file: await services.readings.file(principal, idParam(params)),
}));
