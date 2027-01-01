"use client";

/** "Passwort vergessen": asks for the e-mail address and says what happens next. */
import { useState } from "react";
import { portalApi } from "@/frontend/api/portalApi";
import { AuthLayout, FormError } from "./AuthLayout";
import { useSubmit } from "./useSubmit";

/** Renders the form, or the confirmation once the link was requested. */
export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [requested, setRequested] = useState(false);
  const { busy, error, submit } = useSubmit(async () => {
    await portalApi.requestPasswordReset(email); // same answer whether or not the account exists
    setRequested(true);
  }, "Der Link konnte nicht angefordert werden.");

  if (requested) {
    return (
      <AuthLayout>
        <div className="login-form">
          <h1>E-Mail prüfen</h1>
          <p className="login-intro">Gibt es ein Konto mit <b>{email}</b>, ist der Link zum neuen Passwort unterwegs. Sehen Sie auch im Spam-Ordner nach.</p>
          <a className="primary" href="/login">Zur Anmeldung</a>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <form className="login-form" onSubmit={submit}>
        <h1>Passwort vergessen</h1>
        <p className="login-intro">Wir senden Ihnen einen Link, mit dem Sie ein neues Passwort festlegen.</p>
        <label htmlFor="reset-email">E-Mail-Adresse</label>
        <input id="reset-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <FormError message={error} />
        <button className="primary" type="submit" disabled={busy}>{busy ? "Wird angefordert …" : "Link anfordern"}</button>
        <p className="login-help"><a href="/login">Zurück zur Anmeldung</a></p>
      </form>
    </AuthLayout>
  );
}
