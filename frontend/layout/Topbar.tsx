/** Top bar: mobile menu, search, access switch (LORE and demo) and notifications. */
import { Bell, LockKeyhole, Menu } from "lucide-react";
import type { AccessMode } from "@/shared/domain";
import { AccessModeOptions } from "../components/AccessModeOptions";
import { showMessage } from "../components/Messages";
import type { SearchHit } from "../search";
import { SearchBox } from "./SearchBox";

/** Renders search, access switch and notification bell. */
export function Topbar({
  query,
  onQueryChange,
  hits,
  onSelectHit,
  onToggleMenu,
  accessMode,
  showAccessSwitch,
  onAccessChange,
  alerts,
}: {
  query: string;
  onQueryChange: (query: string) => void;
  hits: SearchHit[];
  onSelectHit: (hit: SearchHit) => void;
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
      <SearchBox query={query} hits={hits} onQueryChange={onQueryChange} onSelect={onSelectHit} />
      {showAccessSwitch && (
        <div className="access-switch" aria-label="Ansicht">
          <LockKeyhole size={15} />
          <select aria-label="Ansicht wählen" value={accessMode} onChange={(e) => onAccessChange(e.target.value as AccessMode)}>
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
