/**
 * Portal entry (server component). Resolves the signed-in user from the
 * session cookie, loads their snapshot and hands it to the client UI.
 * Without a valid session (production) the user is sent to /login; in demo
 * mode the demo customer is used automatically.
 */
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE } from "@/server/auth/sessionToken";
import { UnauthorizedError } from "@/server/core/errors";
import { getServices } from "@/server/http/runtime";
import { PortalApp } from "@/frontend/PortalApp";

export const dynamic = "force-dynamic";

/** Loads the signed-in user's snapshot on the server and renders the portal. */
export default async function HomePage() {
  const services = await getServices();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const principal = await services.auth.resolvePrincipal(token).catch((error: unknown) => {
    if (error instanceof UnauthorizedError) redirect("/login");
    throw error;
  });
  return <PortalApp initialSnapshot={await services.portal.snapshot(principal)} />;
}
