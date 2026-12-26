/** Contract list with filters, key figures and CSV export. */
import { useState } from "react";
import { FileDown, Pencil, Plus, SlidersHorizontal } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CONTRACT_STATUSES, ENERGY_TYPES, type ContractDTO } from "@/shared/domain";
import { PageHead } from "../components/PageHead";

/** Downloads the visible contracts as semicolon-separated CSV (Excel-friendly in Germany). */
function exportCsv(rows: ContractDTO[]): void {
  const head = "Vertragsnummer;Standort;Zählernummer;Energieart;Anbieter;Arbeitspreis;Vertragsende;Status";
  const body = rows.map((c) => [c.number, c.site, c.meter, c.type, c.provider, c.price, c.end, c.status].join(";")).join("\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([`${head}\n${body}`], { type: "text/csv" }));
  link.download = "energievertraege.csv";
  link.click();
}

/** Maps a contract status to the traffic-light CSS class. */
function statusClass(status: string): string {
  return status === "Aktiv" ? "ok" : status === "Klärfall" ? "bad" : "warn";
}

/** Contract table with energy-type/status filters. */
export function ContractsView({
  rows,
  allRows,
  onOpen,
  onEdit,
}: {
  rows: ContractDTO[];
  allRows: ContractDTO[];
  onOpen: (contract: ContractDTO) => void;
  /** null = create a new contract. */
  onEdit: (contract: ContractDTO | null) => void;
}) {
  const [type, setType] = useState("Alle");
  const [status, setStatus] = useState("Alle");
  const shown = rows.filter((c) => (type === "Alle" || c.type === type) && (status === "Alle" || c.status === status));

  return (
    <>
      <PageHead        title="Alle Energieverträge"
        text="Laufzeiten, Konditionen, Zählernummern und Ansprechpartner jederzeit griffbereit."
        action={
          <button className="primary" onClick={() => onEdit(null)}>
            <Plus size={17} />
            Vertrag hinzufügen
          </button>
        }
      />
      <div className="contract-stats">
        <div>
          <span>Gesamt</span>
          <b>{allRows.length}</b>
          <small>Verträge</small>
        </div>
        <div>
          <span>Aktiv</span>
          <b>{allRows.filter((c) => c.status === "Aktiv").length}</b>
          <small>ohne Handlungsbedarf</small>
        </div>
        <div>
          <span>Handlungsbedarf</span>
          <b>{allRows.filter((c) => c.status === "Optimierung möglich" || c.status === "Kündigung prüfen").length}</b>
          <small>Frist oder Optimierung</small>
        </div>
        <div>
          <span>Klärfälle</span>
          <b>{allRows.filter((c) => c.status === "Klärfall").length}</b>
          <small>in Bearbeitung</small>
        </div>
      </div>
      <section className="panel table-panel">
        <div className="filter-row">
          <div className="filters">
            <SlidersHorizontal size={16} />
            <Select value={type} onValueChange={setType}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["Alle", ...ENERGY_TYPES].map((x) => (
                  <SelectItem key={x} value={x}>
                    {x === "Alle" ? "Alle Energiearten" : x}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["Alle", ...CONTRACT_STATUSES].map((x) => (
                  <SelectItem key={x} value={x}>
                    {x === "Alle" ? "Alle Status" : x}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <button onClick={() => exportCsv(shown)}>
            <FileDown size={16} /> CSV exportieren
          </button>
        </div>
        <div className="data-table contract-table">
          <div className="tr th">
            <span>Standort / Vertrag</span>
            <span>Zählernummer</span>
            <span>Energieart</span>
            <span>Anbieter</span>
            <span>Arbeitspreis</span>
            <span>Vertragsende</span>
            <span>Status</span>
            <span />
          </div>
          {shown.map((c) => (
            <div className="tr clickable-row" key={c.id} onClick={() => onOpen(c)} role="button" tabIndex={0}>
              <span>
                <strong>{c.site}</strong>
                <small>{c.number}</small>
              </span>
              <span data-label="Zählernummer">
                <strong>{c.meter}</strong>
                <small>{c.address}</small>
              </span>
              <span data-label="Energieart">{c.type}</span>
              <span data-label="Anbieter">{c.provider}</span>
              <span data-label="Arbeitspreis">
                <strong>{c.price}</strong>
                <small>{c.base} Grundpreis</small>
              </span>
              <span data-label="Vertragsende">
                {c.end}
                <small>Kündigen bis {c.cancellation}</small>
              </span>
              <span data-label="Status">
                <i className={statusClass(c.status)} />
                {c.status}
              </span>
              <button
                className="row-edit"
                aria-label="Bearbeiten"
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(c);
                }}
              >
                <Pencil size={15} />
              </button>
            </div>
          ))}
        </div>
        {shown.length === 0 && <div className="empty-state">Keine Verträge für diese Filter gefunden.</div>}
      </section>
    </>
  );
}
