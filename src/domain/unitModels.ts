/**
 * What each piece of equipment looks like in 3D, as plain data: a list of parts (cabinets, doors, coils, fans, hoods,
 * pipes) in the item's own metres. x runs along its length, y across its width, z up from its underside, with the
 * origin at the centre of the footprint. Parts stay inside the catalogue's stated size, so a model never takes more
 * room than the plan shows, and the clash check can use the plain envelope.
 *
 * The models are generic for the kind of unit (a packaged rooftop, an upblast fan), not a manufacturer's drawing.
 * Where the plan shows something (the intake at the −x end, condenser fans on the −y side), the model agrees with it.
 */
import { unitSections } from './airUnits';
import { equipmentSizeM, getProduct, isBuiltinProduct, kindId, type CatalogProduct } from './catalog';
import { choiceOf, modelFileOf, modelMeshes, modelParts } from './itemFiles';
import type { PlacedEquipment, UnitSectionKind } from './types';
import { unitLayout } from './unitNetwork';

export type V3 = [number, number, number];

/** What a part is made of. The colour and finish in each theme are in SCENE_LOOK (sceneLook.ts). */
export type UnitMaterial =
  | 'cabinet' // painted steel casing
  | 'panel' // doors and access panels, a shade lighter
  | 'base' // curbs, rails and trim
  | 'galvanized'
  | 'stainless'
  | 'aluminum'
  | 'coil' // finned coils and filters
  | 'dark' // openings and gaps
  | 'motor' // motors, fan blades, compressors
  | 'white' // indoor plastic and enamel
  | 'charcoal' // plant casings
  | 'copper' // refrigerant and coil pipes
  | 'gas' // gas piping
  | 'screen' // displays and sight glasses
  // Loads (loadModels.ts) also use:
  | 'iron' // cast iron grates, pans, black enamel
  | 'glass' // see-through doors
  | 'glow' // hot elements and embers
  | 'flame' // gas burners
  | 'lamp' // lit light fixtures
  | 'wood'
  | 'food'
  | 'greens'
  | 'knob' // red knobs and handles
  | 'linen' // white cloth
  | 'sand' // beige cloth
  | 'slate' // dark cloth
  | 'brick' // red-brown cloth
  | 'denim'
  | 'skinA'
  | 'skinB'
  | 'skinC'
  | 'hair'
  // Doors and windows (buildingScene.ts) also use:
  | 'frame' // window and glass wall frames
  | 'glazing' // tinted window glass
  | 'doorPaint' // painted metal leaves
  | 'doorFrame'
  // The site (outdoorScene.ts) also uses:
  | 'leaf' // tree leaves; with 'leafDark' and 'needle' only on 'leaves' parts
  | 'leafDark' // shrub and hedge leaves
  | 'leafCore' // the dark inside of a hedge
  | 'needle'
  | 'bark' // only on 'tube' parts
  | 'tyre'
  | 'carGlass'
  | 'air'; // the piece's own colour: the air it handles, or a load's category

/** One card: its middle, its half sides, the way it is lit, how light it is (1 is as drawn), and which of four sprays. */
export interface LeafCard {
  at: V3;
  u: V3;
  v: V3;
  n: V3;
  tone: number;
  tile: number;
  /** How light its −v edge is against its +v edge: boughs are darker at the trunk. */
  inner?: number;
}

export type UnitPart = { m: UnitMaterial; rot?: V3 } & (
  | { k: 'box'; c: V3; s: V3; bevel?: number; edge?: boolean }
  | { k: 'cyl'; c: V3; r: number; r2?: number; h: number; axis?: 'x' | 'y' | 'z' }
  | { k: 'ring'; c: V3; r: number; tube: number }
  /** A profile turned about the vertical axis: [radius, height] points. */
  | { k: 'lathe'; c: V3; profile: [number, number][]; scale?: V3 }
  | { k: 'ball'; c: V3; r: number; scale?: V3 }
  /** A rounded bar from a to b, r thick at a and r2 at b. */
  | { k: 'limb'; a: V3; b: V3; r: number; r2?: number }
  /** A bent, tapered bar through points, with its thickness at each. */
  | { k: 'tube'; path: V3[]; radii: number[]; sides: number }
  /** Foliage: flat cards that each carry a spray of leaves (`foliageTextures.ts`). */
  | { k: 'leaves'; cards: LeafCard[]; tint: V3 }
  /** An outline in the x–z plane pushed along y, or in the y–z plane pushed along x. */
  | { k: 'prism'; plane: 'xz' | 'yz'; outline: [number, number][]; from: number; to: number; edge?: boolean }
  /** Triangles of a user's own model (`itemFiles.ts`); `tint` is the file's colour. */
  | { k: 'mesh'; position: Float32Array; normal: Float32Array; tint?: string }
);

export interface UnitModel {
  /** Same key, same geometry: the renderer builds each one once. */
  key: string;
  parts: UnitPart[];
}

export const range = (n: number) => Array.from({ length: Math.max(0, n) }, (_, index) => index);

/** A box from its two corners. */
export function slab(m: UnitMaterial, a: V3, b: V3, extra: { bevel?: number; edge?: boolean } = {}): UnitPart {
  return {
    k: 'box',
    m,
    c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
    s: [Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2])],
    ...extra,
  };
}

/** A face of a casing: which side, and its flat coordinate. `at(u, z, out)` gives the point `out` metres off it. */
export interface Face {
  axis: 'x' | 'y';
  sign: 1 | -1;
  flat: number;
}

/** A thin box on a face, from u0 to u1 along it and z0 to z1 up, from `inset` behind to `proud` in front. */
export function onFace(face: Face, m: UnitMaterial, u0: number, u1: number, z0: number, z1: number, proud: number, extra: { bevel?: number; edge?: boolean; inset?: number } = {}): UnitPart {
  const { inset = 0.004, ...rest } = extra;
  const a = face.flat - face.sign * inset;
  const b = face.flat + face.sign * proud;
  return face.axis === 'y' ? slab(m, [u0, a, z0], [u1, b, z1], rest) : slab(m, [a, u0, z0], [b, u1, z1], rest);
}

/** An access door: a raised panel with two latches. */
export function door(face: Face, u0: number, u1: number, z0: number, z1: number, m: UnitMaterial = 'panel'): UnitPart[] {
  const g = 0.02;
  if (u1 - u0 < 0.12 || z1 - z0 < 0.12) return [];
  const latch = u1 - g - 0.05;
  const h = Math.min(0.09, (z1 - z0) * 0.16);
  return [
    onFace(face, 'dark', u0 + g * 0.5, u1 - g * 0.5, z0 + g * 0.5, z1 - g * 0.5, 0.002),
    onFace(face, m, u0 + g, u1 - g, z0 + g, z1 - g, 0.014, { edge: true }),
    ...[0.28, 0.72].map(t => onFace(face, 'base', latch - 0.02, latch + 0.005, z0 + (z1 - z0) * t - h / 2, z0 + (z1 - z0) * t + h / 2, 0.03)),
  ];
}

/** Horizontal louvre blades over a dark opening, with a frame. */
export function louvre(face: Face, u0: number, u1: number, z0: number, z1: number, blade: UnitMaterial = 'base', pitch = 0.055): UnitPart[] {
  const count = Math.max(2, Math.min(24, Math.round((z1 - z0) / pitch)));
  const step = (z1 - z0) / count;
  return [
    onFace(face, 'dark', u0, u1, z0, z1, 0.003),
    ...range(count).map(i => onFace(face, blade, u0, u1, z0 + step * (i + 0.18), z0 + step * (i + 0.62), 0.016)),
    ...frame(face, u0, u1, z0, z1, 0.02, blade),
  ];
}

/** A finned coil behind a wire guard. */
export function coil(face: Face, u0: number, u1: number, z0: number, z1: number, trim: UnitMaterial = 'cabinet'): UnitPart[] {
  const bars = Math.max(2, Math.min(40, Math.round((u1 - u0) / 0.045)));
  const rows = Math.max(2, Math.min(14, Math.round((z1 - z0) / 0.11)));
  return [
    onFace(face, 'coil', u0, u1, z0, z1, 0.004),
    ...range(bars - 1).map(i => onFace(face, 'dark', u0 + ((u1 - u0) * (i + 1)) / bars - 0.005, u0 + ((u1 - u0) * (i + 1)) / bars + 0.005, z0, z1, 0.007)),
    ...range(rows - 1).map(i => onFace(face, 'base', u0, u1, z0 + ((z1 - z0) * (i + 1)) / rows - 0.003, z0 + ((z1 - z0) * (i + 1)) / rows + 0.003, 0.012)),
    ...frame(face, u0, u1, z0, z1, 0.03, trim),
  ];
}

export function frame(face: Face, u0: number, u1: number, z0: number, z1: number, w: number, m: UnitMaterial): UnitPart[] {
  return [
    onFace(face, m, u0 - w, u1 + w, z0 - w, z0, 0.02),
    onFace(face, m, u0 - w, u1 + w, z1, z1 + w, 0.02),
    onFace(face, m, u0 - w, u0, z0, z1, 0.02),
    onFace(face, m, u1, u1 + w, z0, z1, 0.02),
  ];
}

/** A condenser fan on a flat top at z: venturi ring, dark throat, blades, hub and a wire guard, `h` tall in all. */
function topFan(x: number, y: number, z: number, r: number, h = 0.06): UnitPart[] {
  return [
    { k: 'lathe', m: 'base', c: [x, y, z], profile: [[r * 1.1, 0], [r * 1.1, h * 0.35], [r * 1.02, h * 0.8], [r * 0.96, h * 0.8], [r * 0.96, 0]] },
    { k: 'cyl', m: 'dark', c: [x, y, z + h * 0.08], r: r * 0.97, h: h * 0.16 },
    ...range(5).map(
      (i): UnitPart => {
        const a = (i * Math.PI * 2) / 5;
        return { k: 'box', m: 'motor', c: [x + Math.cos(a) * r * 0.52, y + Math.sin(a) * r * 0.52, z + h * 0.34], s: [r * 0.8, r * 0.34, h * 0.08], rot: [0.16, 0, a] };
      },
    ),
    { k: 'cyl', m: 'motor', c: [x, y, z + h * 0.4], r: r * 0.2, h: h * 0.4 },
    ...[0.3, 0.52, 0.74, 0.95].map((t): UnitPart => ({ k: 'ring', m: 'base', c: [x, y, z + h * 0.88], r: r * t, tube: Math.min(0.007, h * 0.1) })),
    ...range(4).map(
      (i): UnitPart => ({ k: 'box', m: 'base', c: [x, y, z + h * 0.84], s: [r * 1.92, 0.008, h * 0.1], rot: [0, 0, (i * Math.PI) / 4] }),
    ),
  ];
}

/** A weather hood on the −x end: sloped top, open underside with a screen. `x` is its outer lip. */
function endHood(x: number, xWall: number, y0: number, y1: number, z0: number, z1: number, m: UnitMaterial): UnitPart[] {
  const lip = z0 + (z1 - z0) * 0.22;
  return [
    { k: 'prism', m, plane: 'xz', outline: [[xWall, z0 + 0.02], [xWall, z1], [x, lip + 0.03], [x, z0 + 0.02]], from: y0, to: y1, edge: true },
    slab('dark', [x + 0.015, y0 + 0.015, z0 + 0.005], [xWall, y1 - 0.015, z0 + 0.022]),
    // The lip and the bird screen show from the side and the end.
    slab('base', [x - 0.002, y0, z0], [x + 0.014, y1, z0 + 0.03]),
    ...range(6).map(i => slab('base', [x + 0.002 - 0.004, y0 + ((y1 - y0) * (i + 0.5)) / 6 - 0.004, z0 + 0.03], [x, y0 + ((y1 - y0) * (i + 0.5)) / 6 + 0.004, lip + 0.02])),
  ];
}

export interface Size {
  L: number;
  W: number;
  H: number;
}

interface Options {
  fans: number;
  oaHood: boolean;
  eaHood: boolean;
  /** Sections along the unit, in plan order (air handlers). */
  sections: { kind: UnitSectionKind; x: number }[];
}

/** A cabinet on a base rail, with a lid that overhangs a little. Returns its parts and its faces. */
function casing(x0: number, x1: number, W: number, z0: number, z1: number, m: UnitMaterial): { parts: UnitPart[]; front: Face; back: Face; end: Face; start: Face } {
  const y = W / 2 - 0.03;
  return {
    parts: [
      slab(m, [x0, -y, z0], [x1, y, z1 - 0.03], { bevel: 0.012 }),
      slab(m, [x0 - 0.0, -W / 2 + 0.008, z1 - 0.045], [x1, W / 2 - 0.008, z1], { bevel: 0.012, edge: true }),
    ],
    front: { axis: 'y', sign: -1, flat: -y },
    back: { axis: 'y', sign: 1, flat: y },
    end: { axis: 'x', sign: 1, flat: x1 },
    start: { axis: 'x', sign: -1, flat: x0 },
  };
}

/** A pipe run through points along the axes. */
export function pipe(m: UnitMaterial, r: number, points: V3[]): UnitPart[] {
  return points.slice(1).flatMap((b, i): UnitPart[] => {
    const a = points[i];
    const axis = Math.abs(b[0] - a[0]) > 1e-6 ? 'x' : Math.abs(b[1] - a[1]) > 1e-6 ? 'y' : 'z';
    const h = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]) + Math.abs(b[2] - a[2]);
    return [{ k: 'cyl', m, c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], r, h: h + r, axis }];
  });
}

/** Packaged rooftop: economizer and relief hoods at the return end, doors, condenser coil and fans on the −y side. */
function rooftop({ L, W, H }: Size, { fans }: Options): UnitPart[] {
  const curb = 0.1;
  const fanH = 0.07;
  const top = H - fanH;
  const hood = Math.min(0.34, L * 0.17);
  const x0 = -L / 2 + hood;
  // A narrow inset at the far end keeps door latches and the supply collar inside the envelope.
  const x1 = L / 2 - 0.02;
  const body = casing(x0, x1, W, curb, top, 'cabinet');
  const z0 = curb + 0.07;
  const z1 = top - 0.09;
  const mid = x0 + (x1 - x0) * 0.42;
  const parts: UnitPart[] = [
    slab('base', [-L / 2 + hood * 0.5, -W / 2 + 0.05, 0], [L / 2 - 0.05, W / 2 - 0.05, curb], { edge: true }),
    ...body.parts,
    // Standing seams across the lid, and the supply end's panel.
    ...[0.14, 0.32].map(t => slab('base', [x0 + (x1 - x0) * t - 0.006, -W / 2 + 0.012, top - 0.01], [x0 + (x1 - x0) * t + 0.006, W / 2 - 0.012, top + 0.004])),
    onFace(body.end, 'panel', -W * 0.36, W * 0.36, z0, z1, 0.012, { edge: true }),
    // Condenser coil on the −y side, beside the main airway.
    ...coil(body.front, mid + 0.05, x1 - 0.07, z0 + 0.02, z1 - 0.02),
    ...door(body.front, x0 + 0.02, mid - 0.03, z0, z1),
    // Filter, control, blower and heat doors on the +y side.
    ...door(body.back, x0 + 0.02, x0 + (x1 - x0) * 0.27, z0, z1),
    ...door(body.back, x0 + (x1 - x0) * 0.27, x0 + (x1 - x0) * 0.56, z0, z1),
    ...door(body.back, x0 + (x1 - x0) * 0.56, x1 - 0.04, z0 + (z1 - z0) * 0.45, z1),
    ...louvre(body.back, x0 + (x1 - x0) * 0.62, x1 - 0.1, z0 + 0.04, z0 + (z1 - z0) * 0.36, 'cabinet', 0.045),
    // Economizer hood (outdoor air) and the smaller barometric relief hood.
    ...endHood(-L / 2 + 0.004, x0 + 0.005, W * 0.06, W / 2 - 0.05, curb + (top - curb) * 0.3, top - 0.1, 'cabinet'),
    ...endHood(-L / 2 + hood * 0.35, x0 + 0.005, -W / 2 + 0.07, -W * 0.02, curb + (top - curb) * 0.42, top - 0.22, 'cabinet'),
    // Gas line along the base, its valve, and the disconnect.
    ...pipe('gas', 0.016, [[x1 - 0.28, W / 2 - 0.02, curb + 0.03], [x1 - 0.1, W / 2 - 0.02, curb + 0.03]]),
    slab('gas', [x1 - 0.24, W / 2 - 0.03, curb + 0.01], [x1 - 0.2, W / 2, curb + 0.06]),
    onFace(body.front, 'base', x0 + 0.1, x0 + 0.22, z0 + (z1 - z0) * 0.5, z0 + (z1 - z0) * 0.5 + 0.2, 0.026, { edge: true }),
    onFace(body.front, 'white', x0 + 0.28, x0 + 0.4, z1 - 0.12, z1 - 0.06, 0.018),
  ];
  const count = Math.max(1, Math.min(6, fans));
  const a = mid - 0.02;
  const b = x1 - 0.05;
  const pitch = (b - a) / count;
  const r = Math.min(pitch * 0.42, W * 0.27);
  range(count).forEach(i => parts.push(...topFan(a + pitch * (i + 0.5), -W / 2 + r * 1.1 + 0.07, top, r, fanH)));
  return parts;
}

/** Direct-fired make-up air: a filtered intake hood, burner and blower sections, and the gas train on the side. */
function makeupAir({ L, W, H }: Size): UnitPart[] {
  const rail = 0.1;
  const hood = L * 0.24;
  const x0 = -L / 2 + hood;
  const x1 = L / 2 - 0.02;
  const body = casing(x0, x1, W, rail, H, 'galvanized');
  const z0 = rail + 0.07;
  const z1 = H - 0.1;
  const a = x0 + (x1 - x0) * 0.46;
  return [
    slab('base', [-L / 2 + hood * 0.55, -W / 2 + 0.04, 0], [L / 2 - 0.04, -W / 2 + 0.14, rail]),
    slab('base', [-L / 2 + hood * 0.55, W / 2 - 0.14, 0], [L / 2 - 0.04, W / 2 - 0.04, rail]),
    slab('dark', [x0 + 0.02, -W / 2 + 0.14, 0.02], [x1 - 0.02, W / 2 - 0.14, rail]),
    ...body.parts,
    // Intake hood with mesh filters in its sloped face.
    { k: 'prism', m: 'galvanized', plane: 'xz', outline: [[x0 + 0.005, rail + 0.16], [x0 + 0.005, H - 0.06], [x0 - hood * 0.5, H - 0.06], [-L / 2, rail + 0.4], [-L / 2, rail + 0.16]], from: -W / 2 + 0.04, to: W / 2 - 0.04, edge: true },
    ...range(3).map((i): UnitPart => {
      const run = hood * 0.5;
      const rise = H - 0.06 - (rail + 0.4);
      const length = Math.hypot(run, rise);
      const w = (W - 0.16) / 3;
      return { k: 'box', m: 'coil', c: [-L / 2 + run / 2 - 0.0, -W / 2 + 0.08 + w * (i + 0.5), rail + 0.4 + rise / 2], s: [0.012, w - 0.04, length * 0.86], rot: [0, Math.atan2(run, rise), 0] };
    }),
    ...door(body.front, x0 + 0.03, a - 0.02, z0, z1, 'galvanized'),
    ...door(body.front, a + 0.02, x1 - 0.05, z0, z1, 'galvanized'),
    ...door(body.back, x0 + 0.03, a - 0.02, z0, z1, 'galvanized'),
    ...louvre(body.back, a + 0.12, x1 - 0.16, z0 + 0.12, z0 + (z1 - z0) * 0.42, 'galvanized'),
    // Burner sight glass, control cabinet and gas train.
    { k: 'cyl', m: 'base', c: [a - 0.2, -W / 2 + 0.018, z0 + (z1 - z0) * 0.72], r: 0.055, h: 0.03, axis: 'y' },
    { k: 'cyl', m: 'screen', c: [a - 0.2, -W / 2 + 0.008, z0 + (z1 - z0) * 0.72], r: 0.036, h: 0.018, axis: 'y' },
    onFace(body.front, 'cabinet', x1 - 0.5, x1 - 0.14, z0 + (z1 - z0) * 0.45, z1 - 0.08, 0.028, { edge: true }),
    ...pipe('gas', 0.018, [[x0 + 0.1, -W / 2 + 0.02, rail + 0.03], [a + 0.1, -W / 2 + 0.02, rail + 0.03], [a + 0.1, -W / 2 + 0.02, rail + 0.2]]),
    ...[0.3, 0.6].map(t => slab('gas', [x0 + (a - x0) * t, -W / 2 + 0.0, rail + 0.0], [x0 + (a - x0) * t + 0.07, -W / 2 + 0.042, rail + 0.075])),
  ];
}

/** Centrifugal upblast: a curb base, a spun-aluminium windband open to the sky, and the motor dome inside it. */
function upblast({ L, W, H }: Size): UnitPart[] {
  const R = Math.min(L, W) / 2;
  const curb = H * 0.2;
  return [
    slab('galvanized', [-L / 2 + 0.06, -W / 2 + 0.06, 0], [L / 2 - 0.06, W / 2 - 0.06, curb], { edge: true }),
    slab('aluminum', [-L / 2 + 0.02, -W / 2 + 0.02, curb - 0.03], [L / 2 - 0.02, W / 2 - 0.02, curb + 0.02], { bevel: 0.012, edge: true }),
    { k: 'lathe', m: 'aluminum', c: [0, 0, 0], profile: [[R * 0.62, curb + 0.02], [R * 0.56, H * 0.36], [R * 0.62, H * 0.42], [R * 0.86, H * 0.5], [R * 0.97, H * 0.62], [R, H * 0.8], [R * 0.985, H * 0.82], [R * 0.93, H * 0.8], [R * 0.9, H * 0.62], [R * 0.6, H * 0.5]] },
    { k: 'cyl', m: 'dark', c: [0, 0, H * 0.52], r: R * 0.88, h: 0.02 },
    ...range(10).map((i): UnitPart => {
      const a = (i * Math.PI * 2) / 10;
      return { k: 'box', m: 'motor', c: [Math.cos(a) * R * 0.68, Math.sin(a) * R * 0.68, H * 0.55], s: [R * 0.32, 0.012, H * 0.07], rot: [0, 0, a + 0.5] };
    }),
    { k: 'lathe', m: 'aluminum', c: [0, 0, 0], profile: [[R * 0.52, H * 0.53], [R * 0.52, H * 0.82], [R * 0.47, H * 0.92], [R * 0.32, H * 0.985], [0, H]] },
    { k: 'ring', m: 'base', c: [0, 0, H * 0.6], r: R * 0.525, tube: 0.008 },
    // Grease drain box.
    slab('stainless', [-0.09, -W / 2, curb * 0.3], [0.09, -W / 2 + 0.07, curb * 0.85], { edge: true }),
    ...pipe('stainless', 0.015, [[0.18, -W / 2 + 0.04, curb * 0.6], [0.09, -W / 2 + 0.04, curb * 0.6]]),
  ];
}

/** Square inline fan, air along x: a galvanized box with flanges, an access panel and the motor on its side. */
function inlineFan({ L, W, H }: Size): UnitPart[] {
  const h = H * 0.46;
  const w = W * 0.4;
  const cz = H * 0.5;
  const face: Face = { axis: 'y', sign: -1, flat: -w };
  return [
    slab('galvanized', [-L / 2 + 0.02, -w, cz - h + 0.02], [L / 2 - 0.02, w, cz + h - 0.02], { edge: true }),
    ...[-1, 1].map(s => slab('galvanized', [s * (L / 2 - 0.025), -w - 0.02, cz - h], [s * (L / 2), w + 0.02, cz + h], { edge: true })),
    ...door(face, -L * 0.36, L * 0.36, cz - h * 0.75, cz + h * 0.75, 'galvanized'),
    { k: 'cyl', m: 'motor', c: [0, w + W * 0.045, cz], r: h * 0.45, h: W * 0.09, axis: 'y' },
    slab('base', [-0.05, w, cz + h * 0.5], [0.07, w + W * 0.08, cz + h * 0.8]),
    ...[-1, 1].map(s => slab('base', [s * L * 0.3 - 0.015, -w - 0.015, cz + h - 0.03], [s * L * 0.3 + 0.015, w + 0.015, cz + h - 0.005])),
  ];
}

/** Ceiling exhaust fan: a housing in the ceiling with a slotted white grille below. */
function bathFan({ L, W, H }: Size): UnitPart[] {
  const g = Math.min(0.028, H * 0.2);
  return [
    slab('galvanized', [-L * 0.4, -W * 0.4, g], [L * 0.4, W * 0.4, H], { edge: true }),
    slab('white', [-L / 2, -W / 2, 0.004], [L / 2, W / 2, g], { bevel: 0.008, edge: true }),
    ...range(7).map(i => slab('dark', [-L * 0.36, -W * 0.36 + (W * 0.72 * (i + 0.2)) / 7, 0], [L * 0.36, -W * 0.36 + (W * 0.72 * (i + 0.55)) / 7, 0.006])),
    { k: 'cyl', m: 'galvanized', c: [L * 0.43, 0, H * 0.6], r: Math.min(0.05, H * 0.25), h: L * 0.1, axis: 'x' },
  ];
}

/** Baffle filters under a hood, in a row along x, between y0 and y1 at height z. */
function baffles(L: number, y0: number, y1: number, z: number): UnitPart[] {
  const count = Math.max(2, Math.round((L - 0.1) / 0.5));
  const w = (L - 0.1) / count;
  return range(count).flatMap(i => {
    const a = -L / 2 + 0.05 + w * i;
    return [
      slab('dark', [a + 0.01, y0, z], [a + w - 0.01, y1, z + 0.01]),
      ...range(7).map(j => slab('stainless', [a + 0.02 + ((w - 0.04) * (j + 0.12)) / 7, y0 + 0.01, z - 0.02], [a + 0.02 + ((w - 0.04) * (j + 0.72)) / 7, y1 - 0.01, z])),
    ];
  });
}

/** The lower lip of a hood, open underneath: four thin skirts round the footprint. */
function skirt(L: number, W: number, z1: number): UnitPart[] {
  const t = 0.02;
  return [
    slab('stainless', [-L / 2, -W / 2, 0], [L / 2, -W / 2 + t, z1], { edge: true }),
    slab('stainless', [-L / 2, W / 2 - t, 0], [L / 2, W / 2, z1], { edge: true }),
    slab('stainless', [-L / 2, -W / 2 + t, 0], [-L / 2 + t, W / 2 - t, z1], { edge: true }),
    slab('stainless', [L / 2 - t, -W / 2 + t, 0], [L / 2, W / 2 - t, z1], { edge: true }),
  ];
}

/** Stainless canopy. Wall hoods slope at the front (−y, the back against the wall); island hoods on both sides. */
function canopyHood({ L, W, H }: Size, kind: 'wall' | 'island' | 'condensate'): UnitPart[] {
  const lip = H * (kind === 'condensate' ? 0.16 : 0.22);
  const collar = H * 0.14;
  const roof = H - collar;
  const front: [number, number][] = kind === 'condensate' ? [[-W / 2, lip], [-W * 0.3, roof]] : [[-W / 2, lip], [-W / 2, H * 0.36], [-W * 0.14, roof]];
  const back: [number, number][] = kind === 'wall' ? [[W / 2, roof], [W / 2, lip]] : front.map(([y, z]): [number, number] => [-y, z]).reverse();
  const parts: UnitPart[] = [
    { k: 'prism', m: 'stainless', plane: 'yz', outline: [...front, ...back], from: -L / 2, to: L / 2, edge: true },
    ...skirt(L, W, lip),
    slab('galvanized', [-Math.min(0.3, L * 0.16), -W * 0.1, roof - 0.01], [Math.min(0.3, L * 0.16), W * 0.1, H], { edge: true }),
  ];
  if (kind === 'condensate') {
    parts.push(slab('dark', [-L / 2 + 0.04, -W / 2 + 0.04, lip - 0.02], [L / 2 - 0.04, W / 2 - 0.04, lip]));
  } else {
    const row: [number, number][] = kind === 'wall' ? [[0.02, W / 2 - 0.06]] : [[-W * 0.28, -0.02], [0.02, W * 0.28]];
    row.forEach(([a, b]) => parts.push(...baffles(L, a, b, lip - 0.015)));
    // Vapour-proof lights.
    range(Math.max(1, Math.round(L / 1.2))).forEach(i => {
      const n = Math.max(1, Math.round(L / 1.2));
      parts.push({ k: 'cyl', m: 'screen', c: [-L / 2 + (L * (i + 0.5)) / n, -W * 0.36, lip - 0.03], r: 0.06, h: 0.05 });
    });
    // Seams on the front, and the fire-suppression box at one end.
    range(Math.max(0, Math.round(L / 1.22) - 1)).forEach(i => {
      const n = Math.round(L / 1.22);
      const x = -L / 2 + (L * (i + 1)) / n;
      parts.push(slab('base', [x - 0.004, -W / 2 - 0.0, 0], [x + 0.004, -W / 2 + 0.02, H * 0.36]));
    });
  }
  return parts;
}

/** Energy recovery ventilator: cabinet, two service doors, weather hoods where it takes or throws air itself. */
function erv({ L, W, H }: Size, { oaHood, eaHood }: Options): UnitPart[] {
  const rail = Math.min(0.1, H * 0.12);
  const hood = oaHood || eaHood ? Math.min(0.28, L * 0.2) : 0.02;
  const x0 = -L / 2 + hood;
  const x1 = L / 2 - 0.02;
  const body = casing(x0, x1, W, rail, H, 'cabinet');
  const z0 = rail + 0.05;
  const z1 = H - 0.08;
  const mid = (x0 + x1) / 2;
  const hz0 = rail + (H - rail) * 0.42;
  const parts: UnitPart[] = [
    slab('base', [-L / 2 + hood * 0.6, -W / 2 + 0.05, 0], [L / 2 - 0.05, W / 2 - 0.05, rail], { edge: true }),
    ...body.parts,
    ...door(body.front, x0 + 0.02, mid, z0, z1),
    ...door(body.front, mid, x1 - 0.02, z0, z1),
    ...door(body.back, x0 + 0.02, mid, z0, z1),
    ...louvre(body.back, mid + 0.06, x1 - 0.1, z0 + 0.05, z0 + (z1 - z0) * 0.3, 'cabinet', 0.04),
    onFace(body.front, 'white', mid + 0.06, mid + 0.06 + Math.min(0.14, L * 0.12), z1 - 0.1, z1 - 0.05, 0.018),
    onFace(body.end, 'base', -0.06, 0.06, z0 + 0.05, z0 + Math.min(0.22, (z1 - z0) * 0.4), 0.018, { edge: true }),
  ];
  if (oaHood) parts.push(...endHood(-L / 2 + 0.004, x0 + 0.005, W * 0.04, W / 2 - 0.04, hz0, z1, 'cabinet'));
  if (eaHood) parts.push(...endHood(-L / 2 + 0.004, x0 + 0.005, -W / 2 + 0.04, -W * 0.04, hz0, z1, 'cabinet'));
  return parts;
}

/** High-wall indoor unit: white shell, air out of the slot at the lower front (−y), back to the wall. */
function highWall({ L, W, H }: Size): UnitPart[] {
  return [
    {
      k: 'prism',
      m: 'white',
      plane: 'yz',
      outline: [[W / 2, 0.01], [W / 2, H], [-W * 0.28, H], [-W * 0.46, H * 0.9], [-W / 2, H * 0.72], [-W / 2, H * 0.34], [-W * 0.4, H * 0.16], [-W * 0.1, 0.01]],
      from: -L / 2 + 0.006,
      to: L / 2 - 0.006,
      edge: true,
    },
    ...[-1, 1].map(s => slab('white', [s * (L / 2 - 0.012), -W * 0.44, H * 0.06], [s * (L / 2), W / 2 - 0.01, H * 0.97], { bevel: 0.005 })),
    // Outlet slot and its vane.
    { k: 'box', m: 'dark', c: [0, -W * 0.39, H * 0.2], s: [L * 0.88, 0.012, H * 0.2], rot: [-0.6, 0, 0] },
    { k: 'box', m: 'panel', c: [0, -W * 0.41, H * 0.15], s: [L * 0.86, 0.01, H * 0.13], rot: [-0.95, 0, 0] },
    ...range(9).map(i => slab('dark', [-L * 0.44, -W * 0.24 + (W * 0.6 * (i + 0.2)) / 9, H - 0.004], [L * 0.44, -W * 0.24 + (W * 0.6 * (i + 0.6)) / 9, H])),
    slab('screen', [L * 0.36, -W / 2, H * 0.4], [L * 0.41, -W / 2 + 0.006, H * 0.44]),
  ];
}

/** Condensing unit: coils behind guards on three sides, a service panel, and the fan on top. */
function condensingUnit({ L, W, H }: Size, { fans }: Options): UnitPart[] {
  const feet = 0.06;
  const fanH = 0.07;
  const top = H - fanH;
  const x0 = -L / 2 + 0.03;
  const x1 = L / 2 - 0.03;
  const body = casing(x0, x1, W, feet, top, 'cabinet');
  const z0 = feet + 0.08;
  const z1 = top - 0.12;
  const cut = x0 + (x1 - x0) * 0.34;
  const count = Math.max(1, Math.min(4, fans));
  const pitch = (x1 - x0) / count;
  const r = Math.min(pitch * 0.42, W * 0.38);
  return [
    ...[-1, 1].map(s => slab('base', [s * (L / 2 - 0.16), -W / 2 + 0.05, 0], [s * (L / 2 - 0.06), W / 2 - 0.05, feet])),
    ...body.parts,
    ...coil(body.back, x0 + 0.07, x1 - 0.07, z0, z1),
    ...coil(body.end, -W / 2 + 0.11, W / 2 - 0.11, z0, z1),
    ...coil(body.front, cut + 0.06, x1 - 0.07, z0, z1),
    ...door(body.front, x0 + 0.02, cut - 0.01, z0 - 0.04, z1 + 0.04),
    ...range(2).map((i): UnitPart => ({ k: 'cyl', m: 'copper', c: [x0 + 0.08 + i * 0.07, -W / 2 + 0.014, z0 + 0.02], r: i ? 0.008 : 0.013, h: 0.028, axis: 'y' })),
    ...range(count).flatMap(i => topFan(x0 + pitch * (i + 0.5), 0, top, r, fanH)),
  ];
}

/** Air handler at grade: a run of sections, each with a door; coils show their pipes, fans a sight glass. */
function airHandler({ L, W, H }: Size, { sections }: Options): UnitPart[] {
  const rail = Math.min(0.16, H * 0.1);
  const body = casing(-L / 2 + 0.02, L / 2 - 0.02, W, rail, H, 'cabinet');
  const z0 = rail + 0.06;
  const z1 = H - 0.1;
  const count = Math.max(3, Math.min(10, sections.length || Math.round(L / 1.2)));
  const w = (L - 0.04) / count;
  const doorH = Math.min(z1, z0 + 2.0);
  const sorted = [...sections].sort((a, b) => a.x - b.x);
  const parts: UnitPart[] = [
    slab('base', [-L / 2 + 0.02, -W / 2 + 0.05, 0], [L / 2 - 0.02, -W / 2 + 0.15, rail], { edge: true }),
    slab('base', [-L / 2 + 0.02, W / 2 - 0.15, 0], [L / 2 - 0.02, W / 2 - 0.05, rail], { edge: true }),
    slab('dark', [-L / 2 + 0.06, -W / 2 + 0.15, 0.03], [L / 2 - 0.06, W / 2 - 0.15, rail]),
    ...body.parts,
  ];
  range(count).forEach(i => {
    const a = -L / 2 + 0.02 + w * i;
    const b = a + w;
    const kind = sorted[i]?.kind;
    // A split between sections, all the way round.
    if (i > 0) {
      parts.push(onFace(body.front, 'base', a - 0.018, a + 0.018, rail, H - 0.05, 0.01), onFace(body.back, 'base', a - 0.018, a + 0.018, rail, H - 0.05, 0.01));
      parts.push(slab('base', [a - 0.018, -W / 2 + 0.01, H - 0.02], [a + 0.018, W / 2 - 0.01, H]));
    }
    const inset = Math.max(0.05, (w - 0.8) / 2);
    parts.push(...door(body.back, a + inset, b - inset, z0, doorH));
    if (kind === 'cooling-coil' || kind === 'heating-coil' || kind === 'reheat-coil') {
      // Supply and return headers out of a blank panel.
      parts.push(onFace(body.front, 'panel', a + 0.05, b - 0.05, z0, z1, 0.008, { edge: true }));
      [0.25, 0.7].forEach(t => {
        const z = z0 + (z1 - z0) * t;
        const r = Math.min(0.05, H * 0.028);
        parts.push({ k: 'cyl', m: 'copper', c: [a + w * 0.5, -W / 2 + 0.018, z], r, h: 0.036, axis: 'y' });
        parts.push({ k: 'cyl', m: 'base', c: [a + w * 0.5, -W / 2 + 0.024, z], r: r * 1.7, h: 0.012, axis: 'y' });
      });
    } else {
      parts.push(...door(body.front, a + inset, b - inset, z0, doorH));
      if (kind === 'supply-fan' || kind === 'relief-fan' || kind === 'filter') {
        const z = z0 + (doorH - z0) * 0.72;
        const r = Math.min(0.12, w * 0.14, (doorH - z0) * 0.12);
        parts.push({ k: 'cyl', m: 'base', c: [a + w * 0.45, -W / 2 + 0.012, z], r: r * 1.25, h: 0.022, axis: 'y' }, { k: 'cyl', m: 'screen', c: [a + w * 0.45, -W / 2 + 0.006, z], r, h: 0.012, axis: 'y' });
      }
    }
  });
  return parts;
}

/** Condensing boiler: a tall charcoal casing with a light front, a display, a flue and water connections. */
function boiler({ L, W, H }: Size): UnitPart[] {
  const feet = 0.1;
  const flue = H * 0.07;
  const top = H - flue;
  const face: Face = { axis: 'y', sign: -1, flat: -W / 2 + 0.03 };
  const x = L / 2 - 0.02;
  return [
    ...[-1, 1].flatMap(sx => [-1, 1].map((sy): UnitPart => ({ k: 'cyl', m: 'base', c: [sx * (L / 2 - 0.1), sy * (W / 2 - 0.15), feet / 2], r: 0.035, h: feet }))),
    slab('charcoal', [-x, -W / 2 + 0.03, feet], [x, W / 2 - 0.1, top], { bevel: 0.025 }),
    onFace(face, 'panel', -x + 0.05, x - 0.05, feet + (top - feet) * 0.36, top - 0.06, 0.016, { edge: true }),
    onFace(face, 'base', -x + 0.05, x - 0.05, feet + 0.06, feet + (top - feet) * 0.34, 0.012, { edge: true }),
    onFace(face, 'charcoal', -0.13, 0.13, top - 0.42, top - 0.2, 0.024),
    onFace(face, 'screen', -0.1, 0.1, top - 0.39, top - 0.24, 0.028),
    { k: 'cyl', m: 'stainless', c: [0, W * 0.18, top + flue / 2], r: 0.11, h: flue },
    { k: 'cyl', m: 'white', c: [0, -W * 0.14, top + flue / 2], r: 0.09, h: flue },
    ...[0.2, 0.75].map((t): UnitPart => ({ k: 'cyl', m: 'copper', c: [-L * 0.2, W / 2 - 0.05, feet + (top - feet) * t], r: 0.05, h: 0.1, axis: 'y' })),
    { k: 'cyl', m: 'gas', c: [L * 0.26, W / 2 - 0.05, feet + (top - feet) * 0.3], r: 0.03, h: 0.1, axis: 'y' },
  ];
}

/** Air-cooled chiller: V-shaped coil modules under a deck of fans, compressors below, controls at one end. */
function chiller({ L, W, H }: Size): UnitPart[] {
  const rail = 0.18;
  const fanH = 0.1;
  const deck = H - fanH;
  const coilZ0 = rail + (deck - rail) * 0.36;
  const panelL = Math.min(0.55, L * 0.12);
  const x0 = -L / 2 + panelL;
  const x1 = L / 2 - 0.03;
  const modules = Math.max(2, Math.round((x1 - x0) / 1.15));
  const w = (x1 - x0) / modules;
  const parts: UnitPart[] = [
    ...[-1, 1].map(s => slab('base', [-L / 2 + 0.02, s * (W / 2 - 0.16), 0], [L / 2 - 0.02, s * (W / 2 - 0.02), rail], { edge: true })),
    slab('base', [x0, -W / 2 + 0.1, rail - 0.04], [x1, W / 2 - 0.1, rail]),
    slab('cabinet', [-L / 2 + 0.03, -W / 2 + 0.12, rail], [x0 - 0.04, W / 2 - 0.12, deck], { bevel: 0.015, edge: true }),
    ...door({ axis: 'x', sign: -1, flat: -L / 2 + 0.03 }, -W * 0.34, -0.01, rail + 0.08, deck - 0.1),
    ...door({ axis: 'x', sign: -1, flat: -L / 2 + 0.03 }, 0.01, W * 0.34, rail + 0.08, deck - 0.1),
    slab('cabinet', [x0 - 0.02, -W / 2 + 0.01, deck - 0.09], [x1, W / 2 - 0.01, deck], { edge: true }),
    // Evaporator barrel and compressors under the coils.
    { k: 'cyl', m: 'dark', c: [(x0 + x1) / 2, W * 0.16, rail + 0.3], r: 0.26, h: (x1 - x0) * 0.8, axis: 'x' },
    ...range(4).map((i): UnitPart => ({ k: 'cyl', m: 'motor', c: [x0 + (x1 - x0) * (0.2 + 0.2 * i), -W * 0.22, rail + 0.28], r: 0.17, h: 0.56 })),
    ...pipe('copper', 0.035, [[x0 + 0.2, -W * 0.02, rail + 0.62], [x1 - 0.2, -W * 0.02, rail + 0.62]]),
  ];
  range(modules).forEach(i => {
    const a = x0 + w * i;
    const b = a + w;
    const cx = (a + b) / 2;
    const rise = deck - 0.09 - coilZ0;
    const run = w * 0.36;
    const tilt = Math.atan2(run, rise);
    const length = Math.hypot(run, rise);
    // Each V runs across the unit: two coil slabs leaning apart toward the deck.
    [-1, 1].forEach(s => parts.push({ k: 'box', m: 'coil', c: [cx + s * (w * 0.06 + run / 2), 0, coilZ0 + rise / 2], s: [0.07, W - 0.16, length * 0.98], rot: [0, s * tilt, 0] }));
    [-1, 1].forEach(s => {
      parts.push({ k: 'prism', m: 'cabinet', plane: 'xz', outline: [[cx - 0.05, coilZ0], [cx + 0.05, coilZ0], [b - 0.08, deck - 0.08], [a + 0.08, deck - 0.08]], from: s * (W / 2 - 0.075), to: s * (W / 2 - 0.05), edge: true });
      parts.push(slab('base', [a - 0.02, s * (W / 2 - 0.09), rail], [a + 0.03, s * (W / 2 - 0.03), deck - 0.08]));
    });
    const r = Math.min(w * 0.4, W * 0.21);
    [-1, 1].forEach(s => parts.push(...topFan(cx, s * W * 0.24, deck, r, fanH)));
  });
  parts.push(...[-1, 1].map(s => slab('base', [x1 - 0.05, s * (W / 2 - 0.09), rail], [x1, s * (W / 2 - 0.03), deck - 0.08])));
  return parts;
}

/** CO₂ rack: an open frame with receivers below, a row of compressors, pipe headers and an electrical panel. */
function refrigerationRack({ L, W, H }: Size): UnitPart[] {
  const t = 0.07;
  const panelL = Math.min(0.8, L * 0.2);
  const x1 = L / 2 - panelL;
  const deck = H * 0.42;
  const posts = range(4).map(i => -L / 2 + t / 2 + ((x1 + L / 2 - t) * i) / 3);
  const n = 5;
  return [
    ...posts.flatMap(x => [-1, 1].map(s => slab('base', [x - t / 2, s * (W / 2 - t), 0], [x + t / 2, s * (W / 2), H]))),
    ...[0.06, deck, H - t].flatMap(z => [-1, 1].map(s => slab('base', [-L / 2, s * (W / 2 - t), z], [x1, s * (W / 2), z + t]))),
    slab('galvanized', [-L / 2 + t, -W / 2 + t, deck], [x1, W / 2 - t, deck + 0.03]),
    ...[0.2, -0.2].map((y): UnitPart => ({ k: 'cyl', m: 'white', c: [(x1 - L / 2) / 2, W * y, 0.14 + deck * 0.38], r: Math.min(W * 0.18, deck * 0.36), h: (x1 + L / 2) * 0.84, axis: 'x' })),
    ...range(n).flatMap((i): UnitPart[] => {
      const x = -L / 2 + ((x1 + L / 2) * (i + 0.5)) / n;
      return [
        { k: 'cyl', m: 'motor', c: [x, -W * 0.04, deck + 0.28], r: 0.17, h: W * 0.5, axis: 'y' },
        slab('charcoal', [x - 0.14, -W * 0.3, deck + 0.03], [x + 0.14, W * 0.2, deck + 0.22], { bevel: 0.02 }),
        { k: 'cyl', m: 'copper', c: [x, W * 0.14, (deck + 0.4 + H - 0.4) / 2], r: 0.025, h: H - 0.8 - deck },
      ];
    }),
    ...[0.14, 0.26].map((y): UnitPart => ({ k: 'cyl', m: 'copper', c: [(x1 - L / 2) / 2, W * y, H - 0.4], r: 0.05, h: (x1 + L / 2) * 0.92, axis: 'x' })),
    { k: 'cyl', m: 'galvanized', c: [(x1 - L / 2) / 2, -W * 0.2, H - 0.32], r: 0.06, h: (x1 + L / 2) * 0.92, axis: 'x' },
    slab('cabinet', [x1 + 0.02, -W / 2 + 0.035, 0.06], [L / 2 - 0.01, W / 2 - 0.02, H], { bevel: 0.015, edge: true }),
    ...door({ axis: 'y', sign: -1, flat: -W / 2 + 0.035 }, x1 + 0.04, L / 2 - 0.03, 0.14, H - 0.06),
    slab('screen', [x1 + 0.2, -W / 2, H * 0.66], [x1 + 0.42, -W / 2 + 0.02, H * 0.74]),
  ];
}

/** Gravity roof hood: a curb with a band in the colour of its air, and an aluminium cap over the throat. */
function roofHood({ L, W, H }: Size): UnitPart[] {
  const curb = H * 0.3;
  return [
    slab('galvanized', [-L / 2 + 0.1, -W / 2 + 0.1, 0], [L / 2 - 0.1, W / 2 - 0.1, curb], { edge: true }),
    slab('air', [-L / 2 + 0.085, -W / 2 + 0.085, curb * 0.55], [L / 2 - 0.085, W / 2 - 0.085, curb * 0.95]),
    slab('dark', [-L * 0.32, -W * 0.32, curb], [L * 0.32, W * 0.32, H * 0.62]),
    ...[-1, 1].flatMap(sx => [-1, 1].map(sy => slab('aluminum', [sx * L * 0.34 - 0.015, sy * W * 0.34 - 0.015, curb], [sx * L * 0.34 + 0.015, sy * W * 0.34 + 0.015, H * 0.6]))),
    slab('aluminum', [-L / 2, -W / 2, H * 0.4], [L / 2, W / 2, H * 0.7], { bevel: 0.02, edge: true }),
    slab('aluminum', [-L * 0.45, -W * 0.45, H * 0.68], [L * 0.45, W * 0.45, H * 0.88], { bevel: 0.04 }),
    slab('aluminum', [-L * 0.34, -W * 0.34, H * 0.86], [L * 0.34, W * 0.34, H], { bevel: 0.04 }),
  ];
}

/** Wall louver: a frame in the colour of its air, with sloped aluminium blades on both faces. */
function wallLouver({ L, W, H }: Size): UnitPart[] {
  const f = 0.05;
  const count = Math.max(4, Math.round((H - f * 2) / 0.1));
  const step = (H - f * 2) / count;
  return [
    slab('air', [-L / 2, -W / 2, 0], [L / 2, W / 2, f], { edge: true }),
    slab('air', [-L / 2, -W / 2, H - f], [L / 2, W / 2, H], { edge: true }),
    slab('air', [-L / 2, -W / 2, f], [-L / 2 + f, W / 2, H - f], { edge: true }),
    slab('air', [L / 2 - f, -W / 2, f], [L / 2, W / 2, H - f], { edge: true }),
    slab('dark', [-L / 2 + f, -0.008, f], [L / 2 - f, 0.008, H - f]),
    ...range(count).flatMap(i => [-1, 1].map((s): UnitPart => ({ k: 'box', m: 'aluminum', c: [0, s * W * 0.24, f + step * (i + 0.5)], s: [L - f * 2, W * 0.4, 0.008], rot: [s * -0.6, 0, 0] }))),
  ];
}

/** Schematic air-path part: a short galvanized duct section with flanges. */
function ductSection({ L, W, H }: Size): UnitPart[] {
  return [
    slab('galvanized', [-L / 2 + 0.02, -W / 2 + 0.02, 0.02], [L / 2 - 0.02, W / 2 - 0.02, H - 0.02], { edge: true }),
    ...[-1, 1].map(s => slab('galvanized', [s * (L / 2 - 0.03), -W / 2, 0], [s * (L / 2), W / 2, H], { edge: true })),
    slab('base', [-L * 0.2, -W / 2, H * 0.3], [L * 0.2, -W / 2 + 0.02, H * 0.7], { edge: true }),
  ];
}

function build(id: string, category: string, size: Size, options: Options): UnitPart[] | null {
  if (id.startsWith('rtu')) return rooftop(size, options);
  if (id.startsWith('mau')) return makeupAir(size);
  if (id.startsWith('erv')) return erv(size, options);
  if (id.startsWith('split')) return highWall(size);
  if (id.startsWith('cu-')) return condensingUnit(size, options);
  if (id.startsWith('ahu')) return airHandler(size, options);
  if (id.startsWith('fan-upblast')) return upblast(size);
  if (id.startsWith('fan-inline')) return inlineFan(size);
  if (id.startsWith('bath-fan')) return bathFan(size);
  if (id.startsWith('hood-wall')) return canopyHood(size, 'wall');
  if (id.startsWith('hood-island')) return canopyHood(size, 'island');
  if (id.startsWith('hood-type2')) return canopyHood(size, 'condensate');
  if (id.startsWith('hood-intake') || id.startsWith('hood-relief')) return roofHood(size);
  if (id.startsWith('louver')) return wallLouver(size);
  if (id.startsWith('boiler')) return boiler(size);
  if (id.startsWith('chiller')) return chiller(size);
  if (id.startsWith('co2-rack')) return refrigerationRack(size);
  if (category === 'air-path') return ductSection(size);
  return null;
}

const cache = new Map<string, UnitModel | null>();

/** A ceiling diffuser or grille as one model: a face plate, the plenum box above it and a darker core. */
export function terminalParts(L: number, W: number, H: number): UnitPart[] {
  const plate = Math.min(0.04, H * 0.3);
  return [
    slab('air', [-L / 2, -W / 2, 0], [L / 2, W / 2, plate], { edge: true }),
    slab('air', [-L * 0.38, -W * 0.38, plate], [L * 0.38, W * 0.38, H], { edge: true }),
    slab('base', [-L * 0.28, -W * 0.28, -0.006], [L * 0.28, W * 0.28, 0]),
  ];
}

/** A product's built-in model at a size, with a placed unit's own sections when it is that unit. */
function builtinModel(item: Pick<PlacedEquipment, 'catalogId' | 'sections'>, product: CatalogProduct, L: number, W: number, H: number): UnitModel | null {
  const sections = product.unit ? unitSections(item) : [];
  const selfVented = (kinds: UnitSectionKind[]) => sections.some(section => kinds.includes(section.kind) && section.ducted === false);
  const options: Options = {
    fans: Math.max(1, Math.round(sections.find(section => section.kind === 'condenser')?.fanCount ?? 1)),
    oaHood: selfVented(['oa-damper']),
    eaHood: selfVented(['exhaust-damper', 'relief-fan']),
    sections: product.category === 'air-handling' ? unitLayout(item, L, W).components.map(component => ({ kind: component.section.kind, x: component.x })) : [],
  };
  const key = [product.id, L, W, H, options.fans, options.oaHood, options.eaHood, options.sections.map(section => `${section.kind}@${section.x.toFixed(2)}`).join(',')].join('|');
  if (!cache.has(key)) {
    const parts = build(kindId(product.id), product.category, { L, W, H }, options);
    cache.set(key, parts ? { key, parts } : null);
  }
  return cache.get(key)!;
}

/**
 * The 3D model for a placed item, or null when it is drawn as a plain block: ceiling diffusers and grilles (they keep
 * their air colour), products without a stated size, and kinds without a model. The model the user picked for the item
 * (`itemFiles.ts`) comes first, unless it is asked for `plain`.
 */
export function unitModel(item: Pick<PlacedEquipment, 'catalogId' | 'sections'>, plain = false): UnitModel | null {
  const product = getProduct(item.catalogId);
  if (!product) return null;
  const { lengthM: L, widthM: W, heightM: H, stated } = equipmentSizeM(product);
  if (plain) return stated ? builtinModel(item, product, L, W, H) : null;
  const own = modelFileOf(product.id);
  const shape = own ? modelMeshes(own.file.id) : null;
  if (own && shape) {
    const key = ['file', own.file.id, own.turn.up, own.turn.turn, own.turn.stretch, L, W, H].join('|');
    if (!cache.has(key)) cache.set(key, { key, parts: modelParts(shape, own.turn, [L, W, H]) });
    return cache.get(key)!;
  }
  const picked = choiceOf(product.id)?.model;
  const other = picked?.from === 'item' && isBuiltinProduct(picked.id) ? getProduct(picked.id) : undefined;
  if (other && other.id !== product.id) return builtinModel({ catalogId: other.id }, other, L, W, H) ?? { key: `as|${other.id}|${L}|${W}|${H}`, parts: terminalParts(L, W, H) };
  return stated ? builtinModel(item, product, L, W, H) : null;
}
