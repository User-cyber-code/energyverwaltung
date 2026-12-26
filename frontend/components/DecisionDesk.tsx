/** The dashboard's work desk: open deadlines on the left, the chosen contract with its figures on the right. */
import { useState } from "react";
import type { ContractDTO, DeadlineDTO } from "@/shared/domain";
import { Detail } from "./Detail";

/** Phones and tablets show the list only, so a tap opens the contract itself (same width as in globals.css). */
const LIST_ONLY = "(max-width: 1100px)";

/** "heute", "1 Tag" or "18 Tage". */
function daysLabel(days: number): string {
  return days === 0 ? "heute" : days === 1 ? "1 Tag" : `${days} Tage`;
}

/** What the date means for the customer, as a full sentence. */
function deadlineSentence(deadline: DeadlineDTO, contract: ContractDTO): string {
  const rest = deadline.days === 0 ? "Das ist heute." : `Es ${deadline.days === 1 ? "bleibt" : "bleiben"} ${daysLabel(deadline.days)}.`;
  return deadline.title === "Vertragsende"
    ? `Der Vertrag mit ${contract.provider} endet am ${deadline.date}. ${rest}`
    : `Der Vertrag mit ${contract.provider} ist bis zum ${deadline.date} kündbar. ${rest}`;
}

/** All contracts at the location of the chosen one, so their conditions can be compared. */
function SiteContracts({ contracts, chosenId, onOpen }: { contracts: ContractDTO[]; chosenId: number; onOpen: (contract: ContractDTO) => void }) {
  return (
    <div className="desk-table">
      <table>
        <thead>
          <tr>
            <th scope="col">Verträge am Standort</th>
            <th scope="col">Arbeitspreis</th>
            <th scope="col">Abschlag im Monat</th>
            <th scope="col">Vertragsende</th>
          </tr>
        </thead>
        <tbody>
          {contracts.map((contract) => (
            <tr key={contract.id} className={contract.id === chosenId ? "chosen" : ""}>
              <th scope="row">
                <button onClick={() => onOpen(contract)}>{contract.provider}</button>
                <small>{contract.type}</small>
              </th>
              <td>{contract.price}</td>
              <td>{contract.cost}</td>
              <td>{contract.end}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** List of deadlines with the details of the selected one; the first (most urgent) is selected at the start. */
export function DecisionDesk({ deadlines, contracts, onOpen, onShowAll }: {
  deadlines: DeadlineDTO[];
  contracts: ContractDTO[];
  onOpen: (contract: ContractDTO) => void;
  /** Leads to the contract list. */
  onShowAll: () => void;
}) {
  const [chosenId, setChosenId] = useState<number | null>(null);
  const contractOf = (deadline: DeadlineDTO) => contracts.find((contract) => contract.id === deadline.contractId);
  const chosen = deadlines.find((deadline) => deadline.contractId === chosenId) ?? deadlines[0];
  const contract = chosen && contractOf(chosen);

  /** Shows the contract beside the list, or opens it where there is no room beside the list. */
  const choose = (deadline: DeadlineDTO) => {
    const target = contractOf(deadline);
    if (target && window.matchMedia(LIST_ONLY).matches) onOpen(target);
    else setChosenId(deadline.contractId);
  };

  return (
    <div className="desk">
      <section className="desk-list">
        <h2>Offene Entscheidungen</h2>
        {deadlines.map((deadline) => (
          <button
            key={deadline.contractId}
            className="decision"
            aria-current={deadline === chosen ? "true" : undefined}
            onClick={() => choose(deadline)}
          >
            <strong>{deadline.site}</strong>
            <b className={deadline.tone}>{daysLabel(deadline.days)}</b>
            <span>{[deadline.type, contractOf(deadline)?.provider].filter(Boolean).join(", ")}</span>
            <span>{deadline.title} {deadline.date}</span>
          </button>
        ))}
        {deadlines.length === 0 && <p className="empty-note">Keine anstehenden Fristen.</p>}
      </section>
      <section className="desk-detail">
        {chosen && contract ? (
          <>
            <div>
              <h2>{contract.site}, {contract.type}</h2>
              <p>{deadlineSentence(chosen, contract)}</p>
            </div>
            <SiteContracts contracts={contracts.filter((c) => c.site === contract.site)} chosenId={contract.id} onOpen={onOpen} />
            <div className="desk-actions">
              <button className="primary" onClick={() => onOpen(contract)}>Vertrag öffnen</button>
              <button className="secondary-action" onClick={onShowAll}>Alle Verträge</button>
            </div>
            <div className="detail-grid">
              <Detail label="Zählernummer" value={contract.meter} />
              <Detail label="Verbrauch pro Jahr" value={contract.consumption} />
              <Detail label="Grundpreis" value={`${contract.base} / Monat`} />
              <Detail label="Status" value={contract.status} />
            </div>
          </>
        ) : (
          <p className="empty-note">Sobald eine Frist näher rückt, steht hier der Vertrag dazu.</p>
        )}
      </section>
    </div>
  );
}
