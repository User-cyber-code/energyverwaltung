/** Table of locations used on the dashboard and on the locations page. */
import { Pencil, Users } from "lucide-react";
import type { ContractDTO, LocationDTO } from "@/shared/domain";
import { buildingKindFor } from "../buildings";
import { Building } from "./Building";

/** Location table used on the dashboard and the locations page. */
export function LocationTable({
  rows,
  contracts,
  onOpen,
  onEdit,
  canDirectEdit = true,
  isService = false,
}: {
  rows: LocationDTO[];
  contracts: ContractDTO[];
  onOpen: (contract: ContractDTO) => void;
  onEdit?: (location: LocationDTO) => void;
  canDirectEdit?: boolean;
  isService?: boolean;
}) {
  return (
    <div className="location-table">
      <div className="location-row head">
        <span>Objekt / Standort</span>
        <span>Zählpunkte</span>
        <span>Aktive Verträge</span>
        <span>Monatskosten</span>
        <span>Nächste Frist</span>
        <span />
      </div>
      {rows.map((l) => (
        <div className="location-row" key={l.id}>
          <span className="location-name">
            <Building kind={buildingKindFor(l)} />
            <span>
              <strong>{l.name}</strong>
              <small>{l.address}</small>
            </span>
          </span>
          <span data-label="Zählpunkte">{l.meters}</span>
          <span data-label="Aktive Verträge">
            <button
              className="link-contract"
              disabled={!contracts.some((c) => c.site === l.name)}
              onClick={() => onOpen(contracts.find((c) => c.site === l.name)!)}
            >
              {l.contracts} Verträge
            </button>
          </span>
          <span data-label="Monatskosten">
            <strong>{l.cost}</strong>
          </span>
          <span data-label="Nächste Frist">
            <b className={l.risk ? "risk" : "safe"}>{l.deadline}</b>
          </span>
          {onEdit && canDirectEdit ? (
            <button className="row-edit" aria-label={`${l.name} bearbeiten`} onClick={() => onEdit(l)}>
              {isService ? <Pencil size={15} /> : <Users size={15} />}
            </button>
          ) : (
            <span />
          )}
        </div>
      ))}
    </div>
  );
}
