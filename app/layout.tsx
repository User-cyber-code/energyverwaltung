import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { MessageHost } from "@/frontend/components/Messages";
import { PwaRegistration } from "@/frontend/pwa/PwaRegistration";
import "./globals.css";

/** Text font of the whole portal, served from our own server (licence: app/fonts/OFL.txt). */
const figtree = localFont({ src: "./fonts/figtree-latin.woff2", weight: "300 900", variable: "--font-text" });
/** Further letters of the same font for names from other European countries, e.g. "Łódź" or "Plzeň". */
const figtreeExtended = localFont({ src: "./fonts/figtree-latin-ext.woff2", weight: "300 900", variable: "--font-text-extended", preload: false });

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
  themeColor: "#24111c",
};

/** Root HTML layout (German language, global styles, favicon, app manifest). */
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="de" className={`${figtree.variable} ${figtreeExtended.variable}`}>
      <body>
        {children}
        <MessageHost />
        <PwaRegistration />
      </body>
    </html>
  );
}
