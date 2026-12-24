/** Clickable key-figure tile on the dashboard. */
import type { Zap } from "lucide-react";

/** Clickable key-figure tile on the dashboard. */
export function Stat({
  icon: Icon,
  label,
  value,
  sub,
  tone,
  onClick,
}: {
  icon: typeof Zap;
  label: string;
  value: string;
  sub: string;
  tone: string;
  onClick?: () => void;
}) {
  return (
    <button className="stat stat-button" onClick={onClick}>
      <div className={`stat-icon ${tone}`}>
        <Icon size={20} />
      </div>
      <span>{label}</span>
      <b>{value}</b>
      <small>{sub}</small>
    </button>
  );
}
