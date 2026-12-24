/** One entry of the "Fristen & Handlungsbedarf" list. */
import { ChevronRight } from "lucide-react";

/** Clickable deadline row ("18 Tage · Kündigungsfrist") on the dashboard. */
export function Deadline({
  color,
  days,
  title,
  site,
  onClick,
}: {
  color: string;
  days: string;
  title: string;
  site: string;
  onClick?: () => void;
}) {
  return (
    <button className="deadline deadline-button" onClick={onClick}>
      <div className={`days ${color}`}>
        <b>{days}</b>
        <span>Tage</span>
      </div>
      <div>
        <strong>{title}</strong>
        <span>{site}</span>
      </div>
      <ChevronRight size={17} />
    </button>
  );
}
