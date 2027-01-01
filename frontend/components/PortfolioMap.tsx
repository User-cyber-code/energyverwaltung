/** Head of the dashboard: how many locations in which countries, the choice of a country and the map with one light per city. */
import type { ContractDTO, LocationDTO } from "@/shared/domain";
import { inCountry, locateAddress, type Place } from "@/shared/places";
import { countriesOf, monthlyCost, type SiteGroup } from "../siteGroups";
import { EuropeMap, type MapLight } from "./map/EuropeMap";
import { cornersOf } from "./map/outlines";
import type { Margins, Size } from "./map/projection";

const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

/** Shown while no location has a position. */
const DEFAULT_COUNTRY = "DE";
/** Closest zoom, for whole countries and for one chosen city. */
const COUNTRY_SCALE = 5;
const CITY_SCALE = 9;

/** The text stands beside the map, or above it where the map is narrow (same width as in globals.css). */
function roomForText({ width }: Size): Margins {
  if (width <= 876) return { left: 20, right: 20, top: 146, bottom: 84 };
  return { left: Math.max(32, (width - 1256) / 2) + 390, right: 40, top: 28, bottom: 24 };
}

/** "1 Standort" or "8 Standorte". */
const siteCount = (count: number) => `${count} ${count === 1 ? "Standort" : "Standorte"}`;

/** Second line of the headline: "in 3 Ländern", "in Deutschland" or nothing while no address is recognised. */
function whereLabel(countries: string[]): string {
  if (countries.length === 0) return "";
  return countries.length === 1 ? inCountry(countries[0]) : `in ${countries.length} Ländern`;
}

/** What lies in one city. */
type CityOnMap = { place: Place; sites: LocationDTO[] };

/** The cities with a light: where the locations are, and where their contracts deliver to (a chain has contracts in several cities). */
function citiesOnMap(sites: LocationDTO[], contracts: ContractDTO[], places: Map<string, Place>): CityOnMap[] {
  const cities = new Map<string, CityOnMap>();
  /** Adds a site to its city; a site is never counted twice in one city. */
  const add = (site: LocationDTO, place: Place | null | undefined) => {
    if (!place?.at) return;
    const key = `${place.country} ${place.city}`;
    const city = cities.get(key) ?? { place, sites: [] };
    if (!city.sites.includes(site)) city.sites.push(site);
    cities.set(key, city);
  };
  for (const site of sites) {
    add(site, places.get(site.name));
    for (const contract of contracts) if (contract.site === site.name) add(site, locateAddress(contract.address));
  }
  return [...cities.values()];
}

/** Map of all sites with the choice of a country or city. */
export function PortfolioMap({ sites, contracts, places, groups, chosen, intro, onChoose, onOpenSites }: {
  sites: LocationDTO[];
  contracts: ContractDTO[];
  places: Map<string, Place>;
  /** Countries, or cities within one country (siteGroups.ts). */
  groups: SiteGroup[];
  /** null = everything. */
  chosen: SiteGroup | null;
  /** Greeting and what is due next. */
  intro: string;
  onChoose: (label: string | null) => void;
  /** A click on a light: the locations in that city. */
  onOpenSites: (sites: LocationDTO[]) => void;
}) {
  const inView = chosen?.sites ?? sites;
  const countries = countriesOf(sites, places);

  /** One light per city, its area follows the monthly cost. */
  const lights: MapLight[] = citiesOnMap(sites, contracts, places).map(({ place, sites: here }) => ({
    city: place.city,
    country: place.country,
    at: place.at!,
    radius: Math.min(6 + Math.sqrt(monthlyCost(here)) / 14, 13),
    urgent: here.some((site) => site.risk),
    away: !here.some((site) => inView.includes(site)),
    description: `${place.city}: ${here.map((site) => site.name).join(", ")}, ${euro.format(monthlyCost(here))} im Monat`,
    onClick: () => onOpenSites(here),
  })).sort((a, b) => b.radius - a.radius);

  const litCountries = countriesOf(inView, places);
  const lit = Object.fromEntries((countries.length ? countries : [DEFAULT_COUNTRY]).map((code) => [code, code === (litCountries[0] ?? DEFAULT_COUNTRY) ? "main" : "more"] as const));
  /** Whole countries are always shown completely; only a chosen city (choice within one country) is brought closer. */
  const chosenCity = chosen && countries.length === 1 ? lights.filter((light) => !light.away).map((light) => light.at) : [];
  const focus = chosenCity.length ? chosenCity : cornersOf(litCountries.length ? litCountries : Object.keys(lit));

  /** One entry of the choice; `label` null stands for everything. */
  const choice = (label: string | null, text: string, members: LocationDTO[]) => (
    <button key={text} aria-pressed={(chosen?.label ?? null) === label} onClick={() => onChoose(label)}>
      <strong>{text}</strong>
      <small>{siteCount(members.length)}</small>
      <b>{euro.format(monthlyCost(members))}</b>
    </button>
  );

  return (
    <section className="atlas">
      <EuropeMap focus={focus} margins={roomForText} maxScale={chosenCity.length ? CITY_SCALE : COUNTRY_SCALE} lit={lit} lights={lights} showTowns />
      <div className="atlas-text">
        <h1>
          {siteCount(sites.length)}
          <br />
          {whereLabel(countries)}
        </h1>
        <p>{intro}</p>
        {groups.length > 0 && (
          <div className="site-groups" role="group" aria-label="Auswahl auf der Karte">
            {choice(null, countries.length > 1 ? "Alle Länder" : "Alle Städte", sites)}
            {groups.map((group) => choice(group.label, group.label, group.sites))}
          </div>
        )}
      </div>
    </section>
  );
}
