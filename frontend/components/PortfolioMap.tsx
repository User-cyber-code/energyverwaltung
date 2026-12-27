/** Head of the dashboard: how many locations in which countries, the choice of a country and the map with one light per city. */
import type { LocationDTO } from "@/shared/domain";
import { inCountry, type Place } from "@/shared/places";
import { countriesOf, monthlyCost, type SiteGroup } from "../siteGroups";
import { EuropeMap, type MapLight } from "./map/EuropeMap";
import type { Margins, Size } from "./map/projection";

const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

/** Shown while no location has a position: the middle of Germany. */
const DEFAULT_FOCUS = [[6, 47.5], [15, 54.5]] as const;
/** Closest zoom for the whole portfolio and for one chosen country or city. */
const OVERVIEW_SCALE = 2.4;
const CHOSEN_SCALE = 3.2;

/** The text stands beside the map, or above it where the map is narrow (same width as in globals.css). */
function roomForText({ width }: Size): Margins {
  if (width <= 876) return { left: 44, right: 92, top: 150, bottom: 96 };
  return { left: Math.max(32, (width - 1256) / 2) + 390, right: 110, top: 44, bottom: 44 };
}

/** "1 Standort" or "8 Standorte". */
const siteCount = (count: number) => `${count} ${count === 1 ? "Standort" : "Standorte"}`;

/** Second line of the headline: "in 3 Ländern", "in Deutschland" or nothing while no address is recognised. */
function whereLabel(countries: string[]): string {
  if (countries.length === 0) return "";
  return countries.length === 1 ? inCountry(countries[0]) : `in ${countries.length} Ländern`;
}

export function PortfolioMap({ sites, places, groups, chosen, intro, onChoose, onOpenSites }: {
  sites: LocationDTO[];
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
  const cities = new Map<string, { place: Place; sites: LocationDTO[] }>();
  for (const site of sites) {
    const place = places.get(site.name);
    if (!place?.at) continue;
    const key = `${place.country} ${place.city}`;
    cities.set(key, { place, sites: [...(cities.get(key)?.sites ?? []), site] });
  }
  const lights: MapLight[] = [...cities.values()].map(({ place, sites: here }) => ({
    city: place.city,
    at: place.at!,
    radius: Math.min(5 + Math.sqrt(monthlyCost(here)) / 11, 16),
    urgent: here.some((site) => site.risk),
    away: !here.some((site) => inView.includes(site)),
    description: `${place.city}: ${here.map((site) => site.name).join(", ")}, ${euro.format(monthlyCost(here))} im Monat`,
    onClick: () => onOpenSites(here),
  })).sort((a, b) => b.radius - a.radius);

  const focus = lights.filter((light) => !light.away).map((light) => light.at);
  const litCountries = countriesOf(inView, places);
  const lit = Object.fromEntries(countries.map((code) => [code, code === litCountries[0] ? "main" : "more"] as const));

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
      <EuropeMap focus={focus.length ? focus : [...DEFAULT_FOCUS]} margins={roomForText} maxScale={chosen ? CHOSEN_SCALE : OVERVIEW_SCALE} lit={lit} lights={lights} />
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
