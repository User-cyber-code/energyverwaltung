/**
 * Finds the city, the country and the position on the map from a plain address text.
 *
 * Works without any outside service, so no customer address leaves the portal:
 * known cities are listed below, every other German address is placed by the
 * first two digits of its postcode (accurate to about 30 km). Addresses that
 * match nothing stay without a position; the portal then lists them without a light.
 */
import type { ContractDTO, LocationDTO } from "./domain";

/** Longitude and latitude in degrees. */
export type MapPoint = readonly [lon: number, lat: number];

export type Place = {
  /** Two-letter country code, e.g. "DE". */
  country: string;
  /** Empty if only the country is known. */
  city: string;
  /** Null if only the country is known. */
  at: MapPoint | null;
};

/** Larger cities per country: name (other spellings after "|"), longitude, latitude. */
const CITIES: Record<string, [names: string, lon: number, lat: number][]> = {
  DE: [
    ["Berlin", 13.4, 52.52], ["Hamburg", 10, 53.55], ["München|Munich", 11.58, 48.14], ["Köln|Cologne", 6.96, 50.94], ["Frankfurt", 8.68, 50.11],
    ["Stuttgart", 9.18, 48.78], ["Düsseldorf", 6.78, 51.23], ["Leipzig", 12.37, 51.34], ["Dortmund", 7.47, 51.51], ["Essen", 7.01, 51.46],
    ["Bremen", 8.8, 53.08], ["Dresden", 13.74, 51.05], ["Hannover", 9.73, 52.37], ["Nürnberg", 11.08, 49.45], ["Duisburg", 6.76, 51.43],
    ["Bochum", 7.22, 51.48], ["Wuppertal", 7.15, 51.26], ["Bielefeld", 8.53, 52.02], ["Bonn", 7.1, 50.73], ["Münster", 7.63, 51.96],
    ["Mannheim", 8.47, 49.49], ["Karlsruhe", 8.4, 49.01], ["Augsburg", 10.9, 48.37], ["Wiesbaden", 8.24, 50.08], ["Mönchengladbach", 6.44, 51.19],
    ["Gelsenkirchen", 7.1, 51.52], ["Aachen", 6.08, 50.78], ["Braunschweig", 10.52, 52.27], ["Chemnitz", 12.92, 50.83], ["Kiel", 10.14, 54.32],
    ["Halle", 11.97, 51.48], ["Magdeburg", 11.63, 52.13], ["Freiburg", 7.85, 47.99], ["Krefeld", 6.56, 51.33], ["Mainz", 8.27, 50],
    ["Lübeck", 10.69, 53.87], ["Erfurt", 11.03, 50.98], ["Oberhausen", 6.85, 51.47], ["Rostock", 12.1, 54.09], ["Kassel", 9.48, 51.31],
    ["Hagen", 7.47, 51.36], ["Potsdam", 13.06, 52.4], ["Saarbrücken", 7, 49.23], ["Hamm", 7.82, 51.68], ["Ludwigshafen", 8.44, 49.48],
    ["Oldenburg", 8.21, 53.14], ["Osnabrück", 8.05, 52.28], ["Heidelberg", 8.69, 49.4], ["Darmstadt", 8.65, 49.87], ["Regensburg", 12.1, 49.02],
    ["Paderborn", 8.75, 51.72], ["Ingolstadt", 11.42, 48.76], ["Würzburg", 9.93, 49.79], ["Wolfsburg", 10.78, 52.42], ["Ulm", 9.99, 48.4],
    ["Heilbronn", 9.22, 49.14], ["Göttingen", 9.93, 51.54], ["Koblenz", 7.6, 50.36], ["Trier", 6.64, 49.76], ["Jena", 11.59, 50.93],
    ["Cottbus", 14.33, 51.76], ["Siegen", 8.02, 50.87], ["Gießen", 8.67, 50.58], ["Fulda", 9.68, 50.55], ["Schwerin", 11.41, 53.63],
  ],
  AT: [["Wien|Vienna", 16.37, 48.21], ["Graz", 15.44, 47.07], ["Linz", 14.29, 48.31], ["Salzburg", 13.04, 47.8], ["Innsbruck", 11.39, 47.27], ["Klagenfurt", 14.31, 46.62]],
  CH: [["Zürich|Zurich", 8.54, 47.38], ["Genf|Genève|Geneva", 6.14, 46.2], ["Basel", 7.59, 47.56], ["Bern", 7.45, 46.95], ["Lausanne", 6.63, 46.52], ["Luzern", 8.31, 47.05], ["St. Gallen", 9.38, 47.42]],
  NL: [["Amsterdam", 4.9, 52.37], ["Rotterdam", 4.48, 51.92], ["Den Haag", 4.3, 52.08], ["Utrecht", 5.12, 52.09], ["Eindhoven", 5.48, 51.44], ["Groningen", 6.57, 53.22], ["Maastricht", 5.69, 50.85]],
  BE: [["Brüssel|Brussel|Bruxelles|Brussels", 4.35, 50.85], ["Antwerpen", 4.4, 51.22], ["Gent", 3.72, 51.05], ["Lüttich|Liège", 5.57, 50.63]],
  LU: [["Luxemburg|Luxembourg", 6.13, 49.61]],
  FR: [["Paris", 2.35, 48.86], ["Lyon", 4.84, 45.76], ["Marseille", 5.37, 43.3], ["Straßburg|Strasbourg", 7.75, 48.57], ["Lille", 3.06, 50.63], ["Toulouse", 1.44, 43.6], ["Bordeaux", -0.58, 44.84], ["Nizza|Nice", 7.27, 43.7], ["Nantes", -1.55, 47.22]],
  IT: [["Rom|Roma", 12.5, 41.9], ["Mailand|Milano", 9.19, 45.46], ["Turin|Torino", 7.69, 45.07], ["Neapel|Napoli", 14.27, 40.85], ["Bologna", 11.34, 44.49], ["Florenz|Firenze", 11.26, 43.77], ["Bozen|Bolzano", 11.35, 46.5], ["Verona", 10.99, 45.44]],
  ES: [["Madrid", -3.7, 40.42], ["Barcelona", 2.17, 41.39], ["Valencia", -0.38, 39.47], ["Sevilla", -5.98, 37.39], ["Bilbao", -2.93, 43.26]],
  PT: [["Lissabon|Lisboa", -9.14, 38.72], ["Porto", -8.61, 41.15]],
  GB: [["London", -0.13, 51.51], ["Manchester", -2.24, 53.48], ["Birmingham", -1.9, 52.48], ["Edinburgh", -3.19, 55.95], ["Glasgow", -4.25, 55.86]],
  IE: [["Dublin", -6.26, 53.35]],
  DK: [["Kopenhagen|København", 12.57, 55.68], ["Aarhus", 10.2, 56.16], ["Odense", 10.39, 55.4]],
  SE: [["Stockholm", 18.07, 59.33], ["Göteborg", 11.97, 57.71], ["Malmö", 13, 55.6]],
  NO: [["Oslo", 10.75, 59.91], ["Bergen", 5.32, 60.39]],
  FI: [["Helsinki", 24.94, 60.17]],
  PL: [["Warschau|Warszawa", 21.01, 52.23], ["Krakau|Kraków", 19.94, 50.06], ["Breslau|Wrocław", 17.04, 51.11], ["Posen|Poznań", 16.93, 52.41], ["Danzig|Gdańsk", 18.65, 54.35], ["Stettin|Szczecin", 14.55, 53.43]],
  CZ: [["Prag|Praha", 14.42, 50.09], ["Brünn|Brno", 16.61, 49.2], ["Pilsen|Plzeň", 13.38, 49.75]],
  SK: [["Bratislava", 17.11, 48.15]],
  HU: [["Budapest", 19.04, 47.5]],
  SI: [["Ljubljana", 14.51, 46.06]],
  HR: [["Zagreb", 15.98, 45.81], ["Split", 16.44, 43.51]],
  RO: [["Bukarest|București", 26.1, 44.43]],
  BG: [["Sofia", 23.32, 42.7]],
  GR: [["Athen|Athens", 23.73, 37.98], ["Thessaloniki", 22.94, 40.64]],
  LT: [["Vilnius", 25.28, 54.69]],
  LV: [["Riga", 24.11, 56.95]],
  EE: [["Tallinn", 24.75, 59.44]],
};

/** Middle of each German postcode region (first two digits of the postcode): longitude, latitude. */
const POSTCODE_REGIONS: Record<string, MapPoint> = {
  "01": [13.74, 51.05], "02": [14.6, 51.2], "03": [14.33, 51.76], "04": [12.4, 51.3], "06": [11.97, 51.48], "07": [11.8, 50.9], "08": [12.5, 50.7], "09": [12.92, 50.83],
  "10": [13.4, 52.52], "12": [13.45, 52.45], "13": [13.35, 52.57], "14": [13, 52.4], "15": [14.2, 52.3], "16": [13.3, 52.95], "17": [13.4, 53.7], "18": [12.2, 54.1], "19": [11.4, 53.6],
  "20": [10, 53.55], "21": [10.1, 53.35], "22": [10.05, 53.6], "23": [10.7, 53.9], "24": [10, 54.3], "25": [9.1, 54.1], "26": [7.8, 53.3], "27": [8.8, 53.3], "28": [8.8, 53.08], "29": [10.4, 52.8],
  "30": [9.73, 52.37], "31": [9.8, 52.2], "32": [8.7, 52.1], "33": [8.6, 51.9], "34": [9.45, 51.3], "35": [8.7, 50.6], "36": [9.7, 50.6], "37": [9.9, 51.5], "38": [10.6, 52.2], "39": [11.6, 52.2],
  "40": [6.8, 51.23], "41": [6.5, 51.2], "42": [7.15, 51.2], "44": [7.4, 51.52], "45": [7.05, 51.5], "46": [6.7, 51.7], "47": [6.6, 51.45], "48": [7.5, 52], "49": [8, 52.4],
  "50": [6.95, 50.93], "51": [7.1, 51], "52": [6.2, 50.8], "53": [7.1, 50.7], "54": [6.7, 49.9], "55": [8, 49.9], "56": [7.5, 50.3], "57": [8, 50.9], "58": [7.6, 51.3], "59": [8, 51.6],
  "60": [8.68, 50.11], "61": [8.7, 50.25], "63": [9, 50.1], "64": [8.7, 49.8], "65": [8.3, 50.1], "66": [7, 49.3], "67": [8.2, 49.4], "68": [8.47, 49.49], "69": [8.75, 49.4],
  "70": [9.18, 48.78], "71": [9.2, 48.85], "72": [9, 48.5], "73": [9.8, 48.75], "74": [9.4, 49.15], "75": [8.7, 48.9], "76": [8.4, 49], "77": [8, 48.5], "78": [8.6, 48], "79": [7.8, 47.9],
  "80": [11.58, 48.14], "81": [11.62, 48.12], "82": [11.2, 47.9], "83": [12.3, 47.85], "84": [12.4, 48.4], "85": [11.6, 48.5], "86": [10.8, 48.3], "87": [10.3, 47.8], "88": [9.7, 47.9], "89": [10, 48.5],
  "90": [11.08, 49.45], "91": [11, 49.4], "92": [12, 49.4], "93": [12.2, 49], "94": [13.1, 48.8], "95": [11.8, 50.1], "96": [11, 50.1], "97": [10, 49.9], "98": [10.7, 50.6], "99": [11, 51],
};

/** Letters put before a postcode, e.g. "A-1010 Wien"; two-letter ones ("CH-8001") are the country code itself. */
const POSTCODE_LETTERS: Record<string, string> = { A: "AT", B: "BE", D: "DE", F: "FR", I: "IT", L: "LU" };

/** Country names that need an article after "in". */
const COUNTRY_AFTER_IN: Record<string, string> = { CH: "der Schweiz", GB: "Großbritannien", NL: "den Niederlanden", SK: "der Slowakei" };

const germanNames = new Intl.DisplayNames("de", { type: "region" });
const englishNames = new Intl.DisplayNames("en", { type: "region" });

/** "AT" → "Österreich". */
export function countryName(code: string): string {
  return germanNames.of(code) ?? code;
}

/** "AT" → "in Österreich", "NL" → "in den Niederlanden". */
export function inCountry(code: string): string {
  return `in ${COUNTRY_AFTER_IN[code] ?? countryName(code)}`;
}

/** All cities as points, for the sign-in page: a general night map without anyone's locations. */
export const CITY_POINTS: MapPoint[] = Object.values(CITIES).flat().map(([, lon, lat]) => [lon, lat]);

/** Position of the last whole-word mention of `name` in `text`, or -1 ("Wiener Platz" does not mention "Wien"). */
function lastMention(text: string, name: string): number {
  const word = name.replace(/\./g, "\\.");
  return [...text.matchAll(new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`, "gu"))].at(-1)?.index ?? -1;
}

/** The country written in the address: "…, Österreich", "…, Austria", "A-1010 Wien" or "…, CH". */
function countryWrittenIn(address: string): string | null {
  const code = address.match(/\b([A-Z]{1,2})-\d{4,5}\b/)?.[1] ?? address.match(/,\s*([A-Z]{2})\s*$/)?.[1];
  const fromCode = code && (POSTCODE_LETTERS[code] ?? code);
  if (fromCode && CITIES[fromCode]) return fromCode;
  return Object.keys(CITIES).find((key) => [countryName(key), englishNames.of(key)!].some((name) => lastMention(address, name) >= 0)) ?? null;
}

/** The known city mentioned last in the text, since the city follows the street. */
function cityWrittenIn(text: string, country: string | null): Place | null {
  let last = -1;
  let place: Place | null = null;
  for (const [code, cities] of Object.entries(CITIES)) {
    if (country && code !== country) continue;
    for (const [names, lon, lat] of cities) {
      const index = Math.max(...names.split("|").map((name) => lastMention(text, name)));
      if (index > last) [last, place] = [index, { country: code, city: names.split("|")[0], at: [lon, lat] }];
    }
  }
  return place;
}

/** "Isarstraße 87, 80469 München" → Germany, München and its position; null if nothing is recognised. */
export function locateAddress(address: string): Place | null {
  const country = countryWrittenIn(address);
  const [, postcode, afterPostcode] = address.match(/\b(\d{5})\b\s*([^,\d()·]*)/) ?? [];
  const city = cityWrittenIn(afterPostcode || address, country);
  if (city) return city;
  const region = postcode && POSTCODE_REGIONS[postcode.slice(0, 2)];
  if (region && (!country || country === "DE")) return { country: "DE", city: afterPostcode.trim() || `PLZ ${postcode}`, at: region };
  return country ? { country, city: "", at: null } : null;
}

/** Place of every location, by its name; a location without a usable address takes the supply address of its contracts. */
export function placesOfSites(locations: LocationDTO[], contracts: ContractDTO[]): Map<string, Place> {
  const places = new Map<string, Place>();
  for (const { site, address } of [
    ...locations.map((location) => ({ site: location.name, address: location.address })),
    ...contracts,
  ]) {
    const place = places.get(site)?.at ? null : locateAddress(address);
    if (place) places.set(site, place);
  }
  return places;
}
