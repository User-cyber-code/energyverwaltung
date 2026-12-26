/**
 * Calculates every figure the dashboard and the location table show, from the
 * customer's supply contracts only. Nothing here is stored: the figures are
 * recalculated for each snapshot, so they always match the contracts.
 *
 * Pure functions without database access – `today` is a parameter so the
 * tests can use a fixed date.
 *
 * Sources per figure:
 *  - Monthly cost     = sum of the monthly instalments ("Monatlicher Abschlag")
 *                       of the contracts running today.
 *  - Consumption      = annual consumption ("Jahresverbrauch") of each contract,
 *                       spread over the months with a typical load profile
 *                       (see LOAD_PROFILES), counted only in months in which
 *                       the contract runs.
 *  - Deadlines        = notice date ("Kündigungsfrist") or, once that has
 *                       passed, the contract end ("Vertragsende").
 *  - Location figures = the same values grouped by the contract's location.
 */
import type { ConsumptionPointDTO, ContractDTO, DashboardDTO, DeadlineDTO, LocationFigures } from "@/shared/domain";

/** A calendar date without time (month 1–12), so day differences are exact. */
type CalendarDate = { year: number; month: number; day: number };

/**
 * Typical share (in %) of the annual consumption per calendar month, January
 * first; every row adds up to 100. Rounded values modelled on the German
 * standard load profiles (BDEW) and the usual heating-degree-day distribution:
 *  - electricity: commercial profile, slightly more in winter (light, heating aids);
 *  - gas:         space heating, strongly concentrated in winter;
 *  - heat pump:   heating as well, but flatter because of hot water all year.
 * Real meter readings can replace this estimate once a data feed is connected.
 */
const LOAD_PROFILES = {
  electricity: [9.0, 8.3, 8.6, 7.9, 7.8, 7.5, 7.6, 7.6, 7.8, 8.5, 9.0, 10.4],
  gas: [17.0, 15.0, 12.5, 8.5, 4.5, 2.5, 2.0, 2.0, 3.5, 7.5, 11.0, 14.0],
  heatPump: [14.0, 12.5, 11.0, 8.0, 5.5, 4.0, 3.5, 3.5, 4.5, 7.5, 11.0, 15.0],
} as const;

const MONTH_LABELS = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

/** Deadlines closer than this are red ("urgent"), closer than AMBER_DAYS amber. */
const RED_DAYS = 30;
const AMBER_DAYS = 90;

/** How many deadlines the dashboard lists. */
const DASHBOARD_DEADLINES = 5;

const euro = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });

// ── Parsing the German text values stored in the contracts ─────────────────

/**
 * Reads a German number such as "84.200 kWh", "1.712 €" or "24,18 ct".
 * Returns null for text like "Offen" or "Neu berechnen".
 */
export function parseGermanNumber(value: string): number | null {
  const match = value.match(/-?\d[\d.]*(,\d+)?/);
  if (!match) return null;
  return Number(match[0].replace(/\./g, "").replace(",", "."));
}

/** Reads "31.12.2026"; returns null for anything else (e.g. "Offen"). */
export function parseGermanDate(value: string): CalendarDate | null {
  const match = value.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (!match) return null;
  return { day: Number(match[1]), month: Number(match[2]), year: Number(match[3]) };
}

/** Today's date in Germany (the server may run in another time zone). */
export function todayInGermany(now = new Date()): CalendarDate {
  const [year, month, day] = now
    .toLocaleDateString("en-CA", { timeZone: "Europe/Berlin" }) // en-CA gives "2026-12-21"
    .split("-")
    .map(Number);
  return { year, month, day };
}

/** Whole days from `from` to `to` (negative when `to` lies in the past). */
function daysBetween(from: CalendarDate, to: CalendarDate): number {
  const utc = (d: CalendarDate) => Date.UTC(d.year, d.month - 1, d.day);
  return Math.round((utc(to) - utc(from)) / 86_400_000);
}

/** Orders two dates: negative if a < b, 0 if equal, positive if a > b. */
function compareDates(a: CalendarDate, b: CalendarDate): number {
  return daysBetween(b, a);
}

// ── Single-contract rules ───────────────────────────────────────────────────

/** Picks the load profile that matches the energy type of a contract. */
function profileOf(contract: ContractDTO): readonly number[] {
  if (contract.type === "Gas") return LOAD_PROFILES.gas;
  if (contract.type === "Wärmepumpe") return LOAD_PROFILES.heatPump;
  return LOAD_PROFILES.electricity; // Strom, Allgemeinstrom, Ladestrom …
}

/**
 * True when the contract supplies energy at some point between `from` and
 * `to`. Missing start or end dates count as "open", i.e. still running.
 */
function runsBetween(contract: ContractDTO, from: CalendarDate, to: CalendarDate): boolean {
  const start = parseGermanDate(contract.start);
  const end = parseGermanDate(contract.end);
  return (!start || compareDates(start, to) <= 0) && (!end || compareDates(end, from) >= 0);
}

/** True when the contract runs today. */
function isRunning(contract: ContractDTO, today: CalendarDate): boolean {
  return runsBetween(contract, today, today);
}

/** Estimated consumption of one contract in one calendar month, in kWh. */
function monthlyKwh(contract: ContractDTO, year: number, month: number): number {
  const annual = parseGermanNumber(contract.consumption);
  if (!annual) return 0;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (!runsBetween(contract, { year, month, day: 1 }, { year, month, day: lastDay })) return 0;
  return (annual * profileOf(contract)[month - 1]) / 100;
}

/**
 * The next date the customer has to act on for one contract: the notice
 * date while it is still ahead, otherwise the contract end. Null when both
 * have passed or are unknown.
 */
function nextDeadline(contract: ContractDTO, today: CalendarDate): DeadlineDTO | null {
  const candidates = [
    { title: "Kündigungsfrist" as const, text: contract.cancellation },
    { title: "Vertragsende" as const, text: contract.end },
  ];
  for (const { title, text } of candidates) {
    const date = parseGermanDate(text);
    const days = date ? daysBetween(today, date) : -1;
    if (days >= 0) {
      return {
        contractId: contract.id,
        title,
        site: contract.site,
        type: contract.type,
        date: text,
        days,
        tone: days <= RED_DAYS ? "red" : days <= AMBER_DAYS ? "amber" : "blue",
      };
    }
  }
  return null;
}

/** Sum of the monthly instalments of the contracts running today, in euro. */
function monthlyCostOf(contracts: ContractDTO[], today: CalendarDate): number {
  return contracts
    .filter((contract) => isRunning(contract, today))
    .reduce((sum, contract) => sum + (parseGermanNumber(contract.cost) ?? 0), 0);
}

/** Formats euros like the rest of the portal: "8.420 €". */
function formatEuro(value: number): string {
  return `${euro.format(Math.round(value))} €`;
}

// ── Portfolio figures ───────────────────────────────────────────────────────

/** Estimated portfolio consumption for `count` months starting at year/month. */
function consumptionSeries(contracts: ContractDTO[], year: number, month: number, count: number): ConsumptionPointDTO[] {
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1 + index, 1));
    const y = date.getUTCFullYear();
    const m = date.getUTCMonth() + 1;
    const kwh = contracts.reduce((sum, contract) => sum + monthlyKwh(contract, y, m), 0);
    return { label: MONTH_LABELS[m - 1], kwh: Math.round(kwh) };
  });
}

/** All dashboard figures of one customer. */
export function dashboardFigures(contracts: ContractDTO[], today: CalendarDate): DashboardDTO {
  const running = contracts.filter((contract) => isRunning(contract, today));
  const deadlines = contracts
    .map((contract) => nextDeadline(contract, today))
    .filter((deadline): deadline is DeadlineDTO => deadline !== null)
    .sort((a, b) => a.days - b.days);

  return {
    monthlyCost: formatEuro(monthlyCostOf(contracts, today)),
    runningContracts: running.length,
    contractsWithoutCost: running.filter((contract) => parseGermanNumber(contract.cost) === null).length,
    // The six months up to and including the current one …
    lastSixMonths: consumptionSeries(contracts, today.year, today.month - 5, 6),
    // … and the whole current calendar year.
    thisYear: consumptionSeries(contracts, today.year, 1, 12),
    deadlines: deadlines.slice(0, DASHBOARD_DEADLINES),
  };
}

/** Meters, running contracts, monthly cost and next deadline of one location. */
export function locationFigures(siteName: string, contracts: ContractDTO[], today: CalendarDate): LocationFigures {
  const atSite = contracts.filter((contract) => contract.site === siteName);
  const next = atSite
    .map((contract) => nextDeadline(contract, today))
    .filter((deadline): deadline is DeadlineDTO => deadline !== null)
    .sort((a, b) => a.days - b.days)[0];

  return {
    meters: atSite.length, // one supply contract = one meter (Zählpunkt)
    contracts: atSite.filter((contract) => isRunning(contract, today)).length,
    cost: formatEuro(monthlyCostOf(atSite, today)),
    deadline: next ? `${next.days} Tage` : "–",
    risk: next ? next.days <= RED_DAYS : false,
  };
}
