/** "Vertrags-Abgleich" of the AI dialogs: shows the matching contract and lets the user choose another one. */
import { useState } from "react";
import { Zap } from "lucide-react";
import type { ContractDTO } from "@/shared/domain";

/** Shows the contract a document was matched to and lets the user choose another one. */
export function ContractMatch({
  contracts,
  contract,
  chosenId,
  onChoose,
  missingTitle,
  text,
}: {
  contracts: ContractDTO[];
  /** The suggested or chosen contract, if any. */
  contract: ContractDTO | undefined;
  /** Contract chosen by hand; null = the suggested one. */
  chosenId: number | null;
  onChoose: (id: number | null) => void;
  /** Title while no contract matches. */
  missingTitle: string;
  /** What happens with the document. */
  text: string;
}) {
  const [choosing, setChoosing] = useState(false);
  return (
    <div className={`entity-match ${contract ? "matched" : "new"}`}>
      <div><Zap /></div>
      <span>
        <small>Vertrags-Abgleich</small>
        <strong>{contract ? (chosenId ? "Vertrag ausgewählt" : "Passender Vertrag gefunden") : missingTitle}</strong>
        <p>{text}</p>
        {choosing && (
          <select aria-label="Vertrag wählen" value={chosenId ?? ""} onChange={(event) => onChoose(Number(event.target.value) || null)}>
            <option value="">Automatisch zuordnen</option>
            {contracts.map((c) => <option key={c.id} value={c.id}>{c.site} · Zähler {c.meter} · {c.number}</option>)}
          </select>
        )}
      </span>
      {!choosing && contracts.length > 0 && <button onClick={() => setChoosing(true)}>{contract ? "Anderen Vertrag wählen" : "Vertrag wählen"}</button>}
    </div>
  );
}
