/** Contract detail popup with the role-specific actions. */
import { useState } from "react";
import { Camera, ClipboardCheck, FileText, Image as ImageIcon, Pencil, Plus, Trash2, Zap } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { needsCheck, READING_KIND_LABELS, type ContactDTO, type ContractDTO, type ContractFileDTO, type InvoiceDTO, type MeterReadingDTO } from "@/shared/domain";
import { formatReading } from "@/shared/numbers";
import type { ReadingCheckFields, ReadingCorrectionFields } from "../api/portalApi";
import { BillFiles } from "../components/BillFiles";
import { Detail } from "../components/Detail";
import { ReadingCheck } from "../components/ReadingCheck";
import { ReadingFields } from "../components/ReadingFields";

/**
 * Readings of one meter, newest first, each with the consumption since the
 * previous REAL reading (estimates are shown but not used as a base).
 */
function readingHistory(readings: MeterReadingDTO[], contractId: number) {
  const own = readings.filter((r) => r.contractId === contractId);
  let lastReal: MeterReadingDTO | null = null;
  const rows = own.map((reading) => {
    const delta = lastReal ? reading.value - lastReal.value : null;
    if (!reading.isEstimate) lastReal = reading;
    return { reading, delta };
  });
  return rows.reverse();
}

/** Read-only contract details plus edit/delete/add-meter actions. */
export function ContractDetailDialog({
  contract,
  readings,
  files,
  invoices,
  contact,
  canDirectEdit,
  canUpload,
  onRecordReading,
  onCorrectReading,
  onDeleteInvoice,
  onDeleteReading,
  onDeleteFile,
  canCheckReadings,
  onCheckReading,
  onClose,
  onEdit,
  onDelete,
  onAddSupplyPoint,
}: {
  contract: ContractDTO | null;
  /** All readings of the company; the dialog shows those of this meter. */
  readings: MeterReadingDTO[];
  /** Attached documents of the company; the dialog shows those of this contract. */
  files: ContractFileDTO[];
  /** All bills of the company; the dialog shows those of this contract. */
  invoices: InvoiceDTO[];
  onDeleteInvoice: (invoice: InvoiceDTO) => void;
  onDeleteReading: (reading: MeterReadingDTO) => void;
  onDeleteFile: (file: ContractFileDTO) => void;
  /** Admin and LORE: compare a billed reading with the bill; resolves true when saved. */
  canCheckReadings: boolean;
  onCheckReading: (id: number, fields: ReadingCheckFields) => Promise<boolean>;
  /** Contact person at LORE, if one is configured. */
  contact: ContactDTO | null;
  canDirectEdit: boolean;
  canUpload: boolean;
  /** Opens the photo upload for this meter. */
  onRecordReading: (contract: ContractDTO) => void;
  /** Saves another day/value for a photo reading; resolves with false after an error. */
  onCorrectReading: (readingId: number, fields: ReadingCorrectionFields) => Promise<boolean>;
  onClose: () => void;
  onEdit: (contract: ContractDTO) => void;
  onDelete: (contract: ContractDTO) => void;
  onAddSupplyPoint: (address: string) => void;
}) {
  /** Photo reading whose correction fields are open. */
  const [editingId, setEditingId] = useState<number | null>(null);
  const bills = invoices.filter((invoice) => contract && invoice.contractId === contract.id);
  return (
    <Dialog open={!!contract} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="contract-dialog">
        <DialogHeader>
          <div className="dialog-kicker">{contract?.status?.toUpperCase()}</div>
          <DialogTitle>{contract?.site}</DialogTitle>
          <DialogDescription>
            {contract?.address} · {contract?.number}
          </DialogDescription>
        </DialogHeader>
        <div className="contract-hero">
          <div className="energy-icon">
            <Zap />
          </div>
          <div>
            <span>{contract?.type} · Anbieter</span>
            <strong>{contract?.provider}</strong>
          </div>
          <b>{contract?.status}</b>
        </div>
        <div className="detail-grid">
          <Detail label="Arbeitspreis" value={`${contract?.price} / kWh`} />
          <Detail label="Grundpreis" value={`${contract?.base} / Monat`} />
          <Detail label="Zählernummer" value={contract?.meter || ""} />
          <Detail label="MaLo-ID" value={contract?.malo || ""} />
          <Detail label="Verbrauch pro Jahr" value={contract?.consumption || ""} />
          <Detail label="Monatlicher Abschlag" value={contract?.cost || ""} />
          <Detail label="Vertragsbeginn" value={contract?.start || ""} />
          <Detail label="Vertragsende" value={contract?.end || ""} />
          <Detail label="Kündigungsfrist" value={contract?.cancellation || ""} />
        </div>
        {files.filter((file) => file.contractId === contract?.id).map((file) => (
          <div className="contract-file-row" key={file.id}>
            <a className="contract-file" href={`/api/files/${file.id}`} target="_blank" rel="noreferrer"><FileText size={16} /> <span>{file.fileName}{file.note && <small>{file.note}</small>}</span></a>
            {canDirectEdit && <button className="delete-icon" aria-label={`${file.fileName} löschen`} title="Löschen" onClick={() => onDeleteFile(file)}><Trash2 size={14} /></button>}
          </div>
        ))}
        {contract && (
          <div className="reading-history">
            <div className="reading-history-head"><strong>Rechnungen</strong></div>
            {bills.map((bill) => (
              <div className="contract-bill" key={bill.id}>
                <span><strong>{bill.file}</strong><small>{bill.date} · {bill.amount} · {bill.state}</small></span>
                <BillFiles invoice={bill} />
                {canUpload && <button className="delete-icon" aria-label={`${bill.file} löschen`} title="Löschen" onClick={() => onDeleteInvoice(bill)}><Trash2 size={14} /></button>}
              </div>
            ))}
            {bills.length === 0 && <p className="empty-note">Noch keine Rechnung zu diesem Vertrag.</p>}
          </div>
        )}
        {contract && (
          <div className="reading-history">
            <div className="reading-history-head">
              <strong>Zählerstände</strong>
              {canUpload && (
                <button onClick={() => onRecordReading(contract)}>
                  <Camera size={15} /> Zählerstand per Foto erfassen
                </button>
              )}
            </div>
            {readingHistory(readings, contract.id).map(({ reading, delta }) => (
              <div className={`reading-history-row ${reading.isEstimate ? "estimate" : ""}`} key={reading.id}>
                <span>{reading.readOn}</span>
                <strong>{formatReading(reading.value)} {reading.unit}</strong>
                <span>
                  {READING_KIND_LABELS[reading.kind]}{reading.usedForBilling === false ? " · nicht abgerechnet" : ""}
                  {reading.checkedOn ? <small className="checked-note">Geprüft am {reading.checkedOn}</small> : needsCheck(reading.kind) && (canCheckReadings && reading.source === "rechnung" ? (
                    <button className="check-now" onClick={() => setEditingId(editingId === reading.id ? null : reading.id)}>Bitte prüfen</button>
                  ) : (
                    <small className="check-hint">Wird noch geprüft</small>
                  ))}
                </span>
                <span>{delta === null ? "Startwert" : `${delta >= 0 ? "+" : ""}${formatReading(delta)} ${reading.unit}`}</span>
                {reading.fileUrl ? (
                  <a href={reading.fileUrl} target="_blank" rel="noreferrer"><ImageIcon size={14} /> {reading.source === "foto" ? "Foto" : "Rechnung"}</a>
                ) : (
                  <span />
                )}
                {canCheckReadings && reading.source === "rechnung" && (
                  <button aria-label={`Zählerstand vom ${reading.readOn} prüfen`} title="Prüfen" onClick={() => setEditingId(editingId === reading.id ? null : reading.id)}>
                    <ClipboardCheck size={14} />
                  </button>
                )}
                {canUpload && reading.source === "foto" && (
                  <button aria-label={`Zählerstand vom ${reading.readOn} korrigieren`} title="Korrigieren" onClick={() => setEditingId(editingId === reading.id ? null : reading.id)}>
                    <Pencil size={14} />
                  </button>
                )}
                {canUpload && (reading.source === "foto" || !reading.fileUrl) && (
                  <button className="delete-icon" aria-label={`Zählerstand vom ${reading.readOn} löschen`} title="Löschen" onClick={() => onDeleteReading(reading)}>
                    <Trash2 size={14} />
                  </button>
                )}
                {editingId === reading.id && reading.source === "rechnung" && (
                  <ReadingCheck
                    reading={reading}
                    onCheck={async (fields) => {
                      if (await onCheckReading(reading.id, fields)) setEditingId(null);
                    }}
                  />
                )}
                {editingId === reading.id && reading.source === "foto" && (
                  <ReadingFields
                    key={`${reading.readOn}-${reading.value}`}
                    reading={reading}
                    onSave={async (fields) => {
                      const saved = await onCorrectReading(reading.id, fields);
                      if (saved) setEditingId(null);
                      return saved;
                    }}
                  />
                )}
              </div>
            ))}
            {!readings.some((r) => r.contractId === contract.id) && <p className="empty-note">Noch keine Zählerstände. Ein Foto des Zählers genügt.</p>}
          </div>
        )}
        <div className="dialog-actions">
          {canDirectEdit && (
            <>
              <button onClick={() => contract && onEdit(contract)}>
                <Pencil size={16} /> Vertrag bearbeiten
              </button>
              <button onClick={() => contract && onDelete(contract)}>
                <Trash2 size={16} /> Vertrag löschen
              </button>
            </>
          )}
          {canDirectEdit && (
            <button className="add-supply-action" onClick={() => onAddSupplyPoint(contract?.address || "")}>
              <Plus size={16} /> Weiteren Zählpunkt an dieser Adresse hinzufügen
            </button>
          )}
        </div>
        {contact && (
          <div className="contact-box">
            <div>
              <strong>Ihr persönlicher Ansprechpartner</strong>
              <span>{[contact.name, contact.role].filter(Boolean).join(" · ")}</span>
            </div>
            <div>
              {contact.phone && <a href={`tel:${contact.phone.replace(/[^+\d]/g, "")}`}>{contact.phone}</a>}
              {contact.email && <a href={`mailto:${contact.email}`}>{contact.email}</a>}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
