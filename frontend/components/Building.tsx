/** The drawn buildings of the portal: one per kind of location, lights on in some windows. */
import type { ReactNode } from "react";
import type { BuildingKind } from "../buildings";

/** Colours that several drawings share. */
const LIGHT = "#ffd06a";
const DARK = "#0d2a31";
const CREAM = "#fff3dc";
const BRICK = "#d9785a";
const BROWN = "#7b3f35";

/** A grid of windows; `lit` lists the ones with light on, counted row by row. */
function Windows({ x, y, columns, rows, width, height, gapX = 0, gapY = 0, lit }: {
  x: number;
  y: number;
  columns: number;
  rows: number;
  width: number;
  height: number;
  gapX?: number;
  gapY?: number;
  lit: number[];
}) {
  return Array.from({ length: columns * rows }, (_, index) => (
    <rect
      key={index}
      x={x + (index % columns) * (width + gapX)}
      y={y + Math.floor(index / columns) * (height + gapY)}
      width={width}
      height={height}
      rx={1}
      fill={lit.includes(index) ? LIGHT : DARK}
    />
  ));
}

/** A round tree standing on the ground line. */
function Tree({ x, radius }: { x: number; radius: number }) {
  return (
    <>
      <rect x={x - 2} y={230 - radius} width={4} height={radius} fill={DARK} />
      <circle cx={x} cy={230 - radius * 1.7} r={radius} fill="#37796a" />
    </>
  );
}

/** Every drawing stands on the lower edge of a 200 × 230 field. */
const DRAWINGS: Record<BuildingKind, ReactNode> = {
  towers: (
    <>
      <rect x={20} y={74} width={78} height={156} fill={BRICK} />
      <rect x={14} y={66} width={90} height={9} fill="#f0a184" />
      <Windows x={30} y={88} columns={3} rows={6} width={14} height={15} gapX={8} gapY={8} lit={[0, 4, 5, 8, 10, 13, 15]} />
      <rect x={104} y={24} width={74} height={206} fill="#c4603f" />
      <rect x={98} y={16} width={86} height={9} fill="#f0a184" />
      <Windows x={114} y={38} columns={3} rows={7} width={13} height={15} gapX={8} gapY={10} lit={[1, 3, 5, 9, 10, 14, 18]} />
      <rect x={130} y={206} width={22} height={24} fill={DARK} />
      <rect x={133} y={209} width={16} height={21} fill={LIGHT} />
    </>
  ),
  townhouse: (
    <>
      <path d="M34 76 L50 34 H150 L166 76 Z" fill="#4a7480" />
      <rect x={74} y={46} width={18} height={22} fill="#e9dcc6" />
      <rect x={110} y={46} width={18} height={22} fill="#e9dcc6" />
      <Windows x={78} y={51} columns={2} rows={1} width={10} height={14} gapX={26} lit={[0]} />
      <rect x={34} y={76} width={132} height={154} fill="#e9dcc6" />
      <rect x={28} y={72} width={144} height={7} fill={CREAM} />
      <rect x={28} y={180} width={144} height={5} fill="#cdbd9f" />
      <Windows x={48} y={92} columns={4} rows={3} width={16} height={20} gapX={13} gapY={9} lit={[0, 2, 5, 7, 9]} />
      <rect x={88} y={194} width={24} height={36} fill="#a34c33" />
      <Windows x={48} y={194} columns={2} rows={1} width={26} height={24} gapX={52} lit={[0]} />
    </>
  ),
  residence: (
    <>
      <Tree x={14} radius={13} />
      <path d="M26 124 L46 96 H154 L174 124 Z" fill="#b5533a" />
      <rect x={30} y={124} width={140} height={106} fill="#8db7a4" />
      <path d="M76 124 L100 78 L124 124 Z" fill="#a5cbb9" />
      <rect x={76} y={124} width={48} height={106} fill="#a5cbb9" />
      <circle cx={100} cy={108} r={7} fill={LIGHT} />
      <Windows x={38} y={136} columns={2} rows={3} width={13} height={18} gapX={7} gapY={13} lit={[0, 3, 4]} />
      <Windows x={84} y={136} columns={2} rows={2} width={13} height={18} gapX={7} gapY={13} lit={[0, 1, 2]} />
      <Windows x={134} y={136} columns={2} rows={3} width={13} height={18} gapX={7} gapY={13} lit={[1, 2, 5]} />
      <rect x={88} y={198} width={24} height={32} fill={DARK} />
      <rect x={91} y={201} width={18} height={29} fill={LIGHT} />
      <Tree x={186} radius={11} />
    </>
  ),
  shop: (
    <>
      <path d="M36 118 L100 74 L164 118 Z" fill={BROWN} />
      <rect x={134} y={74} width={12} height={30} fill={BROWN} />
      <rect x={40} y={118} width={120} height={112} fill="#f0c39a" />
      <Windows x={56} y={130} columns={4} rows={1} width={14} height={20} gapX={11} lit={[0, 3]} />
      <rect x={34} y={162} width={132} height={5} fill={BROWN} />
      {/* The striped awning above the shop window. */}
      {Array.from({ length: 8 }, (_, stripe) => (
        <path key={stripe} d={`M${36 + stripe * 16} 167 h16 v13 a8 6 0 0 1 -16 0 z`} fill={stripe % 2 ? CREAM : BRICK} />
      ))}
      <rect x={48} y={190} width={66} height={32} fill={LIGHT} />
      <rect x={80} y={190} width={3} height={32} fill={BROWN} />
      <rect x={122} y={190} width={26} height={40} fill={BROWN} />
      <rect x={126} y={194} width={18} height={20} fill={LIGHT} />
    </>
  ),
  hall: (
    <>
      <rect x={52} y={78} width={40} height={16} fill="#467689" />
      <rect x={100} y={84} width={22} height={10} fill="#467689" />
      <rect x={18} y={102} width={164} height={128} fill="#5d8fa3" />
      <rect x={12} y={94} width={176} height={10} fill="#a9cddb" />
      <rect x={28} y={114} width={144} height={46} fill="#17424b" />
      <Windows x={30} y={116} columns={6} rows={1} width={20} height={42} gapX={4} lit={[0, 1, 3, 4]} />
      <rect x={28} y={172} width={144} height={58} fill="#467689" />
      <Windows x={36} y={180} columns={3} rows={1} width={28} height={50} gapX={6} lit={[1]} />
      <rect x={144} y={180} width={22} height={50} fill={LIGHT} />
    </>
  ),
};

/** One building. It is decoration: the location's name always stands next to it as text. */
export function Building({ kind }: { kind: BuildingKind }) {
  return (
    <svg className="building" viewBox="0 0 200 230" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      {DRAWINGS[kind]}
    </svg>
  );
}
