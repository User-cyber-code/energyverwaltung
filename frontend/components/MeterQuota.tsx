/**
 * Everything around the meter quota of the package (plan meters + extra ones
 * approved by LORE):
 *  - QuotaRequestForm: the customer asks LORE for N more (paid) meters.
 *  - QuotaNotice:      the customer's banner – request pending / approved / declined.
 *  - QuotaRequestsPanel: LORE's list of open requests with approve / decline.
 */
import { useState } from "react";
import { BellRing, CheckCircle2, Clock3, PlusCircle, XCircle } from "lucide-react";
import type { MeterQuotaDTO, QuotaRequestDTO } from "@/shared/domain";

/** "11 von 20 Zählpunkten belegt" (+ "davon 5 zusätzlich freigegeben"). */
export function quotaText(quota: MeterQuotaDTO): string {
  return `${quota.used} von ${quota.max} Zählpunkten belegt` + (quota.extra ? ` (davon ${quota.extra} zusätzlich freigegeben)` : "");
}

/** Customer: how many extra meters, a short message, send. */
export function QuotaRequestForm({
  quota,
  pending,
  onRequest,
}: {
  quota: MeterQuotaDTO;
  /** An open request already exists – show it instead of the form. */
  pending: QuotaRequestDTO | undefined;
  /** Sends the request; resolves true when it was saved. */
  onRequest: (extraMeters: number, message: string) => Promise<boolean>;
}) {
  const [extraMeters, setExtraMeters] = useState(1);
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);

  if (pending || sent) {
    return (
      <div className="quota-sent">
        <Clock3 size={18} />
        <span>
          <strong>Ihre Anfrage liegt LORE vor</strong>
          {pending ? `${pending.extraMeters} zusätzliche Zählpunkte, angefragt am ${pending.createdAt}. ` : ""}
          Sobald LORE sie freigibt, erhalten Sie hier eine Nachricht und können die Zähler hinzufügen.
        </span>
      </div>
    );
  }

  return (
    <div className="quota-form">
      <p>
        Ihr Paket umfasst <strong>{quota.max} Zählpunkte</strong> – {quotaText(quota)}. Jeder weitere Zählpunkt ist{" "}
        <strong>kostenpflichtig</strong>. Fragen Sie die gewünschte Anzahl bei LORE an:
      </p>
      <div className="quota-fields">
        <label>
          <span>Zusätzliche Zählpunkte</span>
          <input type="number" min={1} max={500} value={extraMeters} onChange={(e) => setExtraMeters(Math.max(1, Number(e.target.value) || 1))} />
        </label>
        <label>
          <span>Nachricht an LORE (optional)</span>
          <textarea
            rows={2}
            value={message}
            placeholder="z. B. Neue Wohnanlage mit 3 Zählern ab Januar"
            onChange={(e) => setMessage(e.target.value)}
          />
        </label>
      </div>
      <button className="primary" onClick={async () => setSent(await onRequest(extraMeters, message))}>
        <PlusCircle size={16} /> Zusätzliche Zählpunkte anfragen
      </button>
    </div>
  );
}

/** Customer banner on every page: pending request, or LORE's answer until dismissed. */
export function QuotaNotice({
  requests,
  quota,
  onDismiss,
}: {
  requests: QuotaRequestDTO[];
  quota: MeterQuotaDTO;
  onDismiss: (id: number) => void;
}) {
  return (
    <>
      {requests.map((request) =>
        request.status === "offen" ? (
          <div className="quota-notice pending" key={request.id}>
            <Clock3 size={18} />
            <span>
              <strong>Anfrage an LORE gesendet</strong>
              {request.extraMeters} zusätzliche Zählpunkte · {request.createdAt} · wird geprüft
            </span>
          </div>
        ) : (
          <div className={`quota-notice ${request.status}`} key={request.id}>
            {request.status === "genehmigt" ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
            <span>
              <strong>
                {request.status === "genehmigt"
                  ? `LORE hat ${request.extraMeters} zusätzliche Zählpunkte freigegeben`
                  : "LORE hat Ihre Anfrage auf zusätzliche Zählpunkte abgelehnt"}
              </strong>
              {request.status === "genehmigt"
                ? `Sie können jetzt neue Zähler hinzufügen – ${quotaText(quota)}.`
                : "Bei Fragen meldet sich Ihr LORE-Ansprechpartner."}
            </span>
            <button className="secondary-action" onClick={() => onDismiss(request.id)}>OK</button>
          </div>
        ),
      )}
    </>
  );
}

/** LORE: open requests of all customers, each with approve / decline. */
export function QuotaRequestsPanel({
  requests,
  onDecide,
}: {
  requests: QuotaRequestDTO[];
  onDecide: (id: number, approve: boolean) => void;
}) {
  if (requests.length === 0) return null;
  return (
    <section className="panel quota-panel">
      <div className="panel-head">
        <div>
          <span><BellRing size={13} /> NEUE ANFRAGEN</span>
          <h2>Zusätzliche Zählpunkte (kostenpflichtig)</h2>
        </div>
      </div>
      {requests.map((request) => (
        <div className="quota-request" key={request.id}>
          <span>
            <strong>{request.company}</strong>
            <small>{request.requestedBy} · {request.createdAt}</small>
            {request.message && <em>„{request.message}“</em>}
          </span>
          <b>+{request.extraMeters} Zählpunkte</b>
          <div>
            <button className="cancel-action" onClick={() => onDecide(request.id, false)}>Ablehnen</button>
            <button className="primary" onClick={() => onDecide(request.id, true)}><CheckCircle2 size={16} /> Freigeben</button>
          </div>
        </div>
      ))}
    </section>
  );
}
