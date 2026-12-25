"use client";

/**
 * Sign-in page for real (non-demo) accounts: customer users, customer admins,
 * employees and LORE staff.
 */
import { useState, type FormEvent } from "react";
import { portalApi } from "@/frontend/api/portalApi";
import { AuthLayout, FormError, PasswordField } from "./AuthLayout";

/** Renders the e-mail/password form. */
export function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  /** Sends the credentials; on success the session cookie is set and we open the portal. */
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await portalApi.login(email, password);
      window.location.assign("/");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Anmeldung fehlgeschlagen.");
      setBusy(false);
    }
  };

  return (
    <AuthLayout>
      <form className="login-form" onSubmit={submit}>
        <h1>Anmelden</h1>
        <p className="login-intro">Für Kunden, ihre Mitarbeiter und das LORE-Team.</p>
        <label htmlFor="login-email">E-Mail-Adresse</label>
        <input id="login-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <PasswordField id="login-password" label="Passwort" autoComplete="current-password" value={password} onChange={setPassword} required />
        <a className="login-forgot" href="/forgot-password">Passwort vergessen?</a>
        <FormError message={error} />
        <button className="primary" type="submit" disabled={busy}>{busy ? "Wird angemeldet …" : "Anmelden"}</button>
        <p className="login-help"><strong>Als Kunde zum ersten Mal hier?</strong> Öffnen Sie den Link aus Ihrer Einladung und legen Sie Ihr Passwort fest. Danach melden Sie sich hier mit Ihrer E-Mail-Adresse an.</p>
        <p className="login-help">Noch keine Einladung? Ihr Administrator oder das LORE Service-Team schickt sie Ihnen.</p>
      </form>
    </AuthLayout>
  );
}
