/** Which drawn building stands for a location (drawings: components/Building.tsx). */

export type BuildingKind = "towers" | "townhouse" | "residence" | "shop" | "hall";

/** Words in a location's name that tell what kind of building it is; the first match wins. */
const KIND_BY_WORD: [RegExp, BuildingKind][] = [
  [/bäcker|filial|laden|markt|café|cafe|restaurant|apotheke|kiosk/i, "shop"],
  [/fitness|sport|halle|lager|gewerbe|büro|werk|studio|zentrum/i, "hall"],
  [/senior|residenz|pflege|klinik|schule|kita|heim|hotel/i, "residence"],
  [/park|quartier|hochhaus|siedlung|anlage/i, "towers"],
  [/weg\b|haus|straße|str\./i, "townhouse"],
];

/** Used in turn for names that say nothing about the building. */
const NEUTRAL_KINDS: BuildingKind[] = ["townhouse", "towers", "residence"];

/** Picks the building for a location; the same location always gets the same one. */
export function buildingKindFor(location: { id: number; name: string }): BuildingKind {
  const match = KIND_BY_WORD.find(([words]) => words.test(location.name));
  return match ? match[1] : NEUTRAL_KINDS[Math.abs(location.id) % NEUTRAL_KINDS.length];
}
