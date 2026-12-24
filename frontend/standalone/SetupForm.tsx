"use client";

/** First start: creates the first LORE account, then opens the empty customer overview. */
import { useState, type FormEvent } from "react";
import { portalApi } from "@/frontend/api/portalApi";
import { AuthLayout, FormError, PasswordField } from "./AuthLayout";

/** Renders name, e-mail and password of the first LORE administrator. */
export function SetupForm() {
  const [draft, setDraft] = useState({ firstName: "", lastName: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** Updates one form field. */
  const update = (key: keyof typeof draft, value: string) => setDraft((current) => ({ ...current, [key]: value }));

  /** Creates the account; the server signs it in at once. */
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await portalApi.createFirstAdmin(draft);
      window.location.assign("/");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Das Konto konnte nicht angelegt werden.");
      setBusy(false);
    }
  };

  return (
    <AuthLayout>
      <form className="login-form" onSubmit={submit}>
        <h1>Admin-Konto anlegen</h1>
        <p className="login-intro">Das Portal ist noch leer. Mit diesem Konto laden Sie danach Ihre Kunden ein.</p>
        <div className="login-names">
          <div>
            <label htmlFor="setup-first">Vorname</label>
            <input id="setup-first" autoComplete="given-name" value={draft.firstName} onChange={(e) => update("firstName", e.target.value)} required />
          </div>
          <div>
            <label htmlFor="setup-last">Nachname</label>
            <input id="setup-last" autoComplete="family-name" value={draft.lastName} onChange={(e) => update("lastName", e.target.value)} required />
          </div>
        </div>
        <label htmlFor="setup-email">E-Mail-Adresse</label>
        <input id="setup-email" type="email" autoComplete="username" value={draft.email} onChange={(e) => update("email", e.target.value)} required />
        <PasswordField id="setup-password" label="Passwort (mind. 12 Zeichen)" autoComplete="new-password" minLength={12} value={draft.password} onChange={(value) => update("password", value)} required />
        <FormError message={error} />
        <button className="primary" type="submit" disabled={busy}>{busy ? "Wird angelegt …" : "Konto anlegen"}</button>
      </form>
    </AuthLayout>
  );
}
