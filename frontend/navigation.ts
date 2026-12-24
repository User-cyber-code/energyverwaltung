/** The portal's main views and the sidebar navigation entries. */
import {
  Building2,
  ClipboardList,
  FileText,
  LayoutDashboard,
  MapPin,
  Settings,
  Sparkles,
  WalletCards,
  Zap,
} from "lucide-react";

export type View =
  | "Kunden"
  | "Dashboard"
  | "Verträge"
  | "Zählpunkte"
  | "Standorte"
  | "Rechnungen"
  | "KI-Center"
  | "Anträge"
  | "Einstellungen";

export const NAVIGATION: { label: View; icon: typeof Zap }[] = [
  { label: "Dashboard", icon: LayoutDashboard },
  { label: "Verträge", icon: FileText },
  { label: "Zählpunkte", icon: Zap },
  { label: "Standorte", icon: MapPin },
  { label: "Rechnungen", icon: WalletCards },
  { label: "KI-Center", icon: Sparkles },
  { label: "Anträge", icon: ClipboardList },
  { label: "Einstellungen", icon: Settings },
];

/** Extra first entry for LORE staff: the overview of all customers. */
export const LORE_NAVIGATION: { label: View; icon: typeof Zap } = { label: "Kunden", icon: Building2 };
