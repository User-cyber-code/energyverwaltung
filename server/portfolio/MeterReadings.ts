/**
 * Rules for meter readings – pure functions without database access, so they
 * are easy to test (tests/meterReadings.test.ts):
 *
 *  - Which meter of the customer does a photo or bill belong to?
 *  - Is a reading from a bill real or estimated (Ableseart A–E)?
 *  - How much was consumed since the previous reading?
 *  - Did the supplier bill an estimate although we have a real value?
 */
import type { ReadingKind } from "@/shared/domain";

/** A reading reduced to what the calculations need. */
export type ReadingPoint = { readOn: string /* YYYY-MM-DD */; value: number };

/** Candidate meters of the customer. */
export type MeterCandidate = { id: number; meter: string; malo: string };

/** Shortest number we accept for "ends with" matching – avoids matching "12" to everything. */
const MIN_PARTIAL_MATCH = 6;
/** A single real reading may stand in for a billed day at most this many days away. */
const MAX_DAYS_SINGLE_READING = 3;

// ── Identifying the meter ───────────────────────────────────────────────────

/**
 * Turns any way of writing a meter number into one comparable key:
 * "1 LGZ00 1234 5678" → "1LGZ0012345678", "Nr. 5.912.345" → "5912345".
 */
export function normalizeMeterNumber(value: string): string {
  return value
    .toUpperCase()
    .replace(/^\s*(NR|NO|ZÄHLER(NUMMER)?)[.:]?\s*/, "")
    .replace(/[^A-Z0-9]/g, "");
}

/**
 * Finds the customer's meter for the numbers read from a photo or bill.
 * 1. exact match of the meter number or the MaLo-ID,
 * 2. otherwise one number ends with the other (meters are often printed with
 *    a prefix such as "1 " or "DE00…"), but only if exactly one meter fits.
 * Returns null when nothing (or more than one meter) fits.
 */
export function findMeter<T extends MeterCandidate>(numbers: string[], candidates: T[]): T | null {
  const keys = numbers.map(normalizeMeterNumber).filter((key) => key.length >= 4);
  const exact = candidates.find((c) =>
    keys.some((key) => key === normalizeMeterNumber(c.meter) || (c.malo !== "" && key === normalizeMeterNumber(c.malo))),
  );
  if (exact) return exact;

  const partial = candidates.filter((c) => {
    const meter = normalizeMeterNumber(c.meter);
    return keys.some(
      (key) =>
        Math.min(key.length, meter.length) >= MIN_PARTIAL_MATCH && (meter.endsWith(key) || key.endsWith(meter)),
    );
  });
  return partial.length === 1 ? partial[0] : null;
}

// ── Real or estimated? ──────────────────────────────────────────────────────

/** Maps the bill's "Ableseart" letter (A–E) to our reading kind. */
export function kindFromBillCode(code: string): ReadingKind {
  switch (code.trim().toUpperCase()) {
    case "A":
      return "kunde";
    case "B":
      return "netzbetreiber";
    case "C":
      return "berechnet";
    case "D":
      return "vorjahr";
    case "E":
      return "geschaetzt";
    default:
      return "unbekannt";
  }
}

/** True for values the supplier calculated or estimated instead of reading the meter. */
export function isEstimate(kind: ReadingKind): boolean {
  return kind === "berechnet" || kind === "geschaetzt";
}

// ── Dates ───────────────────────────────────────────────────────────────────

/** "21.10.2026" → "2026-10-21"; null if the text is not a German date. */
export function isoFromGerman(value: string): string | null {
  const match = value.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  return match ? `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}` : null;
}

/** "2026-10-21" → "21.10.2026". */
export function germanFromIso(value: string): string {
  const [year, month, day] = value.split("-");
  return `${day}.${month}.${year}`;
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

// ── Consumption ─────────────────────────────────────────────────────────────

/** The latest reading strictly before `readOn`, or null if there is none. */
export function previousReading<T extends ReadingPoint>(readings: T[], readOn: string): T | null {
  return readings.filter((r) => r.readOn < readOn).reduce<T | null>((latest, r) => (!latest || r.readOn > latest.readOn ? r : latest), null);
}

export type Consumption = { consumption: number; days: number; perDay: number | null; warning: string | null };

/**
 * Consumption between two readings. A smaller value than before is stored
 * anyway but flagged – usually a new meter or a misread digit.
 */
export function consumptionBetween(previous: ReadingPoint, current: ReadingPoint): Consumption {
  const consumption = round(current.value - previous.value);
  const days = daysBetween(previous.readOn, current.readOn);
  return {
    consumption,
    days,
    perDay: days > 0 ? round(consumption / days) : null,
    warning:
      consumption < 0
        ? "Der Zählerstand ist kleiner als der vorherige. Wurde der Zähler getauscht oder eine Ziffer falsch gelesen? LORE prüft den Wert."
        : null,
  };
}

// ── Checking the supplier's bill ────────────────────────────────────────────

/** Our real value for one day and how it was obtained. */
export type ActualValue = { value: number; basis: string };

/**
 * What the meter really showed on `readOn`, based on the customer's own real
 * readings (photos):
 *  - a reading on that day, or at most 3 days away → that value;
 *  - one reading before and one after → straight-line interpolation;
 *  - otherwise null (we cannot prove the correct value yet).
 */
export function actualValueOn(readOn: string, realReadings: ReadingPoint[]): ActualValue | null {
  const nearest = [...realReadings].sort((a, b) => Math.abs(daysBetween(a.readOn, readOn)) - Math.abs(daysBetween(b.readOn, readOn)))[0];
  if (nearest && Math.abs(daysBetween(nearest.readOn, readOn)) <= MAX_DAYS_SINGLE_READING) {
    return { value: nearest.value, basis: `Zählerfoto vom ${germanFromIso(nearest.readOn)}` };
  }
  const before = previousReading(realReadings, readOn);
  const after = realReadings.filter((r) => r.readOn > readOn).sort((a, b) => a.readOn.localeCompare(b.readOn))[0];
  if (!before || !after) return null;
  const share = daysBetween(before.readOn, readOn) / daysBetween(before.readOn, after.readOn);
  return {
    value: round(before.value + (after.value - before.value) * share),
    basis: `Hochgerechnet aus den Zählerfotos vom ${germanFromIso(before.readOn)} und ${germanFromIso(after.readOn)}`,
  };
}

/** Rounds to one decimal (analog meters show tenths of a kWh). */
function round(value: number): number {
  return Math.round(value * 10) / 10;
}
