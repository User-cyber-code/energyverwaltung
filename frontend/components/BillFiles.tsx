/** Links to the stored pages of a bill and to its PDF, with the space they take. */
import { Download, FileText } from "lucide-react";
import type { InvoiceDTO } from "@/shared/domain";
import { formatSize } from "@/shared/numbers";

/** Renders one link per stored page, the PDF download and the saved space. */
export function BillFiles({ invoice }: { invoice: InvoiceDTO }) {
  const { files } = invoice;
  if (files.length === 0) return <small className="bill-no-file">Keine Datei gespeichert</small>;
  /** Adds up one size over all files of the bill. */
  const sum = (key: "originalBytes" | "storedBytes") => files.reduce((total, file) => total + file[key], 0);
  return (
    <span className="bill-files">
      {files.map((file, index) => (
        <a key={file.id} href={`/api/files/${file.id}`} target="_blank" rel="noreferrer">
          <FileText size={14} /> {files.length === 1 ? "Öffnen" : `Seite ${index + 1}`}
        </a>
      ))}
      <a href={`/api/invoices/${invoice.id}/pdf`} download><Download size={14} /> PDF</a>
      <small>{formatSize(sum("originalBytes"))} → {formatSize(sum("storedBytes"))}</small>
    </span>
  );
}
