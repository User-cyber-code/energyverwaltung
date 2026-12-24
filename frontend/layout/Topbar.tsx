/** Top bar: mobile menu, search, access switch (LORE and demo) and notifications. */
import { Bell, LockKeyhole, Menu, Search } from "lucide-react";
import type { AccessMode } from "@/shared/domain";
import { AccessModeOptions } from "../components/AccessModeOptions";
import { showMessage } from "../components/Messages";

/** Renders search, access switch and notification bell. */
export function Topbar({
  query,
  onQueryChange,
  onToggleMenu,
  accessMode,
  showAccessSwitch,
  onAccessChange,
  alerts,
}: {
  query: string;
  onQueryChange: (query: string) => void;
  onToggleMenu: () => void;
  accessMode: AccessMode;
  /** Only LORE staff and the demo can switch; customers have one fixed role. */
  showAccessSwitch: boolean;
  onAccessChange: (mode: AccessMode) => void;
  /** Notifications for the bell, e.g. requests for extra meters. */
  alerts: string[];
}) {
  return (
    <header className="topbar">
      <button className="mobile-menu" onClick={onToggleMenu} aria-label="Menü">
        <Menu />
      </button>
      <div className="search">
        <Search size={18} />
        <input value={query} onChange={(e) => onQueryChange(e.target.value)} placeholder="Zählernummer, Straße oder Anbieter suchen …" />
        <kbd>⌘ K</kbd>
      </div>
      {showAccessSwitch && (
        <div className="access-switch" aria-label="Ansicht">
          <LockKeyhole size={15} />
          <select value={accessMode} onChange={(e) => onAccessChange(e.target.value as AccessMode)}>
            <AccessModeOptions />
          </select>
        </div>
      )}
      <button
        className="icon-btn"
        aria-label={`${alerts.length} Hinweise`}
        onClick={() => showMessage(alerts.length ? alerts.join("\n") : "Keine neuen Hinweise.", { title: "Hinweise", tone: "info" })}
      >
        <Bell size={19} />
        {alerts.length > 0 && <i />}
      </button>
    </header>
  );
}
