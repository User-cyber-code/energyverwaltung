"use client";

/** "Passwort vergessen": asks for the e-mail address and says what happens next. */
import { useState, type FormEvent } from "react";
import { portalApi } from "@/frontend/api/portalApi";
import { AuthLayout, FormError } from "./AuthLayout";

/** Renders the form, or the confirmation once the link was requested. */
export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [requested, setRequested] = useState(false);
  const [error, setError] = useState("");

  /** Requests the link. The answer is the same whether or not the account exists. */
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await portalApi.requestPasswordReset(email);
      setRequested(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Der Link konnte nicht angefordert werden.");
    }
    setBusy(false);
  };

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
