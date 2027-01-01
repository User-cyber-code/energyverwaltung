import { after } from "next/server";
import { parseBody, publicApiRoute } from "@/server/http/apiRoute";
import { passwordResetInput } from "@/server/services/inputs";

/** POST /api/password-reset – "Passwort vergessen": e-mails a link; the answer never reveals whether the account exists. */
export const POST = publicApiRoute(async ({ request, services }) => {
  const { email } = await parseBody(request, passwordResetInput);
  await services.passwordReset.ensureCanRequest(email);
  // Sent after the answer: otherwise the waiting time would show which addresses have an account.
  after(() => services.passwordReset.sendResetLink(email).catch((error: unknown) => console.error("[password-reset]", error)));
  return { body: { ok: true } };
});
