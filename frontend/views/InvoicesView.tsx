/** Document centre: bills with their file and contract, AI recognition entry point, team support. */
import { Download, FileText, Pencil, Send, Sparkles, Trash2, Upload } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { needsCheck, READING_KIND_LABELS, type ContractDTO, type InvoiceDTO, type MeterReadingDTO } from "@/shared/domain";
import { TEAM_SUPPORT } from "@/shared/support";
import { BillFiles } from "../components/BillFiles";
import { showMessage } from "../components/Messages";
import { PageHead } from "../components/PageHead";

/** Document list with AI upload; every document can be opened, sent to the support and deleted. */
export function InvoicesView({
  rows,
  year,
  setYear,
  onEdit,
  isService,
  canUpload,
  demoMode,
  contracts,
  readings,
  canCheckReadings,
  onOpenContract,
  onAiUpload,
  onSend,
  onDelete,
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
  contracts: ContractDTO[];
  readings: MeterReadingDTO[];
  canCheckReadings: boolean;
  onOpenContract: (contract: ContractDTO) => void;
  onAiUpload: () => void;
  onSend: (invoice: InvoiceDTO) => void;
  onDelete: (invoice: InvoiceDTO) => void;
}) {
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
          const contract = contracts.find((c) => c.id === x.contractId);
          const open = readings.find((r) => needsCheck(r.kind) && !r.checkedOn && x.files.some((file) => r.fileUrl === `/api/files/${file.id}`));
          return (
            <div className="invoice-row invoice-action-row" key={x.id}>
              <button className="invoice-main" onClick={() => onEdit(x)}>
                <div className="pdf">PDF</div>
                <span>
                  <strong>{x.file}</strong>
                  <small>{x.site}{contract ? "" : " · keinem Vertrag zugeordnet"}</small>
                </span>
                <span>{x.date}</span>
                <span>
                  <b>{x.amount}</b>
                </span>
                <span className={x.state === "Neu" ? "new" : "checked"}>{x.state}</span>
                {isService ? <Pencil size={17} /> : <FileText size={17} />}
              </button>
              <button className="send-invoice" title={TEAM_SUPPORT.email} onClick={() => onSend(x)}>
                <Send size={15} />
                <span><strong>An Team-Support</strong><small>{TEAM_SUPPORT.email}</small></span>
              </button>
              <div className="invoice-links">
                {contract && <button onClick={() => onOpenContract(contract)}>Vertrag {contract.number} · Zähler {contract.meter}</button>}
                <BillFiles invoice={x} />
                {open && <span className="check-hint">Zählerstand {open.readOn}: {READING_KIND_LABELS[open.kind]} – {canCheckReadings ? "bitte im Vertrag prüfen" : "wird noch geprüft"}</span>}
                {canUpload && <button className="danger" onClick={() => onDelete(x)}><Trash2 size={14} /> Löschen</button>}
              </div>
            </div>
          );
        })}
        {TEAM_SUPPORT.placeholder && rows.length > 0 && (
          <p className="support-note">Hinweis: {TEAM_SUPPORT.email} ist ein Platzhalter. Diese E-Mail-Adresse wird später geändert.</p>
        )}
      </section>
    </>
  );
}
