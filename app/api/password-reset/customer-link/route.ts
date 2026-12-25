/** POST /api/password-reset/customer-link – LORE creates a password link for the admin of the open customer. */
import { apiRoute } from "@/server/http/apiRoute";

export const POST = apiRoute(async ({ services, principal }) => ({ body: await services.passwordReset.createLinkForCustomerAdmin(principal) }));
