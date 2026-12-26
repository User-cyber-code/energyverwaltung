import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { MessageHost } from "@/frontend/components/Messages";
import { PwaRegistration } from "@/frontend/pwa/PwaRegistration";
import "./globals.css";

/** Text font of the whole portal, served from our own server (licence: app/fonts/OFL.txt). */
const geist = localFont({ src: "./fonts/geist-latin.woff2", weight: "100 900", variable: "--font-text" });

export const metadata: Metadata = {
  title: "Energieverwaltung Kundenportal",
  description: "Alle Standorte, Zählpunkte, Verträge, Rechnungen und Fristen in einer zentralen Oberfläche.",
  manifest: "/manifest.webmanifest",
  applicationName: "LORE Energieportal",
  appleWebApp: { capable: true, title: "LORE Energie", statusBarStyle: "default" },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
};

/** Root HTML layout (German language, global styles, favicon, app manifest). */
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="de" className={geist.variable}>
      <body>
        {children}
        <MessageHost />
        <PwaRegistration />
      </body>
    </html>
  );
}
