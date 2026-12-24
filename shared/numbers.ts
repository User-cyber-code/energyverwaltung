/** Meter readings as text in German format, used by the forms, the history and the log. */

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
