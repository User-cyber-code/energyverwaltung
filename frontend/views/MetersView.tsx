/** Meter cards (Zählpunkte), one per contract, with the latest reading and photo upload. */
import { Camera, ChevronRight, FileText, MapPin, Pencil, PlusCircle, Zap } from "lucide-react";
import { READING_KIND_LABELS, type ContractDTO, type MeterQuotaDTO, type MeterReadingDTO } from "@/shared/domain";
import { quotaText } from "../components/MeterQuota";
import { PageHead } from "../components/PageHead";

/** Newest reading of one meter, or undefined. */
export function latestReading(readings: MeterReadingDTO[], contractId: number): MeterReadingDTO | undefined {
  return readings.filter((r) => r.contractId === contractId).at(-1); // the snapshot lists readings oldest first
}

/** One card per meter (Zählpunkt). */
export function MetersView({
  rows,
  readings,
  onOpen,
  onEdit,
  canUpload,
  onPhoto,
  onBill,
  quota,
  onRequestMeters,
}: {
  rows: ContractDTO[];
  readings: MeterReadingDTO[];
  onOpen: (contract: ContractDTO) => void;
  onEdit: (contract: ContractDTO) => void;
  canUpload: boolean;
  /** Opens the photo upload; with a contract the meter is preselected. */
  onPhoto: (contract?: ContractDTO) => void;
  onBill: () => void;
  /** Meters used / allowed by the package. */
  quota: MeterQuotaDTO;
  /** Customer only: ask LORE for more meters. */
  onRequestMeters?: () => void;
}) {
  const share = quota.max ? Math.min(100, Math.round((quota.used / quota.max) * 100)) : 0;
  return (
    <>
      <PageHead
        eyebrow="ZÄHLPUNKTVERWALTUNG"
        title="Zählpunkte"
        text="Jede Lieferstelle eindeutig einem Vertrag und Standort zugeordnet."
        action={
          canUpload && (
            <div className="head-actions">
              <button className="secondary-action" onClick={onBill}><FileText size={17} /> Abrechnung hochladen</button>
              <button className="primary" onClick={() => onPhoto()}><Camera size={17} /> Zählerfoto hochladen</button>
            </div>
          )
        }
      />
      <div className={`quota-bar ${share >= 90 ? "tight" : ""}`}>
        <span>
          <small>IHR PAKET</small>
          <strong>{quotaText(quota)}</strong>
        </span>
        <div className="quota-meter"><i style={{ width: `${share}%` }} /></div>
        {onRequestMeters && (
          <button className="secondary-action" onClick={onRequestMeters}><PlusCircle size={15} /> Mehr Zählpunkte anfragen</button>
        )}
      </div>
      <div className="meter-grid">
        {rows.map((m) => {
          const last = latestReading(readings, m.id);
          return (
            <article className="meter-card clickable-card" key={m.id} onClick={() => onOpen(m)}>
              <div className={`meter-type ${m.type === "Gas" ? "gas" : ""}`}>
                <Zap size={19} />
              </div>
              <span>{m.type.toUpperCase()}</span>
              <h3>{m.meter}</h3>
              <p>
                <MapPin size={15} />
                {m.site}
              </p>
              <small className="malo">MaLo-ID: {m.malo}</small>
              <div className={`meter-last-reading ${last?.isEstimate ? "estimate" : ""}`}>
                {last ? (
                  <>
                    <span>Letzter Zählerstand · {last.readOn}</span>
                    <strong>{last.value.toLocaleString("de-DE", { maximumFractionDigits: 1 })} {last.unit}</strong>
                    <small>{READING_KIND_LABELS[last.kind]}</small>
                  </>
                ) : (
                  <span>Noch kein Zählerstand erfasst</span>
                )}
              </div>
              <div>
                <span>Verbrauch p.a.</span>
                <strong>{m.consumption}</strong>
              </div>
              <div className="card-actions">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen(m);
                  }}
                >
                  Vertrag öffnen <ChevronRight size={16} />
                </button>
                {canUpload && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onPhoto(m);
                    }}
                  >
                    <Camera size={15} /> Zählerfoto
                  </button>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onEdit(m);
                  }}
                >
                  <Pencil size={15} /> Bearbeiten
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
