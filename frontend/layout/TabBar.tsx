/** Phone only: the most used entries at the lower edge, within reach of the thumb. */
import { Camera, FileText, LayoutDashboard, Menu, WalletCards } from "lucide-react";
import type { View } from "../navigation";

/** "Mehr" opens the full sidebar; the photo button is missing for people who may not upload. */
export function TabBar({ view, onNavigate, onPhoto, onToggleMenu }: {
  view: View;
  onNavigate: (view: View) => void;
  onPhoto?: () => void;
  onToggleMenu: () => void;
}) {
  /** One entry that leads to a view. */
  const tab = (target: View, label: string, Icon: typeof Menu) => (
    <button className={view === target ? "active" : ""} onClick={() => onNavigate(target)}>
      <Icon size={22} />
      {label}
    </button>
  );
  return (
    <nav className="tab-bar" aria-label="Schnellzugriff">
      {tab("Dashboard", "Start", LayoutDashboard)}
      {tab("Verträge", "Verträge", FileText)}
      {onPhoto && (
        <button className="tab-photo" onClick={onPhoto}>
          <Camera size={22} />
          Foto
        </button>
      )}
      {tab("Rechnungen", "Rechnung", WalletCards)}
      <button className="mobile-menu" onClick={onToggleMenu}>
        <Menu size={22} />
        Mehr
      </button>
    </nav>
  );
}
