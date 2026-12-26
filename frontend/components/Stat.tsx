/** Clickable key figure; several of them form a strip (".contract-stats") or a list (".portfolio"). */
export function Stat({
  label,
  value,
  sub,
  onClick,
}: {
  label: string;
  value: string;
  /** Short explanation below the figure. */
  sub: string;
  onClick?: () => void;
}) {
  return (
    <button className="stat stat-button" onClick={onClick}>
      <span>{label}</span>
      <b>{value}</b>
      <small>{sub}</small>
    </button>
  );
}
