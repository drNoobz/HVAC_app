import { memo, useId, type ReactNode } from 'react';
import { placedPorts } from '@/domain/airUnits';
import { equipmentSizeM, getProduct } from '@/domain/catalog';
import { getDuctProduct, SERVICE_COLOR, type DuctProduct } from '@/domain/ductCatalog';
import { portWorld } from '@/domain/ducts';
import { loadPlacedAlone } from '@/domain/itemLooks';
import { getLoadProduct, LOAD_CATEGORY_COLOR, type LoadProduct } from '@/domain/loadCatalog';
import { applianceModel } from '@/domain/loadModels';
import { getOutdoorProduct, outdoorColor } from '@/domain/outdoor';
import type { PackageRef, SystemPackage } from '@/domain/systemPackages';
import { terminalAirColor } from '@/domain/airColors';
import { ink, PLAN_COLOR, wash } from '@/domain/theme';
import type { DuctRun, DuctService, LoadItem, OpeningKind, OutdoorItem, PlacedEquipment, Room, SensorKind } from '@/domain/types';
import { topView } from '@/domain/topView';
import { MARK_COLOR, roomFill, wallColor } from '@/domain/walls';
import { ISA_LETTERS, stroke } from './hvacSymbols';
import { LoadSymbol } from './LoadIcon';
import { ModelTopView, PlacedTopView } from './LoadTopView';
import { OutdoorShape } from './OutdoorMarks';
import { ICON_H, ICON_W } from './unitSymbols';

/**
 * What each item of a catalogue or a project looks like on the plan, as a small picture: spaces, walls and openings, site
 * items, loads and furniture from above, ducts, sensors, and the layout of a system template. Equipment is in
 * `unitSymbols.tsx`.
 */

/** In a Project tree. */
export const TREE_W = 24;
export const TREE_H = 18;

interface Size {
  w?: number;
  h?: number;
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** A picture of metres, +y up, fitted to its box. `children` gets the pixels per metre. */
function Fitted({ box, w = ICON_W, h = ICON_H, className = '', pad = 3, children }: Size & { box: Box; className?: string; pad?: number; children: (px: number) => ReactNode }) {
  const px = Math.min((w - pad) / Math.max(0.01, box.x1 - box.x0), (h - pad) / Math.max(0.01, box.y1 - box.y0));
  return (
    <svg className={`product-symbol ${className}`} width={w} height={h} viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`} aria-hidden="true">
      <g transform={`scale(${px} ${-px}) translate(${-(box.x0 + box.x1) / 2} ${-(box.y0 + box.y1) / 2})`}>{children(px)}</g>
    </svg>
  );
}

/** In pixels, round the middle. */
function Drawn({ w = ICON_W, h = ICON_H, children }: Size & { children: ReactNode }) {
  return (
    <svg className="product-symbol" width={w} height={h} viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`} aria-hidden="true">
      {children}
    </svg>
  );
}

const grow = (box: Box, x: number, y: number) => {
  box.x0 = Math.min(box.x0, x);
  box.x1 = Math.max(box.x1, x);
  box.y0 = Math.min(box.y0, y);
  box.y1 = Math.max(box.y1, y);
};

function boxOf(points: Iterable<{ x: number; y: number; r?: number }>): Box {
  const box: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const { x, y, r = 0 } of points) {
    grow(box, x - r, y - r);
    grow(box, x + r, y + r);
  }
  return Number.isFinite(box.x0) ? box : { x0: -0.5, y0: -0.5, x1: 0.5, y1: 0.5 };
}

/* ---- Loads, fixtures and furniture ------------------------------------------------------------------------------ */

/** Under this many pixels high a picture is a list icon. */
const BIG = 32;
/** In a list, something deeper than it is long lies on its side, so it is not a sliver. */
const turned = (box: Box, w = ICON_W, h = ICON_H) => h < BIG && w > h && box.y1 - box.y0 > (box.x1 - box.x0) * 1.15;
/** The box turned a quarter to the left about the origin. */
const sideways = (box: Box): Box => ({ x0: -box.y1, x1: -box.y0, y0: box.x0, y1: box.x1 });

/** A load from above: the appliance, its people at their table, its light. An area load has only its category's sign. */
export const LoadPicture = memo(function LoadPicture({ product, item, w, h }: Size & { product: LoadProduct; item?: LoadItem }) {
  const color = LOAD_CATEGORY_COLOR[product.category];
  const lengthM = item?.lengthM ?? product.size?.lengthM;
  const widthM = item?.widthM ?? product.size?.widthM;
  const size = lengthM != null && widthM != null ? { lengthM, widthM, heightM: item?.heightM ?? product.size?.heightM ?? 0.9 } : null;
  const appliance = applianceModel(product, size);
  if (appliance) {
    const box = boxOf(topView(appliance.model).flatMap(shape => (shape.k === 'ellipse' ? [{ x: shape.x - shape.rx, y: shape.y - shape.ry }, { x: shape.x + shape.rx, y: shape.y + shape.ry }] : shape.points.map(([x, y]) => ({ x, y })))));
    const turn = turned(box, w, h);
    return (
      <Fitted box={turn ? sideways(box) : box} w={w} h={h}>
        {() => (
          <g color={ink(color)} transform={turn ? 'rotate(90)' : undefined}>
            <ModelTopView model={appliance.model} />
          </g>
        )}
      </Fitted>
    );
  }
  const placed = loadPlacedAlone(item ?? { loadId: product.id });
  // A lone figure from above reads as nothing at list size.
  const figure = placed.length === 1 && placed[0].k === 'person' && (h ?? ICON_H) < BIG;
  if (placed.length > 0 && !figure) {
    const reach = (part: (typeof placed)[number]) => (part.k === 'person' ? 0.32 : part.k === 'light' ? (part.fixture === 'troffer' ? 0.62 : 0.24) : /bar|bench$|booth|table-4|desk/.test(part.kind) ? Math.max(0.7, (part.length ?? 0) / 2) : /table/.test(part.kind) ? 0.4 : 0.28);
    const box = boxOf(placed.map(part => ({ x: part.x, y: part.y, r: reach(part) })));
    const turn = turned(box, w, h);
    return (
      <Fitted box={turn ? sideways(box) : box} w={w} h={h} pad={1}>
        {() => (
          <g transform={turn ? 'rotate(90)' : undefined}>
            <PlacedTopView placed={placed} color={color} />
          </g>
        )}
      </Fitted>
    );
  }
  if (size) {
    return (
      <Fitted box={{ x0: -size.lengthM / 2, x1: size.lengthM / 2, y0: -size.widthM / 2, y1: size.widthM / 2 }} w={w} h={h}>
        {() => <rect x={-size.lengthM / 2} y={-size.widthM / 2} width={size.lengthM} height={size.widthM} fill={ink(color)} fillOpacity={0.16} stroke={ink(color)} vectorEffect="non-scaling-stroke" />}
      </Fitted>
    );
  }
  const scale = Math.min((w ?? ICON_W) / 32, (h ?? ICON_H) / 20) * 0.76;
  return (
    <Drawn w={w} h={h}>
      <g transform={`scale(${scale}) translate(-12 -12)`} style={{ color: ink(color) }}>
        <LoadSymbol category={product.category} />
      </g>
    </Drawn>
  );
});

export function LoadItemPicture({ item, w, h }: Size & { item: LoadItem }) {
  const product = getLoadProduct(item.loadId);
  return product ? <LoadPicture product={product} item={item} w={w} h={h} /> : null;
}

/* ---- Site -------------------------------------------------------------------------------------------------------- */

export function OutdoorPicture({ item, w, h }: Size & { item: OutdoorItem }) {
  const product = getOutdoorProduct(item.kind);
  if (!product) return null;
  // A long strip shows a length of itself, or it would be a line.
  const longest = Math.min(item.widthM, item.lengthM) * 2.6;
  const shown: OutdoorItem = { ...item, xM: 0, yM: 0, yawDeg: 0, lengthM: Math.min(item.lengthM, item.kind === 'fence' || item.kind === 'screen' || item.kind === 'hedge' ? Math.max(longest, 1.2) : longest) };
  const l = shown.lengthM / 2;
  const t = shown.widthM / 2;
  return (
    <Fitted box={item.kind === 'lamp' ? { x0: -l, x1: 1.3, y0: -0.5, y1: 0.5 } : { x0: -l, x1: l, y0: -t, y1: t }} w={w} h={h}>
      {() => <OutdoorShape item={shown} color={outdoorColor(item)} active />}
    </Fitted>
  );
}

/* ---- Spaces ------------------------------------------------------------------------------------------------------ */

/** A space's own shape on the plan, in the fill of its use. */
export function RoomPicture({ room, w = TREE_W, h = TREE_H }: Size & { room: Pick<Room, 'use' | 'lengthM' | 'widthM' | 'outline'> }) {
  const points = room.outline && room.outline.length >= 3 ? room.outline : [{ x: 0, y: 0 }, { x: room.lengthM, y: 0 }, { x: room.lengthM, y: room.widthM }, { x: 0, y: room.widthM }];
  return (
    <Fitted box={boxOf(points)} w={w} h={h}>
      {() => <polygon points={points.map(point => `${point.x},${point.y}`).join(' ')} {...stroke(PLAN_COLOR.ink, 1.2, wash(roomFill(room.use)))} />}
    </Fitted>
  );
}

/** A space cut through, with its floor or its ceiling drawn heavy; `outside` is the roof over it. */
export function FacePicture({ face, w = TREE_W, h = TREE_H }: Size & { face: 'floor' | 'ceiling' | 'outside' }) {
  const x = w / 2 - 4;
  const y = h / 2 - 3;
  const line = stroke(PLAN_COLOR.ink, 1);
  const at = face === 'floor' ? y : -y;
  const out = face === 'outside' ? 3 : 0;
  return (
    <Drawn w={w} h={h}>
      {face === 'outside' ? <path d={`M ${-x} ${at} V ${y} M ${x} ${at} V ${y}`} {...line} strokeOpacity={0.5} /> : <rect x={-x} y={-y} width={2 * x} height={2 * y} {...line} strokeOpacity={0.5} />}
      <line x1={-x - out} y1={at} x2={x + out} y2={at} {...stroke(PLAN_COLOR.ink, 2.6)} />
    </Drawn>
  );
}

/* ---- Walls and openings ------------------------------------------------------------------------------------------ */

/** A length of wall cut through, in its plan colour, with the hatch drawings use for what it is made of. */
export function WallPicture({ id, assemblyId, w = ICON_W, h = ICON_H }: Size & { id: string; assemblyId: string | null | undefined }) {
  const clip = useId();
  const color = wallColor(assemblyId);
  const x = w / 2 - 1.5;
  const t = id === 'partition' || id === 'glass' ? h * 0.2 : id === 'freezer' ? h * 0.38 : h * 0.3;
  const line = stroke(color, 1);
  const steps = (pitch: number) => Array.from({ length: Math.ceil((2 * x + 2 * t) / pitch) + 1 }, (_, index) => -x - t + index * pitch);
  const zigzag = (pitch: number) => `M ${steps(pitch).map((at, index) => `${at} ${index % 2 ? -t * 0.72 : t * 0.72}`).join(' L ')}`;
  return (
    <Drawn w={w} h={h}>
      <clipPath id={clip}>
        <rect x={-x} y={-t} width={2 * x} height={2 * t} />
      </clipPath>
      <rect x={-x} y={-t} width={2 * x} height={2 * t} fill={ink(color)} fillOpacity={id === 'glass' ? 0.3 : 0.18} {...{ stroke: ink(color), strokeWidth: 1.3 }} />
      <g clipPath={`url(#${clip})`}>
        {(id === 'exterior' || id === 'kitchen') && steps(h * 0.22).map(at => <line key={at} x1={at} y1={t} x2={at + 2 * t} y2={-t} {...line} />)}
        {id === 'kitchen' && steps(h * 0.22).map(at => <line key={`b${at}`} x1={at} y1={-t} x2={at + 2 * t} y2={t} {...line} />)}
        {id === 'metal-building' && <path d={`M ${steps(h * 0.3).map((at, index) => (index % 2 ? `${at} ${t * 0.5} L ${at + h * 0.18} ${t * 0.5}` : `${at} ${-t * 0.5} L ${at + h * 0.18} ${-t * 0.5}`)).join(' L ')}`} {...line} />}
        {id === 'partition' && steps(h * 0.5).map(at => <line key={at} x1={at} y1={-t} x2={at} y2={t} {...line} />)}
        {(id === 'walk-in' || id === 'freezer') && <path d={zigzag(id === 'freezer' ? h * 0.12 : h * 0.2)} {...line} />}
      </g>
      {id === 'glass' && (
        <g>
          <line x1={-x} y1={0} x2={x} y2={0} {...line} />
          {[-x, 0, x].map(at => (
            <rect key={at} x={Math.max(-x, Math.min(x - 2, at - 1))} y={-t} width={2} height={2 * t} fill={ink(color)} />
          ))}
        </g>
      )}
    </Drawn>
  );
}

/** A door with its swing, a window's panes, or an open gap, in a length of wall. */
export function OpeningPicture({ kind, w = ICON_W, h = ICON_H }: Size & { kind: OpeningKind }) {
  const x = w / 2 - 1.5;
  const gap = Math.min(w * 0.24, h * 0.36);
  const t = h * 0.1;
  const at = kind === 'door' ? h * 0.37 : 0;
  const wall = { fill: ink(PLAN_COLOR.ink), fillOpacity: 0.55 };
  const line = stroke(MARK_COLOR[kind], 1.2);
  return (
    <Drawn w={w} h={h}>
      <rect x={-x} y={at - t} width={x - gap} height={2 * t} {...wall} />
      <rect x={gap} y={at - t} width={x - gap} height={2 * t} {...wall} />
      {kind === 'door' ? (
        <g>
          <line x1={-gap} y1={at - t} x2={-gap} y2={at - t - 2 * gap} {...line} />
          <path d={`M ${-gap} ${at - t - 2 * gap} A ${2 * gap} ${2 * gap} 0 0 1 ${gap} ${at - t}`} {...line} />
        </g>
      ) : kind === 'opening' ? (
        <path d={`M ${-gap} ${-t} H ${gap} M ${-gap} ${t} H ${gap}`} {...line} strokeDasharray="2 1.5" />
      ) : (
        <g>
          <rect x={-gap} y={-t} width={2 * gap} height={2 * t} {...line} />
          <line x1={-gap} y1={0} x2={gap} y2={0} {...line} />
        </g>
      )}
    </Drawn>
  );
}

/* ---- Ducts ------------------------------------------------------------------------------------------------------- */

/** A length of duct from the side with its cut end: round or rectangular, and what sets the product apart. */
export function DuctPicture({ product, service, w = ICON_W, h = ICON_H }: Size & { product: Pick<DuctProduct, 'group' | 'shape'>; service?: DuctService }) {
  const color = service ? SERVICE_COLOR[service] : product.group === 'Grease' ? SERVICE_COLOR.exhaust : MARK_COLOR.equipment;
  const x = w / 2 - 2;
  const r = h * 0.36;
  const e = r * 0.45;
  const line = stroke(color, 1.1);
  const a = -x + e;
  const b = x - e;
  const rib = (at: number) => `M ${at} ${-r} A ${e} ${r} 0 0 1 ${at} ${r}`;
  const ribs = (n: number) => Array.from({ length: n }, (_, index) => a + ((index + 1) * (b - a)) / (n + 1));
  return (
    <Drawn w={w} h={h}>
      {product.shape === 'round' ? (
        <g>
          {product.group === 'Flexible' ? (
            <path d={`M ${a} ${-r} ${ribs(5).concat(b).map((at, i, all) => `Q ${((i ? all[i - 1] : a) + at) / 2} ${-r - h * 0.1} ${at} ${-r}`).join(' ')} M ${a} ${r} ${ribs(5).concat(b).map((at, i, all) => `Q ${((i ? all[i - 1] : a) + at) / 2} ${r + h * 0.1} ${at} ${r}`).join(' ')}`} {...line} />
          ) : (
            <path d={`M ${a} ${-r} L ${b} ${-r} M ${a} ${r} L ${b} ${r}`} {...line} strokeDasharray={product.group === 'Fabric' ? `${w * 0.09} ${w * 0.05}` : undefined} strokeWidth={product.group === 'Grease' ? 1.8 : 1.1} />
          )}
          <path d={rib(b)} {...line} />
          <ellipse cx={a} cy={0} rx={e} ry={r} {...line} />
          {product.group === 'Round metal' && ribs(3).map(at => <path key={at} d={`M ${at + e * 0.6} ${-r} Q ${at + e * 1.2} 0 ${at - e * 0.4} ${r}`} {...line} strokeWidth={0.9} />)}
          {product.group === 'Flexible' && ribs(5).map(at => <path key={at} d={rib(at)} {...line} strokeWidth={0.8} />)}
          {product.group === 'Fabric' && ribs(4).map(at => <circle key={at} cx={at + e * 0.5} cy={r * 0.35} r={Math.max(0.8, h * 0.04)} fill={ink(color)} />)}
          {product.group === 'Grease' && ribs(1).map(at => <path key={at} d={rib(at)} {...line} strokeWidth={2} />)}
        </g>
      ) : (
        <g>
          <rect x={-x} y={-r} width={e * 2.2} height={2 * r} {...line} />
          {product.group === 'Phenolic' && <rect x={-x + 2} y={-r + 2} width={e * 2.2 - 4} height={2 * r - 4} {...line} strokeWidth={0.9} />}
          <path d={`M ${-x + e * 2.2} ${-r} H ${x} V ${r} H ${-x + e * 2.2}`} {...line} />
          {product.group === 'Phenolic' ? (
            <path d={`M ${-x + e * 2.2} ${-r * 0.7} H ${x} M ${-x + e * 2.2} ${r * 0.7} H ${x}`} {...line} strokeWidth={0.8} strokeDasharray="2 1.5" />
          ) : (
            <path d={`M ${x * 0.35} ${-r} V ${r}`} {...line} strokeWidth={1.6} />
          )}
        </g>
      )}
    </Drawn>
  );
}

/** A run on the plan: its duct, in the colour of its air. */
export function DuctRunPicture({ run, w = TREE_W, h = TREE_H }: Size & { run: Pick<DuctRun, 'catalogId' | 'shape' | 'service'> }) {
  return <DuctPicture product={getDuctProduct(run.catalogId) ?? { group: run.shape === 'round' ? 'Round metal' : 'Rectangular', shape: run.shape }} service={run.service} w={w} h={h} />;
}

/* ---- Climate, piping and controls -------------------------------------------------------------------------------- */

/** A sun. */
export function ClimatePicture({ w = TREE_W, h = TREE_H }: Size) {
  const r = h * 0.2;
  const rays = Array.from({ length: 8 }, (_, index) => (index * Math.PI) / 4);
  const line = stroke(LOAD_CATEGORY_COLOR.lighting, 1.2);
  return (
    <Drawn w={w} h={h}>
      <circle r={r} {...line} />
      {rays.map(at => <line key={at} x1={Math.cos(at) * r * 1.5} y1={Math.sin(at) * r * 1.5} x2={Math.cos(at) * r * 2.2} y2={Math.sin(at) * r * 2.2} {...line} />)}
    </Drawn>
  );
}

/** A loop of pipe, out at the top and back at the bottom. */
export function LoopPicture({ color, w = TREE_W, h = TREE_H }: Size & { color: string }) {
  const x = w / 2 - 2;
  const y = h / 2 - 4;
  const line = stroke(color, 1.4);
  return (
    <Drawn w={w} h={h}>
      <rect x={-x} y={-y} width={2 * x} height={2 * y} rx={y * 0.6} {...line} />
      <path d={`M -2 ${-y - 2.5} L 1.5 ${-y} L -2 ${-y + 2.5} M 2 ${y - 2.5} L -1.5 ${y} L 2 ${y + 2.5}`} {...line} />
    </Drawn>
  );
}

/** A sensor's bubble, with its ISA letters. */
export function SensorPicture({ sensor, w = TREE_W, h = TREE_H }: Size & { sensor: SensorKind }) {
  const letters = ISA_LETTERS[sensor];
  return (
    <Drawn w={w} h={h}>
      <circle r={h / 2 - 1} {...stroke(MARK_COLOR.equipment, 1.1)} />
      <text textAnchor="middle" dominantBaseline="central" fontSize={letters.length > 2 ? h * 0.36 : h * 0.44} fontWeight={700} fill={ink(MARK_COLOR.equipment)}>
        {letters}
      </text>
    </Drawn>
  );
}

/* ---- System templates -------------------------------------------------------------------------------------------- */

/** What a template puts on the plan, in little: its ducts in the colour of their air, and its equipment as outlines. */
export const PackagePicture = memo(function PackagePicture({ item, w, h }: Size & { item: SystemPackage }) {
  const members = item.members.flatMap(member => {
    const product = getProduct(member.catalogId);
    if (!product) return [];
    const size = equipmentSizeM(product);
    const placed = { catalogId: member.catalogId, xM: member.planOffset.xM, yM: member.planOffset.yM, zM: 0, yawDeg: member.yawDeg ?? 0, sections: undefined } as unknown as PlacedEquipment;
    return [{ key: member.key, product, size, placed }];
  });
  const byKey = new Map(members.map(member => [member.key, member]));
  const nodes = new Map(item.nodes.map(node => [node.key, node]));
  const at = (ref: PackageRef): { x: number; y: number } | null => {
    if ('node' in ref) return nodes.get(ref.node) ?? null;
    if ('x' in ref) return ref;
    const member = byKey.get(ref.member);
    if (!member) return null;
    const port = placedPorts(member.placed).find(entry => entry.id === ref.portId);
    return (port && portWorld(member.placed, port)) ?? { x: member.placed.xM, y: member.placed.yM };
  };
  const ducts = item.ducts.flatMap(duct => {
    const from = at(duct.from);
    const to = at(duct.to);
    return from && to ? [{ service: duct.service, points: [from, ...(duct.via ?? []), to] }] : [];
  });
  const box = boxOf([...members.map(({ placed, size }) => ({ x: placed.xM, y: placed.yM, r: Math.min(size.lengthM, size.widthM) / 2 })), ...members.flatMap(({ placed, size }) => {
    const turned = Math.abs(Math.sin((placed.yawDeg * Math.PI) / 180)) > 0.7;
    const hx = (turned ? size.widthM : size.lengthM) / 2;
    const hy = (turned ? size.lengthM : size.widthM) / 2;
    return [{ x: placed.xM - hx, y: placed.yM - hy }, { x: placed.xM + hx, y: placed.yM + hy }];
  }), ...ducts.flatMap(duct => duct.points)]);
  return (
    <Fitted box={box} w={w} h={h}>
      {px => (
        <>
          {ducts.map((duct, index) => (
            <polyline key={index} points={duct.points.map(point => `${point.x},${point.y}`).join(' ')} {...stroke(SERVICE_COLOR[duct.service], 1.4)} />
          ))}
          {members.map(({ key, product, size, placed }) => {
            const least = 3 / px;
            const l = Math.max(least, size.lengthM);
            const t = Math.max(least, size.widthM);
            return <rect key={key} transform={`translate(${placed.xM} ${placed.yM}) rotate(${placed.yawDeg})`} x={-l / 2} y={-t / 2} width={l} height={t} {...stroke(terminalAirColor(product.id) ?? MARK_COLOR.equipment, 1)} fill={PLAN_COLOR.paper} />;
          })}
        </>
      )}
    </Fitted>
  );
});
