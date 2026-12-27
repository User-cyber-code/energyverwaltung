/**
 * Writes the country outlines of the map (frontend/components/map/europe.json).
 *
 *   node scripts/build-map.mjs <countries-50m.json>
 *
 * Source: package "world-atlas" 2.0.2, made from Natural Earth 1:50m (public domain).
 * Only needed again if the map should show another part of the world.
 */
import { readFileSync, writeFileSync } from "node:fs";

/** ISO numbers of the source file → two-letter codes used in shared/places.ts. */
const CODES = {
  "008": "AL", "020": "AD", "040": "AT", "056": "BE", "070": "BA", "100": "BG", "112": "BY", "191": "HR", "196": "CY", "203": "CZ", "208": "DK", "233": "EE",
  "246": "FI", "250": "FR", "276": "DE", "300": "GR", "348": "HU", "352": "IS", "372": "IE", "380": "IT", "428": "LV", "438": "LI", "440": "LT", "442": "LU",
  "498": "MD", "499": "ME", "528": "NL", "578": "NO", "616": "PL", "620": "PT", "642": "RO", "643": "RU", "688": "RS", "703": "SK", "705": "SI", "724": "ES",
  "752": "SE", "756": "CH", "792": "TR", "804": "UA", "807": "MK", "826": "GB", "012": "DZ", "504": "MA", "788": "TN",
};
/** Part of the world the map shows, in degrees; land outside is left out or drawn roughly. */
const FRAME = { west: -13, east: 35, south: 34, north: 64 };

const topology = JSON.parse(readFileSync(process.argv[2], "utf8"));
const { scale, translate } = topology.transform;
const inFrame = ([lon, lat]) => lon > FRAME.west && lon < FRAME.east && lat > FRAME.south && lat < FRAME.north;

/** Same Mercator projection as frontend/components/map/projection.ts: 20 units per degree of longitude. */
const project = ([lon, lat]) => [lon * 20, (-Math.log(Math.tan(Math.PI / 4 + (Math.min(lat, 80) * Math.PI) / 360)) * 180 * 20) / Math.PI];

/** Leaves out points that lie closer than `tolerance` to the line between their neighbours (Douglas-Peucker). */
function simplify(points, tolerance) {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points.at(-1)];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let farthest = 0, index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const distance = length ? Math.abs((b[0] - a[0]) * (a[1] - y) - (a[0] - x) * (b[1] - a[1])) / length : Math.hypot(x - a[0], y - a[1]);
    if (distance > farthest) [farthest, index] = [distance, i];
  }
  if (farthest <= tolerance) return [a, b];
  return [...simplify(points.slice(0, index + 1), tolerance).slice(0, -1), ...simplify(points.slice(index), tolerance)];
}

/** Neighbours share their border lines ("arcs"), so simplifying each line once keeps the countries closed. */
const arcs = topology.arcs.map((arc) => {
  let [x, y] = [0, 0];
  const degrees = arc.map(([dx, dy]) => [(x += dx) * scale[0] + translate[0], (y += dy) * scale[1] + translate[1]]);
  return { visible: degrees.some(inFrame), points: simplify(degrees.map(project), degrees.some(inFrame) ? 0.4 : 8) };
});
const arcOf = (index) => (index < 0 ? { ...arcs[~index], points: [...arcs[~index].points].reverse() } : arcs[index]);

/** One closed outline as SVG path text, or "" for islands too small or too far away to be seen. */
function outline(ring) {
  const lines = ring.map(arcOf);
  const points = lines.flatMap((line, i) => line.points.slice(i ? 1 : 0)).map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  return lines.some((line) => line.visible) && size > 2.5 ? `M${points.map((p) => p.join(" ")).join("L")}Z` : "";
}

const countries = topology.objects.countries.geometries
  .filter((geometry) => CODES[geometry.id])
  .map((geometry) => ({ code: CODES[geometry.id], path: (geometry.type === "Polygon" ? [geometry.arcs] : geometry.arcs).flat().map(outline).join("") }))
  .filter((country) => country.path)
  .sort((a, b) => a.code.localeCompare(b.code));
const target = new URL("../frontend/components/map/europe.json", import.meta.url);
writeFileSync(target, `[\n${countries.map((country) => JSON.stringify(country)).join(",\n")}\n]\n`);
console.log(`${countries.length} countries, ${Math.round(readFileSync(target).length / 1024)} KB`);
