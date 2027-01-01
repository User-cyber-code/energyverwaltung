/** The portal's pages and how the menu groups them: few areas, each with its pages as tabs. */
import { Building2, ChartNoAxesColumn, FileText, FolderOpen, LayoutGrid, MessageSquareText, Send, Settings, type LucideIcon } from "lucide-react";
import type { Capabilities } from "@/shared/permissions";

export type View =
  | "Kunden"
  | "Dashboard"
  | "Verträge"
  | "Standorte"
  | "Zählpunkte"
  | "Rechnungen"
  | "WhatsApp"
  | "KI-Center"
  | "Autopilot"
  | "Anträge"
  | "Vollmachten"
  | "Kosten"
  | "Einstellungen";

type Page = { view: View; label: string; isVisible: (caps: Capabilities) => boolean };
export type Area = { label: string; icon: LucideIcon; pages: Page[] };

/** Visible for everybody who may see contracts and sites. */
const portfolio = (caps: Capabilities) => caps.seesPortfolio;

const AREAS: Area[] = [
  { label: "Kunden", icon: Building2, pages: [{ view: "Kunden", label: "Kunden", isVisible: (caps) => caps.isService }] },
  { label: "Übersicht", icon: LayoutGrid, pages: [{ view: "Dashboard", label: "Übersicht", isVisible: (caps) => caps.seesDashboard }] },
  {
    label: "Portfolio",
    icon: FolderOpen,
    pages: [
      { view: "Verträge", label: "Verträge", isVisible: portfolio },
      { view: "Standorte", label: "Objekte", isVisible: portfolio },
      { view: "Zählpunkte", label: "Zählpunkte", isVisible: portfolio },
    ],
  },
  {
    label: "Dokumente",
    icon: FileText,
    pages: [
      { view: "Rechnungen", label: "Rechnungen", isVisible: (caps) => caps.seesAccounting },
      { view: "WhatsApp", label: "WhatsApp-Eingang", isVisible: (caps) => caps.canReadMeters },
      { view: "KI-Center", label: "KI-Erkennung", isVisible: (caps) => caps.usesAi && caps.canUpload },
    ],
  },
  { label: "Autopilot", icon: Send, pages: [{ view: "Autopilot", label: "Autopilot", isVisible: (caps) => caps.canRequestChanges || caps.canSendBills }] },
  {
    label: "Anfragen",
    icon: MessageSquareText,
    pages: [
      { view: "Anträge", label: "Anfragen an LORE", isVisible: portfolio },
      { view: "Vollmachten", label: "Vollmachten", isVisible: (caps) => caps.seesPortfolio && caps.seesSettings },
    ],
  },
  { label: "Kosten", icon: ChartNoAxesColumn, pages: [{ view: "Kosten", label: "Kosten", isVisible: (caps) => caps.seesPortfolio && caps.seesAccounting }] },
  { label: "Einstellungen", icon: Settings, pages: [{ view: "Einstellungen", label: "Einstellungen", isVisible: (caps) => caps.seesSettings }] },
];

/** The menu of one person: areas without a visible page are left out. */
export function visibleAreas(caps: Capabilities): Area[] {
  return AREAS.map((area) => ({ ...area, pages: area.pages.filter((page) => page.isVisible(caps)) })).filter((area) => area.pages.length > 0);
}
