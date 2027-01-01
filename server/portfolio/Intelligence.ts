/**
 * LORE Intelligence: compares similar sites and points out what is worth
 * checking. Uses only the customer's own contracts and readings – no market
 * prices, no data of other customers, and never a promised saving.
 *
 * Pure functions without database access – `today` is a parameter so the
 * tests can use a fixed date.
 */
import type { BenchmarkGroupDTO, BenchmarkSiteDTO, ContractDTO, HintDTO, IntelligenceDTO, LocationFieldsDTO, PurchaseBundleDTO } from "@/shared/domain";
import { isEstimate, type ReadingKind } from "@/shared/domain";
import { parseGermanNumber } from "@/shared/numbers";
import { addressKey } from "@/shared/text";
import { consumptionBetween, germanFromIso } from "./MeterReadings";
import { isRunning, nextDeadline, type CalendarDate } from "./PortfolioFigures";

/** A stored reading, as far as the analysis needs it (oldest first). */
export type ReadingInput = { contractId: number; readOn: string; value: number; unit: string; kind: ReadingKind };

/** A site this much above the middle of its group is marked (1.3 = 30 %). */
const OUTLIER_FACTOR = 1.3;
/** A working price this much above the company's own middle price is marked. */
const PRICE_FACTOR = 1.15;
/** Instalments may differ this much from the expected yearly cost. */
const INSTALMENT_TOLERANCE = 0.2;
/** Real consumption may differ this much from the contract. */
const CONSUMPTION_TOLERANCE = 0.25;
/** Shorter periods say too little about a whole year. */
const MIN_READING_DAYS = 60;
/** From this yearly electricity consumption a look at a solar roof or storage pays off. */
const PV_KWH = 30_000;
const STORAGE_KWH = 100_000;
/** Contracts with a deadline within this time can be tendered now. */
const PURCHASE_DAYS = 270;

/** Number without decimals in German notation, e.g. "12.480". */
const whole = (value: number) => Math.round(value).toLocaleString("de-DE");
/** Number with one decimal in German notation, e.g. "31,5". */
const decimal = (value: number) => value.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** Everything that is not gas runs on electricity (heat pumps too). */
const isElectricity = (contract: ContractDTO) => contract.type !== "Gas";

/** Middle value; 0 for an empty list. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length === 0 ? 0 : sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Everything the analysis page and the dashboard show. */
export function analysePortfolio(locations: LocationFieldsDTO[], contracts: ContractDTO[], readings: ReadingInput[], today: CalendarDate): IntelligenceDTO {
  const running = contracts.filter((contract) => isRunning(contract, today));
  const benchmark = compareSites(locations, running);
  return {
    benchmark,
    incompleteLocationIds: locations.filter((l) => (!l.areaM2 || !l.usage) && running.some((c) => c.site === l.name)).map((l) => l.id),
    hints: [
      ...benchmark.flatMap(outlierHints),
      ...running.flatMap((contract) => [...priceHints(contract, running), ...instalmentHints(contract), ...consumptionHints(contract, readings, today)]),
      ...contracts.flatMap((contract) => assignmentHints(contract, contracts, locations)),
      ...locations.flatMap((location) => solarHints(location, running)),
    ],
    purchase: bundles(running, today),
  };
}

// ── Comparison of similar sites ─────────────────────────────────────────────

/** Cost and consumption per m², grouped by use. A group needs two sites to compare. */
function compareSites(locations: LocationFieldsDTO[], running: ContractDTO[]): BenchmarkGroupDTO[] {
  const groups = new Map<string, Omit<BenchmarkSiteDTO, "isOutlier">[]>();
  for (const location of locations) {
    const atSite = running.filter((contract) => contract.site === location.name);
    const cost = atSite.reduce((sum, contract) => sum + (parseGermanNumber(contract.cost) ?? 0), 0) * 12;
    if (!location.areaM2 || !location.usage || cost === 0) continue;
    const kwh = atSite.reduce((sum, contract) => sum + (parseGermanNumber(contract.consumption) ?? 0), 0);
    const site = { locationId: location.id, name: location.name, euroPerM2: cost / location.areaM2, kwhPerM2: kwh > 0 ? kwh / location.areaM2 : null };
    groups.set(location.usage, [...(groups.get(location.usage) ?? []), site]);
  }
  return [...groups]
    .filter(([, sites]) => sites.length > 1)
    .map(([usage, sites]) => ({
      usage,
      sites: sites.map((site) => ({
        ...site,
        isOutlier: site.euroPerM2 > OUTLIER_FACTOR * median(sites.filter((other) => other !== site).map((other) => other.euroPerM2)),
      })),
    }));
}

/** "Auffälligkeit: Filiale C", and the base load when the consumption is high as well. */
function outlierHints(group: BenchmarkGroupDTO): HintDTO[] {
  return group.sites
    .filter((site) => site.isOutlier)
    .map((site) => {
      const others = group.sites.filter((other) => other !== site);
      const usual = median(others.map((other) => other.euroPerM2));
      const usualKwh = median(others.flatMap((other) => other.kwhPerM2 ?? []));
      const usesMore = site.kwhPerM2 !== null && usualKwh > 0 && site.kwhPerM2 > OUTLIER_FACTOR * usualKwh;
      return {
        id: `outlier-${site.locationId}`,
        topic: usesMore ? "Grundlast" : "Vergleich",
        title: site.name,
        text:
          `${decimal(site.euroPerM2)} € je m² im Jahr, ähnliche Objekte liegen bei ${decimal(usual)} €. ` +
          (usesMore ? "Auch der Verbrauch ist deutlich höher: Grundlast und Nutzung prüfen." : "Der Verbrauch erklärt das nicht: Tarif prüfen."),
        contractId: null,
        locationId: site.locationId,
      } satisfies HintDTO;
    });
}

// ── Single contracts ────────────────────────────────────────────────────────

/** Working price clearly above the company's other contracts for the same energy. */
function priceHints(contract: ContractDTO, running: ContractDTO[]): HintDTO[] {
  const price = parseGermanNumber(contract.price);
  const others = running.filter((other) => other.id !== contract.id && other.type === contract.type).flatMap((other) => parseGermanNumber(other.price) ?? []);
  const usual = median(others);
  if (!price || others.length < 2 || price <= PRICE_FACTOR * usual) return [];
  return [
    {
      id: `price-${contract.id}`,
      topic: "Tarif",
      title: `${contract.site}, ${contract.type}`,
      text: `Arbeitspreis ${contract.price}, Ihre anderen Verträge für ${contract.type} liegen bei ${decimal(usual)} ct.`,
      contractId: contract.id,
      locationId: null,
    },
  ];
}

/** Instalments that do not fit consumption × price: money lent to the supplier, or a back payment ahead. */
function instalmentHints(contract: ContractDTO): HintDTO[] {
  const [kwh, price, instalment] = [contract.consumption, contract.price, contract.cost].map(parseGermanNumber);
  if (!kwh || !price || !instalment) return [];
  const expected = (kwh * price) / 100 / 12 + (parseGermanNumber(contract.base) ?? 0);
  const difference = (instalment - expected) / expected;
  if (Math.abs(difference) <= INSTALMENT_TOLERANCE) return [];
  return [
    {
      id: `instalment-${contract.id}`,
      topic: "Abschlag",
      title: `${contract.site}, ${contract.type}`,
      text:
        `Abschlag ${whole(instalment)} € im Monat, aus Verbrauch und Preis ergeben sich etwa ${whole(expected)} €. ` +
        (difference > 0 ? "Abschlag senken lassen?" : "Es droht eine Nachzahlung."),
      contractId: contract.id,
      locationId: null,
    },
  ];
}

/** Real consumption from the meter readings against the consumption in the contract (electricity only: gas depends on the season). */
function consumptionHints(contract: ContractDTO, readings: ReadingInput[], today: CalendarDate): HintDTO[] {
  const real = readings.filter((reading) => reading.contractId === contract.id && !isEstimate(reading.kind) && reading.readOn >= `${today.year - 2}`);
  const [first, last] = [real[0], real.at(-1)];
  const planned = parseGermanNumber(contract.consumption);
  if (!first || !last || !planned || contract.type === "Gas" || contract.type === "Wärmepumpe") return [];
  const { days, consumption } = consumptionBetween(first, last);
  if (days < MIN_READING_DAYS || consumption <= 0) return [];
  const yearly = (consumption / days) * 365;
  if (Math.abs(yearly - planned) / planned <= CONSUMPTION_TOLERANCE) return [];
  return [
    {
      id: `consumption-${contract.id}`,
      topic: "Grundlast",
      title: `${contract.site}, Zähler ${contract.meter}`,
      text: `Hochgerechnet ${whole(yearly)} kWh im Jahr (Zählerstände ${germanFromIso(first.readOn)} bis ${germanFromIso(last.readOn)}), im Vertrag stehen ${contract.consumption}.`,
      contractId: contract.id,
      locationId: null,
    },
  ];
}

/** Meters that may belong to another site. */
function assignmentHints(contract: ContractDTO, contracts: ContractDTO[], locations: LocationFieldsDTO[]): HintDTO[] {
  /** Builds the single hint of this contract. */
  const hint = (text: string): HintDTO[] => [
    { id: `assignment-${contract.id}`, topic: "Zuordnung", title: `Zähler ${contract.meter}`, text, contractId: contract.id, locationId: null },
  ];
  if (contract.malo && contracts.some((other) => other.id !== contract.id && other.malo === contract.malo)) {
    return hint("Diese Marktlokation steht bei mehreren Zählern. Bitte die Zuordnung prüfen.");
  }
  const elsewhere = contract.address && locations.find((l) => l.name !== contract.site && l.address && addressKey(l.address) === addressKey(contract.address));
  const own = locations.find((l) => l.name === contract.site);
  if (elsewhere && own && addressKey(own.address) !== addressKey(contract.address)) {
    return hint(`Die Lieferadresse gehört zu „${elsewhere.name}“, der Vertrag steht bei „${contract.site}“.`);
  }
  return [];
}

/** Sites whose electricity consumption makes a solar roof or storage worth a look. */
function solarHints(location: LocationFieldsDTO, running: ContractDTO[]): HintDTO[] {
  const kwh = running.filter((c) => c.site === location.name && isElectricity(c)).reduce((sum, c) => sum + (parseGermanNumber(c.consumption) ?? 0), 0);
  if (kwh < PV_KWH) return [];
  return [
    {
      id: `solar-${location.id}`,
      topic: "PV und Speicher",
      title: location.name,
      text: `${whole(kwh)} kWh Strom im Jahr: Photovoltaik${kwh >= STORAGE_KWH ? " mit Speicher" : ""} prüfen. Ob Dach und Lastverlauf passen, klärt LORE.`,
      contractId: null,
      locationId: location.id,
    },
  ];
}

// ── Purchase assistant ──────────────────────────────────────────────────────

/** Contracts whose deadline is near, bundled by energy type. */
function bundles(running: ContractDTO[], today: CalendarDate): PurchaseBundleDTO[] {
  const due = running
    .map((contract) => ({ contract, deadline: nextDeadline(contract, today) }))
    .filter(({ deadline }) => deadline && deadline.days <= PURCHASE_DAYS)
    .sort((a, b) => a.deadline!.days - b.deadline!.days);
  return [...new Set(due.map(({ contract }) => contract.type))].map((type) => {
    const members = due.filter(({ contract }) => contract.type === type);
    const priced = members.flatMap(({ contract }) => {
      const [kwh, price] = [parseGermanNumber(contract.consumption), parseGermanNumber(contract.price)];
      return kwh && price ? [{ kwh, price }] : [];
    });
    const pricedKwh = priced.reduce((sum, { kwh }) => sum + kwh, 0);
    return {
      type,
      contractIds: members.map(({ contract }) => contract.id),
      yearlyKwh: members.reduce((sum, { contract }) => sum + (parseGermanNumber(contract.consumption) ?? 0), 0),
      averagePrice: pricedKwh ? `${decimal(priced.reduce((sum, { kwh, price }) => sum + kwh * price, 0) / pricedKwh)} ct/kWh` : "",
      nextDeadline: members[0].deadline!.date,
    };
  });
}
