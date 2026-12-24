import type { Metadata, Viewport } from "next";
import { MessageHost } from "@/frontend/components/Messages";
import { PwaRegistration } from "@/frontend/pwa/PwaRegistration";
import "./globals.css";

export const metadata: Metadata = {
  title: "Energieverwaltung Kundenportal",
  description: "Alle Standorte, Zählpunkte, Verträge, Rechnungen und Fristen in einer zentralen Oberfläche.",
  manifest: "/manifest.webmanifest",
  applicationName: "LORE Energieportal",
  appleWebApp: { capable: true, title: "LORE Energie", statusBarStyle: "black-translucent" },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#0d2148",
};

/** Root HTML layout (German language, global styles, favicon, app manifest). */
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="de">
      <body>
        {children}
        <MessageHost />
        <PwaRegistration />
      </body>
    </html>
  );
}
