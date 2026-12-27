/** Finding city, country and map position from the address text (shared/places.ts). */
import { describe, expect, it } from "vitest";
import { countryName, inCountry, locateAddress, placesOfSites, TOWNS } from "@/shared/places";
import type { ContractDTO, LocationDTO } from "@/shared/domain";

/** "DE München" for a found address, null otherwise. */
const found = (address: string) => {
  const place = locateAddress(address);
  return place && `${place.country} ${place.city}`.trim();
};

describe("finding the place of an address", () => {
  it("knows larger cities with and without postcode", () => {
    expect(found("Isarstraße 87, 80469 München")).toBe("DE München");
    expect(found("Königsplatz 32, Kassel")).toBe("DE Kassel");
    expect(found("Danziger Platz 4, 60314 Frankfurt am Main")).toBe("DE Frankfurt");
    expect(found("Karl-Marx-Allee 3, 10178 Berlin-Mitte")).toBe("DE Berlin");
  });

  it("is not misled by streets named after cities", () => {
    expect(found("Hannoversche Straße 87, Kassel")).toBe("DE Kassel");
    expect(found("Wiener Straße 2, 01069 Dresden")).toBe("DE Dresden");
    expect(found("Platz der Stadt Wien 1, 34117 Kassel")).toBe("DE Kassel");
  });

  it("places other German towns by their postcode", () => {
    const [first, second] = [locateAddress("Hauptstraße 1, 34134 Musterdorf")!, locateAddress("Hauptstraße 1, 34134 Beispielstadt")!];
    expect(first).toMatchObject({ country: "DE", city: "Musterdorf" });
    expect(first.at![0]).toBeCloseTo(9.45, 0); // close to Kassel
    expect(first.at).not.toEqual(second.at); // two towns of one region do not cover each other
  });

  it("knows smaller towns and tells towns of the same name apart by the postcode", () => {
    expect(found("Biegenstraße 10, 35037 Marburg")).toBe("DE Marburg");
    expect(found("Am Hof 3, 34117 Kassel")).toBe("DE Kassel");
    expect(found("Logenstraße 2, 15230 Frankfurt (Oder)")).toBe("DE Frankfurt (Oder)");
    expect(found("Zeil 1, 60313 Frankfurt")).toBe("DE Frankfurt");
    expect(found("Zeil 1, Frankfurt")).toBe("DE Frankfurt");
  });

  it("places every listed German town inside Germany and lists none twice", () => {
    const german = TOWNS.filter((town) => town.country === "DE");
    expect(new Set(german.map((town) => town.name)).size).toBe(german.length);
    for (const { name, at: [lon, lat] } of german) expect(lon > 5.9 && lon < 15.05 && lat > 47.3 && lat < 55, name).toBe(true);
  });

  it("recognises other countries by city, name or postcode letters", () => {
    expect(found("Obere Donaustraße 63, 1020 Wien")).toBe("AT Wien");
    expect(found("Herengracht 12, 1015 BK Amsterdam")).toBe("NL Amsterdam");
    expect(found("Rue de la Paix 3, 75002 Paris")).toBe("FR Paris");
    expect(found("Hauptstraße 1, A-6900 Bregenz")).toBe("AT");
    expect(found("Dorfstraße 5, 3818 Grindelwald, Schweiz")).toBe("CH");
    expect(found("Dorfstraße 5, 3818 Grindelwald, Switzerland")).toBe("CH");
  });

  it("returns nothing instead of guessing", () => {
    expect(locateAddress("7 Standorte · Region Nord")).toBeNull();
    expect(locateAddress("")).toBeNull();
  });

  it("names countries in German", () => {
    expect(countryName("AT")).toBe("Österreich");
    expect(inCountry("AT")).toBe("in Österreich");
    expect(inCountry("NL")).toBe("in den Niederlanden");
  });
});

describe("places of the locations", () => {
  it("uses the supply address of the contracts if the location has no usable one", () => {
    const locations = [{ name: "Filialen", address: "7 Standorte" }, { name: "Haus", address: "20095 Hamburg" }, { name: "Neu", address: "" }] as LocationDTO[];
    const contracts = [{ site: "Filialen", address: "Domstraße 1, 50668 Köln" }, { site: "Haus", address: "10115 Berlin" }] as ContractDTO[];
    const places = placesOfSites(locations, contracts);
    expect(places.get("Filialen")?.city).toBe("Köln");
    expect(places.get("Haus")?.city).toBe("Hamburg");
    expect(places.has("Neu")).toBe(false);
  });
});
