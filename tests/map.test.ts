/** Arithmetic of the map (frontend/components/map/projection.ts) and the groups beside it (frontend/siteGroups.ts). */
import { describe, expect, it } from "vitest";
import { fitPoints, labelSides, placeTowns, separateLights, toScreen } from "@/frontend/components/map/projection";
import { cornersOf } from "@/frontend/components/map/outlines";
import { groupSites, UNKNOWN_PLACE } from "@/frontend/siteGroups";
import type { LocationDTO } from "@/shared/domain";
import { locateAddress, type MapPoint, type Place } from "@/shared/places";

const BERLIN: MapPoint = [13.4, 52.52];
const VIENNA: MapPoint = [16.37, 48.21];
const SIZE = { width: 1200, height: 500 };
const MARGINS = { left: 400, right: 100, top: 40, bottom: 40 };

describe("map view", () => {
  it("keeps all points within the margins, north above south", () => {
    const view = fitPoints([BERLIN, VIENNA], SIZE, MARGINS, 10);
    const [berlin, vienna] = [toScreen(BERLIN, view), toScreen(VIENNA, view)];
    for (const [x, y] of [berlin, vienna]) {
      expect(x).toBeGreaterThanOrEqual(400);
      expect(x).toBeLessThanOrEqual(1100);
      expect(y).toBeGreaterThanOrEqual(39.9);
      expect(y).toBeLessThanOrEqual(460.1);
    }
    expect(berlin[1]).toBeLessThan(vienna[1]);
  });

  it("centres a single point and does not zoom in further than allowed", () => {
    const view = fitPoints([BERLIN], SIZE, MARGINS, 2);
    expect(view.scale).toBe(2);
    const [x, y] = toScreen(BERLIN, view);
    expect(x).toBeCloseTo(750);
    expect(y).toBeCloseTo(250);
  });

  it("shows a whole country", () => {
    const [[west, north], [east, south]] = cornersOf(["DE"]);
    expect([west, north, east, south].map(Math.round)).toEqual([6, 55, 15, 47]);
    expect(cornersOf(["XX"])).toEqual([]);
  });

  it("names the important towns first and leaves out those without room", () => {
    const area = { left: 0, right: 400, top: 0, bottom: 200 };
    const light = { left: 190, right: 210, top: 90, bottom: 110 };
    const towns = [{ name: "Gross", x: 100, y: 50 }, { name: "Klein", x: 103, y: 52 }, { name: "Verdeckt", x: 200, y: 100 }, { name: "Rand", x: 390, y: 150 }].map((town) => ({ ...town, abroad: false }));
    expect(placeTowns(towns, [light], area).map(({ name, side }) => [name, side])).toEqual([["Gross", "right"], ["Rand", "left"]]);
  });

  it("moves lights of neighbouring towns apart, also on the same spot", () => {
    const light = (x: number, y: number) => ({ radius: 10, position: [x, y] as [number, number] });
    const [first, second, third] = separateLights([light(100, 100), light(104, 100), light(100, 100)]).map(({ position }) => position);
    expect(first).toEqual([100, 100]);
    expect(second).toEqual([134, 100]);
    expect(Math.hypot(third[0] - 100, third[1] - 100)).toBeGreaterThan(33);
    expect(Math.hypot(third[0] - 134, third[1] - 100)).toBeGreaterThan(33);
  });

  it("puts a city name on the other side or hides it if there is no room", () => {
    const light = (x: number, y: number) => ({ x, y, radius: 8, label: "Musterstadt" });
    expect(labelSides([light(300, 100), light(360, 100)], 1200)).toEqual(["left", "right"]);
    expect(labelSides([light(20, 100), light(60, 100)], 100)).toEqual(["none", "none"]);
  });
});

describe("groups beside the map", () => {
  /** Locations with their addresses as [name, address, monthly cost]. */
  const portfolio = (...entries: [string, string, string][]) => {
    const sites = entries.map(([name, address, cost]) => ({ name, address, cost }) as LocationDTO);
    const places = new Map(entries.map(([name, address]) => [name, locateAddress(address)]).filter((entry): entry is [string, Place] => entry[1] !== null));
    return groupSites(sites, places).map((group) => [group.label, group.sites.length]);
  };

  it("groups by country, most expensive first, unknown addresses last", () => {
    expect(portfolio(["A", "1010 Wien", "900 €"], ["B", "10115 Berlin", "500 €"], ["C", "20095 Hamburg", "600 €"], ["D", "Region Nord", "5.000 €"]))
      .toEqual([["Deutschland", 2], ["Österreich", 1], [UNKNOWN_PLACE, 1]]);
  });

  it("groups by city while everything lies in one country", () => {
    expect(portfolio(["A", "34117 Kassel", "10 €"], ["B", "20095 Hamburg", "20 €"])).toEqual([["Hamburg", 1], ["Kassel", 1]]);
  });

  it("offers no choice for a single city or an empty portfolio", () => {
    expect(portfolio(["A", "34117 Kassel", "10 €"], ["B", "34119 Kassel", "20 €"])).toEqual([]);
    expect(portfolio()).toEqual([]);
  });
});
