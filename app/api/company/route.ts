import { apiRoute, mutate, parseBody } from "@/server/http/apiRoute";
import { companyProfileInput } from "@/server/services/inputs";

/** PUT /api/company – company name and logo. */
export const PUT = apiRoute(async (ctx) => {
  const input = await parseBody(ctx.request, companyProfileInput);
  return mutate(ctx, () => ctx.services.company.updateProfile(ctx.principal, input));
});
