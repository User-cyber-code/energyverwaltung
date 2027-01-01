/** Search of the portal: one matching rule for the result list in the top bar and the filtered tables. */
import type { ContractDTO, CustomerSummaryDTO, InvoiceDTO, LocationDTO, PortalSnapshot } from "@/shared/domain";

export type SearchHit =
  | { kind: "contract"; key: string; title: string; detail: string; record: ContractDTO }
  | { kind: "location"; key: string; title: string; detail: string; record: LocationDTO }
  | { kind: "invoice"; key: string; title: string; detail: string; record: InvoiceDTO }
  | { kind: "customer"; key: string; title: string; detail: string; record: CustomerSummaryDTO };

/** Hits shown per kind, so one kind cannot push the others out of the list. */
const MAX_PER_KIND = 5;

/** Meter and MaLo numbers are written with and without spaces, dots or dashes. */
const compact = (text: string) => text.replace(/[\s.\-/]/g, "");

/** True when every word occurs in the text, or the whole query does once separators are ignored. */
export function matches(query: string, ...fields: (string | undefined)[]): boolean {
  const needle = query.trim().toLowerCase();
  const text = fields.filter(Boolean).join(" ").toLowerCase();
  if (needle.split(/\s+/).every((word) => text.includes(word))) return true;
  const short = compact(needle);
  return short.length >= 3 && fields.some((field) => field && compact(field.toLowerCase()).includes(short));
}

/** True when the query fits a contract. */
export const contractMatches = (query: string, c: ContractDTO) =>
  matches(query, c.site, c.address, c.meter, c.malo, c.provider, c.number, c.type);
/** True when the query fits a site. */
export const locationMatches = (query: string, l: LocationDTO) => matches(query, l.name, l.address, l.costCenter, l.contact);

/** Everything in the open customer's area (and, for LORE, the customers) that fits the query. */
export function searchPortal(snapshot: PortalSnapshot, query: string): SearchHit[] {
  if (!query.trim()) return [];
  const contracts = snapshot.contracts.filter((c) => contractMatches(query, c));
  const locations = snapshot.locations.filter((l) => locationMatches(query, l));
  const invoices = snapshot.invoices.filter((i) => matches(query, i.file, i.site, i.amount, i.date));
  const customers = snapshot.customers.filter((c) => matches(query, c.name, c.admin?.name, c.admin?.email));
  return [
    ...customers.slice(0, MAX_PER_KIND).map((record): SearchHit => ({
      kind: "customer", key: `k${record.id}`, title: record.name, detail: record.admin?.email ?? "Kein Zugang eingerichtet", record,
    })),
    ...contracts.slice(0, MAX_PER_KIND).map((record): SearchHit => ({
      kind: "contract", key: `c${record.id}`, title: record.meter || record.number, detail: [record.site, record.provider, record.type].filter(Boolean).join(" · "), record,
    })),
    ...locations.slice(0, MAX_PER_KIND).map((record): SearchHit => ({
      kind: "location", key: `l${record.id}`, title: record.name, detail: record.address, record,
    })),
    ...invoices.slice(0, MAX_PER_KIND).map((record): SearchHit => ({
      kind: "invoice", key: `i${record.id}`, title: record.file, detail: [record.site, record.date, record.amount].filter(Boolean).join(" · "), record,
    })),
  ];
}
