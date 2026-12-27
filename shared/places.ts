/**
 * Finds the city, the country and the position on the map from a plain address text.
 *
 * Works without any outside service, so no customer address leaves the portal:
 * known cities are listed in cities.ts, every other German address is placed by
 * the first two digits of its postcode (accurate to about 30 km). Addresses that
 * match nothing stay without a position; the portal then lists them without a light.
 */
import { CITIES } from "./cities";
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

export type Town = { country: string; name: string; at: MapPoint };

/** All known cities, the most important ones of every country first. */
export const TOWNS: Town[] = Object.entries(CITIES)
  .flatMap(([country, cities]) => cities.map(([names, lon, lat], rank) => ({ rank, country, name: names.split("|")[0], at: [lon, lat] as MapPoint })))
  .sort((a, b) => a.rank - b.rank)
  .map(({ country, name, at }) => ({ country, name, at }));

/** Position of the last whole-word mention of `name` in `text`, or -1 ("Wiener Platz" does not mention "Wien"). */
function lastMention(text: string, name: string): number {
  const word = name.replace(/[.()]/g, "\\$&");
  return [...text.matchAll(new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`, "gu"))].at(-1)?.index ?? -1;
}

/** The country written in the address: "…, Österreich", "…, Austria", "A-1010 Wien" or "…, CH". */
function countryWrittenIn(address: string): string | null {
  const code = address.match(/\b([A-Z]{1,2})-\d{4,5}\b/)?.[1] ?? address.match(/,\s*([A-Z]{2})\s*$/)?.[1];
  const fromCode = code && (POSTCODE_LETTERS[code] ?? code);
  if (fromCode && CITIES[fromCode]) return fromCode;
  return Object.keys(CITIES).find((key) => [countryName(key), englishNames.of(key)!].some((name) => lastMention(address, name) >= 0)) ?? null;
}

/** Farthest a town lies from the middle of its postcode region, in degrees. */
const REGION_REACH = 1.3;

/** Whether a German town can have this postcode region; tells towns of the same name apart ("15230 Frankfurt" lies on the Oder). */
function liesInRegion([lon, lat]: MapPoint, region: MapPoint): boolean {
  return Math.hypot((lon - region[0]) * 0.63, lat - region[1]) < REGION_REACH; // one degree of longitude is 0.63 of a degree of latitude here
}

/** The known city mentioned last in the text, since the city follows the street. `region`: middle of the postcode region, if there is one. */
function cityWrittenIn(text: string, country: string | null, region?: MapPoint): Place | null {
  let last = -1;
  let place: Place | null = null;
  for (const [code, cities] of Object.entries(CITIES)) {
    if (country && code !== country) continue;
    for (const [names, lon, lat] of cities) {
      if (code === "DE" && region && !liesInRegion([lon, lat], region)) continue;
      const index = Math.max(...names.split("|").map((name) => lastMention(text, name)));
      if (index > last) [last, place] = [index, { country: code, city: names.split("|")[0], at: [lon, lat] }];
    }
  }
  return place;
}

/** Moves a town within its postcode region by an amount taken from its name, so that two unknown towns do not lie on the same spot. */
function spreadInRegion([lon, lat]: MapPoint, town: string): MapPoint {
  const angle = [...town].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) % 360, 7) * (Math.PI / 180);
  return [lon + Math.cos(angle) * 0.2, lat + Math.sin(angle) * 0.12];
}

/** "Isarstraße 87, 80469 München" → Germany, München and its position; null if nothing is recognised. */
export function locateAddress(address: string): Place | null {
  const country = countryWrittenIn(address);
  const [, postcode, afterPostcode] = address.match(/\b(\d{5})\b\s*([^,\d()·]*)/) ?? [];
  const region = postcode ? POSTCODE_REGIONS[postcode.slice(0, 2)] : undefined;
  const city = cityWrittenIn(afterPostcode || address, country, region);
  if (city) return city;
  if (region && (!country || country === "DE")) {
    const town = afterPostcode.trim() || `PLZ ${postcode}`;
    return { country: "DE", city: town, at: spreadInRegion(region, town) };
  }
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
