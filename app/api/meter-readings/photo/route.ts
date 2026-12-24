/**
 * POST /api/meter-readings/photo – multipart: `file` (photo), optional `contractId`, `readOn`,
 * and for a meter the user confirmed as new: `newMeterAddress`, `newMeterType`, `newMeterProvider`.
 * The AI reads the meter, the photo is stored compressed with the matching meter.
 * Returns { outcome, snapshot }; outcome.status "unmatched" / "quota_full" = nothing stored.
 */
import { apiRoute } from "@/server/http/apiRoute";
import { readMeterUploadOptions, readUploads } from "@/server/http/uploads";

export const POST = apiRoute(async ({ request, services, principal }) => {
  const form = await request.formData();
  const [photo] = await readUploads(form);
  const outcome = await services.readings.recordPhoto(principal, photo, readMeterUploadOptions(form));
  return { body: { outcome, snapshot: await services.portal.snapshot(principal) } };
});
