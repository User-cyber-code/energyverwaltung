/** Numbers and meter readings as text in German format, used by the figures, the forms, the history and the log. */

/** "63.438,1 kWh" → { value: 63438.1, unit: "kWh" }; the unit is null if none is written, null for no valid number. */
export function parseReadingWithUnit(text: string): { value: number; unit: "kWh" | "m³" | null } | null {
  const match = text.trim().match(/^(.*?)\s*(kwh|m³|m3)?$/i)!;
  const value = parseReading(match[1]);
  return value === null ? null : { value, unit: !match[2] ? null : /kwh/i.test(match[2]) ? "kWh" : "m³" };
}

/** 67030.7 → "67.030,7"; up to one decimal, or more for input fields. */
export function formatReading(value: number, maximumFractionDigits = 1): string {
  return value.toLocaleString("de-DE", { maximumFractionDigits });
}

/** "67.030,7", "67030,7" or "67030.7" → 67030.7; "10.074" → 10074; null if it is not a number ≥ 0. */
export function parseReading(text: string): number | null {
  const value = text.trim();
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(value)) return Number(value.replaceAll(".", "").replace(",", "."));
  return /^\d+([.,]\d+)?$/.test(value) ? Number(value.replace(",", ".")) : null;
}

/** 34012 → "33 KB". */
export function formatSize(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString("de-DE")} KB`;
}

/**
 * Reads a German number such as "84.200 kWh", "1.712 €" or "24,18 ct".
 * Returns null for text like "Offen" or "Neu berechnen".
 */
export function parseGermanNumber(value: string): number | null {
  const match = value.match(/-?\d[\d.]*(,\d+)?/);
  if (!match) return null;
  return Number(match[0].replace(/\./g, "").replace(",", "."));
}
