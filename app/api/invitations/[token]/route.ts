/** GET /api/invitations/:token – who the invitation link is for (used by the mobile app). */
import { publicApiRoute } from "@/server/http/apiRoute";

export const GET = publicApiRoute(async ({ params, services }) => ({
  body: await services.invitations.describe(params.token ?? ""),
}));
