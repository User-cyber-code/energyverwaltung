/** Table of locations used on the dashboard and on the locations page. */
import { Building2, ChevronRight, Pencil, Users } from "lucide-react";
import type { ContractDTO, LocationDTO } from "@/shared/domain";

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
          <span>
            <i>
              <Building2 size={18} />
            </i>
            <span>
              <strong>{l.name}</strong>
              <small>{l.address}</small>
            </span>
          </span>
          <span>{l.meters}</span>
          <span>
            <button
              className="link-contract"
              disabled={!contracts.some((c) => c.site === l.name)}
              onClick={() => onOpen(contracts.find((c) => c.site === l.name)!)}
            >
              {l.contracts} Verträge
            </button>
          </span>
          <span>
            <strong>{l.cost}</strong>
          </span>
          <span>
            <b className={l.risk ? "risk" : "safe"}>{l.deadline}</b>
          </span>
          {onEdit && canDirectEdit ? (
            <button className="row-edit" onClick={() => onEdit(l)}>
              {isService ? <Pencil size={15} /> : <Users size={15} />}
            </button>
          ) : (
            <ChevronRight size={17} />
          )}
        </div>
      ))}
    </div>
  );
}
