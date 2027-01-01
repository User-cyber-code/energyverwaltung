import { publicApiRoute } from "@/server/http/apiRoute";

/** GET /api/invitations/:token – who the invitation link is for (used by the mobile app). */
export const GET = publicApiRoute(async ({ params, services }) => ({
  body: await services.invitations.describe(params.token ?? ""),
}));
