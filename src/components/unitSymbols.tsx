import { useId, type ReactNode } from 'react';
import { isTransferGrille, terminalAirColor } from '@/domain/airColors';
import { placedPorts, unitSections } from '@/domain/airUnits';
import { equipmentSizeM, getProduct, isBuiltinProduct, prototypeOf, type CatalogProduct } from '@/domain/catalog';
import { SERVICE_COLOR } from '@/domain/ductCatalog';
import { choiceOf, pictureFileOf, type PictureFile } from '@/domain/itemFiles';
import { ink, PLAN_COLOR } from '@/domain/theme';
import type { DuctService, PlacedEquipment, UnitSection, UnitSectionKind } from '@/domain/types';
import { unitLayout } from '@/domain/unitNetwork';
import { MARK_COLOR } from '@/domain/walls';
import { ControlDamper, DuctCoil, DuctFilter, PlanSymbol, PropellerFan, stroke, type PlanSymbolKind } from './hvacSymbols';

/**
 * What a whole unit looks like on the plan. No published symbol covers a packaged rooftop or a make-up air unit: drawing
 * sets show the casing and say what it is in their legend. So each unit is drawn as its true-size outline holding the
 * standard symbols of the parts that make it what it is, in the order the air meets them: filter, coil (− cooling,
 * + heating), burner, fan, heat-exchanger core, condenser fans, compressor. They come from the unit's own sections, so
 * a unit the user changes changes its symbol. With less room on screen, the parts that matter least are left out.
 *
 * Coordinates: the unit's own frame round its centre, length along x, +y up, metres. `px` is screen pixels per metre.
 */

export interface SymbolBox {
  L: number;
  W: number;
  px: number;
  color: string;
  /** The frame's turn, degrees: flames stay upright. */
  yaw: number;
}

/** Under this many pixels across, only the outline is drawn. */
const LEAST_PX = 5;

const NS = 'non-scaling-stroke' as const;

/* ---- Parts ----------------------------------------------------------------------------------------------------- */

/** Burner: a flame. Upright whatever way the unit is turned. */
function Flame({ x, y, size, color, yaw }: { x: number; y: number; size: number; color: string; yaw: number }) {
  const s = size;
  return (
    <path
      transform={`translate(${x} ${y}) rotate(${-yaw})`}
      d={`M ${0.02 * s} ${0.5 * s} C ${0.1 * s} ${0.26 * s} ${0.36 * s} ${0.12 * s} ${0.34 * s} ${-0.16 * s} C ${0.33 * s} ${-0.38 * s} ${0.16 * s} ${-0.5 * s} 0 ${-0.5 * s} C ${-0.18 * s} ${-0.5 * s} ${-0.34 * s} ${-0.37 * s} ${-0.34 * s} ${-0.15 * s} C ${-0.34 * s} ${0.04 * s} ${-0.2 * s} ${0.12 * s} ${-0.17 * s} ${0.26 * s} C ${-0.06 * s} ${0.2 * s} ${-0.02 * s} ${0.34 * s} ${0.02 * s} ${0.5 * s} Z`}
      {...stroke(color, 1.2, PLAN_COLOR.halo)}
      strokeLinejoin="round"
    />
  );
}

/** Centrifugal blower: the wheel in its scroll, the outlet toward `dir`. */
function Blower({ x, y, r, color, dir }: { x: number; y: number; r: number; color: string; dir: 1 | -1 }) {
  return (
    <g pointerEvents="none">
      <path
        d={`M ${x} ${y + r} L ${x + dir * r * 1.35} ${y + r} L ${x + dir * r * 1.35} ${y + r * 0.12} L ${x + dir * r} ${y + r * 0.12} A ${r} ${r} 0 1 ${dir > 0 ? 0 : 1} ${x} ${y + r} Z`}
        {...stroke(color, 1.2, PLAN_COLOR.halo)}
        strokeLinejoin="round"
      />
      <circle cx={x} cy={y} r={r * 0.55} {...stroke(color, 1)} />
      <circle cx={x} cy={y} r={r * 0.14} fill={ink(color)} />
    </g>
  );
}

/** Coil: a frame with its diagonal, and − for cooling or + for heating once there is room. */
function Coil({ x, y, w, h, color, px, yaw, sign }: { x: number; y: number; w: number; h: number; color: string; px: number; yaw: number; sign: -1 | 1 | 0 }) {
  const s = Math.min(w, h) * 0.17;
  const signed = sign !== 0 && Math.min(w, h) * px >= 13;
  const cx = x + w * 0.22;
  const cy = y - h * 0.26;
  return (
    <g pointerEvents="none">
      <DuctCoil x={x} y={y} h={h} length={w} color={color} piped={false} />
      {/* Level on the sheet, or a turned − would read as a bar. */}
      {signed && <path transform={`translate(${cx} ${cy}) rotate(${-yaw})`} d={`M ${-s} 0 H ${s}${sign > 0 ? ` M 0 ${-s} V ${s}` : ''}`} {...stroke(color, 1.3)} />}
    </g>
  );
}

/** Refrigerant compressor: a circle with two lines closing in the way the gas goes. */
function Compressor({ x, y, r, color }: { x: number; y: number; r: number; color: string }) {
  return (
    <g pointerEvents="none">
      <circle cx={x} cy={y} r={r} {...stroke(color, 1.1, PLAN_COLOR.halo)} />
      <line x1={x - r * 0.5} y1={y + r * 0.86} x2={x + r * 0.92} y2={y + r * 0.36} {...stroke(color, 1)} />
      <line x1={x - r * 0.5} y1={y - r * 0.86} x2={x + r * 0.92} y2={y - r * 0.36} {...stroke(color, 1)} />
    </g>
  );
}

/** Air-to-air core: a square on its corner, crossed by its plates. */
function Core({ x, y, r, color }: { x: number; y: number; r: number; color: string }) {
  return (
    <g pointerEvents="none">
      <polygon points={`${x - r},${y} ${x},${y + r} ${x + r},${y} ${x},${y - r}`} {...stroke(color, 1.2, PLAN_COLOR.halo)} strokeLinejoin="round" />
      <path d={`M ${x - r / 2} ${y + r / 2} L ${x + r / 2} ${y - r / 2} M ${x - r / 2} ${y - r / 2} L ${x + r / 2} ${y + r / 2}`} {...stroke(color, 1)} />
    </g>
  );
}

/** Finned coil along a casing edge, seen from above: a zigzag from one point to another. */
function Fins({ a, b, depth, pitch, color }: { a: [number, number]; b: [number, number]; depth: number; pitch: number; color: string }) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const steps = Math.max(4, Math.round(length / pitch / 2) * 2);
  const ux = (b[0] - a[0]) / length;
  const uy = (b[1] - a[1]) / length;
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const off = i % 2 ? depth : 0;
    return `${a[0] + ((b[0] - a[0]) * i) / steps - uy * off},${a[1] + ((b[1] - a[1]) * i) / steps + ux * off}`;
  }).join(' ');
  return <polyline points={points} {...stroke(color, 0.9)} strokeLinejoin="round" />;
}

/** A filled arrowhead at a casing connection, in the colour of its air. */
function PortArrow({ x, y, ux, uy, size, service }: { x: number; y: number; ux: number; uy: number; size: number; service: DuctService }) {
  const tip = [x + ux * size * 0.5, y + uy * size * 0.5];
  const back = [x - ux * size * 0.5, y - uy * size * 0.5];
  return <polygon points={`${tip[0]},${tip[1]} ${back[0] - uy * size * 0.5},${back[1] + ux * size * 0.5} ${back[0] + uy * size * 0.5},${back[1] - ux * size * 0.5}`} fill={ink(SERVICE_COLOR[service])} stroke={PLAN_COLOR.halo} strokeWidth={0.8} vectorEffect={NS} pointerEvents="none" />;
}

/** Baffle filters along a hood, as a row of slanted blades. */
function Baffles({ x0, x1, y0, y1, color, px }: { x0: number; x1: number; y0: number; y1: number; color: string; px: number }) {
  const count = Math.max(3, Math.min(40, Math.round(((x1 - x0) * px) / 6)));
  const step = (x1 - x0) / count;
  return (
    <g pointerEvents="none">
      <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} {...stroke(color, 0.9, PLAN_COLOR.halo)} />
      <path d={Array.from({ length: count }, (_, i) => `M ${x0 + step * i} ${y0} L ${x0 + step * (i + 1)} ${y1}`).join(' ')} {...stroke(color, 0.8)} />
    </g>
  );
}

/* ---- Air units --------------------------------------------------------------------------------------------------- */

/** What stays longest as room runs out. Dampers and mixing boxes are left to the opened diagram. */
const KEEP: Partial<Record<UnitSectionKind, number>> = { 'supply-fan': 0, 'heat-recovery': 1, 'cooling-coil': 2, 'heating-coil': 2, 'reheat-coil': 4, filter: 3, humidifier: 4 };
const LEAST_PART_PX = 11;

function Lane({ sections, x0, x1, y0, y1, dir, px, color, yaw }: { sections: readonly UnitSection[]; x0: number; x1: number; y0: number; y1: number; dir: 1 | -1 } & Pick<SymbolBox, 'px' | 'color' | 'yaw'>) {
  const room = Math.max(1, Math.floor(((x1 - x0) * px) / LEAST_PART_PX));
  const order = sections.map((section, at) => ({ section, at })).filter(entry => KEEP[entry.section.kind] != null);
  const kept = new Set([...order].sort((a, b) => KEEP[a.section.kind]! - KEEP[b.section.kind]! || a.at - b.at).slice(0, room).map(entry => entry.at));
  const parts = order.filter(entry => kept.has(entry.at)).map(entry => entry.section);
  if (dir < 0) parts.reverse();
  const slot = (x1 - x0) / Math.max(1, parts.length);
  const y = (y0 + y1) / 2;
  const h = (y1 - y0) * 0.84;
  return (
    <g pointerEvents="none">
      <line x1={x0} y1={y} x2={x1} y2={y} {...stroke(color, 0.9)} strokeOpacity={0.5} />
      {parts.map((section, index) => {
        const x = x0 + slot * (index + 0.5);
        const w = Math.min(slot * 0.72, h * 0.62);
        switch (section.kind) {
          case 'filter':
            return <DuctFilter key={section.id} x={x} y={y} h={h} length={w * 0.7} color={color} />;
          case 'cooling-coil':
            return <Coil key={section.id} x={x} y={y} w={w} h={h} color={color} px={px} yaw={yaw} sign={-1} />;
          case 'heating-coil':
          case 'reheat-coil':
            return section.medium === 'gas' ? <Flame key={section.id} x={x} y={y} size={Math.min(h, slot * 0.92)} color={color} yaw={yaw} /> : <Coil key={section.id} x={x} y={y} w={w} h={h} color={color} px={px} yaw={yaw} sign={1} />;
          case 'supply-fan':
            return <Blower key={section.id} x={x - dir * Math.min(slot * 0.38, h * 0.46) * 0.17} y={y} r={Math.min(slot * 0.38, h * 0.46)} color={color} dir={dir} />;
          case 'heat-recovery':
            return <Core key={section.id} x={x} y={y} r={Math.min(slot * 0.46, h * 0.5)} color={color} />;
          default:
            return <Coil key={section.id} x={x} y={y} w={w * 0.7} h={h} color={color} px={px} yaw={yaw} sign={0} />;
        }
      })}
    </g>
  );
}

/** Where each stream crosses the casing: ducted ports where their ducts meet it, hoods where the diagram has them. */
function casingPorts(item: Pick<PlacedEquipment, 'catalogId' | 'sections'>, L: number, W: number): { x: number; y: number; service: DuctService; role: string; out: boolean }[] {
  const portAt = getProduct(item.catalogId)?.unit?.portAt;
  const layout = unitLayout(item, L, W);
  const placed = placedPorts(item);
  return layout.ports.map(port => {
    const ducted = port.ducted ? placed.find(entry => entry.id === portAt?.[port.role]?.id) : undefined;
    const service: DuctService = port.role === 'oa' ? 'outdoor' : port.role === 'ra' ? 'return' : port.role === 'sa' ? 'supply' : 'exhaust';
    const x = ducted ? (ducted.u * L) / 2 : (port.face * L) / 2;
    const y = ducted ? (ducted.v * W) / 2 : Math.max(-W * 0.42, Math.min(W * 0.42, port.y));
    return { x, y, service, role: port.role, out: port.direction === 'out' };
  });
}

function AirUnit({ item, L, W, px, color, yaw }: SymbolBox & { item: Pick<PlacedEquipment, 'catalogId' | 'sections'> }) {
  const sections = unitSections(item);
  const ports = casingPorts(item, L, W);
  const supply = ports.find(port => port.role === 'sa');
  const dir: 1 | -1 = supply && supply.x < 0 ? -1 : 1;
  const condenser = sections.find(section => section.kind === 'condenser');
  const arrow = Math.min(10 / px, L * 0.13, W * 0.28);
  const heads = (
    <>
      {ports.map(port => {
        const onEnd = Math.abs(port.x) / L >= Math.abs(port.y) / W;
        const ux = onEnd ? Math.sign(port.x) * (port.out ? 1 : -1) : 0;
        const uy = onEnd ? 0 : Math.sign(port.y) * (port.out ? 1 : -1);
        const x = onEnd ? port.x - Math.sign(port.x) * arrow * 0.62 : port.x;
        const y = onEnd ? port.y : port.y - Math.sign(port.y) * arrow * 0.62;
        return <PortArrow key={port.role} x={x} y={y} ux={ux} uy={uy} size={arrow} service={port.service} />;
      })}
    </>
  );
  const margin = arrow * 1.35;
  const core = sections.some(section => section.kind === 'heat-recovery');
  if (core && !sections.some(section => section.kind === 'cooling-coil' || section.kind === 'heating-coil')) {
    // Energy recovery: the two streams cross in the core.
    const at = (role: string) => ports.find(port => port.role === role);
    const r = Math.min(W * 0.36, L * 0.22);
    const stream = (from: ReturnType<typeof at>, to: ReturnType<typeof at>) =>
      from && to ? (
        <g key={from.role}>
          <path d={`M ${from.x} ${from.y} L ${(from.x < 0 ? -1 : 1) * r * 0.5} ${(from.y < 0 ? -1 : 1) * r * 0.5} L 0 0`} {...stroke(SERVICE_COLOR[from.service], 1.8)} strokeLinejoin="round" />
          <path d={`M 0 0 L ${(to.x < 0 ? -1 : 1) * r * 0.5} ${(to.y < 0 ? -1 : 1) * r * 0.5} L ${to.x} ${to.y}`} {...stroke(SERVICE_COLOR[to.service], 1.8)} strokeLinejoin="round" />
        </g>
      ) : null;
    return (
      <g pointerEvents="none">
        <Core x={0} y={0} r={r} color={color} />
        {stream(at('oa'), at('sa'))}
        {stream(at('ra'), at('ea'))}
        {heads}
      </g>
    );
  }
  if (condenser) {
    // Packaged unit: the airway on the +y side, the condensing section with its fans on the −y side, as in 3D.
    const split = -W * 0.06;
    const fans = Math.max(1, Math.min(6, Math.round(condenser.fanCount ?? 1)));
    const from = -L / 2 + L * 0.12;
    const pitch = (L / 2 - from) / fans;
    const r = Math.min(pitch * 0.42, (split + W / 2) * 0.4);
    const deep = (split + W / 2) * 0.14;
    return (
      <g pointerEvents="none">
        <path d={`M ${from} ${-W / 2} V ${split} H ${L / 2}`} {...stroke(color, 1)} />
        {W * px >= 26 && <Fins a={[from, -W / 2]} b={[L / 2, -W / 2]} depth={deep} pitch={Math.max(5 / px, deep * 0.8)} color={color} />}
        {Array.from({ length: fans }, (_, i) => (
          <PropellerFan key={i} x={from + pitch * (i + 0.5)} y={(-W / 2 + deep + split) / 2} r={r} color={color} />
        ))}
        <Lane sections={sections} x0={-L / 2 + margin} x1={L / 2 - margin} y0={split} y1={W / 2} dir={dir} px={px} color={color} yaw={yaw} />
        {heads}
      </g>
    );
  }
  return (
    <g pointerEvents="none">
      <Lane sections={sections} x0={-L / 2 + margin} x1={L / 2 - margin} y0={-W / 2} y1={W / 2} dir={dir} px={px} color={color} yaw={yaw} />
      {heads}
    </g>
  );
}

/* ---- Everything else ------------------------------------------------------------------------------------------- */

function Hood({ L, W, px, color, kind }: SymbolBox & { kind: 'wall' | 'island' | 'condensate' }) {
  const lip = Math.min(0.06, W * 0.07);
  const collarL = Math.min(0.5, L * 0.22);
  const collarW = Math.min(0.32, W * 0.26);
  const inner = { x0: -L / 2 + lip, x1: L / 2 - lip };
  return (
    <g pointerEvents="none">
      {/* Overhead: the canopy's inner lip is dashed. */}
      <rect x={inner.x0} y={-W / 2 + lip} width={L - lip * 2} height={W - lip * 2} {...stroke(color, 0.9)} strokeDasharray="4 2.5" />
      {kind === 'wall' && <Baffles x0={inner.x0 + lip} x1={inner.x1 - lip} y0={W * 0.14} y1={W / 2 - lip * 1.6} color={color} px={px} />}
      {kind === 'island' &&
        [-1, 1].map(side => <Baffles key={side} x0={inner.x0 + lip} x1={inner.x1 - lip} y0={side > 0 ? W * 0.17 : -W * 0.33} y1={side > 0 ? W * 0.33 : -W * 0.17} color={color} px={px} />)}
      {kind === 'condensate' && (
        // No grease filters: the inner gutter that catches condensate.
        <rect x={-L * 0.36} y={-W * 0.36} width={L * 0.72} height={W * 0.72} {...stroke(color, 0.9)} />
      )}
      <rect x={-collarL / 2} y={-collarW / 2} width={collarL} height={collarW} {...stroke(SERVICE_COLOR.exhaust, 1.3, PLAN_COLOR.halo)} />
      <line x1={-collarL / 2} y1={collarW / 2} x2={collarL / 2} y2={-collarW / 2} {...stroke(SERVICE_COLOR.exhaust, 1.3)} />
    </g>
  );
}

/** Roof exhaust fan: curb, windband, wheel. */
function RoofFan({ L, W, color }: SymbolBox) {
  const R = Math.min(L, W) / 2;
  return (
    <g pointerEvents="none">
      <circle r={R * 0.9} {...stroke(color, 1.2, PLAN_COLOR.halo)} />
      <circle r={R * 0.78} {...stroke(color, 0.8)} />
      <path
        d={Array.from({ length: 8 }, (_, i) => {
          const a = (i * Math.PI) / 4;
          return `M ${Math.cos(a) * R * 0.3} ${Math.sin(a) * R * 0.3} L ${Math.cos(a + 0.5) * R * 0.7} ${Math.sin(a + 0.5) * R * 0.7}`;
        }).join(' ')}
        {...stroke(color, 1)}
      />
      <circle r={R * 0.16} fill={ink(color)} />
    </g>
  );
}

/** Duct fan: flanged casing along the duct, propeller, and the way the air goes. */
function InlineFan({ L, W, px, color }: SymbolBox) {
  const w = W * 0.42;
  return (
    <g pointerEvents="none">
      <path d={`M ${-L / 2 + L * 0.06} ${-w} H ${L / 2 - L * 0.06} M ${-L / 2 + L * 0.06} ${w} H ${L / 2 - L * 0.06}`} {...stroke(color, 1)} />
      <PropellerFan x={0} y={0} r={Math.min(w * 0.94, L * 0.4)} color={color} />
      {Math.min(L, W) * px >= 22 && <PortArrow x={L / 2 - 4 / px} y={0} ux={1} uy={0} size={7 / px} service="exhaust" />}
    </g>
  );
}

/** A ceiling fan would be a dot: it is never drawn smaller than this. */
const CEILING_FAN_PX = 15;
/** The least the symbol takes on screen, whatever the item's size. */
export const leastSymbolPx = (product: CatalogProduct | null | undefined) => (product?.category === 'bathroom-exhaust' ? CEILING_FAN_PX : 0);

/** Ceiling exhaust fan: an exhaust grille with a propeller in it. */
function CeilingFan({ L, W, px, color }: SymbolBox) {
  const r = Math.max(Math.min(L, W) * 0.46, CEILING_FAN_PX / 2 / px);
  return (
    <g pointerEvents="none">
      {Math.min(L, W) * px >= 18 && <path d={`M ${-L / 2} ${W / 2} L ${L / 2} ${-W / 2}`} {...stroke(color, 0.8)} />}
      <PropellerFan x={0} y={0} r={r} color={color} />
    </g>
  );
}

/** High-wall indoor unit: the back to the wall (+y), the outlet along the front, air thrown into the room. */
function HighWall({ L, W, px, color }: SymbolBox) {
  const a = Math.min(8 / px, L * 0.16);
  return (
    <g pointerEvents="none">
      <line x1={-L * 0.44} y1={-W * 0.22} x2={L * 0.44} y2={-W * 0.22} {...stroke(color, 1.2)} />
      <path d={Array.from({ length: 5 }, (_, i) => `M ${-L * 0.36 + L * 0.18 * i} ${-W * 0.05} V ${W * 0.34}`).join(' ')} {...stroke(color, 0.8)} />
      {[-0.3, 0, 0.3].map(u => (
        <PortArrow key={u} x={u * L} y={-W / 2 - a * 0.75} ux={0} uy={-1} size={a} service="supply" />
      ))}
    </g>
  );
}

/** Condensing unit: coil round three sides, propeller fans discharging up. */
function Condensing({ L, W, px, color, fans }: SymbolBox & { fans: number }) {
  const d = Math.min(L, W) * 0.1;
  const pitch = L / fans;
  const step = Math.max(5 / px, d);
  return (
    <g pointerEvents="none">
      {Math.min(L, W) * px >= 20 && (
        <>
          <Fins a={[L / 2, W / 2]} b={[-L / 2, W / 2]} depth={d} pitch={step} color={color} />
          <Fins a={[L / 2, -W / 2]} b={[L / 2, W / 2]} depth={d} pitch={step} color={color} />
          <Fins a={[-L / 2, -W / 2]} b={[L / 2, -W / 2]} depth={d} pitch={step} color={color} />
        </>
      )}
      {Array.from({ length: fans }, (_, i) => (
        <PropellerFan key={i} x={-L / 2 + pitch * (i + 0.5)} y={0} r={Math.min(pitch * 0.38, W * 0.36)} color={color} />
      ))}
    </g>
  );
}

/** Boiler: burner flame in its shell, and the flue. */
function Boiler({ L, W, color, yaw }: SymbolBox) {
  const r = Math.min(L, W) * 0.4;
  return (
    <g pointerEvents="none">
      <circle cx={0} cy={-W * 0.14} r={r} {...stroke(color, 1.1, PLAN_COLOR.halo)} />
      <Flame x={0} y={-W * 0.14} size={r * 1.35} color={color} yaw={yaw} />
      <circle cx={0} cy={W * 0.36} r={Math.min(L * 0.16, W * 0.1)} {...stroke(color, 1.1, PLAN_COLOR.halo)} />
      <circle cx={0} cy={W * 0.36} r={Math.min(L * 0.09, W * 0.06)} {...stroke(color, 0.8)} />
    </g>
  );
}

/** Air-cooled chiller: control end, compressors, and the fan deck. */
function Chiller({ L, W, color }: SymbolBox) {
  const end = L * 0.16;
  const n = Math.max(2, Math.min(8, Math.round((L - end) / Math.max(1.15, W * 0.45))));
  const w = (L - end) / n;
  const r = Math.min(w * 0.4, W * 0.21);
  return (
    <g pointerEvents="none">
      <line x1={-L / 2 + end} y1={-W / 2} x2={-L / 2 + end} y2={W / 2} {...stroke(color, 1)} />
      {[-1, 1].map(s => (
        <Compressor key={s} x={-L / 2 + end / 2} y={s * W * 0.22} r={Math.min(end * 0.38, W * 0.18)} color={color} />
      ))}
      {Array.from({ length: n }, (_, i) => [-1, 1].map(s => <PropellerFan key={`${i}${s}`} x={-L / 2 + end + w * (i + 0.5)} y={s * W * 0.24} r={r} color={color} />))}
    </g>
  );
}

/** Refrigeration rack: a row of compressors over the receiver. */
function Rack({ L, W, color }: SymbolBox) {
  const n = 5;
  const r = Math.min((L / n) * 0.36, W * 0.24);
  return (
    <g pointerEvents="none">
      <rect x={-L * 0.42} y={-W * 0.4} width={L * 0.84} height={W * 0.22} rx={W * 0.11} {...stroke(color, 1)} />
      {Array.from({ length: n }, (_, i) => (
        <Compressor key={i} x={-L / 2 + (L * (i + 0.5)) / n} y={W * 0.16} r={r} color={color} />
      ))}
    </g>
  );
}

/** Gravity hood: the throat under a hipped cap. */
function RoofHood({ L, W, color }: SymbolBox) {
  const x = L * 0.24;
  const y = W * 0.24;
  return (
    <g pointerEvents="none">
      <rect x={-x} y={-y} width={x * 2} height={y * 2} {...stroke(color, 1)} />
      <path d={[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([i, j]) => `M ${i * x} ${j * y} L ${(i * L) / 2} ${(j * W) / 2}`).join(' ')} {...stroke(color, 0.8)} />
    </g>
  );
}

function AirPath({ product, L, W, px, color, yaw }: SymbolBox & { product: CatalogProduct }) {
  const box = { x: 0, y: 0, h: W * 0.9, length: L * 0.5, color };
  const { id } = prototypeOf(product);
  if (id.startsWith('damper')) return <ControlDamper {...box} operator="gravity" />;
  if (id.startsWith('filter')) return <DuctFilter {...box} />;
  if (id === 'coil-cool') return <Coil x={0} y={0} w={L * 0.5} h={W * 0.9} color={color} px={px} yaw={yaw} sign={-1} />;
  if (id === 'coil-heat') return <Coil x={0} y={0} w={L * 0.5} h={W * 0.9} color={color} px={px} yaw={yaw} sign={1} />;
  if (id.startsWith('fan')) return <Blower x={-L * 0.06} y={0} r={Math.min(L, W) * 0.36} color={color} dir={1} />;
  return null;
}

/** The symbol's drawing for a product, or null where the plan draws it another way (terminals) or not at all. */
function symbolOf(item: Pick<PlacedEquipment, 'catalogId' | 'sections'>, product: CatalogProduct, box: SymbolBox): ReactNode {
  const { id, name } = prototypeOf(product);
  if (product.unit) return <AirUnit item={item} {...box} />;
  if (id.startsWith('hood-intake') || id.startsWith('hood-relief')) return <RoofHood {...box} />;
  if (product.category === 'kitchen-hood') return <Hood {...box} kind={id.startsWith('hood-island') ? 'island' : id.startsWith('hood-type2') ? 'condensate' : 'wall'} />;
  if (product.category === 'bathroom-exhaust') return <CeilingFan {...box} />;
  if (product.category === 'exhaust-fan') return /inline|mixed-flow|propeller/i.test(name) ? <InlineFan {...box} /> : <RoofFan {...box} />;
  if (id.startsWith('split')) return <HighWall {...box} />;
  if (id.startsWith('cu-')) return <Condensing {...box} fans={1} />;
  if (id.startsWith('boiler')) return <Boiler {...box} />;
  if (id.startsWith('chiller')) return <Chiller {...box} />;
  if (id.startsWith('co2-rack')) return <Rack {...box} />;
  if (product.category === 'air-path') return <AirPath product={product} {...box} />;
  return null;
}

/** The built-in item whose symbol the user picked for a product, or the product itself. */
export function symbolProduct(product: CatalogProduct): CatalogProduct {
  const picked = choiceOf(product.id)?.picture;
  return (picked?.from === 'item' && isBuiltinProduct(picked.id) ? getProduct(picked.id) : undefined) ?? product;
}

/** The user's own picture, in the item's footprint. A line drawing takes the plan's colour. */
export function OwnPicture({ file, L, W, color }: { file: PictureFile; L: number; W: number; color: string }) {
  const id = useId();
  const image = <image href={file.url} x={-L / 2} y={-W / 2} width={L} height={W} preserveAspectRatio="xMidYMid meet" />;
  return (
    <g transform="scale(1,-1)" pointerEvents="none">
      {file.line ? (
        <>
          <mask id={id} style={{ maskType: 'alpha' }} maskUnits="userSpaceOnUse" x={-L / 2} y={-W / 2} width={L} height={W}>
            {image}
          </mask>
          <rect x={-L / 2} y={-W / 2} width={L} height={W} fill={ink(color)} mask={`url(#${id})`} />
        </>
      ) : (
        image
      )}
    </g>
  );
}

export function UnitSymbol({ item, ...box }: SymbolBox & { item: Pick<PlacedEquipment, 'catalogId' | 'sections'> }) {
  const product = getProduct(item.catalogId);
  if (!product || Math.max(box.L, box.W) * box.px < LEAST_PX) return null;
  const own = pictureFileOf(product.id);
  if (own) return <OwnPicture file={own} L={box.L} W={box.W} color={box.color} />;
  const shown = symbolProduct(product);
  return <>{symbolOf(shown === product ? item : { catalogId: shown.id }, shown, box)}</>;
}

/** Plan symbol of an air terminal (ASHRAE 134 / plan conventions). Everything else has its own, above. */
export function terminalSymbol(product: CatalogProduct | null | undefined, plain = false): PlanSymbolKind {
  if (!product || (!plain && pictureFileOf(product.id))) return 'none';
  const shown = plain ? product : symbolProduct(product);
  if (shown.category === 'air-terminal') {
    const { id } = prototypeOf(shown);
    if (isTransferGrille(id)) return 'none';
    if (id.startsWith('diff')) return 'supply-outlet';
    if (id.startsWith('grille-ret')) return 'return-inlet';
    if (id.startsWith('grille')) return 'exhaust-inlet';
    if (id.startsWith('louver')) return 'louver';
  }
  return 'none';
}

/** The size of a picture in a list row, pixels. */
export const ICON_W = 32;
export const ICON_H = 20;

/**
 * The same symbol as a picture on its own, for the Catalogue, the Library and the inspector. A larger one shows more of
 * the unit's parts. `item` is a placed unit, with its own sections; `plain` leaves out a picture the user picked.
 */
export function ProductSymbol({ product, item, w = ICON_W, h = ICON_H, plain = false }: { product: CatalogProduct; item?: Pick<PlacedEquipment, 'catalogId' | 'sections'>; w?: number; h?: number; plain?: boolean }) {
  const size = equipmentSizeM(product);
  const L = Math.max(size.lengthM, 0.05);
  const W = Math.max(size.widthM, 0.05);
  // Port arrows reach a little past the outline of a unit, in proportion to it.
  const room = product.unit && w > ICON_W ? 0.86 : 1;
  const px = Math.min((w - 3) / L, (h - 3) / W) * room;
  const terminal = terminalSymbol(product, plain);
  const color = terminalAirColor(product.id) ?? MARK_COLOR.equipment;
  const own = plain ? null : pictureFileOf(product.id);
  const shown = plain ? product : symbolProduct(product);
  const transfer = !own && isTransferGrille(shown.id);
  const drawn = own ? (
    <OwnPicture file={own} L={L} W={W} color={color} />
  ) : terminal === 'none' ? symbolOf(shown === product && item ? item : { catalogId: shown.id }, shown, { L, W, px, color, yaw: 0 }) : <PlanSymbol kind={terminal} x0={-L / 2} x1={L / 2} y0={-W / 2} y1={W / 2} color={color} />;
  return (
    <svg className="product-symbol" width={w} height={h} viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`} aria-hidden="true">
      {transfer ? (
        <TransferGrille w={w} h={h} color={color} />
      ) : (
        <g transform={`scale(${px} ${-px})`}>
          {!own && <rect x={-L / 2} y={-W / 2} width={L} height={W} {...stroke(color, 1)} />}
          {drawn}
        </g>
      )}
    </svg>
  );
}

/** As on the plan: a slotted face in the door, and an arrow through it to the side the air goes to. Pixels. */
function TransferGrille({ w, h, color }: { w: number; h: number; color: string }) {
  const l = Math.min(w * 0.8, h * 1.3);
  const t = h * 0.12;
  const a = h * 0.14;
  return (
    <g>
      <rect x={-l / 2} y={-t} width={l} height={t * 2} {...stroke(color, 1)} />
      {[-0.3, 0, 0.3].map(u => (
        <line key={u} x1={u * l} y1={-t} x2={u * l} y2={t} {...stroke(color, 1)} />
      ))}
      <line x1={0} y1={h * 0.42} x2={0} y2={-h * 0.4} {...stroke(color, 1.4)} />
      <polyline points={`${-a},${-h * 0.4 + a} 0,${-h * 0.42} ${a},${-h * 0.4 + a}`} {...stroke(color, 1.4)} />
    </g>
  );
}
