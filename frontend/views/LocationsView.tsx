/** Locations page. */
import { Plus } from "lucide-react";
import type { ContractDTO, LocationDTO } from "@/shared/domain";
import { LocationTable } from "../components/LocationTable";
import { PageHead } from "../components/PageHead";

/** Locations page with "Standort hinzufügen". */
export function LocationsView({
  rows,
  contracts,
  onOpen,
  onEdit,
  isService,
  canDirectEdit,
}: {
  rows: LocationDTO[];
  contracts: ContractDTO[];
  onOpen: (contract: ContractDTO) => void;
  /** null = add a new location. */
  onEdit: (location: LocationDTO | null) => void;
  isService: boolean;
  canDirectEdit: boolean;
}) {
  return (
    <>
      <PageHead        title="Standorte & Objekte"
        text="Alle Gebäude, Lieferstellen und Monatskosten gebündelt an einem Ort."
        action={
          <button className="primary" onClick={() => onEdit(null)}>
            <Plus size={17} /> Standort hinzufügen
          </button>
        }
      />
      <section className="panel locations-panel">
        <LocationTable
          rows={rows}
          contracts={contracts}
          onOpen={onOpen}
          onEdit={onEdit}
          canDirectEdit={canDirectEdit}
          isService={isService}
        />
      </section>
    </>
  );
}
