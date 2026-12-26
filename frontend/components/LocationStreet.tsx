/** The customer's locations as a street of houses, the urgent ones first (top of the dashboard). */
import type { LocationDTO } from "@/shared/domain";
import { buildingKindFor } from "../buildings";
import { Building } from "./Building";

/** One house per location with its next deadline above and its monthly cost below. */
export function LocationStreet({ locations, onOpen }: { locations: LocationDTO[]; onOpen: () => void }) {
  const urgentFirst = [...locations].sort((a, b) => Number(b.risk) - Number(a.risk));
  return (
    <div className="street">
      {urgentFirst.map((location) => (
        <button key={location.id} className="street-house" onClick={onOpen}>
          <span className={`street-deadline ${location.risk ? "urgent" : ""}`}>
            {location.deadline === "–" ? "Keine Frist" : `${location.risk ? "noch " : ""}${location.deadline}`}
          </span>
          <Building kind={buildingKindFor(location)} />
          <span className="street-label">
            <strong>{location.name}</strong>
            <span>{location.cost}{location.cost.includes("€") && <small> im Monat</small>}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
