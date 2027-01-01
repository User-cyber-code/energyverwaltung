/** Choice of one meter, grouped by site. */
import type { ContractDTO } from "@/shared/domain";

/** Selection list of all meters with their site. */
export function MeterSelect({ label, contracts, value, onChange }: {
  label: string;
  contracts: ContractDTO[];
  /** null = nothing chosen yet. */
  value: number | null;
  onChange: (contractId: number) => void;
}) {
  const sites = [...new Set(contracts.map((contract) => contract.site))];
  return (
    <label>
      <span>{label}</span>
      <select value={value ?? ""} onChange={(event) => onChange(Number(event.target.value))}>
        <option value="" disabled>Bitte wählen</option>
        {sites.map((site) => (
          <optgroup key={site} label={site}>
            {contracts.filter((contract) => contract.site === site).map((contract) => (
              <option key={contract.id} value={contract.id}>{contract.type}, Zähler {contract.meter}</option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
