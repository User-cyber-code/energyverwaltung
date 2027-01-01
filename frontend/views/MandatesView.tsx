/** Powers of attorney: one per site, signed on the screen. */
import { FileSignature } from "lucide-react";
import type { LocationDTO, PowerOfAttorneyDTO } from "@/shared/domain";
import { PageHead } from "../components/PageHead";

/** Page "Vollmachten": one card per site with its signed document or the button to sign. */
export function MandatesView({ locations, powersOfAttorney, canSign, onSign, onRevoke }: {
  locations: LocationDTO[];
  powersOfAttorney: PowerOfAttorneyDTO[];
  /** Admins and management of the customer, never LORE. */
  canSign: boolean;
  onSign: (location: LocationDTO) => void;
  onRevoke: (powerOfAttorney: PowerOfAttorneyDTO) => void;
}) {
  return (
    <>
      <PageHead title="Vollmachten" text="Damit LORE für ein Objekt mit Versorgern und Netzbetreibern sprechen darf. Pro Objekt, digital unterschrieben, jederzeit widerrufbar." />
      <section className="panel card">
        <ul className="status-list">
          {locations.map((location) => {
            const own = powersOfAttorney.filter((candidate) => candidate.locationId === location.id);
            const valid = own.find((candidate) => !candidate.revokedOn);
            const shown = valid ?? own[0];
            return (
              <li key={location.id}>
                <span>
                  <strong>{location.name}</strong>
                  <small>{shown ? `${shown.signerName}, ${shown.signedOn}${shown.revokedOn ? `, widerrufen am ${shown.revokedOn}` : ""}` : location.address}</small>
                </span>
                <b className={`badge ${valid ? "good" : ""}`}>{valid ? "Erteilt" : shown ? "Widerrufen" : "Keine Vollmacht"}</b>
                <div>
                  {shown?.fileUrl && <a className="link-contract" href={shown.fileUrl} target="_blank" rel="noreferrer">PDF</a>}
                  {canSign && valid && <button className="link-contract" onClick={() => onRevoke(valid)}>Widerrufen</button>}
                  {canSign && !valid && <button className="secondary-action" onClick={() => onSign(location)}><FileSignature size={16} /> Unterschreiben</button>}
                </div>
              </li>
            );
          })}
        </ul>
        {!canSign && <p className="fine-print">Unterschreiben können nur Administratoren und die Geschäftsführung des Kunden.</p>}
      </section>
    </>
  );
}
