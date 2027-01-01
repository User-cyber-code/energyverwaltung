/** Groups the locations for the choice beside the map: by country, or by city while everything lies in one country. */
import type { LocationDTO } from "@/shared/domain";
import { parseGermanNumber } from "@/shared/numbers";
import { countryName, type Place } from "@/shared/places";

export type SiteGroup = { label: string; sites: LocationDTO[] };

/** Group of the locations whose address was not recognised. */
export const UNKNOWN_PLACE = "Nicht auf der Karte";

/** Monthly instalments of several locations together, in euro. */
export function monthlyCost(sites: LocationDTO[]): number {
  return sites.reduce((sum, site) => sum + (parseGermanNumber(site.cost) ?? 0), 0);
}

/** Country of a location in words, or UNKNOWN_PLACE. */
export function countryOfSite(site: string, places: Map<string, Place>): string {
  const place = places.get(site);
  return place ? countryName(place.country) : UNKNOWN_PLACE;
}

/** Country codes of the locations, the one with the most locations first. */
export function countriesOf(sites: LocationDTO[], places: Map<string, Place>): string[] {
  const counts = new Map<string, number>();
  for (const site of sites) {
    const country = places.get(site.name)?.country;
    if (country) counts.set(country, (counts.get(country) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([country]) => country);
}

/** The groups to choose from, most expensive first and unrecognised addresses last; empty if there is only one. */
export function groupSites(sites: LocationDTO[], places: Map<string, Place>): SiteGroup[] {
  const byCity = countriesOf(sites, places).length === 1;
  const groups = new Map<string, LocationDTO[]>();
  for (const site of sites) {
    const label = (byCity && places.get(site.name)?.city) || countryOfSite(site.name, places);
    groups.set(label, [...(groups.get(label) ?? []), site]);
  }
  /** Sort value: monthly cost; unrecognised addresses come last. */
  const rank = (group: SiteGroup) => (group.label === UNKNOWN_PLACE ? -1 : monthlyCost(group.sites));
  return groups.size > 1 ? [...groups].map(([label, members]) => ({ label, sites: members })).sort((a, b) => rank(b) - rank(a)) : [];
}
