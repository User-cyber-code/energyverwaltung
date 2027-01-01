/** The next deadlines of the dashboard; a click opens the contract. */
import type { ContractDTO, DeadlineDTO } from "@/shared/domain";
import type { Place } from "@/shared/places";

/** "heute", "1 Tag" or "18 Tage". */
function daysLabel(days: number): string {
  return days === 0 ? "heute" : days === 1 ? "1 Tag" : `${days} Tage`;
}

/** Lists the next notice and contract dates; a click opens the contract. */
export function DeadlineList({ deadlines, contracts, places, onOpen }: {
  deadlines: DeadlineDTO[];
  contracts: ContractDTO[];
  places: Map<string, Place>;
  onOpen: (contract: ContractDTO) => void;
}) {
  if (deadlines.length === 0) return <p className="panel empty-state">Keine anstehenden Fristen.</p>;
  return (
    <div className="panel deadlines">
      {deadlines.map((deadline) => {
        const contract = contracts.find((candidate) => candidate.id === deadline.contractId)!;
        return (
          <button key={deadline.contractId} onClick={() => onOpen(contract)}>
            <span>
              <strong>{deadline.site}</strong>
              <small>{places.get(deadline.site)?.city || contract.address}</small>
            </span>
            <span className="deadline-supply">{[deadline.type, contract.provider].filter(Boolean).join(", ")}</span>
            <span className="deadline-date">
              {deadline.date}
              <small>{deadline.title === "Vertragsende" ? "Vertrag endet" : "Kündigen bis"}</small>
            </span>
            <b className={deadline.tone}>{daysLabel(deadline.days)}</b>
          </button>
        );
      })}
    </div>
  );
}
