/** The admin or LORE compares a billed reading with the bill and confirms it. */
import { useState } from "react";
import { CheckCircle2, FileText } from "lucide-react";
import { READING_KIND_LABELS, READING_KINDS, type MeterReadingDTO, type ReadingKind } from "@/shared/domain";
import { formatReading, parseReading } from "@/shared/numbers";
import type { ReadingCheckFields } from "../api/portalApi";
import { showMessage } from "./Messages";

/** A bill never carries a photo reading. */
export const BILL_READING_KINDS = READING_KINDS.filter((kind) => kind !== "foto");

/** Form to confirm or correct one billed reading. */
export function ReadingCheck({ reading, onCheck }: { reading: MeterReadingDTO; onCheck: (fields: ReadingCheckFields) => Promise<void> }) {
  const [kind, setKind] = useState<ReadingKind>(reading.kind);
  const [value, setValue] = useState(formatReading(reading.value, 3));
  const [billCorrect, setBillCorrect] = useState(true);
  const [saving, setSaving] = useState(false);

  /** Checks the entries and sends the confirmation. */
  const confirm = async () => {
    const number = parseReading(value);
    if (number === null) return showMessage("Bitte den Zählerstand als Zahl eingeben, z. B. 10.074 oder 67.030,7.", { title: "Zählerstand prüfen" });
    if (kind === "unbekannt") return showMessage("Bitte wählen, ob der Zählerstand abgelesen oder geschätzt wurde.", { title: "Ableseart fehlt" });
    setSaving(true);
    await onCheck({ kind, value: number, billCorrect });
    setSaving(false);
  };

  return (
    <div className="reading-fields reading-check">
      {reading.fileUrl && <a href={reading.fileUrl} target="_blank" rel="noreferrer"><FileText size={14} /> Rechnung zum Vergleichen öffnen</a>}
      <label>
        <small>Ableseart laut Rechnung</small>
        <select value={kind} onChange={(event) => setKind(event.target.value as ReadingKind)}>
          {BILL_READING_KINDS.map((option) => <option key={option} value={option}>{READING_KIND_LABELS[option]}</option>)}
        </select>
      </label>
      <label>
        <small>Zählerstand in {reading.unit}</small>
        <input inputMode="decimal" value={value} onChange={(event) => setValue(event.target.value)} />
      </label>
      <label className="check-line">
        <input type="checkbox" checked={billCorrect} onChange={(event) => setBillCorrect(event.target.checked)} />
        <span>Die Rechnung ist korrekt</span>
      </label>
      <button disabled={saving} onClick={confirm}><CheckCircle2 size={15} /> Prüfung abschließen</button>
    </div>
  );
}
