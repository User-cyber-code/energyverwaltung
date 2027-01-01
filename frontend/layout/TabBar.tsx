/** Phone only: the most used pages at the lower edge, within reach of the thumb. */
import { Camera, Menu } from "lucide-react";
import type { Area, View } from "../navigation";

/** Two areas beside the photo button on each side, "Mehr" is one of them. */
const SHOWN_AREAS = 3;

/** Menu at the bottom of the screen on phones. */
export function TabBar({ areas, view, onNavigate, onPhoto, onToggleMenu }: {
  areas: Area[];
  view: View;
  onNavigate: (view: View) => void;
  /** Missing for people who may not record readings. */
  onPhoto?: () => void;
  onToggleMenu: () => void;
}) {
  const tabs = areas.filter((area) => area.label !== "Kunden").slice(0, SHOWN_AREAS).map(({ label, icon: Icon, pages }) => (
    <button key={label} className={pages.some((page) => page.view === view) ? "active" : ""} onClick={() => onNavigate(pages[0].view)}>
      <Icon size={22} strokeWidth={1.8} />
      {label}
    </button>
  ));
  return (
    <nav className="tab-bar" aria-label="Schnellzugriff">
      {tabs.slice(0, 2)}
      {onPhoto && (
        <button className="tab-photo" onClick={onPhoto}>
          <Camera size={22} strokeWidth={1.8} />
          Foto
        </button>
      )}
      {tabs.slice(2)}
      <button className="mobile-menu" onClick={onToggleMenu}>
        <Menu size={22} strokeWidth={1.8} />
        Mehr
      </button>
    </nav>
  );
}
