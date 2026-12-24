"use client";

/** The invited person chooses a password; afterwards they are signed in and see the portal. */
import { useState, type FormEvent } from "react";
import { portalApi } from "@/frontend/api/portalApi";
import type { InvitationDetails } from "@/server/services/InvitationService";
import { AuthLayout, FormError, PasswordField } from "./AuthLayout";

type Props = {
  token: string;
  /** The invitation, or the error message for an invalid/expired link. */
  invitation: InvitationDetails | string;
};

/** Renders the "set your password" form, or the reason the link cannot be used. */
export function AcceptInvitationForm({ token, invitation }: Props) {
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  /** Checks both passwords match, accepts the invitation and opens the portal. */
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password !== repeat) return setError("Die beiden Passwörter stimmen nicht überein.");
    setBusy(true);
    setError("");
    try {
      await portalApi.acceptInvitation(token, password);
      window.location.assign("/");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Die Einladung konnte nicht angenommen werden.");
      setBusy(false);
    }
  };

  if (typeof invitation === "string") {
    return (
      <AuthLayout>
        <div className="login-form">
          <h1>Einladung nicht gültig</h1>
          <p className="login-intro">{invitation}</p>
          <a className="primary" href="/login">Zur Anmeldung</a>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <form className="login-form" onSubmit={submit}>
        <h1>Willkommen, {invitation.firstName}</h1>
        <p className="login-intro">
          Legen Sie Ihr Passwort für {invitation.company ? <b>{invitation.company}</b> : "das LORE Energieportal"} fest.
          Ihr Benutzername ist <b>{invitation.email}</b>.
        </p>
        {/* Lets password managers save the new password under the right user name. */}
        <input type="hidden" name="username" autoComplete="username" value={invitation.email} readOnly />
        <PasswordField id="invite-password" label="Neues Passwort (mind. 8 Zeichen)" autoComplete="new-password" minLength={8} value={password} onChange={setPassword} required />
        <PasswordField id="invite-repeat" label="Passwort wiederholen" autoComplete="new-password" minLength={8} value={repeat} onChange={setRepeat} required />
        <FormError message={error} />
        <button className="primary" type="submit" disabled={busy}>{busy ? "Wird gespeichert …" : "Passwort festlegen"}</button>
        <p className="login-help">Der Einladungslink gilt nur einmal. Auf dem Handy? <a href="/app">App installieren</a></p>
      </form>
    </AuthLayout>
  );
}
