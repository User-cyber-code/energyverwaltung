/** Top bar: search, access switch (LORE and demo), notifications and, on the dashboard, the two uploads. */
import { Bell, Camera, LockKeyhole, ReceiptText } from "lucide-react";
import type { AccessMode } from "@/shared/domain";
import { AccessModeOptions } from "../components/AccessModeOptions";
import { showMessage } from "../components/Messages";
import type { SearchHit } from "../search";
import { SearchBox } from "./SearchBox";

/** Renders the bar above every page. */
export function Topbar({
  query,
  onQueryChange,
  hits,
  onSelectHit,
  accessMode,
  showAccessSwitch,
  onAccessChange,
  alerts,
  onPhoto,
  onBill,
}: {
  query: string;
  onQueryChange: (query: string) => void;
  hits: SearchHit[];
  onSelectHit: (hit: SearchHit) => void;
  accessMode: AccessMode;
  /** Only LORE staff and the demo can switch; customers have one fixed role. */
  showAccessSwitch: boolean;
  onAccessChange: (mode: AccessMode) => void;
  /** Notifications for the bell, e.g. requests for extra meters. */
  alerts: string[];
  /** Upload buttons; missing on the other pages and for people who may not upload. */
  onPhoto?: () => void;
  onBill?: () => void;
}) {
  return (
    <header className="topbar">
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
      {onPhoto && <button className="secondary-action" onClick={onPhoto}><Camera size={18} /> Zählerfoto</button>}
      {onBill && <button className="primary" onClick={onBill}><ReceiptText size={18} /> Rechnung hochladen</button>}
    </header>
  );
}
