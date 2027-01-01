/** One change request: what is wanted, where it stands, and what the reader can do now. */
import { CheckCircle2, ChevronRight, CircleHelp, Pencil, Undo2 } from "lucide-react";
import { isRequestOpen, nextRequestStatus, type ChangeRequestDTO, type SupplyPointFields } from "@/shared/domain";

/** What each status means for the customer. */
const CUSTOMER_HINTS: Record<ChangeRequestDTO["status"], string> = {
  Eingereicht: "LORE hat Ihren Antrag erhalten.",
  "In Prüfung": "LORE prüft Ihre Angaben.",
  Rückfrage: "LORE braucht noch eine Angabe von Ihnen. Bitte bearbeiten Sie den Antrag.",
  Freigegeben: "LORE hat den Antrag geprüft und übernimmt ihn in Kürze.",
  Übernommen: "Erledigt.",
};

/** Entered details of a new meter that the headline does not show. */
const SUPPLY_DETAILS: readonly (readonly [keyof SupplyPointFields, string])[] = [
  ["contractNumber", "Vertragsnummer"],
  ["malo", "MaLo-/MeLo-ID"],
  ["start", "Lieferbeginn"],
  ["end", "Vertragsende"],
  ["cancellation", "Kündigungsfrist"],
  ["price", "Arbeitspreis"],
  ["base", "Grundpreis"],
  ["consumption", "Jahresverbrauch"],
  ["cost", "Monatlicher Abschlag"],
];

/** CSS modifier for a status chip, e.g. "In Prüfung" → "status-in-pruefung". */
function statusChipClass(status: string): string {
  return `status-chip status-${status.toLowerCase().replace(" ", "-").replace("ü", "ue")}`;
}

export type RequestActions = {
  onAdvance: (request: ChangeRequestDTO) => void;
  onAsk: (request: ChangeRequestDTO) => void;
  onEdit: (request: ChangeRequestDTO) => void;
  onWithdraw: (request: ChangeRequestDTO) => void;
};

/** One request with its status, its proof and the buttons allowed for the viewer. */
export function RequestCard({
  request,
  isService,
  overQuota,
  canEdit,
  actions,
}: {
  request: ChangeRequestDTO;
  isService: boolean;
  /** The package is full: a new meter is charged extra. */
  overQuota: boolean;
  /** False for read-only users. */
  canEdit: boolean;
  actions: RequestActions;
}) {
  const supply = request.supplyPoint;
  const open = isRequestOpen(request.status);
  const next = nextRequestStatus(request.status);
  const applyLabel = supply ? "Vertrag anlegen" : request.fieldKey ? "Änderung übernehmen" : "Als erledigt markieren";
  const result = supply ? "Der Vertrag steht jetzt unter „Verträge“." : request.fieldKey ? "Der neue Wert steht jetzt im Vertrag." : "";
  return (
    <article className="request-card">
      <div className="request-main">
        <span>{request.number}</span>
        {supply ? (
          <>
            <h3>Neuer Vertrag · {supply.type} · {supply.provider}</h3>
            <dl className="request-details">
              <div><dt>Lieferadresse</dt><dd>{supply.address}</dd></div>
              <div><dt>Zählernummer</dt><dd>{supply.meter}</dd></div>
              {SUPPLY_DETAILS.map(([key, label]) => supply[key] && <div key={key}><dt>{label}</dt><dd>{supply[key]}</dd></div>)}
            </dl>
          </>
        ) : (
          <>
            <h3>{request.field} · {request.site}</h3>
            <div className="value-change">
              <span><small>Bisher</small>{request.oldValue}</span>
              <ChevronRight />
              <span><small>Gewünscht</small>{request.newValue}</span>
            </div>
          </>
        )}
        {request.reason && <p>{supply ? "Hinweis" : "Begründung"}: {request.reason}</p>}
      </div>
      <div className="request-meta">
        <b className={statusChipClass(request.status)}>{request.status}</b>
        {!isService && <p>{CUSTOMER_HINTS[request.status]} {request.status === "Übernommen" && result}</p>}
        {supply && overQuota && request.status !== "Übernommen" && <p className="request-question">Über dem Paket: Dieser Zählpunkt wird zusätzlich berechnet.</p>}
        {request.question && <p className="request-question"><strong>Rückfrage von LORE:</strong> {request.question}</p>}
        <dl>
          {request.fieldKey && <div><dt>Dringlichkeit</dt><dd>{request.urgency}</dd></div>}
          {request.evidence && (
            <div>
              <dt>Dokument</dt>
              <dd>{request.evidenceFileId ? <a href={`/api/files/${request.evidenceFileId}`} target="_blank" rel="noreferrer">{request.evidence}</a> : `${request.evidence} (nicht gespeichert)`}</dd>
            </div>
          )}
          <div><dt>Eingereicht</dt><dd>{request.createdAt}</dd></div>
        </dl>
        <div className="request-actions">
          {isService && request.status !== "Übernommen" && (
            <button className="primary" onClick={() => actions.onAdvance(request)}>
              <CheckCircle2 size={15} /> {next === "Übernommen" ? applyLabel : next === "Freigegeben" ? "Freigeben" : "Prüfung beginnen"}
            </button>
          )}
          {isService && open && <button className="cancel-action" onClick={() => actions.onAsk(request)}><CircleHelp size={15} /> Rückfrage</button>}
          {canEdit && open && supply && <button className="cancel-action" onClick={() => actions.onEdit(request)}><Pencil size={15} /> Bearbeiten</button>}
          {canEdit && !isService && open && <button className="cancel-action" onClick={() => actions.onWithdraw(request)}><Undo2 size={15} /> Zurückziehen</button>}
        </div>
      </div>
    </article>
  );
}
