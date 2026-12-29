/** Start page of one customer: map of the locations, key figures, next deadlines, consumption and location table. */
import { useState } from "react";
import type { ConsumptionPointDTO, ContractDTO, DashboardDTO, LocationDTO } from "@/shared/domain";
import type { Place } from "@/shared/places";
import { DeadlineList } from "../components/DeadlineList";
import { LocationTable } from "../components/LocationTable";
import { PortfolioMap } from "../components/PortfolioMap";
import { Stat } from "../components/Stat";
import type { View } from "../navigation";
import { groupSites } from "../siteGroups";

/** How many deadlines are listed; the contract list shows the rest. */
const VISIBLE_DEADLINES = 5;

/** Time-of-day greeting with the signed-in person's name. */
export function greetingFor(name: string): string {
  const hour = new Date().getHours();
  const greeting = hour < 11 ? "Guten Morgen" : hour < 18 ? "Guten Tag" : "Guten Abend";
  return `${greeting}, ${name}.`;
}

const kwhFormat = new Intl.NumberFormat("de-DE");

/** One sentence about the locations whose next deadline is 30 days away or closer. */
function urgentLabel(rows: LocationDTO[]): string {
  const urgent = rows.filter((location) => location.risk).length;
  if (urgent === 0) return "In den nächsten 30 Tagen steht keine Frist an.";
  return `${urgent === 1 ? "1 Standort hat" : `${urgent} Standorte haben`} in den nächsten 30 Tagen eine Frist.`;
}

/** Consumption per month as bars; the highest month fills the height, the latest one is highlighted. */
function ConsumptionBars({ months }: { months: ConsumptionPointDTO[] }) {
  const highest = Math.max(...months.map((month) => month.kwh), 1);
  return (
    <div className="chart">
      {months.map((month, index) => (
        <div key={`${month.label}-${index}`} title={`${month.label}: ${kwhFormat.format(month.kwh)} kWh`}>
          <i style={{ height: `${(month.kwh / highest) * 100}%` }} />
          <span>{month.label}</span>
        </div>
      ))}
    </div>
  );
}

/** Dashboard with map, key figures, deadlines, chart and locations – all calculated from the contracts. */
export function DashboardView({
  onOpen,
  go,
  rows,
  contracts,
  places,
  title,
  figures,
  tasks,
}: {
  /** What waits for the person, each with the page where it is done. */
  tasks: { text: string; action: string; view: View }[];
  /** Greeting for customers, the customer's name for LORE staff. */
  title: string;
  /** Calculated by the server (server/portfolio/PortfolioFigures.ts). */
  figures: DashboardDTO;
  onOpen: (contract: ContractDTO) => void;
  go: (view: View) => void;
  rows: LocationDTO[];
  contracts: ContractDTO[];
  /** City and country of each location (shared/places.ts). */
  places: Map<string, Place>;
}) {
  const [range, setRange] = useState<"six" | "year">("six");
  const [chosenLabel, setChosenLabel] = useState<string | null>(null);
  const series = range === "six" ? figures.lastSixMonths : figures.thisYear;
  const total = series.reduce((sum, month) => sum + month.kwh, 0);
  const electricity = contracts.filter((c) => c.type !== "Gas").length;

  // The country or city chosen beside the map narrows down the deadlines and the location table.
  const groups = groupSites(rows, places);
  const chosen = groups.find((group) => group.label === chosenLabel) ?? null;
  const sites = chosen?.sites ?? rows;
  const deadlines = figures.deadlines
    .filter((deadline) => !chosen || sites.some((site) => site.name === deadline.site))
    .slice(0, VISIBLE_DEADLINES);

  /** Opens the contract behind a light, or the location list if the city has several locations. */
  const openSites = (here: LocationDTO[]) => {
    const contract = contracts.find((candidate) => candidate.site === here[0].name);
    if (here.length === 1 && contract) onOpen(contract);
    else go("Standorte");
  };

  return (
    <>
      <PortfolioMap
        sites={rows}
        contracts={contracts}
        places={places}
        groups={groups}
        chosen={chosen}
        intro={`${title} ${urgentLabel(rows)}`}
        onChoose={setChosenLabel}
        onOpenSites={openSites}
      />
      <div className="sheet">
        {tasks.map((task) => (
          <button key={task.view} className="task-card" onClick={() => go(task.view)}>
            <span>{task.text}</span>
            <strong>{task.action}</strong>
          </button>
        ))}
        <div className="stats">
          <Stat
            onClick={() => go("Verträge")}
            label="Monatliche Fixkosten"
            value={figures.monthlyCost}
            sub={figures.contractsWithoutCost > 0 ? `${figures.contractsWithoutCost} Abschläge noch offen` : "Summe der Abschläge"}
          />
          <Stat onClick={() => go("Standorte")} label="Standorte" value={String(rows.length)} sub="Objekte im Portfolio" />
          <Stat
            onClick={() => go("Zählpunkte")}
            label="Zählpunkte"
            value={String(contracts.length)}
            sub={`${electricity} Strom, ${contracts.length - electricity} Gas`}
          />
          <Stat
            onClick={() => go("Verträge")}
            label="Aktive Verträge"
            value={String(figures.runningContracts)}
            sub={`${contracts.filter((c) => c.status === "Klärfall").length} in Klärung`}
          />
        </div>
        <div className="dashboard-columns">
          <section>
            <div className="section-head">
              <h2>Nächste Fristen</h2>
              <button className="link-contract" onClick={() => go("Verträge")}>Alle Verträge</button>
            </div>
            <DeadlineList deadlines={deadlines} contracts={contracts} places={places} onOpen={onOpen} />
          </section>
          <section>
            <div className="section-head">
              <h2>Verbrauch</h2>
              <select aria-label="Zeitraum" value={range} onChange={(event) => setRange(event.target.value as "six" | "year")}>
                <option value="six">Letzte 6 Monate</option>
                <option value="year">Dieses Jahr</option>
              </select>
            </div>
            <div className="panel consumption">
              <div className="chart-meta">
                <b>{kwhFormat.format(total)} kWh</b>
                <span title="Jahresverbrauch der Verträge, nach typischem Lastprofil auf die Monate verteilt">Hochrechnung aus den Verträgen</span>
              </div>
              <ConsumptionBars months={series} />
            </div>
          </section>
        </div>
        <section>
          <div className="section-head">
            <h2>{chosen ? `Standorte: ${chosen.label}` : "Standorte im Überblick"}</h2>
            <button className="link-contract" onClick={() => go("Standorte")}>Alle Standorte</button>
          </div>
          <div className="panel locations-panel">
            <LocationTable rows={sites} contracts={contracts} onOpen={onOpen} />
          </div>
        </section>
      </div>
    </>
  );
}
