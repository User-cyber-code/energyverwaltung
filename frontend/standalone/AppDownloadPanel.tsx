"use client";

/** Download options for the mobile app; the option for the visitor's device is highlighted. */
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Download, Globe, MonitorSmartphone, Smartphone } from "lucide-react";
import { showMessage } from "../components/Messages";
import type { AppDownloadLinks } from "@/server/config/env";
import { canPromptInstall, detectPlatform, promptInstall, subscribeInstallPrompt } from "../pwa/installPrompt";

type Platform = ReturnType<typeof detectPlatform> | "unknown";

/** Reads the platform only in the browser (the server renders "unknown"). */
function usePlatform(): Platform {
  return useSyncExternalStore(
    () => () => undefined,
    detectPlatform,
    () => "unknown",
  );
}

/** True while the browser offers its one-click install dialog. */
function useCanInstall(): boolean {
  return useSyncExternalStore(subscribeInstallPrompt, canPromptInstall, () => false);
}

/** Renders the Android, iPhone and computer options plus the "use in browser" fallback. */
export function AppDownloadPanel({ links }: { links: AppDownloadLinks }) {
  const platform = usePlatform();
  const canInstall = useCanInstall();

  return (
    <main className="standalone-page">
      <section className="panel standalone-card">
        <div className="dialog-kicker">LORE ENERGY CONTROL · APP</div>
        <h2>Energieportal als App</h2>
        <p>Alle Verträge, Zählpunkte und Rechnungen auf dem Smartphone – mit denselben Daten wie im Browser.</p>

        <div className="app-download-options">
          <div className={`app-download-option ${platform === "android" ? "recommended" : ""}`}>
            <Smartphone />
            <span>
              <strong>Android</strong>
              <small>{links.playStoreUrl ? "Aus dem Google Play Store installieren" : links.androidApkUrl ? "App-Datei (APK) direkt herunterladen" : "Direkt aus Chrome installieren"}</small>
            </span>
            {links.playStoreUrl ? (
              <a className="primary" href={links.playStoreUrl}>Google Play</a>
            ) : links.androidApkUrl ? (
              <a className="primary" href={links.androidApkUrl} download><Download size={15} /> APK</a>
            ) : (
              <InstallButton canInstall={canInstall && platform === "android"} />
            )}
          </div>

          <div className={`app-download-option ${platform === "ios" ? "recommended" : ""}`}>
            <Smartphone />
            <span>
              <strong>iPhone & iPad</strong>
              {links.appStoreUrl ? (
                <small>Aus dem App Store installieren</small>
              ) : (
                <ol className="ios-steps">
                  <li>Diese Seite in <b>Safari</b> öffnen</li>
                  <li>Auf <b>Teilen</b> tippen</li>
                  <li><b>„Zum Home-Bildschirm“</b> wählen</li>
                </ol>
              )}
            </span>
            {links.appStoreUrl ? <a className="primary" href={links.appStoreUrl}>App Store</a> : <span />}
          </div>

          <div className={`app-download-option ${platform === "desktop" ? "recommended" : ""}`}>
            <MonitorSmartphone />
            <span>
              <strong>Computer</strong>
              <small>Als eigenes Fenster in Chrome oder Edge installieren</small>
            </span>
            <InstallButton canInstall={canInstall && platform === "desktop"} />
          </div>
        </div>

        <div className="editor-footer">
          <span>Kein Download nötig: das Portal funktioniert auch im Browser.</span>
          <div><Link className="cancel-action" href="/"><Globe size={15} /> Im Browser öffnen</Link></div>
        </div>
      </section>
    </main>
  );
}

/** Opens the browser's install dialog, or explains where to find it. */
function InstallButton({ canInstall }: { canInstall: boolean }) {
  return (
    <button
      className="primary"
      onClick={() =>
        canInstall
          ? promptInstall()
          : showMessage("Bitte im Browsermenü (⋮) „App installieren“ bzw. „Zum Startbildschirm hinzufügen“ wählen.", { title: "App installieren", tone: "info" })
      }
    >
      <Download size={15} /> Installieren
    </button>
  );
}
