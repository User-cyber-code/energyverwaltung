/** Day and value of a photo reading, both editable; "Speichern" appears after a change. */
import { useState } from "react";
import type { MeterReadingDTO } from "@/shared/domain";
import { formatReading, parseReading } from "@/shared/numbers";
import type { ReadingCorrectionFields } from "../api/portalApi";
import { showMessage } from "./Messages";

/** Saves the changed fields of a reading; resolves with false after an error. */
export type SaveReading = (fields: ReadingCorrectionFields) => Promise<boolean>;

/** Today as YYYY-MM-DD for date inputs. */
export const todayIso = () => new Date().toLocaleDateString("en-CA");

/** "2026-12-24" ↔ "24.12.2026" for date inputs; empty stays empty. */
export const germanDay = (iso: string) => iso.split("-").reverse().join(".");
/** "24.12.2026" → "2026-12-24" for date inputs; empty stays empty. */
export const isoDay = (german: string) => german.split(".").reverse().map((part) => part.padStart(2, "0")).join("-").replace(/^00$/, "");

/** Give it a `key` made of the reading's day and value, so it starts afresh after saving. */
export function ReadingFields({ reading, onSave }: { reading: MeterReadingDTO; onSave: SaveReading }) {
  const savedDay = isoDay(reading.readOn);
  const savedValue = formatReading(reading.value, 3);
  const [day, setDay] = useState(savedDay);
  const [value, setValue] = useState(savedValue);
  const [saving, setSaving] = useState(false);

  /** Checks the entries and sends only what was changed. */
  const save = async () => {
    const number = parseReading(value);
    if (number === null) return showMessage("Bitte den Zählerstand als Zahl eingeben, z. B. 10.074 oder 67.030,7.", { title: "Zählerstand prüfen" });
    if (!day) return showMessage("Bitte das Ablesedatum wählen.", { title: "Datum fehlt" });
    setSaving(true);
    await onSave({ readOn: day === savedDay ? undefined : day, value: value === savedValue ? undefined : number });
    setSaving(false);
  };

  return (
    <div className="reading-fields">
      <label>
        <small>Abgelesen am</small>
        <input type="date" value={day} max={todayIso()} onChange={(event) => setDay(event.target.value)} />
      </label>
      <label>
        <small>Zählerstand in {reading.unit}</small>
        <input className="reading-value" inputMode="decimal" value={value} onChange={(event) => setValue(event.target.value)} />
      </label>
      {(day !== savedDay || value !== savedValue) && (
        <button disabled={saving} onClick={save}>Änderung speichern</button>
      )}
    </div>
  );
}
