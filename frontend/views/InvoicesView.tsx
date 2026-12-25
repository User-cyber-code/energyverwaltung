/** Document centre: bills with their file and contract, AI recognition entry point, team support. */
import { Download, FileText, Pencil, Send, Sparkles, Trash2, Upload } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { needsCheck, READING_KIND_LABELS, type ContractDTO, type InvoiceDTO, type MeterReadingDTO } from "@/shared/domain";
import { ALL_YEARS, filterInvoicesByYear, listInvoiceYears } from "@/shared/invoiceYears";
import { TEAM_SUPPORT } from "@/shared/support";
import { BillFiles } from "../components/BillFiles";
import { PageHead } from "../components/PageHead";

/** Document list with AI upload; every document can be opened, sent to the support and deleted. */
export function InvoicesView({
  invoices,
  year,
  setYear,
  onEdit,
  isService,
  canUpload,
  contracts,
  readings,
  canCheckReadings,
  onOpenContract,
  onAiUpload,
  onSend,
  onDelete,
}: {
  invoices: InvoiceDTO[];
  /** "2026" or ALL_YEARS. */
  year: string;
  setYear: (year: string) => void;
  /** null = upload a new document. */
  onEdit: (invoice: InvoiceDTO | null) => void;
  isService: boolean;
  canUpload: boolean;
  contracts: ContractDTO[];
  readings: MeterReadingDTO[];
  canCheckReadings: boolean;
  onOpenContract: (contract: ContractDTO) => void;
  onAiUpload: () => void;
  onSend: (invoice: InvoiceDTO) => void;
  onDelete: (invoice: InvoiceDTO) => void;
}) {
  const rows = filterInvoicesByYear(invoices, year);
  return (
    <>
      <PageHead
        eyebrow="DOKUMENTENCENTER"
        title="Rechnungen & Abrechnungen"
        text="KI erkennt Rechnungsdaten, ordnet Gesellschaften und Zählpunkte zu und bereitet den Versand vor."
        action={
          <div className="download-group">
            <Select value={year} onValueChange={setYear}>
              <SelectTrigger aria-label="Jahr">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_YEARS}>Alle Jahre</SelectItem>
                {listInvoiceYears(invoices).map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}
              </SelectContent>
            </Select>
            {rows.some((invoice) => invoice.files.length > 0) && (
              <a className="primary" href={`/api/invoices/archive?year=${year}`} download>
                <Download size={17} /> {year === ALL_YEARS ? "Alle Rechnungen" : `Rechnungen ${year}`} (ZIP)
              </a>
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
              <small>{year === ALL_YEARS ? "aus allen Jahren" : `mit Dokumentdatum ${year}`}</small>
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
