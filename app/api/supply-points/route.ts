/** POST /api/supply-points – new meter (created directly or filed as request); JSON, or multipart with the contract file. */
import { apiRoute } from "@/server/http/apiRoute";
import { parseBodyWithFile } from "@/server/http/uploads";
import { supplyPointInput } from "@/server/services/inputs";

export const POST = apiRoute(async ({ request, services, principal }) => {
  const { data, file } = await parseBodyWithFile(request, supplyPointInput);
  const outcome = await services.contracts.addSupplyPoint(principal, data, file);
  return { body: { outcome, snapshot: await services.portal.snapshot(principal) } };
});
