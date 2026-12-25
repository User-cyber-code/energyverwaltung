/** GET /api/invoices/:id/pdf – downloads a bill as one PDF, also if its pages were photographed. */
import { apiRoute, idParam } from "@/server/http/apiRoute";

export const GET = apiRoute(async ({ params, services, principal }) => ({
  body: null,
  file: { ...(await services.invoices.downloadPdf(principal, idParam(params))), attachment: true },
}));
