/** Costs and "LORE Intelligence": comparison of similar sites, notes to check and the purchase assistant. */
import { useState } from "react";
import type { ContractDTO, DashboardDTO, HintDTO, IntelligenceDTO, LocationDTO, PurchaseBundleDTO } from "@/shared/domain";
import { PageHead } from "../components/PageHead";
import { Stat } from "../components/Stat";

const whole = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
type Unit = "euro" | "kwh";

/** Sites of one use as bars; the conspicuous one is amber. */
function SiteBars({ sites, unit }: { sites: IntelligenceDTO["benchmark"][number]["sites"]; unit: Unit }) {
  /** The compared figure of a site in the chosen unit; null = unknown. */
  const valueOf = (site: (typeof sites)[number]) => (unit === "euro" ? site.euroPerM2 : site.kwhPerM2);
  const highest = Math.max(...sites.map((site) => valueOf(site) ?? 0), 1);
  return (
    <div className="site-bars">
      {sites.map((site) => {
        const value = valueOf(site);
        return (
          <div key={site.locationId} className={site.isOutlier ? "outlier" : ""}>
            <span>{site.name}</span>
            <i><b style={{ width: `${((value ?? 0) / highest) * 100}%` }} /></i>
            <strong>{value === null ? "keine Angabe" : `${whole.format(value)} ${unit === "euro" ? "€/m²" : "kWh/m²"}`}</strong>
          </div>
        );
      })}
    </div>
  );
}

/** Page "Kosten": comparison of similar sites, hints and the purchase assistant. */
export function CostsView({ figures, locations, contracts, intelligence, canRequest, onOpenContract, onEditLocation, onRequestOffers }: {
  figures: DashboardDTO;
  locations: LocationDTO[];
  contracts: ContractDTO[];
  intelligence: IntelligenceDTO;
  /** May ask LORE for offers. */
  canRequest: boolean;
  onOpenContract: (contract: ContractDTO) => void;
  onEditLocation: (location: LocationDTO) => void;
  onRequestOffers: (bundle: PurchaseBundleDTO) => void;
}) {
  const { benchmark, incompleteLocationIds, hints, purchase } = intelligence;
  const [usage, setUsage] = useState(benchmark[0]?.usage ?? "");
  const [unit, setUnit] = useState<Unit>("euro");
  const group = benchmark.find((candidate) => candidate.usage === usage) ?? benchmark[0];
  const incomplete = locations.filter((location) => incompleteLocationIds.includes(location.id));

  /** Opens what the note is about. */
  const openHint = (hint: HintDTO) => {
    const contract = contracts.find((candidate) => candidate.id === hint.contractId);
    const location = locations.find((candidate) => candidate.id === hint.locationId);
    if (contract) onOpenContract(contract);
    else if (location) onEditLocation(location);
  };

  return (
    <>
      <PageHead title="Kosten" text="Was Ihr Portfolio kostet, wo ein Objekt auffällt und wann sich neue Angebote lohnen." />
      <div className="stats three">
        <Stat label="Im Monat" value={figures.monthlyCost} sub={figures.contractsWithoutCost > 0 ? `${figures.contractsWithoutCost} Abschläge noch offen` : "Summe der Abschläge"} />
        <Stat label="Prüfhinweise" value={String(hints.length)} sub="aus Ihren eigenen Daten" />
        <Stat label="Bald verhandelbar" value={String(purchase.reduce((sum, bundle) => sum + bundle.contractIds.length, 0))} sub="Verträge mit naher Frist" />
      </div>
      <div className="split-page">
        <div className="stack">
          <section className="panel card">
            <div className="card-head">
              <h2>Vergleich ähnlicher Standorte</h2>
              <div className="segments small" role="group" aria-label="Einheit">
                <button aria-pressed={unit === "euro"} onClick={() => setUnit("euro")}>€ je m²</button>
                <button aria-pressed={unit === "kwh"} onClick={() => setUnit("kwh")}>kWh je m²</button>
              </div>
            </div>
            {benchmark.length > 1 && (
              <div className="segments small" role="group" aria-label="Nutzung">
                {benchmark.map(({ usage: name }) => <button key={name} aria-pressed={name === group.usage} onClick={() => setUsage(name)}>{name}</button>)}
              </div>
            )}
            {group ? <SiteBars sites={group.sites} unit={unit} /> : <p>Zum Vergleichen braucht es mindestens zwei Objekte mit gleicher Nutzung und Fläche.</p>}
            <p className="fine-print">Pro Jahr. Verglichen werden nur Ihre eigenen Objekte. Wetter und Auslastung bitte bei der Prüfung berücksichtigen.</p>
          </section>
          <section className="panel card">
            <h2>Chancen und Auffälligkeiten</h2>
            <ul className="status-list hints">
              {hints.map((hint) => (
                <li key={hint.id}>
                  <span><strong>{hint.title}</strong><small>{hint.text}</small></span>
                  <b className={`badge ${hint.topic === "PV und Speicher" ? "good" : "warn"}`}>{hint.topic}</b>
                  <div><button className="link-contract" onClick={() => openHint(hint)}>Öffnen</button></div>
                </li>
              ))}
            </ul>
            {hints.length === 0 && <p>Zurzeit fällt nichts auf.</p>}
            <p className="fine-print">Hinweise zum Prüfen, keine zugesagte Ersparnis.</p>
          </section>
        </div>
        <aside className="stack">
          {incomplete.length > 0 && (
            <section className="panel card">
              <h2>Fläche oder Nutzung fehlt</h2>
              <ul className="plain-list">
                {incomplete.map((location) => <li key={location.id}><button onClick={() => onEditLocation(location)}><span><strong>{location.name}</strong></span><small>Ergänzen</small></button></li>)}
              </ul>
            </section>
          )}
          <section className="panel card">
            <h2>Einkaufsassistent</h2>
            {purchase.map((bundle) => (
              <div className="bundle" key={bundle.type}>
                <strong>{bundle.type}: {bundle.contractIds.length} {bundle.contractIds.length === 1 ? "Vertrag" : "Verträge"}</strong>
                <small>{whole.format(bundle.yearlyKwh)} kWh im Jahr{bundle.averagePrice && `, heute ${bundle.averagePrice}`}. Nächste Frist {bundle.nextDeadline}.</small>
                {canRequest && <button className="secondary-action" onClick={() => onRequestOffers(bundle)}>Angebote anfragen</button>}
              </div>
            ))}
            {purchase.length === 0 && <p>In den nächsten neun Monaten läuft keine Frist ab.</p>}
          </section>
        </aside>
      </div>
    </>
  );
}
