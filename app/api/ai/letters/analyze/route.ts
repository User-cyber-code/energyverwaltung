/** POST /api/ai/letters/analyze – multipart: optional `file`, `type`. Returns the recognised letter. */
import { apiRoute, parseWith } from "@/server/http/apiRoute";
import { readOptionalUpload } from "@/server/http/uploads";
import { letterTypeInput } from "@/server/services/inputs";

export const POST = apiRoute(async ({ request, services, principal }) => {
  const form = await request.formData();
  const declaredType = parseWith(letterTypeInput, form.get("type"));
  return { body: await services.ai.analyzeLetter(principal, await readOptionalUpload(form), declaredType) };
});
