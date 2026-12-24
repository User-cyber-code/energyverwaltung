/** GET /api/portal – the complete portal state for the signed-in user. */
import { apiRoute } from "@/server/http/apiRoute";

export const GET = apiRoute(async ({ services, principal }) => ({
  body: { snapshot: await services.portal.snapshot(principal) },
}));
