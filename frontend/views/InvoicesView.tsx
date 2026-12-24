/** Document centre: annual bills, AI recognition entry point and one-click dispatch. */
import { Download, FileText, Pencil, Send, Sparkles, Upload } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { InvoiceDTO, LegalEntityDTO } from "@/shared/domain";
import { showMessage } from "../components/Messages";
import { PageHead } from "../components/PageHead";

/** Document list with AI upload and one-click dispatch. */
export function InvoicesView({
  rows,
  year,
  setYear,
  onEdit,
  isService,
  canUpload,
  demoMode,
  entities,
  onAiUpload,
  onSend,
}: {
  rows: InvoiceDTO[];
  year: string;
  setYear: (year: string) => void;
  /** null = upload a new document. */
  onEdit: (invoice: InvoiceDTO | null) => void;
  isService: boolean;
  canUpload: boolean;
  /** The collective download exists only as a demo so far. */
  demoMode: boolean;
  entities: LegalEntityDTO[];
  onAiUpload: () => void;
  onSend: (invoice: InvoiceDTO) => void;
}) {
  /** Finds the legal entity that owns a site (for name and billing e-mail). */
  const entityForSite = (site: string) => entities.find((entity) => entity.sites.includes(site));
  return (
    <>
      <PageHead
        eyebrow="DOKUMENTENCENTER"
        title="Rechnungen & Abrechnungen"
        text="KI erkennt Rechnungsdaten, ordnet Gesellschaften und Zählpunkte zu und bereitet den Versand vor."
        action={
          <div className="download-group">
            <Select value={year} onValueChange={setYear}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="2024">2024</SelectItem>
                <SelectItem value="2025">2025</SelectItem>
                <SelectItem value="2026">2026</SelectItem>
              </SelectContent>
            </Select>
            {demoMode && (
              <button className="primary" onClick={() => showMessage(`Jahresabrechnungen ${year} werden als ZIP vorbereitet.`, { title: "Demo", tone: "info" })}>
                <Download size={17} /> Alle Jahresabrechnungen
              </button>
            )}
            {canUpload && (
              <button className="secondary-action ai-upload-button" onClick={onAiUpload}>
                <Sparkles size={17} /> KI-Rechnungserkennung
              </button>
            )}
          </div>
        }
      />
      <section className="panel invoice-panel">
        <div className="ai-invoice-banner">
          <div className="ai-orb"><Sparkles /></div>
          <div>
            <span>LORE AI DOCUMENT CONTROL</span>
            <strong>Rechnung hochladen – den Rest übernimmt die KI</strong>
            <p>Gesellschaft erkennen, Zählpunkt abgleichen, Vertragsdaten erfassen und prüfbereit zuordnen.</p>
          </div>
          {canUpload && <button className="primary" onClick={onAiUpload}><Upload size={16} /> Rechnung analysieren</button>}
        </div>
        <div className="invoice-summary">
          <div>
            <FileText />
            <span>
              <strong>{rows.length} Dokumente</strong>
              <small>für das Jahr {year}</small>
            </span>
          </div>
        </div>
        {rows.map((x) => {
          const entity = entityForSite(x.site);
          return (
            <div className="invoice-row invoice-action-row" key={x.id}>
              <button className="invoice-main" onClick={() => onEdit(x)}>
                <div className="pdf">PDF</div>
                <span>
                  <strong>{x.file}</strong>
                  <small>{x.site} · {entity?.name || "Gesellschaft offen"}</small>
                </span>
                <span>{x.date}</span>
                <span>
                  <b>{x.amount}</b>
                </span>
                <span className={x.state === "Neu" ? "new" : "checked"}>{x.state}</span>
                {isService ? <Pencil size={17} /> : <FileText size={17} />}
              </button>
              <button
                className="send-invoice"
                disabled={!entity?.email}
                title={entity?.email || "Keine E-Mail hinterlegt"}
                onClick={() => entity?.email && onSend(x)}
              >
                <Send size={15} />
                <span><strong>One Click senden</strong><small>{entity?.email || "E-Mail fehlt"}</small></span>
              </button>
            </div>
          );
        })}
      </section>
    </>
  );
}
