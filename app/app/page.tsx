/**
 * /app – download page linked from the top bar and from every invitation
 * e-mail. Store links come from the server configuration, so publishing the
 * app only means setting PLAY_STORE_URL / APP_STORE_URL.
 */
import { getConfig } from "@/server/config/env";
import { AppDownloadPanel } from "@/frontend/standalone/AppDownloadPanel";

export const dynamic = "force-dynamic";

/** Renders the download options for Android, iPhone and the browser. */
export default function AppDownloadPage() {
  return <AppDownloadPanel links={getConfig().appDownloads} />;
}
