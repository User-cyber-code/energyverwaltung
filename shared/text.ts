/** Small text helpers shared by frontend and backend. */

/** Normalises a name/identifier for fuzzy equality ("Muster Immobilien GmbH" ≈ "muster-immobilien gmbh"). */
export function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9äöüß]/g, "");
}
