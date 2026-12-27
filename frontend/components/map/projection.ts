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

type Box = { left: number; right: number; top: number; bottom: number };
const overlaps = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * Chooses the side of each city name so that names cover neither each other nor another light.
 * "none" = no room; the name then only appears on hover and focus.
 */
export function labelSides(lights: { x: number; y: number; radius: number; label: string }[], width: number): ("right" | "left" | "none")[] {
  const boxes: Box[] = lights.map(({ x, y, radius }) => ({ left: x - radius, right: x + radius, top: y - radius, bottom: y + radius }));
  return lights.map(({ x, y, radius, label }, index) => {
    const reach = radius + 12 + label.length * 8.5; // about 8.5 px per letter at 15 px
    for (const side of ["right", "left"] as const) {
      const box: Box = side === "right" ? { left: x + radius, right: x + reach, top: y - 10, bottom: y + 10 } : { left: x - reach, right: x - radius, top: y - 10, bottom: y + 10 };
      if (box.left < 0 || box.right > width || boxes.some((other, i) => i !== index && overlaps(box, other))) continue;
      boxes.push(box);
      return side;
    }
    return "none";
  });
}
