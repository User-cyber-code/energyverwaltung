/** Start page of one customer: street of locations, deadlines, consumption, key figures and location table. */
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import type { ConsumptionPointDTO, ContractDTO, DashboardDTO, LocationDTO } from "@/shared/domain";
import { Deadline } from "../components/Deadline";
import { LocationStreet } from "../components/LocationStreet";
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

  /** Opens the contract behind a deadline. */
  const openDeadline = (contractId: number) => {
    const contract = contracts.find((c) => c.id === contractId);
    if (contract) onOpen(contract);
  };

  return (
    <>
      <section className="street-hero">
        <PageHead
          title={title}
          text={`${todayLabel()}. ${urgentLabel(rows)}`}
          action={
            <button className="primary" onClick={() => go("Verträge")}>
              Optimierung ansehen
            </button>
          }
        />
        {rows.length > 0 && <LocationStreet locations={rows} onOpen={() => go("Standorte")} />}
      </section>
      <div className="dashboard-grid">
        <section className="panel deadlines">
          <div className="panel-head">
            <h2>Was jetzt ansteht</h2>
            <button onClick={() => go("Verträge")}>Alle anzeigen</button>
          </div>
          {figures.deadlines.map((deadline) => (
            <Deadline
              key={deadline.contractId}
              onClick={() => openDeadline(deadline.contractId)}
              color={deadline.tone}
              days={String(deadline.days)}
              title={`${deadline.title} am ${deadline.date}`}
              site={`${deadline.site}, ${deadline.type}`}
            />
          ))}
          {figures.deadlines.length === 0 && <p className="empty-note">Keine anstehenden Fristen.</p>}
        </section>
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
        <section className="panel portfolio">
          <h2>Ihr Portfolio</h2>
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
        </section>
      </div>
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
