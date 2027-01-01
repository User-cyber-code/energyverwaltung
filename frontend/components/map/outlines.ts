/** The drawn countries (europe.json, written by scripts/build-map.mjs) and how far each one reaches. */
import type { MapPoint } from "@/shared/places";
import outlines from "./europe.json";
import { unproject } from "./projection";

export const COUNTRY_OUTLINES = outlines;

/** Northern end of the map in drawing units; Norway and Sweden go on beyond it. */
const NORTH_END = -1680;

/** The two opposite corners of the given countries together; empty if none of them is drawn. */
export function cornersOf(countries: string[]): MapPoint[] {
  const numbers = COUNTRY_OUTLINES.filter(({ code }) => countries.includes(code)).flatMap(({ path }) => path.match(/-?[\d.]+/g)!.map(Number));
  if (numbers.length === 0) return [];
  const xs = numbers.filter((_, i) => i % 2 === 0);
  const ys = numbers.filter((_, i) => i % 2 === 1);
  /** Smallest value of a long list (Math.min(...list) fails on very long ones). */
  const smallest = (values: number[]) => values.reduce((a, b) => Math.min(a, b));
  /** Largest value of a long list. */
  const largest = (values: number[]) => values.reduce((a, b) => Math.max(a, b));
  return [unproject([smallest(xs), Math.max(smallest(ys), NORTH_END)]), unproject([largest(xs), largest(ys)])];
}
