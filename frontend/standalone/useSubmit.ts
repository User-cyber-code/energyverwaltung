"use client";

/** What every form of the sign-in pages shares: lock the button, run the request, show the error. */
import { useState, type FormEvent } from "react";

/**
 * @param action Sends the form. The button stays locked afterwards when it
 *   returns "leaving", because the browser is already opening another page.
 * @param fallback Message when the error has none of its own.
 */
export function useSubmit(action: () => Promise<"leaving" | void>, fallback: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  /** Handler for the form's onSubmit. */
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if ((await action()) === "leaving") return;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : fallback);
    }
    setBusy(false);
  };

  return { busy, error, submit };
}

/** Opens the portal with the session cookie that was just set. */
export function openPortal(): "leaving" {
  window.location.assign("/");
  return "leaving";
}
