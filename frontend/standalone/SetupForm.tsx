"use client";

/** First start: creates the first LORE account, then opens the empty customer overview. */
import { useState } from "react";
import { portalApi } from "@/frontend/api/portalApi";
import { MIN_PASSWORD_LENGTH } from "@/shared/domain";
import { AuthLayout, FormError, PasswordField } from "./AuthLayout";
import { openPortal, useSubmit } from "./useSubmit";

/** Renders name, e-mail and password of the first LORE administrator. */
export function SetupForm() {
  const [draft, setDraft] = useState({ firstName: "", lastName: "", email: "", password: "" });
  /** Updates one form field. */
  const update = (key: keyof typeof draft, value: string) => setDraft((current) => ({ ...current, [key]: value }));

  const { busy, error, submit } = useSubmit(async () => {
    await portalApi.createFirstAdmin(draft); // the server signs the new account in at once
    return openPortal();
  }, "Das Konto konnte nicht angelegt werden.");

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
        <PasswordField id="setup-password" label={`Passwort (mind. ${MIN_PASSWORD_LENGTH} Zeichen)`} autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} value={draft.password} onChange={(value) => update("password", value)} required />
        <FormError message={error} />
        <button className="primary" type="submit" disabled={busy}>{busy ? "Wird angelegt …" : "Konto anlegen"}</button>
      </form>
    </AuthLayout>
  );
}
