/** Finds the contract a bill belongs to. Used by the upload dialog (hint) and by the server (import). */
import type { ContractDTO, ExtractedInvoice, LegalEntityDTO } from "./domain";
import { addressKey, normalizeKey } from "./text";

type BillFields = Pick<ExtractedInvoice, "meter" | "malo" | "address" | "type" | "companyName">;
type Candidate = Pick<ContractDTO, "id" | "meter" | "malo" | "address" | "site" | "type">;

/**
 * 1. meter number, 2. MaLo-ID, 3. – only if the bill shows no meter number –
 * the supply address, narrowed down by energy type and name. An unclear match
 * is no match: a bill must never land at a neighbour's contract.
 */
export function contractOfBill<C extends Candidate>(bill: BillFields, contracts: C[], entities: Pick<LegalEntityDTO, "name" | "sites">[]): C | undefined {
  const meter = normalizeKey(bill.meter);
  if (meter) {
    const byMeter = contracts.find((contract) => normalizeKey(contract.meter) === meter);
    if (byMeter) return byMeter;
  }
  const malo = bill.malo.replace(/\D/g, "");
  const byMalo = malo.length === 11 ? contracts.find((contract) => contract.malo.replace(/\D/g, "") === malo) : undefined;
  if (byMalo || meter) return byMalo;

  let found = bill.address ? contracts.filter((contract) => addressKey(contract.address) === addressKey(bill.address)) : [];
  /** Applies a further condition, but only while several contracts are left. */
  const narrow = (test: (contract: C) => boolean) => {
    if (found.length > 1) found = found.filter(test);
  };
  narrow((contract) => contract.type === bill.type);
  const sites = entities.find((entity) => normalizeKey(entity.name) === normalizeKey(bill.companyName))?.sites ?? [];
  narrow((contract) => sites.includes(contract.site));
  return found.length === 1 ? found[0] : undefined;
}

/**
 * The company a bill is booked to: the one named on it, else the one its
 * contract already belongs to, else – if the bill shows no name – the only one.
 */
export function entityOfBill<E extends Pick<LegalEntityDTO, "name" | "sites">>(name: string, contract: { site: string } | undefined, entities: E[]): E | undefined {
  const named = name && entities.find((entity) => normalizeKey(entity.name) === normalizeKey(name));
  if (named) return named;
  const owners = contract ? entities.filter((entity) => entity.sites.includes(contract.site)) : [];
  if (owners.length === 1) return owners[0];
  return !name && entities.length === 1 ? entities[0] : undefined;
}
