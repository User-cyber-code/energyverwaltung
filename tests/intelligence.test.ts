/** The analysis: comparison of similar sites, notes to check and the purchase bundles. */
import { describe, expect, it } from "vitest";
import { analysePortfolio } from "@/server/portfolio/Intelligence";
import type { ContractDTO, LocationFieldsDTO } from "@/shared/domain";

const TODAY = { year: 2026, month: 12, day: 29 };
const site = (id: number, name: string, areaM2: number | null = 100, usage = "Filiale"): LocationFieldsDTO => ({
  id, name, areaM2, usage, address: `${name}str. 1, Kassel`, costCenter: "", notes: "", contact: "", phone: "", email: "",
});
let nextId = 1;
const contract = (siteName: string, patch: Partial<ContractDTO> = {}): ContractDTO => ({
  id: nextId++, number: "", site: siteName, address: `${siteName}str. 1, Kassel`, type: "Strom", provider: "", meter: `Z${nextId}`, malo: "", price: "", base: "",
  consumption: "", cost: "", start: "01.01.2026", end: "31.12.2028", cancellation: "", status: "Aktiv", cancellationState: "Nicht gekündigt", gridOperator: "", gridEmail: "", ...patch,
});

describe("comparison", () => {
  // 18, 25, 39 and 21 € per m² and year, as in the presentation.
  const names = ["A", "B", "C", "D"];
  const contracts = [150, 208.33, 325, 175].map((cost, i) => contract(names[i], { cost: `${String(cost).replace(".", ",")} €` }));

  it("marks the one site that is clearly more expensive", () => {
    const { benchmark, hints } = analysePortfolio(names.map((n, i) => site(i + 1, n)), contracts, [], TODAY);
    expect(benchmark).toHaveLength(1);
    expect(benchmark[0].sites.map((s) => Math.round(s.euroPerM2))).toEqual([18, 25, 39, 21]);
    expect(benchmark[0].sites.filter((s) => s.isOutlier).map((s) => s.name)).toEqual(["C"]);
    expect(hints).toMatchObject([{ topic: "Vergleich", title: "C" }]);
  });

  it("compares only the same use and names sites without an area", () => {
    const { benchmark, incompleteLocationIds } = analysePortfolio([site(1, "A"), site(2, "B", 100, "Büro"), site(3, "C", null)], contracts, [], TODAY);
    expect(benchmark).toEqual([]);
    expect(incompleteLocationIds).toEqual([3]);
  });
});

describe("notes to check", () => {
  const topics = (contracts: ContractDTO[], readings: Parameters<typeof analysePortfolio>[2] = [], locations = [site(1, "A", null)]) =>
    analysePortfolio(locations, contracts, readings, TODAY).hints.map((hint) => hint.topic);

  it("finds instalments that do not fit consumption and price", () => {
    expect(topics([contract("A", { consumption: "12.000 kWh", price: "30 ct", base: "10 €", cost: "310 €" })])).toEqual([]);
    expect(topics([contract("A", { consumption: "12.000 kWh", price: "30 ct", base: "10 €", cost: "500 €" })])).toEqual(["Abschlag"]);
  });

  it("finds an expensive tariff, a wrong assignment and room for solar power", () => {
    expect(topics([contract("A", { price: "24 ct" }), contract("A", { price: "25 ct" }), contract("A", { price: "39 ct" })])).toEqual(["Tarif"]);
    expect(topics([contract("A", { malo: "DE1" }), contract("A", { malo: "DE1" })])).toEqual(["Zuordnung", "Zuordnung"]);
    expect(topics([contract("A", { consumption: "50.000 kWh" })])).toEqual(["PV und Speicher"]);
    expect(topics([contract("A", { consumption: "50.000 kWh", type: "Gas" })])).toEqual([]);
  });

  it("compares the real consumption with the contract, but not over a few days", () => {
    const meter = contract("A", { consumption: "3.650 kWh" });
    const reading = (readOn: string, value: number) => ({ contractId: meter.id, readOn, value, unit: "kWh", kind: "foto" as const });
    expect(topics([meter], [reading("2026-06-01", 1000), reading("2026-09-09", 3000)])).toEqual(["Grundlast"]);
    expect(topics([meter], [reading("2026-09-01", 1000), reading("2026-09-09", 3000)])).toEqual([]);
  });
});

it("bundles contracts with a near deadline by energy", () => {
  const { purchase } = analysePortfolio([], [
    contract("A", { end: "31.03.2027", consumption: "10.000 kWh", price: "20 ct" }),
    contract("B", { end: "28.02.2027", consumption: "30.000 kWh", price: "40 ct" }),
    contract("C", { end: "31.12.2028" }),
    contract("D", { end: "31.03.2027", type: "Gas" }),
  ], [], TODAY);
  expect(purchase).toMatchObject([
    { type: "Strom", yearlyKwh: 40000, averagePrice: "35,0 ct/kWh", nextDeadline: "28.02.2027" },
    { type: "Gas", averagePrice: "" },
  ]);
  expect(purchase[0].contractIds).toHaveLength(2);
});
