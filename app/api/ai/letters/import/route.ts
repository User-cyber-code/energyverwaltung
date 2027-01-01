import { apiRoute, mutate } from "@/server/http/apiRoute";
import { parseBodyWithFile } from "@/server/http/uploads";
import { letterImportInput } from "@/server/services/inputs";

/** POST /api/ai/letters/import – writes the reviewed values into the contract and stores the letter (multipart: `data`, `file`). */
export const POST = apiRoute(async (ctx) => {
  const { data, file } = await parseBodyWithFile(ctx.request, letterImportInput);
  return mutate(ctx, () => ctx.services.ai.importLetter(ctx.principal, data, file));
});
