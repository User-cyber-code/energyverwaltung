/** Start page: key figures, consumption chart, deadlines and location overview of one customer. */
import { ChevronRight, FileText, MapPin, Sparkles, WalletCards, Zap } from "lucide-react";
import { useState } from "react";
import type { ContractDTO, DashboardDTO, LocationDTO } from "@/shared/domain";
import { Deadline } from "../components/Deadline";
import { LocationTable } from "../components/LocationTable";
import { PageHead } from "../components/PageHead";
import { Stat } from "../components/Stat";
import type { View } from "../navigation";

/** Today's date as shown above the greeting, e.g. "DONNERSTAG, 18. DEZEMBER 2026". */
function todayLabel(): string {
  return new Date()
    .toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
    .toUpperCase();
}

/** Time-of-day greeting with the signed-in person's name. */
export function greetingFor(name: string): string {
  const hour = new Date().getHours();
  const greeting = hour < 11 ? "Guten Morgen" : hour < 18 ? "Guten Tag" : "Guten Abend";
  return `${greeting}, ${name}.`;
}

/** Chart area in SVG units; the line keeps a margin at the top for the highest month. */
const CHART_WIDTH = 600;
const CHART_HEIGHT = 170;
const CHART_TOP_MARGIN = 24;

const kwhFormat = new Intl.NumberFormat("de-DE");

/**
 * Turns monthly values into a smooth SVG line (Catmull-Rom curve as cubic
 * Béziers). The highest month touches the top margin, zero the bottom.
 */
function chartLine(values: number[]): string {
  const max = Math.max(...values, 1);
  const points = values.map((value, index) => ({
    x: values.length > 1 ? (index / (values.length - 1)) * CHART_WIDTH : 0,
    y: CHART_HEIGHT - (value / max) * (CHART_HEIGHT - CHART_TOP_MARGIN),
  }));
  return points
    .map((point, index) => {
      if (index === 0) return `M${point.x} ${point.y}`;
      const before = points[index - 2] ?? points[index - 1];
      const previous = points[index - 1];
      const after = points[index + 1] ?? point;
      const c1 = { x: previous.x + (point.x - before.x) / 6, y: previous.y + (point.y - before.y) / 6 };
      const c2 = { x: point.x - (after.x - previous.x) / 6, y: point.y - (after.y - previous.y) / 6 };
      return `C${c1.x} ${c1.y},${c2.x} ${c2.y},${point.x} ${point.y}`;
    })
    .join(" ");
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
  const line = chartLine(series.map((month) => month.kwh));
  const electricity = contracts.filter((c) => c.type !== "Gas").length;

  /** Opens the contract behind a deadline. */
  const openDeadline = (contractId: number) => {
    const contract = contracts.find((c) => c.id === contractId);
    if (contract) onOpen(contract);
  };

  return (
    <>
      <PageHead
        eyebrow={todayLabel()}
        title={title}
        text="Ihr Energieportfolio auf einen Blick."
        action={
          <button className="primary" onClick={() => go("Verträge")}>
            <Sparkles size={17} /> Optimierung ansehen
          </button>
        }
      />
      <div className="stats">
        <Stat onClick={() => go("Standorte")} icon={MapPin} label="Standorte" value={String(rows.length)} sub="Objekte im Portfolio" tone="blue" />
        <Stat
          onClick={() => go("Zählpunkte")}
          icon={Zap}
          label="Zählpunkte"
          value={String(contracts.length)}
          sub={`${electricity} Strom · ${contracts.length - electricity} Gas`}
          tone="gold"
        />
        <Stat
          onClick={() => go("Verträge")}
          icon={FileText}
          label="Aktive Verträge"
          value={String(figures.runningContracts)}
          sub={`${contracts.filter((c) => c.status === "Klärfall").length} in Klärung`}
          tone="violet"
        />
        <Stat
          onClick={() => go("Verträge")}
          icon={WalletCards}
          label="Monatliche Fixkosten"
          value={figures.monthlyCost}
          sub={figures.contractsWithoutCost > 0 ? `${figures.contractsWithoutCost} Abschläge noch offen` : "Summe der Abschläge"}
          tone="green"
        />
      </div>
      <div className="dashboard-grid">
        <section className="panel consumption">
          <div className="panel-head">
            <div>
              <span>VERBRAUCH & KOSTEN</span>
              <h2>Portfolioentwicklung</h2>
            </div>
            <select value={range} onChange={(event) => setRange(event.target.value as "six" | "year")}>
              <option value="six">Letzte 6 Monate</option>
              <option value="year">Dieses Jahr</option>
            </select>
          </div>
          <div className="chart-meta">
            <b>{kwhFormat.format(total)} kWh</b>
            <span>Gesamtverbrauch</span>
            <strong title="Jahresverbrauch der Verträge, nach typischem Lastprofil auf die Monate verteilt">Hochrechnung</strong>
          </div>
          <div className="chart">
            <div className="gridlines" />
            <svg viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`} preserveAspectRatio="none">
              <defs>
                <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#2364eb" stopOpacity=".25" />
                  <stop offset="1" stopColor="#2364eb" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={`${line} L${CHART_WIDTH} ${CHART_HEIGHT} L0 ${CHART_HEIGHT}Z`} fill="url(#area)" />
              <path d={line} fill="none" stroke="#2364eb" strokeWidth="4" strokeLinecap="round" />
            </svg>
            <div className="months">
              {series.map((month, index) => (
                <span key={`${month.label}-${index}`}>{month.label}</span>
              ))}
            </div>
          </div>
        </section>
        <section className="panel deadlines">
          <div className="panel-head">
            <div>
              <span>NÄCHSTE SCHRITTE</span>
              <h2>Fristen & Handlungsbedarf</h2>
            </div>
            <button onClick={() => go("Verträge")}>Alle anzeigen</button>
          </div>
          {figures.deadlines.map((deadline) => (
            <Deadline
              key={deadline.contractId}
              onClick={() => openDeadline(deadline.contractId)}
              color={deadline.tone}
              days={String(deadline.days)}
              title={deadline.title}
              site={`${deadline.site} · ${deadline.type} · ${deadline.date}`}
            />
          ))}
          {figures.deadlines.length === 0 && <p className="empty-note">Keine anstehenden Fristen.</p>}
        </section>
      </div>
      <section className="panel locations-panel">
        <div className="panel-head">
          <div>
            <span>PORTFOLIO</span>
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
