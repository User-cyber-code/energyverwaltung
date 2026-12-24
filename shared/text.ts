/** Small text helpers shared by frontend and backend. */

/** Normalises a name/identifier for fuzzy equality ("Muster Immobilien GmbH" ≈ "muster-immobilien gmbh"). */
export function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9äöüß]/g, "");
}

/** Same address in different spellings: "Musterstr. 3, 34117 Kassel" ≈ "Musterstraße 3, Kassel". */
export function addressKey(value: string): string {
  return normalizeKey(value.replace(/\b\d{5}\b/g, "").replace(/stra(ß|ss)e/gi, "str"));
}
