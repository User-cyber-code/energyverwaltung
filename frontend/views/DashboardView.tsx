/** Start page of one customer: key figures, open decisions with the contract beside them, consumption and location table. */
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import type { ConsumptionPointDTO, ContractDTO, DashboardDTO, LocationDTO } from "@/shared/domain";
import { DecisionDesk } from "../components/DecisionDesk";
import { LocationTable } from "../components/LocationTable";
import { PageHead } from "../components/PageHead";
import { Stat } from "../components/Stat";
import type { View } from "../navigation";

/** Today's date as shown below the greeting, e.g. "Donnerstag, 18. Dezember 2026". */
function todayLabel(): string {
  return new Date().toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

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

/** Dashboard with key figures, chart, deadlines and locations – all calculated from the contracts. */
export function DashboardView({
  onOpen,
  go,
  rows,
  contracts,
  title,
  figures,
}: {
  /** Greeting for customers, the customer's name for LORE staff. */
  title: string;
  /** Calculated by the server (server/portfolio/PortfolioFigures.ts). */
  figures: DashboardDTO;
  onOpen: (contract: ContractDTO) => void;
  go: (view: View) => void;
  rows: LocationDTO[];
  contracts: ContractDTO[];
}) {
  const [range, setRange] = useState<"six" | "year">("six");
  const series = range === "six" ? figures.lastSixMonths : figures.thisYear;
  const total = series.reduce((sum, month) => sum + month.kwh, 0);
  const electricity = contracts.filter((c) => c.type !== "Gas").length;

  return (
    <>
      <PageHead
        title={title}
        text={`${todayLabel()}. ${urgentLabel(rows)}`}
        action={
          <button className="primary" onClick={() => go("Verträge")}>
            Optimierung ansehen
          </button>
        }
      />
      <div className="panel desk-panel">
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
        <DecisionDesk deadlines={figures.deadlines} contracts={contracts} onOpen={onOpen} onShowAll={() => go("Verträge")} />
      </div>
      <section className="panel consumption">
        <div className="panel-head">
          <h2>Verbrauch</h2>
          <select aria-label="Zeitraum" value={range} onChange={(event) => setRange(event.target.value as "six" | "year")}>
            <option value="six">Letzte 6 Monate</option>
            <option value="year">Dieses Jahr</option>
          </select>
        </div>
        <div className="chart-meta">
          <b>{kwhFormat.format(total)} kWh</b>
          <span title="Jahresverbrauch der Verträge, nach typischem Lastprofil auf die Monate verteilt">Hochrechnung aus den Verträgen</span>
        </div>
        <ConsumptionBars months={series} />
      </section>
      <section className="panel locations-panel">
        <div className="panel-head">
          <div>
            <h2>Standorte im Überblick</h2>
          </div>
          <button onClick={() => go("Standorte")}>
            Alle Standorte <ChevronRight size={16} />
          </button>
        </div>
        <LocationTable rows={rows} contracts={contracts} onOpen={onOpen} />
      </section>
    </>
  );
}
