/** POST /api/ai/letters/import – records the recognised letter in the history. */
import { apiRoute, mutate, parseBody } from "@/server/http/apiRoute";
import { letterImportInput } from "@/server/services/inputs";

export const POST = apiRoute(async (ctx) => {
  const input = await parseBody(ctx.request, letterImportInput);
  return mutate(ctx, () => ctx.services.ai.importLetter(ctx.principal, input));
});
