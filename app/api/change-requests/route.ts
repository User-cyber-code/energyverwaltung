/** POST /api/change-requests – the customer asks LORE to change a value of a contract; JSON, or multipart with a document. */
import { apiRoute, mutate } from "@/server/http/apiRoute";
import { parseBodyWithFile } from "@/server/http/uploads";
import { contractChangeInput } from "@/server/services/inputs";

export const POST = apiRoute(async (ctx) => {
  const { data, file } = await parseBodyWithFile(ctx.request, contractChangeInput);
  return mutate(ctx, () => ctx.services.changeRequests.requestChange(ctx.principal, data, file));
});
