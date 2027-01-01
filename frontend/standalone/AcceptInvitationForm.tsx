"use client";

/** After an invitation or "Passwort vergessen" the person chooses a password; then they are signed in and see the portal. */
import { useState } from "react";
import { portalApi } from "@/frontend/api/portalApi";
import type { InvitationDetails } from "@/server/services/InvitationService";
import { MIN_PASSWORD_LENGTH } from "@/shared/domain";
import { AuthLayout, FormError, PasswordField } from "./AuthLayout";
import { openPortal, useSubmit } from "./useSubmit";

type Props = {
  token: string;
  /** The invitation, or the error message for an invalid/expired link. */
  invitation: InvitationDetails | string;
};

/** Renders the "set your password" form, or the reason the link cannot be used. */
export function AcceptInvitationForm({ token, invitation }: Props) {
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const { busy, error, submit } = useSubmit(async () => {
    if (password !== repeat) throw new Error("Die beiden Passwörter stimmen nicht überein.");
    await portalApi.acceptInvitation(token, password);
    return openPortal();
  }, "Das Passwort konnte nicht gespeichert werden.");

  if (typeof invitation === "string") {
    return (
      <AuthLayout>
        <div className="login-form">
          <h1>Link nicht gültig</h1>
          <p className="login-intro">{invitation}</p>
          <a className="primary" href="/login">Zur Anmeldung</a>
        </div>
      </AuthLayout>
    );
  }

  const isReset = invitation.purpose === "password_reset";
  return (
    <AuthLayout>
      <form className="login-form" onSubmit={submit}>
        <h1>{isReset ? "Neues Passwort" : `Willkommen, ${invitation.firstName}`}</h1>
        <p className="login-intro">
          Legen Sie Ihr Passwort für {invitation.company ? <b>{invitation.company}</b> : "das LORE Energieportal"} fest.
          Ihr Benutzername ist <b>{invitation.email}</b>.
        </p>
        {/* Lets password managers save the new password under the right user name. */}
        <input type="hidden" name="username" autoComplete="username" value={invitation.email} readOnly />
        <PasswordField id="invite-password" label={`Neues Passwort (mind. ${MIN_PASSWORD_LENGTH} Zeichen)`} autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} value={password} onChange={setPassword} required />
        <PasswordField id="invite-repeat" label="Passwort wiederholen" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} value={repeat} onChange={setRepeat} required />
        <FormError message={error} />
        <button className="primary" type="submit" disabled={busy}>{busy ? "Wird gespeichert …" : "Passwort festlegen"}</button>
        <p className="login-help">{isReset ? "Danach sind Sie auf allen anderen Geräten abgemeldet." : "Der Einladungslink gilt nur einmal."} Auf dem Handy? <a href="/app">App installieren</a></p>
      </form>
    </AuthLayout>
  );
}
