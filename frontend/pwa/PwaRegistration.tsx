"use client";

/** Registers the service worker and captures the install prompt (rendered once in the root layout). */
import { useEffect } from "react";
import { captureInstallPrompt } from "./installPrompt";

/** Side-effect-only component; renders nothing. */
export function PwaRegistration() {
  useEffect(() => {
    captureInstallPrompt();
    if ("serviceWorker" in navigator && window.location.protocol === "https:") {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);
  return null;
}
