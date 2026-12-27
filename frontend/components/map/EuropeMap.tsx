/** Night map of Europe with lights; fills its parent and glides to the chosen part. Outlines: scripts/build-map.mjs. */
import { useCallback, useState } from "react";
import type { MapPoint } from "@/shared/places";
import countries from "./europe.json";
import { fitPoints, labelSides, toScreen, type Margins, type Size } from "./projection";

/** A labelled light, one per city. */
export type MapLight = {
  city: string;
  at: MapPoint;
  /** Radius in pixels. */
  radius: number;
  /** White ring: a deadline is close. */
  urgent: boolean;
  /** Dimmed while another part of the map is chosen. */
  away: boolean;
  /** Full description for the tooltip and screen readers. */
  description: string;
  onClick: () => void;
};

/** Size of an element in pixels, measured as soon as it is on the page and kept up to date. */
function useElementSize() {
  const [size, setSize] = useState<Size | null>(null);
  const element = useCallback((node: HTMLDivElement) => {
    const measure = () => setSize({ width: node.clientWidth, height: node.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { element, size };
}

export function EuropeMap({ focus, margins, maxScale, lit, lights = [], glimmer = [] }: {
  /** These points are brought into view. */
  focus: MapPoint[];
  /** Room to leave free at the edges, depending on the size of the map. */
  margins: (size: Size) => Margins;
  /** Closest zoom, in pixels per drawing unit (20 units are one degree of longitude). */
  maxScale: number;
  /** Highlighted countries: "main" is the brightest. */
  lit: Record<string, "main" | "more">;
  lights?: MapLight[];
  /** Tiny lights without meaning (sign-in page). */
  glimmer?: MapPoint[];
}) {
  const { element, size } = useElementSize();
  const room = size && margins(size);
  const view = size && room && fitPoints(focus, size, room, maxScale);
  /** A dimmed light must not lie behind the text beside the map. */
  const isClear = ({ away, position: [x, y] }: { away: boolean; position: [number, number] }) =>
    !away || (x > room!.left - 40 && y > room!.top - 40 && y < size!.height - room!.bottom + 20);
  const placed = view ? lights.map((light) => ({ ...light, position: toScreen(light.at, view) })).filter(isClear) : [];
  const sides = labelSides(placed.map(({ position: [x, y], radius, city }) => ({ x, y, radius, label: city })), size?.width ?? 0);

  return (
    <div className="map" ref={element}>
      {view && (
        <svg aria-hidden="true">
          <g className="map-land" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
            {countries.map(({ code, path }) => <path key={code} d={path} className={lit[code]} />)}
            {glimmer.map((point) => {
              const [x, y] = toScreen(point, { scale: 1, x: 0, y: 0 });
              return <circle key={point.join()} cx={x} cy={y} r={2.2 / view.scale} />;
            })}
          </g>
        </svg>
      )}
      {placed.map(({ city, radius, urgent, away, description, onClick, position: [x, y] }, index) => (
        <button
          key={city}
          className={`map-light label-${sides[index]}${urgent ? " urgent" : ""}${away ? " away" : ""}`}
          style={{ transform: `translate(${x}px, ${y}px)` }}
          title={description}
          aria-label={description}
          onClick={onClick}
        >
          <i style={{ width: radius * 2, height: radius * 2 }} />
          <span style={{ "--gap": `${radius + 12}px` } as React.CSSProperties}>{city}</span>
        </button>
      ))}
    </div>
  );
}
