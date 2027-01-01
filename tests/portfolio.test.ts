/**
 * Dashboard and location figures (server/portfolio/PortfolioFigures.ts),
 * checked against hand-calculated values on a fixed date.
 */
import { describe, expect, it } from "vitest";
import {
  dashboardFigures,
  locationFigures,
  parseGermanDate,
  todayInGermany,
} from "@/server/portfolio/PortfolioFigures";
import type { ContractDTO } from "@/shared/domain";
import { parseGermanNumber } from "@/shared/numbers";

/** Fixed "today" for every test: Monday, 21 December 2026. */
const TODAY = { year: 2026, month: 12, day: 21 };

/** A contract with sensible defaults; each test overrides what it checks. */
function contract(overrides: Partial<ContractDTO>): ContractDTO {
  return {
    id: 1,
    number: "LF-1",
    cancellationState: "Nicht gekündigt",
    gridOperator: "",
    gridEmail: "",
    site: "Objekt A",
    address: "",
    type: "Strom",
    provider: "E.ON",
    meter: "DE1",
    malo: "",
    price: "",
    base: "",
    consumption: "100.000 kWh",
    cost: "1.000 €",
    start: "01.01.2026",
    end: "31.12.2027",
    cancellation: "30.09.2027",
    status: "Aktiv",
    ...overrides,
  };
}

describe("reading German values", () => {
  it("reads numbers with thousands dots and decimal commas", () => {
    expect(parseGermanNumber("84.200 kWh")).toBe(84200);
    expect(parseGermanNumber("1.712 €")).toBe(1712);
    expect(parseGermanNumber("24,18 ct")).toBe(24.18);
    expect(parseGermanNumber("Neu berechnen")).toBeNull();
  });

  it("reads dates and rejects placeholders", () => {
    expect(parseGermanDate("31.12.2026")).toEqual({ year: 2026, month: 12, day: 31 });
    expect(parseGermanDate("Offen")).toBeNull();
  });

  it("uses the German calendar day, not the server's", () => {
    // 23:30 UTC on 31 Dec is already 1 Jan in Berlin.
    expect(todayInGermany(new Date("2026-12-31T23:30:00Z"))).toEqual({ year: 2027, month: 1, day: 1 });
  });
});

describe("dashboard figures", () => {
  it("adds up the monthly instalments of running contracts only", () => {
    const figures = dashboardFigures(
      [
        contract({ id: 1, cost: "1.712 €" }),
        contract({ id: 2, cost: "2.920 €" }),
        contract({ id: 3, cost: "500 €", end: "30.11.2026" }), // already ended
        contract({ id: 4, cost: "Offen" }), // instalment not known yet
      ],
      TODAY,
    );
    expect(figures.monthlyCost).toBe("4.632 €");
    expect(figures.runningContracts).toBe(3);
    expect(figures.contractsWithoutCost).toBe(1);
  });

  it("spreads gas consumption over the year with the heating profile", () => {
    const figures = dashboardFigures([contract({ type: "Gas", consumption: "100.000 kWh" })], TODAY);
    expect(figures.thisYear).toHaveLength(12);
    expect(figures.thisYear[0]).toEqual({ label: "Jan", kwh: 17000 }); // 17 % in January
    expect(figures.thisYear[6]).toEqual({ label: "Jul", kwh: 2000 }); // 2 % in July
    expect(figures.thisYear.reduce((sum, month) => sum + month.kwh, 0)).toBe(100000);
  });

  it("counts a contract only in the months it supplies energy", () => {
    const figures = dashboardFigures([contract({ start: "01.10.2026", consumption: "120.000 kWh" })], TODAY);
    expect(figures.thisYear.slice(0, 9).every((month) => month.kwh === 0)).toBe(true);
    expect(figures.thisYear[9].kwh).toBe(10200); // October: 8.5 % of 120.000
  });

  it("shows the six months up to the current one", () => {
    const figures = dashboardFigures([contract({})], TODAY);
    expect(figures.lastSixMonths.map((month) => month.label)).toEqual(["Jul", "Aug", "Sep", "Okt", "Nov", "Dez"]);
  });

  it("lists the next deadline of every contract, soonest first, coloured by urgency", () => {
    const figures = dashboardFigures(
      [
        contract({ id: 1, site: "A", cancellation: "31.12.2026" }), // 10 days → red
        contract({ id: 2, site: "B", cancellation: "31.01.2027" }), // 41 days → amber
        contract({ id: 3, site: "C", cancellation: "30.09.2026", end: "28.02.2027" }), // notice missed → contract end
        contract({ id: 4, site: "D", cancellation: "31.12.2027" }), // 375 days
        contract({ id: 5, site: "E", cancellation: "01.01.2026", end: "01.02.2026" }), // everything in the past
        contract({ id: 6, site: "F", cancellation: "31.03.2027" }), // 100 days → blue
        contract({ id: 7, site: "G", cancellation: "31.12.2028" }), // 741 days → last
      ],
      TODAY,
    );
    expect(figures.deadlines.map((d) => [d.site, d.title, d.days, d.tone])).toEqual([
      ["A", "Kündigungsfrist", 10, "red"],
      ["B", "Kündigungsfrist", 41, "amber"],
      ["C", "Vertragsende", 69, "amber"],
      ["F", "Kündigungsfrist", 100, "blue"],
      ["D", "Kündigungsfrist", 375, "blue"],
      ["G", "Kündigungsfrist", 741, "blue"],
    ]);
  });

  it("is empty but valid for a new customer without contracts", () => {
    const figures = dashboardFigures([], TODAY);
    expect(figures).toMatchObject({ monthlyCost: "0 €", runningContracts: 0, deadlines: [] });
    expect(figures.thisYear.every((month) => month.kwh === 0)).toBe(true);
  });
});

describe("location figures", () => {
  it("groups the contracts of one location", () => {
    const contracts = [
      contract({ id: 1, site: "Wohnpark", cost: "1.712 €", cancellation: "31.12.2026" }),
      contract({ id: 2, site: "Wohnpark", cost: "1.728 €", cancellation: "30.06.2027" }),
      contract({ id: 3, site: "Anderes Objekt", cost: "999 €" }),
    ];
    expect(locationFigures(contracts.filter((contract) => contract.site === "Wohnpark"), TODAY)).toEqual({
      meters: 2,
      contracts: 2,
      cost: "3.440 €",
      deadline: "10 Tage",
      risk: true,
    });
  });

  it("shows a dash for a location without contracts", () => {
    expect(locationFigures([], TODAY)).toEqual({ meters: 0, contracts: 0, cost: "0 €", deadline: "–", risk: false });
  });
});
