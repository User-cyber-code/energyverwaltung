/** GET /api/invoices/archive?year=2026 – all bills of a year (or "alle") as ZIP with one PDF per bill. */
import { apiRoute, parseWith } from "@/server/http/apiRoute";
import { invoiceYearInput } from "@/server/services/inputs";

export const GET = apiRoute(async ({ request, services, principal }) => {
  const year = parseWith(invoiceYearInput, request.nextUrl.searchParams.get("year"));
  return { body: null, file: { ...(await services.invoices.downloadArchive(principal, year)), attachment: true } };
});
