/**
 * /invite/<token> – the link from the invitation e-mail. Shows who the
 * invitation is for and lets the person choose their own password.
 */
import { getServices } from "@/server/http/runtime";
import { DomainError } from "@/server/core/errors";
import { AcceptInvitationForm } from "@/frontend/standalone/AcceptInvitationForm";

export const dynamic = "force-dynamic";

/** Loads the invitation; an invalid or used link renders the error message instead of the form. */
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const services = await getServices();
  const invitation = await services.invitations.describe(token).catch((error: unknown) => {
    if (error instanceof DomainError) return error.message;
    throw error;
  });
  return <AcceptInvitationForm token={token} invitation={invitation} />;
}
