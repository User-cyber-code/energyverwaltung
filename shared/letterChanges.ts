/** Which contract values a supplier letter changes. Used by the letter dialog (suggestion) and the server (import). */
import type { ExtractedLetter } from "./domain";
import { CONTRACT_FIELDS } from "./recordFields";

/** The only contract fields a letter may change. */
const LETTER_FIELD_KEYS = ["price", "base", "cost", "start", "end", "cancellation", "meter"] as const;
export type LetterField = (typeof LETTER_FIELD_KEYS)[number];

/** New value per field; an empty text means "unchanged". */
export type LetterChanges = Record<LetterField, string>;

/** Those fields with the labels of the contract form. */
export const LETTER_FIELDS = LETTER_FIELD_KEYS.map((key) => ({ key, label: CONTRACT_FIELDS.find(([field]) => field === key)![1] }));

/** Written instead of the notice date once the supplier confirmed the cancellation, so no deadline is shown any more. */
export const ALREADY_CANCELLED = "Bereits gekündigt";

/** "29,84 ct/kWh" → "29,84 ct" (the portal adds "/ kWh" itself). */
function withoutKwh(price: string): string {
  return price.replace(/\s*(\/|pro|je)\s*kwh/i, "").trim();
}

/** "214,80 € / Jahr" → "17,90 €": the contract stores amounts per month. */
export function toMonthlyAmount(amount: string): string {
  const perYear = /jahr|jährlich|p\.\s?a\.?/i.test(amount) ? 1 : /tag/i.test(amount) ? 365 : 0;
  const digits = amount.match(/\d[\d.]*(,\d+)?/)?.[0];
  if (!perYear || !digits) return amount.replace(/\s*(\/|pro|je|im)\s*monat|\s*monatlich/i, "").trim();
  const monthly = (Number(digits.replaceAll(".", "").replace(",", ".")) * perYear) / 12;
  return `${monthly.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

/** Translates the recognised letter into contract values; the user reviews them before saving. */
export function suggestLetterChanges(letter: ExtractedLetter): LetterChanges {
  const isCancellation = letter.type === "Kündigungsbestätigung";
  return {
    price: withoutKwh(letter.newWorkPrice),
    base: toMonthlyAmount(letter.newBasePrice),
    cost: toMonthlyAmount(letter.newInstalment),
    start: letter.contractStart,
    end: letter.contractEnd || (isCancellation ? letter.effectiveFrom : ""),
    cancellation: isCancellation ? ALREADY_CANCELLED : letter.noticeDate,
    meter: letter.type === "Zählerwechsel" ? letter.newMeter : "",
  };
}
