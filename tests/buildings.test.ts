/** The drawing that stands for a location. */
import { describe, expect, it } from "vitest";
import { buildingKindFor } from "../frontend/buildings";

describe("buildingKindFor", () => {
  it.each([
    ["Wohnpark Wesertor", "towers"],
    ["WEG Hannoversche Straße 87", "townhouse"],
    ["Seniorenresidenz Aue", "residence"],
    ["Bäckerei Filialverbund Nord", "shop"],
    ["City Fitness Kassel", "hall"],
  ])("recognises %s by its name", (name, kind) => {
    expect(buildingKindFor({ id: 1, name })).toBe(kind);
  });

  it("gives a location without a telling name always the same building", () => {
    const location = { id: 7, name: "Objekt Nord" };
    expect(buildingKindFor(location)).toBe(buildingKindFor({ ...location }));
  });
});
