/** Arithmetic of the map: from degrees to drawing units, and from drawing units to the visible part. No React here. */
import type { MapPoint } from "@/shared/places";

/** Part of the map in view: a drawing unit is `scale` pixels, and unit 0/0 lies at x/y. */
export type MapView = { scale: number; x: number; y: number };
export type Size = { width: number; height: number };
/** Pixels at each edge that the lights should keep clear of, e.g. for the text beside the map. */
export type Margins = { left: number; right: number; top: number; bottom: number };

/** Smallest zoom: all of Europe. */
const MIN_SCALE = 0.4;

/** Mercator projection, 20 units per degree of longitude (scripts/build-map.mjs draws the countries the same way). */
export function project([lon, lat]: MapPoint): [x: number, y: number] {
  return [lon * 20, (-Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180 * 20) / Math.PI];
}

/** From drawing units back to degrees. */
export function unproject([x, y]: [x: number, y: number]): MapPoint {
  return [x / 20, (Math.atan(Math.exp((-y * Math.PI) / (180 * 20))) * 360) / Math.PI - 90];
}

/** Chooses zoom and position so that all points lie centred within the margins; `maxScale` keeps a single point from filling the screen. */
export function fitPoints(points: MapPoint[], size: Size, margins: Margins, maxScale: number): MapView {
  const positions = points.map(project);
  const xs = positions.map(([x]) => x);
  const ys = positions.map(([, y]) => y);
  const [west, east, north, south] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const width = Math.max(size.width - margins.left - margins.right, 1);
  const height = Math.max(size.height - margins.top - margins.bottom, 1);
  const scale = Math.max(MIN_SCALE, Math.min(maxScale, width / (east - west || 1), height / (south - north || 1)));
  return {
    scale,
    x: margins.left + width / 2 - ((west + east) / 2) * scale,
    y: margins.top + height / 2 - ((north + south) / 2) * scale,
  };
}

/** Position of a place on the screen. */
export function toScreen(point: MapPoint, view: MapView): [x: number, y: number] {
  const [x, y] = project(point);
  return [x * view.scale + view.x, y * view.scale + view.y];
}

export type Box = { left: number; right: number; top: number; bottom: number };
/** True when two boxes on the screen cover each other. */
const overlaps = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

export type LightOnScreen = { x: number; y: number; radius: number; label: string };
/** Room a light takes, with `ring` pixels around it. */
export const lightBox = ({ x, y, radius }: LightOnScreen, ring = 0): Box => ({ left: x - radius - ring, right: x + radius + ring, top: y - radius - ring, bottom: y + radius + ring });
/** Room the name of a light takes: about 8.5 px per letter at 15 px. */
export const lightNameBox = (light: LightOnScreen, side: "right" | "left") => nameBox(light, side, 12, 8.5);

/** Free pixels between the rings of two neighbouring lights. */
const LIGHT_GAP = 14;

/** Moves lights of neighbouring towns apart until each can be seen and clicked; the first ones keep their place. */
export function separateLights<Light extends { radius: number; position: [number, number] }>(lights: Light[]): Light[] {
  const placed: Light[] = [];
  for (const light of lights) {
    let [x, y] = light.position;
    for (let round = 0; round < 8; round++) {
      const near = placed.find((other) => Math.hypot(x - other.position[0], y - other.position[1]) < light.radius + other.radius + LIGHT_GAP - 0.01);
      if (!near) break;
      const [dx, dy] = [x - near.position[0], y - near.position[1]];
      const distance = Math.hypot(dx, dy);
      const wanted = light.radius + near.radius + LIGHT_GAP;
      [x, y] = distance > 0.5 ? [near.position[0] + (dx / distance) * wanted, near.position[1] + (dy / distance) * wanted] : [near.position[0], near.position[1] + wanted];
    }
    placed.push({ ...light, position: [x, y] });
  }
  return placed;
}

/** Room a name takes beside its light or dot; `letter` is the width of one letter in pixels. */
function nameBox({ x, y, radius, label }: { x: number; y: number; radius: number; label: string }, side: "right" | "left", gap: number, letter: number): Box {
  const [near, far] = [x + radius, x + radius + gap + label.length * letter];
  const height = letter * 1.2; // half of the line
  return side === "right" ? { left: near, right: far, top: y - height, bottom: y + height } : { left: 2 * x - far, right: 2 * x - near, top: y - height, bottom: y + height };
}

/** `abroad`: in a country without a location of the portfolio. */
export type TownOnScreen = { name: string; x: number; y: number; abroad: boolean };
export type PlacedTown = TownOnScreen & { side: "right" | "left" };

/**
 * Towns whose dot and name still find room between the lights, the important ones first; the others are left out.
 * `area` is the part of the map not covered by text.
 */
export function placeTowns(towns: TownOnScreen[], occupied: Box[], area: Box): PlacedTown[] {
  const boxes = [...occupied];
  const placed: PlacedTown[] = [];
  for (const town of towns) {
    for (const side of ["right", "left"] as const) {
      const name = nameBox({ ...town, radius: 2, label: town.name }, side, 5, 6.8);
      const whole = { ...name, left: Math.min(name.left, town.x - 3), right: Math.max(name.right, town.x + 3) };
      if (whole.left < area.left || whole.right > area.right || whole.top < area.top || whole.bottom > area.bottom || boxes.some((box) => overlaps(whole, box))) continue;
      boxes.push(whole);
      placed.push({ ...town, side });
      break;
    }
  }
  return placed;
}

/**
 * Chooses the side of each city name so that names cover neither each other nor another light.
 * "none" = no room; the name then only appears on hover and focus.
 */
export function labelSides(lights: LightOnScreen[], width: number): ("right" | "left" | "none")[] {
  const boxes = lights.map((light) => lightBox(light));
  return lights.map(({ x, y, radius, label }, index) => {
    for (const side of ["right", "left"] as const) {
      const box = lightNameBox({ x, y, radius, label }, side);
      if (box.left < 0 || box.right > width || boxes.some((other, i) => i !== index && overlaps(box, other))) continue;
      boxes.push(box);
      return side;
    }
    return "none";
  });
}
