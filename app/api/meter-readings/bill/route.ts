/**
 * POST /api/meter-readings/bill – multipart: one PDF or several page photos as `file`,
 * optional `contractId` or the new-meter fields (see ../photo/route.ts).
 * The AI reads the bill, checks real vs. estimated readings and files corrections for LORE.
 * Returns { outcome, snapshot }.
 */
import { apiRoute } from "@/server/http/apiRoute";
import { readMeterUploadOptions, readUploads } from "@/server/http/uploads";

export const POST = apiRoute(async ({ request, services, principal }) => {
  const form = await request.formData();
  const outcome = await services.readings.importBill(principal, await readUploads(form), readMeterUploadOptions(form));
  return { body: { outcome, snapshot: await services.portal.snapshot(principal) } };
});
