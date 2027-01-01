import { apiRoute, parseWith } from "@/server/http/apiRoute";
import { readForm, readOptionalUpload } from "@/server/http/uploads";
import { letterTypeInput } from "@/server/services/inputs";

/** POST /api/ai/letters/analyze – multipart: optional `file`, `type`. Returns the recognised letter. */
export const POST = apiRoute(async ({ request, services, principal }) => {
  const form = await readForm(request);
  const declaredType = parseWith(letterTypeInput, form.get("type"));
  return { body: await services.ai.analyzeLetter(principal, await readOptionalUpload(form), declaredType) };
});
