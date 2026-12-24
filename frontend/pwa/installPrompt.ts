/**
 * Browser side of "install as app" (PWA).
 *
 * Chrome/Edge on Android and desktop fire `beforeinstallprompt`; we keep the
 * event so a button can open the native install dialog later. iPhone Safari
 * has no such API – there the user taps Share → "Zum Home-Bildschirm".
 */

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

let deferredPrompt: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

/** Starts listening once (called from PwaRegistration on every page). */
export function captureInstallPrompt(): void {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as InstallPromptEvent;
    listeners.forEach((notify) => notify());
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    listeners.forEach((notify) => notify());
  });
}

/** Subscribes to changes of `canPromptInstall` (for useSyncExternalStore). */
export function subscribeInstallPrompt(notify: () => void): () => void {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

/** True when the browser offers a one-click install right now. */
export function canPromptInstall(): boolean {
  return deferredPrompt !== null;
}

/** Opens the browser's install dialog; resolves true when the user accepted. */
export async function promptInstall(): Promise<boolean> {
  if (!deferredPrompt) return false;
  const event = deferredPrompt;
  deferredPrompt = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  listeners.forEach((notify) => notify());
  return outcome === "accepted";
}

/** Which device the page runs on, to show the matching download option. */
export function detectPlatform(): "ios" | "android" | "desktop" {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}
