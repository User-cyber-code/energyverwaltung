/** Change requests and audit history. */
import { History } from "lucide-react";
import { REQUEST_STATUSES, type AuditEntryDTO, type ChangeRequestDTO } from "@/shared/domain";
import { PageHead } from "../components/PageHead";
import { RequestCard, type RequestActions } from "../components/RequestCard";

/** Lists change requests by status and the audit history. */
export function ChangesView({
  requests,
  audit,
  isService,
  overQuota,
  canEdit,
  actions,
}: {
  requests: ChangeRequestDTO[];
  audit: AuditEntryDTO[];
  isService: boolean;
  /** The package is full: a new meter is charged extra. */
  overQuota: boolean;
  canEdit: boolean;
  actions: RequestActions;
}) {
  return (
    <>
      <PageHead
        eyebrow="ANFRAGEN AN LORE"
        title="Anträge"
        text={isService
          ? "Anträge des Kunden prüfen und freigeben. Neue Verträge stehen danach unter „Verträge“."
          : "Hier stehen Zählpunkte über Ihr Paket hinaus und Korrekturen aus Abrechnungen. LORE prüft sie. Bis zur Freigabe können Sie Anträge bearbeiten oder zurückziehen."}
      />
      <section className="request-summary">
        {REQUEST_STATUSES.map((status) => (
          <div className="panel" key={status}>
            <span>{status}</span>
            <strong>{requests.filter((r) => r.status === status).length}</strong>
          </div>
        ))}
      </section>
      <section className="panel requests-panel">
        <div className="requests-head">
          <div>
            <h3>{isService ? "Anträge des Kunden" : "Ihre Anträge"}</h3>
          </div>
        </div>
        {requests.map((request) => <RequestCard key={request.id} request={request} isService={isService} overQuota={overQuota} canEdit={canEdit} actions={actions} />)}
        {requests.length === 0 && <p className="empty-note">Noch keine Anträge.</p>}
      </section>
      <section className="panel audit-panel">
        <div className="requests-head">
          <div><h3>Änderungshistorie</h3><p>Wer hat wann was geändert oder freigegeben?</p></div>
          <History />
        </div>
        {audit.map((entry) => (
          <div className="audit-row" key={entry.id}>
            <i />
            <div><strong>{entry.title}</strong><span>{entry.detail}</span></div>
            <div><strong>{entry.actor}</strong><span>{entry.time}</span></div>
          </div>
        ))}
      </section>
    </>
  );
}
