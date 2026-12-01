/**
 * What each internal load looks like in 3D, as plain data: cooking, dishwashing, refrigeration and office appliances
 * in their own size, people, the furniture they use, and light fixtures. Same rules as the units (`unitModels.ts`):
 * metres, x along the length, y across, z up from the underside, the front on the −y side. Generic shapes for the
 * kind of appliance, not a manufacturer's drawing. An appliance's parts stay inside its length, width and height.
 */
import type { LoadProduct } from './loadCatalog';
import type { LoadFixture, LoadOutfit } from './types';
import { coil, door, frame, louvre, onFace, pipe, range, slab, type Face, type Size, type UnitMaterial, type UnitModel, type UnitPart, type V3 } from './unitModels';

const frontAt = (y: number): Face => ({ axis: 'y', sign: -1, flat: y });
const backAt = (y: number): Face => ({ axis: 'y', sign: 1, flat: y });
const cyl = (m: UnitMaterial, c: V3, r: number, h: number, axis: 'x' | 'y' | 'z' = 'z'): UnitPart => ({ k: 'cyl', m, c, r, h, axis });

/** Four adjustable legs. */
function legs(L: number, W: number, z1: number, m: UnitMaterial = 'stainless', r = 0.02, inset = 0.06): UnitPart[] {
  return [-1, 1].flatMap(sx => [-1, 1].map(sy => cyl(m, [sx * (L / 2 - inset), sy * (W / 2 - inset), z1 / 2], r, z1)));
}

/** A row of knobs on a front face at y. */
function knobs(x0: number, x1: number, y: number, z: number, n: number, m: UnitMaterial = 'iron', r = 0.022): UnitPart[] {
  return range(n).flatMap(i => {
    const x = x0 + ((x1 - x0) * (i + 0.5)) / n;
    return [cyl(m, [x, y - 0.012, z], r, 0.024, 'y'), slab('white', [x - 0.002, y - 0.026, z + r * 0.2], [x + 0.002, y - 0.024, z + r * 0.9])];
  });
}

/** A bar handle standing off a front face. */
function handle(x0: number, x1: number, y: number, z: number, m: UnitMaterial = 'stainless', r = 0.011): UnitPart[] {
  return [cyl(m, [(x0 + x1) / 2, y - 0.03, z], r, x1 - x0, 'x'), ...[x0 + 0.03, x1 - 0.03].map(x => cyl(m, [x, y - 0.015, z], r * 0.7, 0.03, 'y'))];
}

function upright(x: number, y: number, z0: number, z1: number, m: UnitMaterial = 'stainless', r = 0.011): UnitPart[] {
  return [cyl(m, [x, y - 0.03, (z0 + z1) / 2], r, z1 - z0), ...[z0 + 0.03, z1 - 0.03].map(z => cyl(m, [x, y - 0.015, z], r * 0.7, 0.03, 'y'))];
}

/** A door with a window you can see into: frame, dark inside and glass. */
function windowDoor(face: Face, u0: number, u1: number, z0: number, z1: number, rim: number, m: UnitMaterial = 'stainless', inside: UnitMaterial = 'dark'): UnitPart[] {
  return [
    onFace(face, 'dark', u0, u1, z0, z1, 0.002),
    onFace(face, m, u0 + 0.006, u1 - 0.006, z0 + 0.006, z1 - 0.006, 0.016, { edge: true }),
    onFace(face, inside, u0 + rim, u1 - rim, z0 + rim, z1 - rim, 0.018),
    ...[0.35, 0.65].map(t => onFace(face, 'base', u0 + rim, u1 - rim, z0 + (z1 - z0) * t - 0.003, z0 + (z1 - z0) * t + 0.003, 0.02)),
    onFace(face, 'screen', u0 + rim + (u1 - u0 - rim * 2) * 0.12, u0 + rim + (u1 - u0 - rim * 2) * 0.2, z0 + rim * 1.4, z1 - rim * 1.4, 0.019),
  ];
}

type Burner = 'gas' | 'electric';

/** One open burner: cast-iron grate over a flame, or a spiral element. */
function burner(x: number, y: number, z: number, w: number, d: number, kind: Burner): UnitPart[] {
  const r = Math.min(w, d) * 0.32;
  if (kind === 'electric') {
    return [cyl('dark', [x, y, z + 0.002], r * 1.25, 0.004), ...[0.35, 0.65, 0.95].map((t): UnitPart => ({ k: 'ring', m: t > 0.5 ? 'glow' : 'iron', c: [x, y, z + 0.014], r: r * t, tube: 0.009 }))];
  }
  return [
    cyl('iron', [x, y, z + 0.008], r * 0.5, 0.016),
    ...range(8).map((i): UnitPart => {
      const a = (i * Math.PI) / 4;
      return { k: 'ball', m: 'flame', c: [x + Math.cos(a) * r * 0.56, y + Math.sin(a) * r * 0.56, z + 0.014], r: 0.011, scale: [1, 1, 1.5] };
    }),
    slab('iron', [x - w / 2 + 0.008, y - d / 2 + 0.008, z + 0.018], [x + w / 2 - 0.008, y - d / 2 + 0.022, z + 0.034]),
    slab('iron', [x - w / 2 + 0.008, y + d / 2 - 0.022, z + 0.018], [x + w / 2 - 0.008, y + d / 2 - 0.008, z + 0.034]),
    slab('iron', [x - w / 2 + 0.008, y - d / 2 + 0.008, z + 0.018], [x - w / 2 + 0.022, y + d / 2 - 0.008, z + 0.034]),
    slab('iron', [x + w / 2 - 0.022, y - d / 2 + 0.008, z + 0.018], [x + w / 2 - 0.008, y + d / 2 - 0.008, z + 0.034]),
    ...range(4).map((i): UnitPart => {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      return { k: 'box', m: 'iron', c: [x + Math.cos(a) * r, y + Math.sin(a) * r, z + 0.028], s: [Math.min(w, d) * 0.42, 0.012, 0.014], rot: [0, 0, a] };
    }),
  ];
}

/** A range body: legs, oven door with a window, kick, and a control rail. Returns the cooktop height. */
function rangeBody(L: number, W: number, H: number, guard: boolean, knobCount: number, knobM: UnitMaterial): { parts: UnitPart[]; top: number; y0: number; y1: number } {
  const top = guard ? Math.min(H * 0.64, 0.93) : H - 0.05;
  const y0 = -W / 2 + 0.056;
  const y1 = W / 2 - (guard ? 0.06 : 0.02);
  const leg = Math.min(0.13, top * 0.16);
  const f = frontAt(y0);
  const parts: UnitPart[] = [
    ...legs(L, W, leg),
    slab('stainless', [-L / 2, y0, leg], [L / 2, W / 2, top - 0.01], { edge: true }),
    slab('stainless', [-L / 2, -W / 2, top - 0.05], [L / 2, y1, top], { bevel: 0.008, edge: true }),
    onFace(f, 'stainless', -L / 2 + 0.01, L / 2 - 0.01, top - 0.17, top - 0.05, 0.02, { edge: true }),
    ...knobs(-L / 2 + 0.04, L / 2 - 0.04, y0 - 0.02, top - 0.11, knobCount, knobM),
    ...windowDoor(f, -L / 2 + 0.04, L / 2 - 0.04, leg + 0.06, top - 0.2, Math.min(0.1, L * 0.16)),
    ...handle(-L / 2 + 0.09, L / 2 - 0.09, y0 - 0.014, top - 0.235),
  ];
  if (guard) {
    parts.push(
      slab('stainless', [-L / 2, W / 2 - 0.05, top - 0.02], [L / 2, W / 2, H - 0.02], { edge: true }),
      slab('stainless', [-L / 2, W / 2 - Math.min(0.28, W * 0.36), H - 0.04], [L / 2, W / 2, H - 0.01], { bevel: 0.006, edge: true }),
      ...[-1, 1].map((s): UnitPart => ({ k: 'prism', m: 'stainless', plane: 'yz', outline: [[W / 2 - 0.05, H - 0.2], [W / 2 - 0.05, H - 0.04], [W / 2 - 0.26, H - 0.04]], from: s * (L / 2 - 0.02), to: s * L / 2 })),
    );
  }
  return { parts, top, y0: -W / 2 + 0.03, y1 };
}

function rangeTop({ L, W, H }: Size, kind: Burner | 'hot-top'): UnitPart[] {
  const cols = kind === 'hot-top' ? 3 : Math.max(1, Math.round(L / 0.3));
  const body = rangeBody(L, W, H, H > 1.1, kind === 'hot-top' ? 3 : cols * 2, kind === 'gas' ? 'knob' : 'iron');
  const w = (L - 0.02) / cols;
  const d = (body.y1 - body.y0) / 2;
  if (kind === 'hot-top') {
    return [...body.parts, ...range(3).map(i => slab('iron', [-L / 2 + 0.01 + w * i + 0.003, body.y0, body.top], [-L / 2 + 0.01 + w * (i + 1) - 0.003, body.y1, body.top + 0.018], { edge: true }))];
  }
  return [
    ...body.parts,
    slab('dark', [-L / 2 + 0.01, body.y0, body.top - 0.002], [L / 2 - 0.01, body.y1, body.top + 0.002]),
    ...range(cols).flatMap(i => range(2).flatMap(j => burner(-L / 2 + 0.01 + w * (i + 0.5), body.y0 + d * (j + 0.5), body.top, w, d, kind))),
    // A stock pot and a pan on two of the burners.
    { k: 'lathe', m: 'stainless', c: [-L / 2 + 0.01 + w * 0.5, body.y0 + d * 1.5, body.top + 0.036], profile: [[0, 0], [w * 0.36, 0], [w * 0.36, 0.17], [w * 0.38, 0.175], [w * 0.34, 0.17], [w * 0.34, 0.14], [0, 0.14]] },
    { k: 'lathe', m: 'iron', c: [-L / 2 + 0.01 + w * (cols - 0.5), body.y0 + d * 0.5, body.top + 0.036], profile: [[0, 0], [w * 0.32, 0], [w * 0.4, 0.045], [w * 0.38, 0.045], [w * 0.31, 0.008], [0, 0.008]] },
  ];
}

function wokRange({ L, W, H }: Size): UnitPart[] {
  const top = H - 0.16;
  const r = Math.min(L, W) * 0.42;
  const cy = -W * 0.06;
  return [
    ...legs(L, W, 0.14),
    slab('stainless', [-L / 2, -W / 2 + 0.03, 0.14], [L / 2, W / 2, top - 0.02], { edge: true }),
    slab('stainless', [-L / 2, -W / 2, top - 0.05], [L / 2, W / 2, top], { bevel: 0.01, edge: true }),
    slab('stainless', [-L / 2, W / 2 - 0.03, top], [L / 2, W / 2, H]),
    { k: 'lathe', m: 'iron', c: [0, cy, top], profile: [[r * 0.7, 0], [r * 0.95, 0.05], [r * 0.88, 0.05], [r * 0.6, 0]] },
    ...range(10).map((i): UnitPart => ({ k: 'ball', m: 'flame', c: [Math.cos((i * Math.PI) / 5) * r * 0.5, cy + Math.sin((i * Math.PI) / 5) * r * 0.5, top + 0.02], r: 0.014, scale: [1, 1, 1.6] })),
    { k: 'lathe', m: 'iron', c: [0, cy, top + 0.03], profile: [[0, 0], [r * 0.45, 0.025], [r * 0.8, 0.07], [r, 0.12], [r * 0.97, 0.12], [r * 0.76, 0.075], [r * 0.4, 0.032], [0, 0.012]] },
    ...knobs(-L * 0.3, L * 0.3, -W / 2 + 0.03, top - 0.14, 2, 'knob'),
    ...pipe('stainless', 0.012, [[L * 0.28, W / 2 - 0.05, top], [L * 0.28, W / 2 - 0.05, H - 0.015]]),
  ];
}

/** Floor fryer or pasta cooker: a vat with baskets. A pressure fryer has a clamped lid. */
function fryer({ L, W, H }: Size, kind: 'open' | 'pressure' | 'pasta'): UnitPart[] {
  const top = H > 0.7 ? H * 0.8 : H * 0.72;
  const leg = H > 0.7 ? 0.13 : 0.03;
  const y0 = -W / 2 + 0.04;
  const vat = W * 0.2;
  const liquid: UnitMaterial = kind === 'pasta' ? 'screen' : 'food';
  const parts: UnitPart[] = [
    ...legs(L, W, leg, 'stainless', 0.018, 0.05),
    slab('stainless', [-L / 2, y0, leg], [L / 2, W / 2, top - 0.03], { edge: true }),
    slab('stainless', [-L / 2, -W / 2, top - 0.05], [L / 2, vat * 0.2 - W * 0.4, top], { bevel: 0.006 }),
    // The rim round the vat.
    slab('stainless', [-L / 2, -W * 0.36, top - 0.05], [-L / 2 + 0.03, W / 2, top], { edge: true }),
    slab('stainless', [L / 2 - 0.03, -W * 0.36, top - 0.05], [L / 2, W / 2, top], { edge: true }),
    slab('stainless', [-L / 2, W * 0.3, top - 0.05], [L / 2, W / 2, top]),
    slab(liquid, [-L / 2 + 0.03, -W * 0.4, top - 0.06], [L / 2 - 0.03, W * 0.3, top - 0.028]),
    // Splash back and flue.
    slab('stainless', [-L / 2, W / 2 - 0.05, top], [L / 2, W / 2, H], { edge: true }),
  ];
  if (leg > 0.1) parts.push(...door(frontAt(y0), -L / 2 + 0.02, L / 2 - 0.02, leg + 0.04, top - 0.18, 'stainless'), ...upright(L / 2 - 0.06, y0, (leg + top) / 2 - 0.06, (leg + top) / 2 + 0.1, 'base', 0.008));
  parts.push(...knobs(-L * 0.2, L * 0.2, y0, top - 0.11, 1, 'knob'));
  if (kind === 'pressure') {
    parts.push(
      slab('stainless', [-L / 2 + 0.02, -W * 0.4, top], [L / 2 - 0.02, W * 0.28, top + (H - top) * 0.5], { bevel: 0.03, edge: true }),
      ...pipe('iron', 0.016, [[-L * 0.36, -W * 0.1, top + (H - top) * 0.72], [L * 0.36, -W * 0.1, top + (H - top) * 0.72]]),
      cyl('iron', [0, -W * 0.1, top + (H - top) * 0.6], 0.03, (H - top) * 0.3),
      cyl('white', [L * 0.22, W * 0.2, top + (H - top) * 0.55], 0.035, 0.02),
    );
    return parts;
  }
  const n = kind === 'pasta' ? 4 : 2;
  const bw = kind === 'pasta' ? (L - 0.08) / 2 : (L - 0.08) / 2;
  range(n).forEach(i => {
    const cx = (i % 2 === 0 ? -1 : 1) * (bw / 2);
    const cy = kind === 'pasta' ? -W * 0.22 + Math.floor(i / 2) * W * 0.28 : -W * 0.05;
    const d = kind === 'pasta' ? W * 0.11 : W * 0.28;
    const rim = top + 0.012;
    const b = bw * 0.44;
    parts.push(
      slab('iron', [cx - b, cy - d, rim], [cx + b, cy - d + 0.006, rim + 0.006]),
      slab('iron', [cx - b, cy + d - 0.006, rim], [cx + b, cy + d, rim + 0.006]),
      slab('iron', [cx - b, cy - d, rim], [cx - b + 0.006, cy + d, rim + 0.006]),
      slab('iron', [cx + b - 0.006, cy - d, rim], [cx + b, cy + d, rim + 0.006]),
      ...range(5).map(j => slab('iron', [cx - b + (b * 2 * (j + 0.5)) / 5 - 0.002, cy - d, top - 0.02], [cx - b + (b * 2 * (j + 0.5)) / 5 + 0.002, cy + d, top - 0.016])),
      slab(kind === 'pasta' ? 'sand' : 'food', [cx - b * 0.8, cy - d * 0.8, top - 0.03], [cx + b * 0.8, cy + d * 0.8, top - 0.008], { bevel: 0.01 }),
      // Handles out over the front.
      ...(kind === 'open' || i < 2 ? [{ k: 'limb', m: 'iron', a: [cx, cy - d, rim + 0.004], b: [cx, -W / 2 + 0.03, rim + 0.07], r: 0.009 } as UnitPart] : []),
    );
  });
  return parts;
}

function griddle({ L, W, H }: Size, fuel: Burner): UnitPart[] {
  const foot = Math.min(0.1, H * 0.25);
  const plate = H * 0.72;
  return [
    ...legs(L, W, foot),
    slab('stainless', [-L / 2, -W / 2 + 0.05, foot], [L / 2, W / 2, plate - 0.02], { edge: true }),
    onFace(frontAt(-W / 2 + 0.05), 'stainless', -L / 2 + 0.01, L / 2 - 0.01, foot + 0.02, plate - 0.07, 0.02, { edge: true }),
    ...knobs(-L / 2 + 0.06, L / 2 - 0.06, -W / 2 + 0.03, (foot + plate) / 2 - 0.02, Math.max(1, Math.round(L / 0.3)), fuel === 'gas' ? 'knob' : 'iron'),
    // Grease trough, then the plate, then the splash guards.
    slab('dark', [-L / 2 + 0.02, -W / 2 + 0.01, plate - 0.05], [L / 2 - 0.02, -W / 2 + 0.1, plate - 0.02]),
    slab('stainless', [-L / 2, -W / 2, plate - 0.06], [L / 2, -W / 2 + 0.012, plate - 0.01]),
    slab('coil', [-L / 2 + 0.015, -W / 2 + 0.1, plate - 0.03], [L / 2 - 0.015, W / 2 - 0.02, plate]),
    { k: 'prism', m: 'stainless', plane: 'yz', outline: [[-W / 2 + 0.1, plate - 0.04], [W / 2, plate - 0.04], [W / 2, H], [0, H], [-W / 2 + 0.1, plate + 0.02]], from: -L / 2, to: -L / 2 + 0.014, edge: true },
    { k: 'prism', m: 'stainless', plane: 'yz', outline: [[-W / 2 + 0.1, plate - 0.04], [W / 2, plate - 0.04], [W / 2, H], [0, H], [-W / 2 + 0.1, plate + 0.02]], from: L / 2 - 0.014, to: L / 2, edge: true },
    slab('stainless', [-L / 2, W / 2 - 0.014, plate - 0.04], [L / 2, W / 2, H], { edge: true }),
    ...range(4).map((i): UnitPart => cyl('food', [-L * 0.28 + (i % 2) * L * 0.15, -W * 0.1 + Math.floor(i / 2) * W * 0.18, plate + 0.009], 0.05, 0.018)),
  ];
}

/** Underfired or charcoal broiler: bars over a glowing bed. */
function broiler({ L, W, H }: Size, solid: boolean): UnitPart[] {
  const top = H - 0.12;
  const n = Math.round(L / 0.035);
  const y0 = -W / 2 + 0.06;
  return [
    ...legs(L, W, 0.14),
    slab('stainless', [-L / 2, y0, 0.14], [L / 2, W / 2, top - 0.08], { edge: true }),
    slab(solid ? 'iron' : 'stainless', [-L / 2, y0 - 0.01, top - 0.22], [L / 2, y0, top], { edge: true }),
    ...[-1, 1].map(s => slab('stainless', [s * (L / 2 - 0.02), y0, top - 0.1], [(s * L) / 2, W / 2, H - 0.01], { edge: true })),
    slab('stainless', [-L / 2, W / 2 - 0.02, top - 0.1], [L / 2, W / 2, H], { edge: true }),
    slab('glow', [-L / 2 + 0.02, y0, top - 0.09], [L / 2 - 0.02, W / 2 - 0.02, top - 0.06]),
    ...(solid ? range(60).map((i): UnitPart => ({ k: 'box', m: i % 3 ? 'iron' : 'glow', c: [-L * 0.45 + L * 0.9 * ((i * 0.618) % 1), y0 + 0.06 + (W - 0.16) * ((i * 0.381 + 0.13) % 1), top - 0.05], s: [0.07, 0.05, 0.03], rot: [0, 0, i] })) : []),
    ...range(n).map(i => slab('iron', [-L / 2 + 0.02 + ((L - 0.04) * (i + 0.3)) / n, y0, top - 0.02], [-L / 2 + 0.02 + ((L - 0.04) * (i + 0.7)) / n, W / 2 - 0.02, top])),
    ...(solid ? door(frontAt(y0), -L / 2 + 0.04, L / 2 - 0.04, 0.2, top - 0.25, 'stainless') : [...door(frontAt(y0), -L / 2 + 0.04, 0, 0.18, top - 0.25, 'stainless'), ...door(frontAt(y0), 0, L / 2 - 0.04, 0.18, top - 0.25, 'stainless'), ...knobs(-L / 2 + 0.06, L / 2 - 0.06, y0 - 0.01, top - 0.14, Math.max(2, Math.round(L / 0.15)), 'knob')]),
    slab('stainless', [-L / 2, -W / 2, top - 0.03], [L / 2, y0, top - 0.01], { bevel: 0.005 }),
    ...range(3).map((i): UnitPart => ({ k: 'ball', m: 'food', c: [-L * 0.25 + i * L * 0.22, -W * 0.05, top + 0.012], r: 0.07, scale: [1.2, 0.8, 0.22] })),
  ];
}

/** Cheesemelter or salamander: an open-front box with a glowing element over a rack. */
function cheesemelter({ L, W, H }: Size): UnitPart[] {
  const foot = 0.02;
  return [
    ...legs(L, W, foot + 0.01),
    slab('stainless', [-L / 2, -W / 2 + 0.028, foot], [L / 2, W / 2, foot + 0.04]),
    slab('stainless', [-L / 2, -W / 2 + 0.028, H - H * 0.28], [L / 2, W / 2, H], { edge: true }),
    slab('stainless', [-L / 2, -W / 2 + 0.028, foot], [-L / 2 + 0.05, W / 2, H - 0.01], { edge: true }),
    slab('stainless', [L / 2 - 0.13, -W / 2 + 0.028, foot], [L / 2, W / 2, H - 0.01], { edge: true }),
    slab('dark', [-L / 2 + 0.02, W / 2 - 0.03, foot], [L / 2 - 0.02, W / 2, H - 0.02]),
    ...range(4).map(i => cyl('glow', [-0.04, -W / 2 + 0.1 + ((W - 0.2) * (i + 0.5)) / 4, H - H * 0.28 - 0.02], 0.009, L - 0.22, 'x')),
    ...range(10).map(i => slab('base', [-L / 2 + 0.05 + ((L - 0.18) * (i + 0.5)) / 10 - 0.003, -W / 2 + 0.03, H * 0.36], [-L / 2 + 0.05 + ((L - 0.18) * (i + 0.5)) / 10 + 0.003, W / 2 - 0.03, H * 0.36 + 0.006])),
    ...[-1, 1].map(s => slab('base', [-L / 2 + 0.05, s * (W / 2 - 0.04) - 0.004, H * 0.36 - 0.006], [L / 2 - 0.13, s * (W / 2 - 0.04) + 0.004, H * 0.36 + 0.006])),
    cyl('food', [-0.06, 0, H * 0.36 + 0.02], Math.min(0.11, W * 0.24), 0.025),
    ...[0.66, 0.4].flatMap(t => knobs(L / 2 - 0.13, L / 2, -W / 2 + 0.028, H * t, 1, 'knob', 0.018)),
  ];
}

function inductionTop({ L, W, H }: Size): UnitPart[] {
  return [
    slab('stainless', [-L / 2, -W / 2 + 0.015, 0.02], [L / 2, W / 2, H - 0.008], { edge: true }),
    slab('dark', [-L / 2 + 0.02, -W / 2 + 0.06, 0], [L / 2 - 0.02, W / 2 - 0.06, 0.02]),
    slab('dark', [-L / 2 + 0.01, -W / 2 + 0.05, H - 0.01], [L / 2 - 0.01, W / 2 - 0.02, H - 0.003]),
    ...[-1, 1].flatMap(sx => [-1, 1].map((sy): UnitPart => ({ k: 'ring', m: 'white', c: [sx * L * 0.24, 0.02 + sy * W * 0.21, H - 0.0035], r: Math.min(L, W) * 0.15, tube: 0.003 }))),
    onFace(frontAt(-W / 2 + 0.015), 'charcoal', -L * 0.42, L * 0.42, H * 0.3, H * 0.78, 0.006),
    ...range(4).map(i => onFace(frontAt(-W / 2 + 0.015), 'screen', -L * 0.38 + i * L * 0.2, -L * 0.26 + i * L * 0.2, H * 0.42, H * 0.66, 0.009)),
  ];
}

/** Combi oven: one tall glass door, a control panel on the left. */
function combiOven({ L, W, H }: Size): UnitPart[] {
  const y0 = -W / 2 + 0.06;
  const f = frontAt(y0);
  const split = -L / 2 + L * 0.2;
  return [
    ...legs(L, W, 0.06, 'base', 0.025),
    slab('stainless', [-L / 2, y0, 0.05], [L / 2, W / 2, H - 0.03], { bevel: 0.012, edge: true }),
    slab('base', [-L * 0.3, W * 0.1, H - 0.03], [-L * 0.16, W * 0.3, H]),
    onFace(f, 'charcoal', -L / 2 + 0.01, split - 0.01, 0.1, H - 0.06, 0.012),
    onFace(f, 'screen', -L / 2 + 0.025, split - 0.025, H * 0.62, H * 0.86, 0.016),
    cyl('stainless', [(-L / 2 + split) / 2, y0 - 0.018, H * 0.46], Math.min(0.035, L * 0.05), 0.03, 'y'),
    ...windowDoor(f, split, L / 2 - 0.01, 0.08, H - 0.05, 0.08, 'charcoal'),
    ...range(5).map(i => onFace(f, i % 2 ? 'food' : 'greens', split + 0.1, L / 2 - 0.11, 0.2 + (H - 0.4) * (i / 5), 0.2 + (H - 0.4) * (i / 5) + 0.018, 0.0195)),
    ...upright(split + 0.04, y0 - 0.016, H * 0.4, H * 0.66, 'base', 0.013),
  ];
}

/** Convection oven: two doors with windows, controls on the right, on legs. */
function convectionOven({ L, W, H }: Size): UnitPart[] {
  const leg = H > 1.1 ? H * 0.42 : 0.06;
  const y0 = -W / 2 + 0.06;
  const f = frontAt(y0);
  const split = L / 2 - L * 0.22;
  const mid = (-L / 2 + split) / 2;
  return [
    ...legs(L, W, leg, 'stainless', 0.025),
    ...(leg > 0.3 ? [slab('stainless', [-L / 2 + 0.04, -W / 2 + 0.1, 0.18], [L / 2 - 0.04, W / 2 - 0.04, 0.21])] : []),
    slab('stainless', [-L / 2, y0, leg], [L / 2, W / 2, H - 0.02], { edge: true }),
    cyl('galvanized', [L * 0.1, W * 0.3, H - 0.02], 0.06, 0.04),
    ...windowDoor(f, -L / 2 + 0.015, mid, leg + 0.05, H - 0.07, 0.07),
    ...windowDoor(f, mid, split, leg + 0.05, H - 0.07, 0.07),
    ...upright(mid - 0.035, y0 - 0.016, leg + 0.16, H - 0.18, 'base'),
    ...upright(mid + 0.035, y0 - 0.016, leg + 0.16, H - 0.18, 'base'),
    onFace(f, 'charcoal', split + 0.015, L / 2 - 0.015, leg + 0.06, H - 0.08, 0.008),
    ...[0.3, 0.5].flatMap(t => knobs(split, L / 2, y0 - 0.008, leg + (H - leg) * t, 1, 'stainless')),
    onFace(f, 'screen', split + 0.04, L / 2 - 0.04, leg + (H - leg) * 0.66, leg + (H - leg) * 0.78, 0.012),
  ];
}

/** A belt running through a hot tunnel, left to right. */
function conveyorOven({ L, W, H }: Size, opts: { food: UnitMaterial; hot?: boolean }): UnitPart[] {
  const floor = H > 0.7;
  const leg = floor ? H * 0.48 : 0.04;
  const t = L * 0.3;
  const belt = leg + (H - leg) * 0.42;
  const n = Math.round(L / 0.05);
  return [
    ...legs(L * 0.62, W, leg, 'stainless', 0.022),
    slab('stainless', [-t, -W / 2 + 0.03, leg], [t, W / 2, belt - 0.03], { edge: true }),
    slab('stainless', [-t, -W / 2 + 0.03, belt + 0.1], [t, W / 2, H], { edge: true }),
    slab('stainless', [-t, -W / 2 + 0.03, belt - 0.04], [t, -W / 2 + 0.08, belt + 0.11]),
    slab('stainless', [-t, W / 2 - 0.05, belt - 0.04], [t, W / 2, belt + 0.11]),
    slab(opts.hot ? 'glow' : 'dark', [-t + 0.03, -W / 2 + 0.08, belt + 0.085], [t - 0.03, W / 2 - 0.05, belt + 0.1]),
    // Belt: rails and rods, with food on it.
    ...[-1, 1].map(s => slab('stainless', [-L / 2, s * (W / 2 - 0.1) - 0.012, belt - 0.03], [L / 2, s * (W / 2 - 0.1) + 0.012, belt + 0.012])),
    ...range(n).map(i => slab('base', [-L / 2 + (L * (i + 0.5)) / n - 0.005, -W / 2 + 0.1, belt - 0.004], [-L / 2 + (L * (i + 0.5)) / n + 0.005, W / 2 - 0.1, belt + 0.003])),
    ...[-1, 1].map(s => cyl(opts.food, [s * (t + (L / 2 - t) * 0.5), 0, belt + 0.012], Math.min(L / 2 - t, W) * 0.36, 0.016)),
    onFace(frontAt(-W / 2 + 0.03), 'charcoal', t * 0.25, t * 0.9, belt + (H - belt) * 0.4, H - 0.03, 0.01),
    onFace(frontAt(-W / 2 + 0.03), 'screen', t * 0.35, t * 0.7, belt + (H - belt) * 0.55, H - 0.06, 0.013),
    ...windowDoor(frontAt(-W / 2 + 0.03), -t * 0.9, t * 0.1, belt - 0.03, H - 0.04, 0.03),
  ];
}

function deckOven({ L, W, H }: Size): UnitPart[] {
  const leg = H * 0.3;
  const y0 = -W / 2 + 0.06;
  const f = frontAt(y0);
  const decks = H > 1.3 ? 2 : 1;
  const step = (H - 0.04 - leg) / decks;
  return [
    ...legs(L, W, leg, 'iron', 0.035),
    slab('stainless', [-L / 2, y0, leg], [L / 2, W / 2, H - 0.02], { edge: true }),
    slab('stainless', [-L / 2, -W / 2 + 0.04, H - 0.03], [L / 2, W / 2, H], { bevel: 0.006 }),
    ...range(decks).flatMap(i => {
      const z = leg + step * i;
      return [
        onFace(f, 'dark', -L / 2 + 0.04, L / 2 - L * 0.22, z + step * 0.38, z + step * 0.82, 0.003),
        onFace(f, 'stainless', -L / 2 + 0.05, L / 2 - L * 0.23, z + step * 0.4, z + step * 0.8, 0.02, { edge: true }),
        onFace(f, 'glow', -L * 0.28, L * 0.02, z + step * 0.5, z + step * 0.66, 0.022),
        ...handle(-L / 2 + 0.12, L / 2 - L * 0.3, y0 - 0.02, z + step * 0.75),
        onFace(f, 'charcoal', L / 2 - L * 0.19, L / 2 - 0.03, z + step * 0.2, z + step * 0.85, 0.008),
        ...knobs(L / 2 - L * 0.19, L / 2 - 0.03, y0 - 0.008, z + step * 0.6, 1, 'knob'),
        ...louvre(f, -L / 2 + 0.06, L / 2 - L * 0.24, z + step * 0.08, z + step * 0.26, 'base', 0.04),
      ];
    }),
  ];
}

/** Glass-fronted cabinet with things turning on spits. */
function rotisserie({ L, W, H }: Size): UnitPart[] {
  const base = H * 0.36;
  const y0 = -W / 2 + 0.04;
  const rows = 3;
  return [
    ...[-1, 1].flatMap(sx => [-1, 1].map((sy): UnitPart => cyl('iron', [sx * (L / 2 - 0.07), sy * (W / 2 - 0.09), 0.035], 0.035, 0.03, 'y'))),
    slab('stainless', [-L / 2, y0, 0.06], [L / 2, W / 2, base], { edge: true }),
    ...door(frontAt(y0), -L / 2 + 0.03, 0, 0.1, base - 0.14, 'stainless'),
    ...door(frontAt(y0), 0, L / 2 - 0.03, 0.1, base - 0.14, 'stainless'),
    ...knobs(-L * 0.3, L * 0.3, y0, base - 0.07, 3, 'iron'),
    slab('stainless', [-L / 2, y0, H - 0.1], [L / 2, W / 2, H], { edge: true }),
    slab('stainless', [-L / 2, W / 2 - 0.03, base], [L / 2, W / 2, H - 0.1]),
    ...[-1, 1].map(s => slab('stainless', [s * (L / 2 - 0.04), y0, base], [(s * L) / 2, W / 2, H - 0.1], { edge: true })),
    slab('glow', [-L / 2 + 0.06, W / 2 - 0.045, base + 0.08], [L / 2 - 0.06, W / 2 - 0.03, H - 0.16]),
    ...range(rows).flatMap(r => {
      const z = base + 0.12 + ((H - base - 0.28) * (r + 0.5)) / rows;
      return [
        cyl('stainless', [0, 0, z], 0.008, L - 0.1, 'x'),
        ...range(4).map((i): UnitPart => ({ k: 'ball', m: 'food', c: [-L * 0.33 + i * L * 0.22, 0, z], r: Math.min(0.075, L * 0.08), scale: [1.1, 1, 0.9] })),
      ];
    }),
    slab('glass', [-L / 2 + 0.04, y0 + 0.002, base + 0.01], [L / 2 - 0.04, y0 + 0.01, H - 0.1]),
    ...upright(L / 2 - 0.08, y0, base + 0.2, H - 0.3, 'base'),
  ];
}

function compartmentSteamer({ L, W, H }: Size): UnitPart[] {
  const base = H * 0.4;
  const y0 = -W / 2 + 0.07;
  const f = frontAt(y0);
  const step = (H - base - 0.04) / 2;
  return [
    ...legs(L, W, 0.12),
    slab('stainless', [-L / 2, y0, 0.12], [L / 2, W / 2, base], { edge: true }),
    ...door(f, -L / 2 + 0.02, L / 2 - 0.02, 0.15, base - 0.04, 'stainless'),
    slab('stainless', [-L / 2, y0, base + 0.01], [L / 2, W / 2, H], { edge: true }),
    ...range(2).flatMap(i => {
      const z = base + 0.03 + step * i;
      return [
        onFace(f, 'dark', -L / 2 + 0.03, L / 2 - 0.09, z + 0.01, z + step - 0.02, 0.002),
        onFace(f, 'stainless', -L / 2 + 0.035, L / 2 - 0.095, z + 0.015, z + step - 0.025, 0.03, { bevel: 0.012, edge: true }),
        cyl('iron', [-0.03, y0 - 0.045, z + step / 2], 0.045, 0.02, 'y'),
        ...range(3).map((j): UnitPart => ({ k: 'box', m: 'iron', c: [-0.03, y0 - 0.05, z + step / 2], s: [0.15, 0.014, 0.014], rot: [0, (j * Math.PI) / 3, 0] })),
        ...knobs(L / 2 - 0.085, L / 2 - 0.005, y0, z + step * 0.6, 1, 'knob', 0.018),
      ];
    }),
  ];
}

function tiltingSkillet({ L, W, H }: Size): UnitPart[] {
  const pan = H * 0.56;
  const rim = H * 0.82;
  const x = L / 2 - 0.12;
  return [
    ...legs(L, W, pan, 'stainless', 0.03, 0.07),
    ...[-1, 1].map(s => slab('stainless', [s * (L / 2 - 0.14), -W / 2 + 0.05, pan * 0.55], [(s * L) / 2, W / 2 - 0.04, rim - 0.02], { bevel: 0.01, edge: true })),
    slab('stainless', [-x, -W / 2 + 0.04, pan], [x, W / 2 - 0.05, rim], { bevel: 0.02, edge: true }),
    { k: 'prism', m: 'stainless', plane: 'yz', outline: [[-W / 2 + 0.05, rim], [-W / 2, rim - 0.01], [-W / 2 + 0.05, rim - 0.1]], from: -0.07, to: 0.07 },
    // The lid, shut, with its handle.
    { k: 'prism', m: 'stainless', plane: 'yz', outline: [[-W / 2 + 0.03, rim], [W / 2 - 0.04, rim], [W / 2 - 0.04, rim + 0.06], [W * 0.2, H - 0.03], [-W * 0.2, H - 0.06], [-W / 2 + 0.03, rim + 0.03]], from: -x, to: x, edge: true },
    ...handle(-0.16, 0.16, -W / 2 + 0.04, rim + 0.035, 'iron'),
    { k: 'ring', m: 'iron', c: [L / 2 - 0.07, -W / 2 + 0.03, pan * 0.9], r: 0.055, tube: 0.008, rot: [Math.PI / 2, 0, 0] },
    ...knobs(-L / 2 + 0.02, -L / 2 + 0.12, -W / 2 + 0.05, rim - 0.12, 1, 'knob'),
  ];
}

function steamKettle({ L, W, H }: Size): UnitPart[] {
  const r = Math.min(L, W) * 0.42;
  const rim = H * 0.82;
  return [
    ...range(3).map((i): UnitPart => {
      const a = (i * Math.PI * 2) / 3 + Math.PI / 6;
      return { k: 'limb', m: 'stainless', a: [Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85, rim * 0.6], b: [Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9, 0.03], r: 0.028, r2: 0.022 };
    }),
    { k: 'lathe', m: 'stainless', c: [0, 0, 0], profile: [[0, rim * 0.28], [r * 0.5, rim * 0.32], [r * 0.85, rim * 0.46], [r, rim * 0.66], [r, rim * 0.95], [r * 1.05, rim * 0.96], [r * 1.05, rim], [r * 0.9, rim]] },
    { k: 'lathe', m: 'stainless', c: [0, 0, rim], profile: [[r * 1.03, 0], [r * 0.95, H * 0.06], [r * 0.5, H * 0.13], [0, H * 0.15]] },
    cyl('iron', [0, 0, H - 0.015], 0.03, 0.03),
    ...pipe('stainless', 0.022, [[0, -r * 0.55, rim * 0.36], [0, -W / 2 + 0.05, rim * 0.36]]),
    cyl('knob', [0, -W / 2 + 0.06, rim * 0.36 + 0.035], 0.012, 0.06),
    slab('stainless', [L / 2 - 0.1, -0.09, rim * 0.6], [L / 2, 0.09, rim * 0.9], { edge: true }),
  ];
}

function chainBroiler(size: Size): UnitPart[] {
  return conveyorOven(size, { food: 'food', hot: true });
}

function coffeeUrn({ L, W, H }: Size): UnitPart[] {
  const n = L > 0.55 ? 2 : 1;
  const r = Math.min((L / n) * 0.46, W * 0.44);
  return range(n).flatMap((i): UnitPart[] => {
    const x = (i - (n - 1) / 2) * (L / n);
    return [
      { k: 'lathe', m: 'stainless', c: [x, 0.02, 0], profile: [[0, 0], [r, 0], [r, 0.03], [r * 0.96, 0.04], [r * 0.96, H * 0.8], [r, H * 0.81], [r * 0.98, H * 0.84], [r * 0.6, H * 0.94], [0, H * 0.96]] },
      cyl('iron', [x, 0.02, H * 0.97], 0.025, H * 0.06),
      cyl('screen', [x - 0.05, 0.02 - r, H * 0.45], 0.01, H * 0.45),
      cyl('base', [x + 0.02, 0.02 - r - 0.012, H * 0.2], 0.014, 0.05, 'y'),
      cyl('iron', [x + 0.02, 0.02 - r - 0.02, H * 0.2 + 0.03], 0.009, 0.05),
      slab('base', [x - r * 0.5, -W / 2, 0], [x + r * 0.5, 0, 0.02]),
    ];
  });
}

function espresso({ L, W, H }: Size): UnitPart[] {
  const groups = L > 0.6 ? 2 : 1;
  const step = L / groups;
  return [
    ...legs(L, W, 0.06, 'base', 0.018),
    slab('charcoal', [-L / 2, -W / 2 + 0.02, 0.05], [L / 2, W / 2, 0.13], { bevel: 0.01, edge: true }),
    ...range(8).map(i => slab('stainless', [-L / 2 + 0.02 + ((L - 0.04) * i) / 8, -W / 2 + 0.03, 0.13], [-L / 2 + 0.02 + ((L - 0.04) * (i + 0.6)) / 8, -W * 0.02, 0.137])),
    slab('stainless', [-L / 2, W * 0.02, 0.12], [L / 2, W / 2, H * 0.88], { edge: true }),
    slab('stainless', [-L / 2, -W * 0.36, H * 0.62], [L / 2, W / 2, H * 0.86], { bevel: 0.02, edge: true }),
    slab('charcoal', [-L / 2 + 0.02, -W * 0.36 - 0.006, H * 0.68], [L / 2 - 0.02, -W * 0.36, H * 0.8]),
    ...range(groups).flatMap((i): UnitPart[] => {
      const x = -L / 2 + step * (i + 0.5);
      return [
        cyl('stainless', [x, -W * 0.2, H * 0.58], 0.036, H * 0.1),
        { k: 'limb', m: 'iron', a: [x, -W * 0.24, H * 0.52], b: [x, -W / 2 + 0.02, H * 0.5], r: 0.013 },
        cyl('screen', [x, -W * 0.36 - 0.008, H * 0.74], 0.016, 0.008, 'y'),
        cyl('white', [x, -W * 0.22, 0.137 + 0.025], 0.028, 0.05),
      ];
    }),
    // Cups warming on top, and the steam wand.
    ...range(Math.max(3, Math.round(L / 0.09))).map((i): UnitPart => cyl('white', [-L / 2 + 0.05 + i * 0.085, W * 0.22, H * 0.88 + H * 0.05], 0.03, H * 0.1)).filter(part => part.k === 'cyl' && part.c[0] < L / 2 - 0.03),
    { k: 'limb', m: 'stainless', a: [L / 2 - 0.03, -W * 0.3, H * 0.62], b: [L / 2 - 0.02, -W * 0.36, H * 0.3], r: 0.007 },
  ];
}

function steamTable({ L, W, H }: Size): UnitPart[] {
  const n = Math.max(1, Math.round(L / 0.4));
  const w = (L - 0.06) / n;
  const top = H - 0.02;
  return [
    ...legs(L, W, top - 0.2, 'stainless', 0.02),
    slab('stainless', [-L / 2 + 0.03, -W / 2 + 0.1, 0.15], [L / 2 - 0.03, W / 2 - 0.04, 0.17]),
    slab('stainless', [-L / 2, -W / 2 + 0.08, top - 0.22], [L / 2, W / 2, top], { edge: true }),
    slab('wood', [-L / 2, -W / 2, top - 0.05], [L / 2, -W / 2 + 0.07, top - 0.02]),
    ...range(n).flatMap((i): UnitPart[] => {
      const x = -L / 2 + 0.03 + w * (i + 0.5);
      return [
        slab('dark', [x - w * 0.45, -W / 2 + 0.11, top - 0.004], [x + w * 0.45, W / 2 - 0.04, top + 0.002]),
        slab(['food', 'greens', 'sand'][i % 3] as UnitMaterial, [x - w * 0.4, -W / 2 + 0.13, top - 0.01], [x + w * 0.4, W / 2 - 0.06, top + 0.012], { bevel: 0.008 }),
      ];
    }),
    ...knobs(-L / 2 + 0.04, L / 2 - 0.04, -W / 2 + 0.08, top - 0.13, n, 'iron'),
  ];
}

/** A glass case with shelves of food. */
function displayCase({ L, W, H }: Size): UnitPart[] {
  const base = H * 0.36;
  const y0 = -W / 2 + 0.02;
  return [
    slab('base', [-L / 2 + 0.03, y0 + 0.05, 0], [L / 2 - 0.03, W / 2 - 0.03, 0.08]),
    slab('stainless', [-L / 2, y0, 0.08], [L / 2, W / 2, base], { edge: true }),
    ...louvre(frontAt(y0), -L * 0.4, L * 0.4, 0.12, 0.26, 'base', 0.04),
    slab('stainless', [-L / 2, -W * 0.2, H - 0.06], [L / 2, W / 2, H], { edge: true }),
    slab('lamp', [-L / 2 + 0.05, -W * 0.16, H - 0.07], [L / 2 - 0.05, -W * 0.1, H - 0.06]),
    ...[-1, 1].map(s => slab('stainless', [s * (L / 2 - 0.02), W / 2 - 0.04, base], [(s * L) / 2, W / 2, H - 0.05])),
    ...range(2).flatMap(i => {
      const z = base + 0.02 + ((H - base - 0.1) * i) / 2;
      const y = -W * 0.4 + i * W * 0.12;
      return [slab('stainless', [-L / 2 + 0.03, y, z - 0.008], [L / 2 - 0.03, W / 2 - 0.05, z]), ...range(Math.round(L / 0.2)).map((j): UnitPart => ({ k: 'ball', m: (['food', 'sand', 'greens'] as const)[(i + j) % 3], c: [-L / 2 + 0.12 + (j * (L - 0.24)) / Math.max(1, Math.round(L / 0.2) - 1), W * 0.08, z + 0.03], r: 0.06, scale: [1, 1.3, 0.55] }))];
    }),
    { k: 'prism', m: 'glass', plane: 'yz', outline: [[y0, base], [y0 + 0.008, base], [-W * 0.2 + 0.008, H - 0.04], [-W * 0.2, H - 0.04]], from: -L / 2, to: L / 2 },
    ...[-1, 1].map((s): UnitPart => ({ k: 'prism', m: 'glass', plane: 'yz', outline: [[y0, base], [W / 2 - 0.04, base], [W / 2 - 0.04, H - 0.05], [-W * 0.2, H - 0.05]], from: s * (L / 2 - 0.006), to: (s * L) / 2 })),
  ];
}

function microwave({ L, W, H }: Size, m: UnitMaterial): UnitPart[] {
  const y0 = -W / 2 + 0.04;
  const f = frontAt(y0);
  const split = L / 2 - L * 0.24;
  return [
    slab('dark', [-L / 2 + 0.03, y0 + 0.03, 0], [L / 2 - 0.03, W / 2 - 0.03, 0.012]),
    slab(m, [-L / 2, y0, 0.01], [L / 2, W / 2, H], { bevel: 0.008, edge: true }),
    ...windowDoor(f, -L / 2 + 0.008, split, 0.02, H - 0.012, Math.min(0.05, H * 0.16), m === 'white' ? 'white' : 'stainless'),
    ...upright(split - 0.025, y0, H * 0.22, H * 0.8, 'base', 0.007),
    onFace(f, 'charcoal', split + 0.006, L / 2 - 0.008, 0.02, H - 0.012, 0.012),
    onFace(f, 'screen', split + 0.016, L / 2 - 0.018, H * 0.74, H * 0.88, 0.015),
    ...range(9).map(i => {
      const w = (L / 2 - 0.024 - split) / 3;
      return onFace(f, 'base', split + 0.018 + w * (i % 3), split + 0.018 + w * (i % 3) + w * 0.7, H * 0.2 + Math.floor(i / 3) * H * 0.16, H * 0.2 + Math.floor(i / 3) * H * 0.16 + H * 0.09, 0.015);
    }),
  ];
}

function rapidOven({ L, W, H }: Size): UnitPart[] {
  const y0 = -W / 2 + 0.06;
  const f = frontAt(y0);
  return [
    ...legs(L, W, 0.04, 'iron', 0.018),
    slab('charcoal', [-L / 2, y0, 0.04], [L / 2, W / 2, H], { bevel: 0.015, edge: true }),
    onFace(f, 'stainless', -L / 2 + 0.015, L / 2 - 0.015, 0.08, H * 0.6, 0.022, { bevel: 0.01, edge: true }),
    ...handle(-L * 0.36, L * 0.36, y0 - 0.02, H * 0.52),
    onFace(f, 'screen', -L * 0.32, L * 0.32, H * 0.68, H * 0.9, 0.008),
    ...louvre(backAt(W / 2 - 0.02), -L * 0.36, L * 0.36, 0.1, H * 0.4, 'base', 0.04),
  ];
}

/** Two plates that close on each other: panini or tortilla grill. */
function clamshell({ L, W, H }: Size, ribbed: boolean): UnitPart[] {
  const lower = H * 0.4;
  return [
    ...legs(L, W, 0.02, 'iron', 0.015, 0.03),
    slab('stainless', [-L / 2, -W / 2 + 0.03, 0.015], [L / 2, W / 2, lower], { bevel: 0.008, edge: true }),
    slab('iron', [-L / 2 + 0.02, -W / 2 + 0.05, lower], [L / 2 - 0.02, W / 2 - 0.04, lower + 0.012]),
    slab('food', [-L * 0.25, -W * 0.24, lower + 0.01], [L * 0.25, W * 0.2, lower + 0.035], { bevel: 0.01 }),
    slab('iron', [-L / 2 + 0.02, -W / 2 + 0.05, lower + 0.035], [L / 2 - 0.02, W / 2 - 0.04, lower + 0.05]),
    slab('stainless', [-L / 2 + 0.01, -W / 2 + 0.04, lower + 0.05], [L / 2 - 0.01, W / 2 - 0.02, H * 0.86], { bevel: 0.015, edge: true }),
    ...(ribbed ? range(5).map(i => slab('base', [-L * 0.4 + i * L * 0.18, -W / 2 + 0.06, H * 0.85], [-L * 0.4 + i * L * 0.18 + 0.02, W * 0.3, H * 0.9])) : []),
    ...[-1, 1].map((s): UnitPart => ({ k: 'limb', m: 'iron', a: [s * L * 0.3, W * 0.2, H * 0.86], b: [s * L * 0.3, -W / 2 + 0.03, H * 0.94], r: 0.008 })),
    cyl('iron', [0, -W / 2 + 0.025, H * 0.94], 0.012, L * 0.62, 'x'),
    ...knobs(-L * 0.2, L * 0.2, -W / 2 + 0.03, lower * 0.55, 1, 'knob', 0.016),
  ];
}

function riceCooker({ L, W, H }: Size): UnitPart[] {
  const r = Math.min(L, W) * 0.46;
  return [
    { k: 'lathe', m: 'stainless', c: [0, 0, 0], profile: [[0, 0.01], [r * 0.85, 0.01], [r * 0.95, 0.04], [r * 0.95, H * 0.68], [r, H * 0.7], [r, H * 0.74], [r * 0.9, H * 0.74]] },
    { k: 'lathe', m: 'aluminum', c: [0, 0, 0], profile: [[r * 0.95, H * 0.74], [r * 0.9, H * 0.8], [r * 0.4, H * 0.9], [0, H * 0.92]] },
    cyl('iron', [0, 0, H * 0.95], 0.03, H * 0.09),
    slab('charcoal', [-0.06, -r - 0.012, H * 0.12], [0.06, -r * 0.8, H * 0.36], { bevel: 0.006 }),
    slab('glow', [-0.012, -r - 0.015, H * 0.2], [0.012, -r - 0.012, H * 0.25]),
    ...[-1, 1].map((s): UnitPart => ({ k: 'box', m: 'iron', c: [s * (r + 0.004), 0, H * 0.6], s: [0.02, 0.1, 0.03] })),
  ];
}

function soupWarmer({ L, W, H }: Size): UnitPart[] {
  const r = Math.min(L, W) * 0.44;
  return [
    { k: 'lathe', m: 'charcoal', c: [0, 0, 0], profile: [[0, 0.01], [r * 0.92, 0.01], [r, 0.05], [r, H * 0.7], [r * 0.94, H * 0.72]] },
    { k: 'lathe', m: 'stainless', c: [0, 0, 0], profile: [[r * 1.02, H * 0.7], [r * 1.02, H * 0.74], [r * 0.9, H * 0.82], [r * 0.3, H * 0.88], [0, H * 0.89]] },
    cyl('iron', [0, 0, H * 0.92], 0.022, H * 0.1),
    { k: 'limb', m: 'stainless', a: [r * 0.4, 0, H * 0.78], b: [r * 0.75, 0.02, H * 0.97], r: 0.007 },
    ...knobs(-0.04, 0.04, -r, H * 0.25, 1, 'iron', 0.018),
  ];
}

/** Prep or pot sink: bowls in a top with drainboards, a splash back and taps. */
function sinkTable({ L, W, H }: Size, bowls: number): UnitPart[] {
  const top = Math.min(H * 0.82, 0.92);
  const bowl = bowls === 3 ? L * 0.2 : L * 0.3;
  const depth = 0.3;
  const y0 = -W / 2 + 0.05;
  const y1 = W / 2 - 0.1;
  const x0 = (-bowl * bowls) / 2;
  return [
    ...legs(L, W, top - 0.05, 'stainless', 0.02),
    slab('stainless', [-L / 2, -W / 2, top - 0.03], [x0, W / 2 - 0.02, top], { edge: true }),
    slab('stainless', [-x0, -W / 2, top - 0.03], [L / 2, W / 2 - 0.02, top], { edge: true }),
    slab('stainless', [x0, -W / 2, top - 0.03], [-x0, y0, top]),
    slab('stainless', [x0, y1, top - 0.03], [-x0, W / 2 - 0.02, top]),
    slab('stainless', [-L / 2, W / 2 - 0.025, top - 0.03], [L / 2, W / 2, H - 0.06], { edge: true }),
    // Drainboard ribs.
    ...[-1, 1].flatMap(s => range(4).map(i => slab('stainless', [s * (-x0 + 0.05), y0 + 0.03 + i * 0.1, top], [s * (L / 2 - 0.05), y0 + 0.045 + i * 0.1, top + 0.006]))),
    ...range(bowls).flatMap((i): UnitPart[] => {
      const a = x0 + bowl * i;
      const b = a + bowl;
      return [
        slab('stainless', [a, y0, top - depth], [b, y1, top - depth + 0.01]),
        slab('stainless', [a, y0, top - depth], [a + 0.012, y1, top]),
        slab('stainless', [b - 0.012, y0, top - depth], [b, y1, top]),
        slab('stainless', [a, y0, top - depth], [b, y0 + 0.01, top]),
        slab('stainless', [a, y1 - 0.01, top - depth], [b, y1, top]),
        slab(i === 1 ? 'screen' : 'white', [a + 0.012, y0 + 0.01, top - 0.12], [b - 0.012, y1 - 0.01, top - 0.1]),
        cyl('base', [(a + b) / 2, (y0 + y1) / 2, top - depth - 0.06], 0.025, 0.12),
      ];
    }),
    ...(bowls === 3 ? [-0.5, 0.5] : [0]).flatMap((t): UnitPart[] => [
      ...pipe('stainless', 0.012, [[t * bowl * 2, W / 2 - 0.04, H - 0.12], [t * bowl * 2, W * 0.06, H - 0.12], [t * bowl * 2, W * 0.06, H - 0.17]]),
      cyl('stainless', [t * bowl * 2, W / 2 - 0.04, H - 0.06], 0.014, 0.12),
      ...[-1, 1].map(s => cyl('knob', [t * bowl * 2 + s * 0.08, W / 2 - 0.05, H - 0.12], 0.014, 0.05, 'y')),
    ]),
  ];
}

/** A spray valve on a spring riser over a small sink. Drawn at a nominal size: the source gives none. */
function preRinse({ L, W, H }: Size): UnitPart[] {
  const top = H * 0.64;
  return [
    ...legs(L, W, top - 0.06),
    slab('stainless', [-L / 2, -W / 2, top - 0.22], [L / 2, W / 2, top - 0.2]),
    ...[-1, 1].flatMap(s => [slab('stainless', [s * (L / 2 - 0.02), -W / 2, top - 0.22], [(s * L) / 2, W / 2, top]), slab('stainless', [-L / 2, s * (W / 2 - 0.02), top - 0.22], [L / 2, (s * W) / 2, top])]),
    ...pipe('stainless', 0.014, [[0, W / 2 - 0.05, top], [0, W / 2 - 0.05, H - 0.04]]),
    { k: 'limb', m: 'stainless', a: [0, W / 2 - 0.05, H - 0.04], b: [0, 0, H - 0.06], r: 0.016 },
    { k: 'limb', m: 'iron', a: [0, 0, H - 0.06], b: [0, -W * 0.08, top + 0.2], r: 0.013 },
    { k: 'limb', m: 'stainless', a: [0, -W * 0.08, top + 0.2], b: [0, -W * 0.1, top + 0.1], r: 0.018, r2: 0.03 },
  ];
}

function undercounterWasher({ L, W, H }: Size): UnitPart[] {
  const y0 = -W / 2 + 0.068;
  const f = frontAt(y0);
  return [
    ...legs(L, W, 0.1, 'base', 0.02, 0.05),
    slab('stainless', [-L / 2, y0, 0.1], [L / 2, W / 2, H], { edge: true }),
    onFace(f, 'stainless', -L / 2 + 0.01, L / 2 - 0.01, 0.26, H - 0.14, 0.025, { edge: true }),
    ...handle(-L * 0.36, L * 0.36, y0 - 0.025, H - 0.2, 'base', 0.01),
    onFace(f, 'charcoal', -L / 2 + 0.01, L / 2 - 0.01, H - 0.12, H - 0.02, 0.012),
    onFace(f, 'screen', -L * 0.34, -L * 0.1, H - 0.1, H - 0.04, 0.016),
    ...range(3).map(i => cyl('white', [L * 0.1 + i * 0.07, y0 - 0.016, H - 0.07], 0.014, 0.01, 'y')),
    ...louvre(f, -L * 0.4, L * 0.4, 0.13, 0.23, 'base', 0.035),
  ];
}

/** Door-type machine: a hood that lifts, a wash tank below, and a rack of plates. */
function doorWasher({ L, W, H }: Size): UnitPart[] {
  const table = H * 0.52;
  const box = H * 0.86;
  const y0 = -W / 2 + 0.06;
  return [
    ...legs(L, W, 0.14, 'stainless', 0.022, 0.07),
    slab('stainless', [-L / 2 + 0.04, y0 + 0.02, 0.14], [L / 2 - 0.04, W / 2 - 0.03, table], { edge: true }),
    ...door(frontAt(y0 + 0.02), -L / 2 + 0.06, L / 2 - 0.06, 0.2, table - 0.06, 'stainless'),
    slab('stainless', [-L / 2, y0, table - 0.03], [L / 2, W / 2 - 0.02, table + 0.01], { edge: true }),
    // The hood, half lifted, so the rack shows.
    slab('stainless', [-L / 2 + 0.02, y0 + 0.01, table + H * 0.12], [L / 2 - 0.02, W / 2 - 0.04, box], { bevel: 0.012, edge: true }),
    slab('dark', [-L / 2 + 0.05, y0 + 0.05, table + H * 0.11], [L / 2 - 0.05, W / 2 - 0.07, table + H * 0.12 + 0.004]),
    slab('screen', [-L * 0.36, y0 + 0.06, table + 0.01], [L * 0.36, W * 0.36, table + 0.035]),
    ...range(7).map((i): UnitPart => cyl('white', [-L * 0.28 + i * L * 0.093, 0, table + 0.035 + H * 0.045], H * 0.045, 0.008, 'x')),
    slab('stainless', [-L / 2 + 0.04, W / 2 - 0.05, table], [L / 2 - 0.04, W / 2 - 0.02, H - 0.05]),
    // Control head and the lift handle.
    slab('charcoal', [-L / 2 + 0.06, y0 + 0.06, box + 0.005], [L / 2 - 0.06, W / 2 - 0.02, H], { bevel: 0.008, edge: true }),
    onFace(frontAt(y0 + 0.06), 'screen', -L * 0.3, -L * 0.08, box + 0.03, H - 0.03, 0.006),
    ...handle(-L * 0.4, L * 0.4, y0 + 0.01, table + H * 0.17),
    ...[-1, 1].map((s): UnitPart => ({ k: 'limb', m: 'stainless', a: [s * (L / 2 - 0.014), y0 - 0.02, table + H * 0.17], b: [s * (L / 2 - 0.014), W / 2 - 0.05, box + 0.02], r: 0.011 })),
  ];
}

function conveyorWasher({ L, W, H }: Size): UnitPart[] {
  const belt = H * 0.5;
  const top = H * 0.86;
  const t = L / 2 - L * 0.09;
  const y0 = -W / 2 + 0.04;
  const f = frontAt(y0);
  return [
    ...legs(L, W, 0.14, 'stainless', 0.022, 0.08),
    slab('stainless', [-t, y0, 0.14], [t, W / 2 - 0.02, belt - 0.02], { edge: true }),
    slab('stainless', [-L / 2, y0 + 0.03, belt - 0.03], [L / 2, W / 2 - 0.05, belt], { edge: true }),
    slab('stainless', [-t, y0, belt], [t, W / 2 - 0.02, top], { bevel: 0.01, edge: true }),
    // Curtains at both ends, over the rack opening.
    ...[-1, 1].flatMap(s => range(5).map(i => slab('slate', [s * t, y0 + 0.06 + i * ((W - 0.18) / 5), belt + 0.02], [s * (t + 0.006), y0 + 0.06 + (i + 0.85) * ((W - 0.18) / 5), belt + (top - belt) * 0.72]))),
    ...windowDoor(f, -t + 0.05, -0.01, belt + 0.04, top - 0.06, 0.06),
    ...windowDoor(f, 0.01, t - 0.05, belt + 0.04, top - 0.06, 0.06),
    ...[-1, 1].flatMap(s => handle(s > 0 ? 0.08 : -t + 0.12, s > 0 ? t - 0.12 : -0.08, y0, belt + 0.07, 'base')),
    ...door(f, -t + 0.04, 0, 0.18, belt - 0.08, 'stainless'),
    ...door(f, 0, t - 0.04, 0.18, belt - 0.08, 'stainless'),
    slab('charcoal', [-t * 0.6, y0 + 0.04, top], [t * 0.4, W / 2 - 0.1, H], { bevel: 0.008, edge: true }),
    onFace(frontAt(y0 + 0.04), 'screen', -t * 0.5, -t * 0.1, top + 0.04, H - 0.04, 0.006),
    slab('galvanized', [t * 0.55, -0.1, top], [t * 0.85, 0.12, H - 0.02], { edge: true }),
  ];
}

/** Reach-in: solid doors, or a glass door with stock behind it. */
function reachIn({ L, W, H }: Size, look: { m: UnitMaterial; glass: boolean }): UnitPart[] {
  const y0 = -W / 2 + 0.08;
  const f = frontAt(y0);
  const kick = 0.14;
  const head = H - Math.min(0.2, H * 0.12);
  const doors = L > 1 ? 2 : 1;
  const w = (L - 0.02) / doors;
  const parts: UnitPart[] = [
    ...legs(L, W, 0.06, 'iron', 0.025),
    slab(look.m, [-L / 2, y0, 0.05], [L / 2, W / 2, head], { edge: true }),
    slab(look.m, [-L / 2, y0, head], [L / 2, W / 2, H], { edge: true }),
    ...louvre(f, -L * 0.42, L * 0.42, head + 0.03, H - 0.03, 'base', 0.035),
    onFace(f, 'dark', -L / 2 + 0.01, L / 2 - 0.01, 0.07, kick, 0.004),
    onFace(f, 'screen', L * 0.2, L * 0.36, head + 0.005, head + 0.025, 0.02),
  ];
  range(doors).forEach(i => {
    const a = -L / 2 + 0.01 + w * i;
    const b = a + w;
    parts.push(onFace(f, 'dark', a, b, kick, head - 0.005, 0.002));
    if (look.glass) parts.push(...windowDoor(f, a + 0.004, b - 0.004, kick + 0.01, head - 0.01, 0.07, look.m));
    else parts.push(onFace(f, look.m, a + 0.006, b - 0.006, kick + 0.01, head - 0.01, 0.04, { bevel: 0.006, edge: true }));
    parts.push(...upright(doors === 2 && i === 0 ? b - 0.06 : doors === 2 ? a + 0.06 : b - 0.06, y0 - (look.glass ? 0.016 : 0.038), (kick + head) / 2 - 0.12, (kick + head) / 2 + 0.16, 'base', 0.01));
  });
  return parts;
}

function prepTable({ L, W, H }: Size): UnitPart[] {
  const top = H - 0.1;
  const y0 = -W / 2 + 0.16;
  const f = frontAt(y0);
  const doors = Math.max(1, Math.round(L / 0.62));
  const w = L / doors;
  const pans = Math.max(3, Math.round(L / 0.2));
  return [
    ...legs(L, W * 0.8, 0.08, 'iron', 0.025),
    slab('stainless', [-L / 2, y0, 0.08], [L / 2, W / 2, top], { edge: true }),
    ...range(doors).flatMap(i => [onFace(f, 'dark', -L / 2 + w * i + 0.004, -L / 2 + w * (i + 1) - 0.004, 0.2, top - 0.04, 0.002), onFace(f, 'stainless', -L / 2 + w * i + 0.01, -L / 2 + w * (i + 1) - 0.01, 0.206, top - 0.046, 0.035, { bevel: 0.005, edge: true }), ...handle(-L / 2 + w * i + w * 0.25, -L / 2 + w * i + w * 0.75, y0 - 0.034, top - 0.09, 'base', 0.009)]),
    ...louvre(f, -L * 0.45, L * 0.45, 0.1, 0.18, 'base', 0.03),
    slab('white', [-L / 2 + 0.01, -W / 2, top - 0.005], [L / 2 - 0.01, -W * 0.06, top + 0.012], { bevel: 0.004, edge: true }),
    slab('stainless', [-L / 2, -W * 0.06, top], [L / 2, W / 2, top + 0.03], { edge: true }),
    ...range(pans).map(i => slab((['greens', 'knob', 'sand', 'food', 'white', 'greens', 'brick'] as const)[i % 7], [-L / 2 + 0.05 + ((L - 0.1) * i) / pans, -W * 0.02, top + 0.02], [-L / 2 + 0.05 + ((L - 0.1) * (i + 0.86)) / pans, W * 0.2, top + 0.038], { bevel: 0.006 })),
    // The raised lid behind the pans.
    { k: 'prism', m: 'stainless', plane: 'yz', outline: [[W * 0.22, top + 0.03], [W / 2, top + 0.03], [W / 2, H], [W * 0.36, H]], from: -L / 2 + 0.01, to: L / 2 - 0.01, edge: true },
  ];
}

function iceMaker({ L, W, H }: Size): UnitPart[] {
  const y0 = -W / 2 + 0.03;
  const f = frontAt(y0);
  return [
    ...legs(L, W, 0.12, 'base', 0.02, 0.05),
    slab('stainless', [-L / 2, y0, 0.12], [L / 2, W / 2, H], { edge: true }),
    ...louvre(f, -L * 0.4, L * 0.4, 0.16, 0.36, 'base', 0.035),
    onFace(f, 'charcoal', -L / 2 + 0.02, L / 2 - 0.02, 0.42, H - 0.12, 0.024, { bevel: 0.01, edge: true }),
    onFace(f, 'base', -L * 0.2, L * 0.2, H - 0.2, H - 0.17, 0.03),
    onFace(f, 'screen', -L * 0.12, L * 0.12, H - 0.08, H - 0.04, 0.006),
  ];
}

function vending({ L, W, H }: Size): UnitPart[] {
  const y0 = -W / 2 + 0.05;
  const f = frontAt(y0);
  const a = -L / 2 + 0.04;
  const b = L / 2 - L * 0.24;
  const rows = 6;
  const cols = 7;
  return [
    ...legs(L, W, 0.05, 'iron', 0.03),
    slab('charcoal', [-L / 2, y0, 0.04], [L / 2, W / 2, H], { bevel: 0.012, edge: true }),
    onFace(f, 'white', a, b, H * 0.24, H - 0.06, 0.004),
    onFace(f, 'lamp', a, b, H - 0.075, H - 0.06, 0.008),
    ...range(rows).flatMap(r => {
      const z = H * 0.26 + ((H * 0.7 - 0.06) * r) / rows;
      return [onFace(f, 'base', a, b, z - 0.012, z, 0.03), ...range(cols).map((c): UnitPart => cyl((['knob', 'greens', 'food', 'air', 'sand', 'brick'] as const)[(r + c * 2) % 6], [a + ((b - a) * (c + 0.5)) / cols, y0 - 0.014, z + 0.055], 0.026, 0.11))];
    }),
    onFace(f, 'glass', a, b, H * 0.24, H - 0.06, 0.046),
    ...frame(f, a, b, H * 0.24, H - 0.06, 0.02, 'base'),
    onFace(f, 'dark', a + 0.08, b - 0.08, H * 0.09, H * 0.18, 0.01),
    onFace(f, 'base', b + 0.04, L / 2 - 0.03, H * 0.46, H * 0.72, 0.02, { edge: true }),
    onFace(f, 'screen', b + 0.055, L / 2 - 0.045, H * 0.62, H * 0.7, 0.026),
    ...range(6).map(i => onFace(f, 'white', b + 0.055 + (i % 2) * 0.05, b + 0.09 + (i % 2) * 0.05, H * 0.48 + Math.floor(i / 2) * 0.05, H * 0.48 + Math.floor(i / 2) * 0.05 + 0.03, 0.026)),
  ];
}

// Fixtures and furniture: no heat gain. Backs are on the +y side.

function toilet({ L, W, H }: Size): UnitPart[] {
  const seat = H * 0.56;
  const r = L * 0.43;
  const long = (W * 0.66) / 2 / r;
  const y = -W / 2 + r * long;
  return [
    { k: 'lathe', m: 'white', c: [0, y + 0.03, 0], profile: [[r * 0.62, 0], [r * 0.55, seat * 0.35], [r * 0.85, seat * 0.8], [r * 0.96, seat * 0.94], [r * 0.7, seat * 0.94], [r * 0.4, seat * 0.6], [0, seat * 0.55]], scale: [1, long, 1] },
    slab('white', [-L * 0.2, y, 0], [L * 0.2, W / 2 - 0.06, seat * 0.8], { bevel: 0.03 }),
    { k: 'lathe', m: 'linen', c: [0, y, seat * 0.94], profile: [[r, 0], [r, 0.02], [r * 0.6, 0.02], [r * 0.6, 0]], scale: [1, long, 1] },
    cyl('screen', [0, y, seat * 0.66], r * 0.5, 0.01),
    slab('white', [-L * 0.44, W / 2 - 0.21, seat * 0.9], [L * 0.44, W / 2 - 0.02, H - 0.03], { bevel: 0.025 }),
    slab('white', [-L * 0.47, W / 2 - 0.225, H - 0.035], [L * 0.47, W / 2 - 0.01, H], { bevel: 0.012, edge: true }),
    slab('linen', [-L * 0.3, y + r * long * 0.86, seat * 0.95], [L * 0.3, W / 2 - 0.2, seat * 0.95 + 0.04], { bevel: 0.015 }),
    cyl('stainless', [-L * 0.34, W / 2 - 0.225, H - 0.1], 0.014, 0.03, 'y'),
  ];
}

function urinal({ L, W, H }: Size): UnitPart[] {
  const lip = H * 0.42;
  return [
    slab('white', [-L / 2, W / 2 - 0.09, lip - 0.12], [L / 2, W / 2, H * 0.84], { bevel: 0.04 }),
    ...[-1, 1].map(s => slab('white', [s * (L / 2 - 0.05), -W * 0.2, lip], [(s * L) / 2, W / 2 - 0.02, H * 0.8], { bevel: 0.02 })),
    { k: 'lathe', m: 'white', c: [0, -W * 0.06, lip - 0.12], profile: [[L * 0.2, 0], [L * 0.42, 0.1], [L * 0.46, 0.16], [L * 0.36, 0.16], [0, 0.06]], scale: [1, (W * 0.44) / (L * 0.46), 1] },
    cyl('dark', [0, -W * 0.02, lip - 0.05], 0.03, 0.01),
    ...pipe('stainless', 0.016, [[0, W / 2 - 0.05, H * 0.84], [0, W / 2 - 0.05, H - 0.06]]),
    cyl('stainless', [0, W / 2 - 0.06, H - 0.07], 0.032, 0.13),
  ];
}

function lavatory({ L, W, H }: Size): UnitPart[] {
  const rim = Math.min(0.86, H);
  const parts: UnitPart[] = [
    slab('white', [-L / 2, -W / 2, rim - 0.13], [L / 2, W / 2, rim], { bevel: 0.03 }),
    { k: 'lathe', m: 'aluminum', c: [0, -W * 0.08, rim + 0.001], profile: [[L * 0.36, 0], [L * 0.34, 0.004], [0, 0.002]], scale: [1, (W * 0.3) / (L * 0.36), 1] },
    cyl('dark', [0, -W * 0.08, rim + 0.005], 0.02, 0.006),
    cyl('stainless', [0, W * 0.34, rim + 0.07], 0.016, 0.14),
    { k: 'limb', m: 'stainless', a: [0, W * 0.34, rim + 0.13], b: [0, W * 0.06, rim + 0.1], r: 0.013 },
    ...pipe('stainless', 0.018, [[0, -W * 0.08, rim - 0.13], [0, -W * 0.08, rim - 0.3], [0, W / 2 - 0.02, rim - 0.3]]),
  ];
  if (H > 1.5) parts.push(slab('charcoal', [-L * 0.48, W / 2 - 0.025, 1.02], [L * 0.48, W / 2, H]), slab('aluminum', [-L * 0.46, W / 2 - 0.032, 1.04], [L * 0.46, W / 2 - 0.024, H - 0.02]));
  // Soap, within reach.
  parts.push(slab('charcoal', [L * 0.3, W * 0.3, rim], [L * 0.42, W * 0.42, rim + 0.15], { bevel: 0.01 }));
  return parts;
}

function handSink({ L, W, H }: Size): UnitPart[] {
  const rim = H * 0.76;
  return [
    ...[-1, 1].map(s => slab('stainless', [s * (L / 2 - 0.015), -W / 2, rim - 0.16], [(s * L) / 2, W / 2, rim], { edge: true })),
    slab('stainless', [-L / 2, -W / 2, rim - 0.16], [L / 2, -W / 2 + 0.015, rim], { edge: true }),
    slab('stainless', [-L / 2, W / 2 - 0.08, rim - 0.16], [L / 2, W / 2, rim]),
    slab('galvanized', [-L / 2, -W / 2, rim - 0.16], [L / 2, W / 2, rim - 0.145]),
    slab('stainless', [-L / 2, W / 2 - 0.02, rim], [L / 2, W / 2, H - 0.04], { edge: true }),
    cyl('dark', [0, -0.02, rim - 0.14], 0.025, 0.006),
    ...pipe('stainless', 0.012, [[0, W / 2 - 0.02, H - 0.08], [0, W / 2 - 0.07, H - 0.08], [0, W / 2 - 0.07, H - 0.01], [0, -W * 0.02, H - 0.01], [0, -W * 0.02, H - 0.07]]),
    ...[-1, 1].map(s => cyl(s < 0 ? 'knob' : 'screen', [s * 0.1, W / 2 - 0.04, H - 0.08], 0.018, 0.05, 'y')),
    cyl('base', [0, -0.02, rim - 0.26], 0.02, 0.2),
  ];
}

function mopSink({ L, W, H }: Size): UnitPart[] {
  const rim = 0.28;
  const t = 0.05;
  return [
    slab('white', [-L / 2, -W / 2, 0], [L / 2, W / 2, 0.06]),
    ...[-1, 1].flatMap(s => [slab('white', [s * (L / 2 - t), -W / 2, 0], [(s * L) / 2, W / 2, rim], { bevel: 0.01, edge: true }), slab('white', [-L / 2, s * (W / 2 - t), 0], [L / 2, (s * W) / 2, rim], { bevel: 0.01, edge: true })]),
    cyl('dark', [0, 0, 0.063], 0.05, 0.008),
    slab('stainless', [-0.1, W / 2 - 0.02, H - 0.1], [0.1, W / 2, H - 0.02]),
    ...pipe('stainless', 0.014, [[0, W / 2 - 0.02, H - 0.06], [0, W * 0.1, H - 0.06], [0, W * 0.1, H - 0.14]]),
    // A mop in its bucket.
    cyl('knob', [L * 0.12, -W * 0.12, 0.2], 0.1, 0.24),
    { k: 'limb', m: 'wood', a: [L * 0.12, -W * 0.12, 0.2], b: [-L * 0.3, W * 0.3, Math.max(H, 1.2)], r: 0.013 },
  ];
}

function tableFrame(L: number, W: number, top: number): UnitPart[] {
  return [
    slab('stainless', [-L / 2, -W / 2, top - 0.04], [L / 2, W / 2, top], { bevel: 0.006, edge: true }),
    ...legs(L, W, top - 0.03, 'stainless', 0.02, 0.05),
    slab('galvanized', [-L / 2 + 0.05, -W / 2 + 0.05, 0.22], [L / 2 - 0.05, W / 2 - 0.05, 0.24]),
  ];
}

function workTable({ L, W, H }: Size): UnitPart[] {
  const tubs = Math.max(1, Math.round(L / 0.5));
  return [
    ...tableFrame(L, W, H),
    slab('wood', [-L * 0.34, -W * 0.36, H], [-L * 0.34 + Math.min(0.5, L * 0.3), W * 0.1, H + 0.025], { bevel: 0.006 }),
    ...range(3).map((i): UnitPart => ({ k: 'ball', m: 'greens', c: [-L * 0.3 + i * 0.09, -W * 0.1, H + 0.045], r: 0.045, scale: [1, 0.8, 0.7] })),
    { k: 'lathe', m: 'stainless', c: [L * 0.2, W * 0.1, H], profile: [[0.07, 0], [0.15, 0.11], [0.14, 0.11], [0, 0.02]] },
    slab('stainless', [L * 0.02, -W * 0.36, H], [L * 0.02 + 0.32, -W * 0.08, H + 0.025], { bevel: 0.005 }),
    ...range(tubs).map(i => slab((['white', 'linen', 'sand'] as const)[i % 3], [-L / 2 + 0.08 + (i * (L - 0.16)) / tubs, -W * 0.3, 0.24], [-L / 2 + 0.02 + ((i + 1) * (L - 0.16)) / tubs, W * 0.3, 0.5], { bevel: 0.015 })),
  ];
}

/** The cooks' counter across from the line: plates go up on the shelf, under the lamps, and servers take them. */
function passCounter({ L, W, H }: Size): UnitPart[] {
  const top = Math.min(0.9, H);
  const parts = [
    ...tableFrame(L, W, top),
    slab('wood', [-L * 0.42, -W * 0.44, top], [-L * 0.12, -W * 0.06, top + 0.02], { bevel: 0.005 }),
    ...range(3).map(i => slab((['greens', 'food', 'knob'] as const)[i], [L * 0.02 + i * 0.16, -W * 0.4, top], [L * 0.02 + i * 0.16 + 0.14, -W * 0.12, top + 0.04], { bevel: 0.008 })),
  ];
  if (H < top + 0.25) return parts;
  return [
    ...parts,
    ...[-1, 1].map(s => slab('stainless', [s * (L / 2 - 0.06) - 0.02, W * 0.16, top], [s * (L / 2 - 0.06) + 0.02, W * 0.2, H])),
    slab('stainless', [-L / 2, 0, H - 0.04], [L / 2, W / 2, H - 0.01], { edge: true }),
    slab('glow', [-L * 0.4, W * 0.1, H - 0.055], [L * 0.4, W * 0.16, H - 0.04]),
    ...range(Math.max(2, Math.round(L / 0.5))).flatMap((i, _, all): UnitPart[] => {
      const x = -L / 2 + (L * (i + 0.5)) / all.length;
      return [cyl('linen', [x, W * 0.26, H - 0.002], 0.12, 0.016), { k: 'ball', m: i % 2 ? 'food' : 'greens', c: [x, W * 0.26, H + 0.006], r: 0.055, scale: [1.2, 1, 0.4] }];
    }),
  ];
}

function dishTable({ L, W, H }: Size): UnitPart[] {
  const top = Math.min(0.9, H);
  const racks = Math.max(1, Math.floor((L - 0.1) / 0.54));
  return [
    ...tableFrame(L, W, top),
    slab('stainless', [-L / 2, -W / 2, top], [L / 2, -W / 2 + 0.03, top + 0.06], { edge: true }),
    slab('stainless', [-L / 2, W / 2 - 0.03, top], [L / 2, W / 2, H], { edge: true }),
    ...range(racks).flatMap(i => {
      const x = (i - (racks - 1) / 2) * 0.54;
      return [
        slab((['screen', 'slate'] as const)[i % 2], [x - 0.24, -0.24, top], [x + 0.24, 0.24, top + 0.1], { bevel: 0.01 }),
        ...range(6).map((k): UnitPart => ({ k: 'cyl', m: 'linen', c: [x - 0.18 + k * 0.07, 0, top + 0.12], r: 0.12, h: 0.014, axis: 'x' })),
      ];
    }),
  ];
}

function wireShelves({ L, W, H }: Size): UnitPart[] {
  const tiers = 4;
  const z = (i: number) => 0.18 + ((H - 0.4) * i) / (tiers - 1);
  const goods: UnitMaterial[] = ['sand', 'linen', 'brick', 'white', 'wood', 'greens', 'slate', 'food'];
  return [
    ...[-1, 1].flatMap(sx => [-1, 1].map(sy => cyl('galvanized', [sx * (L / 2 - 0.025), sy * (W / 2 - 0.025), H / 2], 0.014, H))),
    ...range(tiers).flatMap(i => [
      ...[-1, 1].map(s => slab('galvanized', [-L / 2, s * (W / 2 - 0.02) - 0.008, z(i) - 0.03], [L / 2, s * (W / 2 - 0.02) + 0.008, z(i)])),
      slab('galvanized', [-L / 2 + 0.01, -W / 2 + 0.02, z(i) - 0.012], [L / 2 - 0.01, W / 2 - 0.02, z(i)]),
    ]),
    ...range(tiers).flatMap(i => {
      const n = Math.max(1, Math.round(L / 0.3));
      const room = (i < tiers - 1 ? z(i + 1) - z(i) : H - z(i) + 0.06) - 0.1;
      return range(n)
        .filter(k => (k * 7 + i * 3) % 5 !== 0)
        .map((k): UnitPart => {
          const x0 = -L / 2 + 0.04 + ((L - 0.08) * k) / n;
          const x1 = -L / 2 + 0.01 + ((L - 0.08) * (k + 1)) / n;
          const h = Math.max(0.06, room * (0.6 + ((k * 5 + i * 2) % 4) * 0.12));
          const m = goods[(k * 3 + i * 5) % goods.length];
          return (k + i) % 3 === 0 ? cyl(m, [(x0 + x1) / 2, 0, z(i) + h / 2], Math.min(x1 - x0, W - 0.08) / 2 - 0.01, h) : slab(m, [x0, -W * 0.36, z(i)], [x1, W * 0.36, z(i) + h], { bevel: 0.012 });
        });
    }),
  ];
}

/** Parts turned half round their own middle, and parts moved. */
function turned(parts: readonly UnitPart[]): UnitPart[] {
  const flip = ([x, y, z]: V3): V3 => [-x, -y, z];
  return parts.map((part): UnitPart => {
    if (part.k === 'limb') return { ...part, a: flip(part.a), b: flip(part.b) };
    if (part.k === 'prism') return { ...part, outline: part.outline.map(([u, v]): [number, number] => [-u, v]), from: -part.to, to: -part.from };
    return 'c' in part ? { ...part, c: flip(part.c) } : part;
  });
}

function shifted(parts: readonly UnitPart[], x: number, y: number, z: number): UnitPart[] {
  return parts.map((part): UnitPart => {
    if (part.k === 'limb') return { ...part, a: [part.a[0] + x, part.a[1] + y, part.a[2] + z], b: [part.b[0] + x, part.b[1] + y, part.b[2] + z] };
    if (part.k === 'prism') return { ...part, outline: part.outline.map(([u, v]): [number, number] => [u + (part.plane === 'yz' ? y : x), v + z]), from: part.from + (part.plane === 'yz' ? x : y), to: part.to + (part.plane === 'yz' ? x : y) };
    return 'c' in part ? { ...part, c: [part.c[0] + x, part.c[1] + y, part.c[2] + z] } : part;
  });
}

/** A table with as many chairs along both long sides as it is long enough for. */
function tableSet({ L, W }: Size, m: UnitMaterial, seat: UnitPart[]): UnitPart[] {
  const deep = Math.max(0.5, W - 1.05);
  const n = Math.max(1, Math.round(L / 0.62));
  return [
    slab(m, [-L / 2, -deep / 2, 0.71], [L / 2, deep / 2, 0.745], { bevel: 0.01, edge: true }),
    ...(L > 1.4 ? legs(L, deep, 0.71, 'iron', 0.03, 0.25) : [cyl('iron', [0, 0, 0.36], 0.04, 0.7), slab('iron', [-L * 0.3, -0.04, 0], [L * 0.3, 0.04, 0.03]), slab('iron', [-0.04, -0.26, 0], [0.04, 0.26, 0.03])]),
    ...range(n).flatMap(i => {
      const x = ((i + 0.5) / n - 0.5) * (L - 0.06);
      return [...shifted(seat, x, W / 2 - 0.24, 0), ...shifted(turned(seat), x, -W / 2 + 0.24, 0)];
    }),
  ];
}

function barSet({ L, W }: Size): UnitPart[] {
  const n = Math.max(1, Math.floor(L / 0.6));
  return [...shifted(barCounter(L - 0.04), 0, W / 2 - 0.34, 0), ...range(n).flatMap(i => shifted(turned(stool()), (i - (n - 1) / 2) * 0.6, -W / 2 + 0.23, 0))];
}

function sofa({ L, W, H }: Size): UnitPart[] {
  const seats = Math.max(1, Math.round((L - 0.3) / 0.58));
  return [
    ...legs(L, W, 0.12, 'wood', 0.02),
    slab('slate', [-L / 2, -W / 2 + 0.03, 0.1], [L / 2, W / 2, 0.28], { bevel: 0.03 }),
    slab('slate', [-L / 2, W / 2 - 0.2, 0.2], [L / 2, W / 2, H], { bevel: 0.05 }),
    ...[-1, 1].map(s => slab('slate', [s * (L / 2 - 0.15), -W / 2 + 0.03, 0.2], [(s * L) / 2, W / 2, H * 0.76], { bevel: 0.05 })),
    ...range(seats).map(i => slab('linen', [-L / 2 + 0.16 + ((L - 0.32) * i) / seats, -W / 2 + 0.02, 0.28], [-L / 2 + 0.15 + ((L - 0.32) * (i + 1)) / seats, W / 2 - 0.2, 0.43], { bevel: 0.04 })),
  ];
}

/** A counter for a host or a receptionist, who stands on its +y side. */
function reception({ L, W, H }: Size): UnitPart[] {
  return [
    slab('charcoal', [-L / 2 + 0.03, -W / 2 + 0.08, 0], [L / 2 - 0.03, W / 2 - 0.02, 0.08]),
    slab('wood', [-L / 2, -W / 2 + 0.05, 0.08], [L / 2, -W / 2 + 0.1, H - 0.04], { edge: true }),
    ...[-1, 1].map(s => slab('wood', [s * (L / 2 - 0.04), -W / 2 + 0.05, 0.08], [(s * L) / 2, W / 2, H - 0.04], { edge: true })),
    slab('wood', [-L / 2, -W / 2, H - 0.04], [L / 2, -W / 2 + 0.3, H], { bevel: 0.01, edge: true }),
    slab('wood', [-L / 2 + 0.04, -W / 2 + 0.1, 0.72], [L / 2 - 0.04, W / 2, 0.75], { edge: true }),
    ...shifted(turned(monitor({ L: 0.5, W: 0.2, H: 0.36 })), -L * 0.18, 0.06, 0.75),
  ];
}

function pottedPlant({ L, W, H }: Size): UnitPart[] {
  const r = Math.min(L, W) / 2;
  const pot = Math.min(0.4, H * 0.3);
  return [
    { k: 'lathe', m: 'brick', c: [0, 0, 0], profile: [[r * 0.55, 0], [r * 0.76, pot], [r * 0.66, pot], [0, pot - 0.03]] },
    ...range(14).flatMap((i): UnitPart[] => {
      const a = i * 2.4;
      const out = r * (0.5 + ((i * 7) % 5) * 0.11);
      const top = pot + (H - pot) * (0.45 + ((i * 3) % 7) * 0.08);
      const tip: V3 = [Math.cos(a) * out, Math.sin(a) * out, top];
      return [{ k: 'limb', m: 'greens', a: [0, 0, pot - 0.03], b: tip, r: 0.006, r2: 0.01 }, { k: 'ball', m: 'greens', c: tip, r: r * 0.3, scale: [1, 0.55, 0.8] }];
    }),
  ];
}

function fileCabinet({ L, W, H }: Size): UnitPart[] {
  const f = frontAt(-W / 2 + 0.01);
  return [
    slab('panel', [-L / 2, -W / 2 + 0.01, 0], [L / 2, W / 2, H], { bevel: 0.006, edge: true }),
    ...range(4).flatMap(i => [onFace(f, 'panel', -L / 2 + 0.015, L / 2 - 0.015, 0.05 + ((H - 0.08) * i) / 4, 0.03 + ((H - 0.08) * (i + 1)) / 4, 0.01, { edge: true }), ...handle(-0.06, 0.06, -W / 2, 0.02 + ((H - 0.08) * (i + 0.6)) / 4, 'stainless', 0.008)]),
  ];
}

function lockers({ L, W, H }: Size): UnitPart[] {
  const n = Math.max(1, Math.round(L / 0.3));
  const f = frontAt(-W / 2 + 0.01);
  return [
    slab('slate', [-L / 2, -W / 2 + 0.01, 0], [L / 2, W / 2, H], { edge: true }),
    ...range(n).flatMap(i => {
      const a = -L / 2 + (L * i) / n + 0.01;
      const b = -L / 2 + (L * (i + 1)) / n - 0.01;
      return [onFace(f, 'screen', a, b, 0.08, H - 0.03, 0.01, { edge: true }), ...louvre(f, a + 0.05, b - 0.05, H - 0.3, H - 0.16, 'base', 0.04), cyl('stainless', [b - 0.04, -W / 2, H * 0.55], 0.015, 0.02, 'y')];
    }),
  ];
}

/** A panel between two toilets, on feet, with its post at the front. */
function partition({ L, W, H }: Size): UnitPart[] {
  const t = Math.min(W, 0.03) / 2;
  return [
    slab('panel', [-L / 2, -t, 0.3], [L / 2, t, H], { bevel: 0.004, edge: true }),
    ...[-1, 1].map(s => slab('stainless', [s * (L / 2 - 0.06), -t, 0], [s * (L / 2 - 0.1), t, 0.31])),
    slab('stainless', [-L / 2, -W / 2, H - 0.03], [L / 2, W / 2, H]),
  ];
}

/** Folded up against the wall, its lower edge about a metre off the floor. */
function changingStation({ L, W, H }: Size): UnitPart[] {
  const z0 = Math.max(0, H - 0.55);
  return [
    slab('white', [-L / 2, -W / 2 + 0.02, z0], [L / 2, W / 2, H], { bevel: 0.02, edge: true }),
    slab('panel', [-L * 0.44, -W / 2, z0 + 0.06], [L * 0.44, -W / 2 + 0.03, H - 0.06], { bevel: 0.015, edge: true }),
    slab('charcoal', [-L * 0.1, -W / 2 - 0.001, H - 0.14], [L * 0.1, -W / 2 + 0.01, H - 0.1]),
  ];
}

function shower({ L, W, H }: Size): UnitPart[] {
  const tray = Math.min(0.1, H * 0.1);
  return [
    slab('white', [-L / 2, -W / 2, 0], [L / 2, W / 2, tray * 0.6], { bevel: 0.015, edge: true }),
    ...[-1, 1].map(s => slab('white', [s * (L / 2 - 0.05), -W / 2, 0], [(s * L) / 2, W / 2, tray], { bevel: 0.012 })),
    slab('white', [-L / 2, -W / 2, 0], [L / 2, -W / 2 + 0.05, tray], { bevel: 0.012 }),
    cyl('stainless', [0, 0, tray * 0.6 + 0.003], 0.05, 0.006),
    // Tiled back, glass front with a gap to walk in.
    slab('panel', [-L / 2, W / 2 - 0.02, tray], [L / 2, W / 2, H], { edge: true }),
    slab('glazing', [-L / 2 + 0.01, -W / 2 + 0.015, tray], [L * 0.05, -W / 2 + 0.025, H]),
    slab('stainless', [-L / 2, -W / 2 + 0.01, H - 0.03], [L / 2, -W / 2 + 0.03, H]),
    slab('stainless', [L * 0.05, -W / 2 + 0.01, tray], [L * 0.05 + 0.02, -W / 2 + 0.03, H - 0.02]),
    // Valve, riser and head.
    cyl('stainless', [0, W / 2 - 0.04, 1.1], 0.06, 0.03, 'y'),
    cyl('stainless', [0, W / 2 - 0.05, (1.1 + H * 0.96) / 2], 0.012, H * 0.96 - 1.1),
    { k: 'limb', m: 'stainless', a: [0, W / 2 - 0.05, H * 0.96], b: [0, W / 2 - 0.3, H * 0.95], r: 0.012 },
    cyl('stainless', [0, W / 2 - 0.3, H * 0.94], 0.1, 0.02),
  ];
}

function bathtub({ L, W, H }: Size): UnitPart[] {
  const rim = 0.07;
  return [
    ...[-1, 1].map(s => slab('white', [-L / 2, s * (W / 2 - rim), 0], [L / 2, (s * W) / 2, H], { bevel: 0.025 })),
    ...[-1, 1].map(s => slab('white', [s * (L / 2 - rim * 1.5), -W / 2, 0], [(s * L) / 2, W / 2, H], { bevel: 0.025 })),
    slab('white', [-L / 2 + 0.02, -W / 2 + 0.02, 0], [L / 2 - 0.02, W / 2 - 0.02, H * 0.3]),
    cyl('stainless', [L * 0.3, 0, H * 0.3 + 0.004], 0.035, 0.008),
    cyl('stainless', [L / 2 - rim, 0, H + 0.06], 0.02, 0.13),
    { k: 'limb', m: 'stainless', a: [L / 2 - rim, 0, H + 0.11], b: [L / 2 - rim - 0.16, 0, H + 0.08], r: 0.016 },
  ];
}

function wasteBin({ L, W, H }: Size): UnitPart[] {
  const r = Math.min(L, W) / 2;
  return [
    { k: 'lathe', m: 'stainless', c: [0, 0, 0], profile: [[0, 0], [r * 0.86, 0], [r, H * 0.82], [0, H * 0.82]] },
    { k: 'lathe', m: 'charcoal', c: [0, 0, 0], profile: [[r * 1.0, H * 0.82], [r * 0.96, H * 0.9], [r * 0.5, H], [0, H]] },
  ];
}

function sideTable({ L, W, H }: Size): UnitPart[] {
  const r = Math.min(L, W) / 2;
  return [cyl('wood', [0, 0, H - 0.015], r, 0.03), cyl('iron', [0, 0, H / 2], 0.02, H - 0.04), cyl('iron', [0, 0, 0.012], r * 0.62, 0.024)];
}

function planterBox({ L, W, H }: Size): UnitPart[] {
  const box = Math.min(0.45, H * 0.45);
  const n = Math.max(1, Math.round(L / Math.max(0.2, W * 0.9)));
  return [
    slab('wood', [-L / 2, -W / 2, 0], [L / 2, W / 2, box], { bevel: 0.01, edge: true }),
    slab('dark', [-L / 2 + 0.02, -W / 2 + 0.02, box - 0.002], [L / 2 - 0.02, W / 2 - 0.02, box + 0.004]),
    ...range(n).flatMap(i => {
      const x = ((i + 0.5) / n - 0.5) * (L - 0.06);
      const r = Math.min(W, L / n) * 0.46;
      return range(7).flatMap((k): UnitPart[] => {
        const a = k * 2.4 + i;
        const tip: V3 = [x + Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, box + (H - box) * (0.4 + (((k * 3 + i * 2) % 6) / 6) * 0.48)];
        return [{ k: 'limb', m: 'greens', a: [x, 0, box], b: tip, r: 0.006, r2: 0.01 }, { k: 'ball', m: 'greens', c: tip, r: r * 0.4, scale: [1, 1, 0.75] }];
      });
    }),
  ];
}

function rug({ L, W, H }: Size): UnitPart[] {
  const t = Math.max(0.006, Math.min(H, 0.03));
  const in1 = Math.min(L, W) * 0.06;
  return [
    slab('sand', [-L / 2, -W / 2, 0], [L / 2, W / 2, t]),
    slab('brick', [-L / 2 + in1, -W / 2 + in1, 0], [L / 2 - in1, W / 2 - in1, t + 0.002]),
    slab('sand', [-L / 2 + in1 * 2.2, -W / 2 + in1 * 2.2, 0], [L / 2 - in1 * 2.2, W / 2 - in1 * 2.2, t + 0.004]),
    slab('brick', [-L / 2 + in1 * 2.8, -W / 2 + in1 * 2.8, 0], [L / 2 - in1 * 2.8, W / 2 - in1 * 2.8, t + 0.006]),
  ];
}

/** A picture or a mirror on the wall: the picture's top edge is at H, its own height two thirds of its length. */
function framed({ L, W, H }: Size, mirror: boolean): UnitPart[] {
  const z0 = mirror ? Math.min(0.15, H * 0.2) : Math.max(0, H - L * 0.67);
  const f = frontAt(W / 2 - 0.006);
  const edge = mirror ? 0.03 : 0.04;
  return [
    slab('wood', [-L / 2, -W / 2, z0], [L / 2, W / 2, H], { edge: true }),
    onFace(frontAt(-W / 2), mirror ? 'aluminum' : 'linen', -L / 2 + edge, L / 2 - edge, z0 + edge, H - edge, 0.001),
    ...(mirror
      ? []
      : [
          onFace(frontAt(-W / 2), 'air', -L / 2 + edge * 2.2, L / 2 - edge * 2.2, z0 + (H - z0) * 0.46, H - edge * 2.2, 0.002),
          onFace(frontAt(-W / 2), 'greens', -L / 2 + edge * 2.2, L / 2 - edge * 2.2, z0 + edge * 2.2, z0 + (H - z0) * 0.46, 0.002),
        ]),
    // Hung off the wall.
    onFace(f, 'dark', -L * 0.3, L * 0.3, z0 + 0.04, H - 0.04, 0.001),
  ];
}

function curtains({ L, W, H }: Size): UnitPart[] {
  const folds = Math.max(3, Math.round((L * 0.36) / 0.09));
  const side = L * 0.36;
  return [
    cyl('iron', [0, 0, H - 0.03], 0.014, L, 'x'),
    ...[-1, 1].map((s): UnitPart => ({ k: 'ball', m: 'iron', c: [s * (L / 2 - 0.02), 0, H - 0.03], r: 0.026 })),
    ...[-1, 1].flatMap(s => range(folds).map(i => cyl('linen', [s * (L / 2 - 0.03 - ((i + 0.5) * side) / folds), ((i % 2 ? 1 : -1) * W) / 12, (H - 0.04) / 2 + 0.01], Math.min(W * 0.4, side / folds / 1.6), H - 0.06))),
  ];
}

function foldingScreen({ L, W, H }: Size): UnitPart[] {
  const n = Math.max(3, Math.round(L / 0.46));
  const run = L / n;
  const a = Math.atan2(W * 0.8, run);
  const long = Math.hypot(W * 0.8, run);
  return range(n).flatMap((i): UnitPart[] => {
    const x = -L / 2 + run * (i + 0.5);
    const turn = i % 2 ? -a : a;
    return [
      { k: 'box', m: 'wood', c: [x, 0, H / 2 + 0.02], s: [long * 0.98, 0.024, H - 0.04], rot: [0, 0, turn], edge: true },
      { k: 'box', m: 'linen', c: [x, 0, H / 2 + 0.04], s: [long * 0.82, 0.03, H * 0.84], rot: [0, 0, turn] },
    ];
  });
}

function coatStand({ L, W, H }: Size): UnitPart[] {
  const r = Math.min(L, W) / 2;
  return [
    cyl('wood', [0, 0, H / 2], 0.022, H),
    ...range(4).flatMap((i): UnitPart[] => {
      const a = (i * Math.PI) / 2 + 0.4;
      const at = (d: number, z: number): V3 => [Math.cos(a) * d, Math.sin(a) * d, z];
      return [
        { k: 'limb', m: 'wood', a: at(0.01, 0.24), b: at(r * 0.92, 0.02), r: 0.016 },
        { k: 'limb', m: 'wood', a: at(0.01, H - 0.2), b: at(r * 0.6, H - 0.08), r: 0.012 },
        { k: 'ball', m: 'wood', c: at(r * 0.6, H - 0.07), r: 0.022 },
      ];
    }),
    // A coat on it.
    { k: 'lathe', m: 'slate', c: [r * 0.42, 0, H - 0.95], profile: [[0, 0], [r * 0.5, 0], [r * 0.42, 0.6], [r * 0.16, 0.82], [0, 0.84]], scale: [0.7, 1, 1] },
  ];
}

function bookcase({ L, W, H }: Size): UnitPart[] {
  const tiers = Math.max(2, Math.round(H / 0.36));
  const spines: UnitMaterial[] = ['brick', 'slate', 'sand', 'denim', 'greens', 'linen', 'charcoal'];
  const z = (i: number) => 0.06 + ((H - 0.08) * i) / tiers;
  return [
    ...[-1, 1].map(s => slab('wood', [s * (L / 2 - 0.02), -W / 2, 0], [(s * L) / 2, W / 2, H], { edge: true })),
    slab('wood', [-L / 2, W / 2 - 0.015, 0], [L / 2, W / 2, H]),
    ...range(tiers + 1).map(i => slab('wood', [-L / 2 + 0.01, -W / 2 + 0.005, z(i)], [L / 2 - 0.01, W / 2, z(i) + 0.022], { edge: true })),
    ...range(tiers).flatMap(i => {
      const n = Math.max(4, Math.round(L / 0.055));
      const room = z(i + 1) - z(i) - 0.05;
      return range(n)
        .filter(k => (k * 5 + i * 3) % 11 < 8)
        .map(k => {
          const x0 = -L / 2 + 0.03 + ((L - 0.06) * k) / n;
          return slab(spines[(k * 3 + i * 5) % spines.length], [x0, -W * 0.28, z(i) + 0.022], [x0 + (L - 0.06) / n - 0.003, W / 2 - 0.02, z(i) + 0.022 + room * (0.66 + ((k * 7 + i) % 5) * 0.07)]);
        });
    }),
  ];
}

/** The head is on the +y side, at the wall. */
function bed({ L, W, H }: Size): UnitPart[] {
  const top = Math.min(0.56, H * 0.6);
  const pillows = L > 1.1 ? 2 : 1;
  return [
    slab('wood', [-L / 2, W / 2 - 0.06, 0], [L / 2, W / 2, H], { bevel: 0.015, edge: true }),
    slab('wood', [-L / 2, -W / 2, 0.1], [L / 2, W / 2 - 0.05, 0.3], { bevel: 0.01, edge: true }),
    ...legs(L, W, 0.12, 'wood', 0.03),
    slab('linen', [-L / 2 + 0.03, -W / 2 + 0.03, 0.28], [L / 2 - 0.03, W / 2 - 0.06, top], { bevel: 0.06 }),
    slab('slate', [-L / 2 + 0.015, -W / 2 + 0.02, 0.34], [L / 2 - 0.015, W * 0.16, top + 0.02], { bevel: 0.05 }),
    ...range(pillows).map(i => slab('white', [-L / 2 + 0.1 + ((L - 0.2) * i) / pillows, W / 2 - 0.46, top - 0.01], [-L / 2 + 0.06 + ((L - 0.2) * (i + 1)) / pillows, W / 2 - 0.1, top + 0.1], { bevel: 0.045 })),
  ];
}

function wardrobe({ L, W, H }: Size): UnitPart[] {
  const f = frontAt(-W / 2 + 0.02);
  return [
    slab('wood', [-L / 2, -W / 2 + 0.02, 0.06], [L / 2, W / 2, H], { bevel: 0.008, edge: true }),
    slab('charcoal', [-L / 2 + 0.03, -W / 2 + 0.05, 0], [L / 2 - 0.03, W / 2 - 0.02, 0.07]),
    ...[-1, 1].flatMap(s => {
      const a = s < 0 ? -L / 2 + 0.012 : 0.004;
      const b = s < 0 ? -0.004 : L / 2 - 0.012;
      return [onFace(f, 'wood', a, b, 0.08, H - 0.02, 0.014, { edge: true }), ...upright(s * 0.05, -W / 2 + 0.03, H * 0.42, H * 0.56, 'stainless', 0.008)];
    }),
  ];
}

function tower({ L, W, H }: Size): UnitPart[] {
  const f = frontAt(-W / 2 + 0.01);
  return [
    slab('iron', [-L / 2 + 0.01, -W / 2 + 0.03, 0], [L / 2 - 0.01, W / 2 - 0.02, 0.012]),
    slab('charcoal', [-L / 2, -W / 2 + 0.01, 0.01], [L / 2, W / 2, H], { bevel: 0.006, edge: true }),
    onFace(f, 'iron', -L * 0.4, L * 0.4, 0.04, H - 0.02, 0.006),
    onFace(f, 'screen', -0.008, 0.008, H * 0.88, H * 0.92, 0.009),
    ...range(6).map(i => onFace(f, 'base', -L * 0.3, L * 0.3, H * 0.12 + i * H * 0.06, H * 0.12 + i * H * 0.06 + 0.005, 0.009)),
    ...coil(backAt(W / 2 - 0.02), -L * 0.3, L * 0.3, H * 0.5, H * 0.85, 'charcoal'),
  ];
}

function monitor({ L, W, H }: Size): UnitPart[] {
  return [
    slab('charcoal', [-L * 0.2, -W / 2, 0], [L * 0.2, W / 2, 0.014], { bevel: 0.005 }),
    slab('charcoal', [-0.025, W * 0.02, 0.01], [0.025, W * 0.14, H * 0.5]),
    slab('charcoal', [-L / 2, -W * 0.12, H * 0.22], [L / 2, W * 0.06, H], { bevel: 0.008, edge: true }),
    slab('screen', [-L / 2 + 0.012, -W * 0.12 - 0.003, H * 0.22 + 0.016], [L / 2 - 0.012, -W * 0.12, H - 0.012]),
  ];
}

function laptop({ L, W, H }: Size): UnitPart[] {
  const t = 0.016;
  return [
    slab('aluminum', [-L / 2, -W / 2, 0], [L / 2, W * 0.36, t], { bevel: 0.005 }),
    slab('charcoal', [-L * 0.42, -W * 0.12, t - 0.001], [L * 0.42, W * 0.28, t + 0.002]),
    slab('base', [-L * 0.12, -W * 0.42, t - 0.001], [L * 0.12, -W * 0.18, t + 0.001]),
    { k: 'prism', m: 'aluminum', plane: 'yz', outline: [[W * 0.34, t * 0.6], [W * 0.38, t * 0.6], [W / 2, H], [W / 2 - 0.012, H]], from: -L / 2, to: L / 2 },
    { k: 'prism', m: 'screen', plane: 'yz', outline: [[W * 0.34 + 0.002, t + 0.012], [W * 0.34 - 0.002, t + 0.012], [W / 2 - 0.0155, H - 0.008], [W / 2 - 0.0115, H - 0.008]], from: -L / 2 + 0.01, to: L / 2 - 0.01 },
  ];
}

function printer({ L, W, H }: Size): UnitPart[] {
  const y0 = -W / 2 + 0.04;
  const f = frontAt(y0);
  return [
    ...legs(L, W, 0.04, 'iron', 0.025),
    slab('white', [-L / 2, y0, 0.03], [L / 2, W / 2, H * 0.58], { bevel: 0.01, edge: true }),
    ...range(3).flatMap(i => [onFace(f, 'base', -L * 0.46, L * 0.46, 0.1 + i * H * 0.15, 0.1 + i * H * 0.15 + H * 0.13, 0.004), onFace(f, 'white', -L * 0.45, L * 0.45, 0.106 + i * H * 0.15, 0.094 + i * H * 0.15 + H * 0.13, 0.016, { edge: true }), onFace(f, 'charcoal', -L * 0.14, L * 0.14, 0.1 + i * H * 0.15 + H * 0.085, 0.1 + i * H * 0.15 + H * 0.105, 0.02)]),
    // Paper well, scanner and lid.
    slab('charcoal', [-L / 2 + 0.02, y0 + 0.08, H * 0.58], [L / 2 - 0.05, W / 2 - 0.02, H * 0.6]),
    slab('linen', [-L * 0.2, y0 + 0.12, H * 0.6], [L * 0.2, W * 0.14, H * 0.6 + 0.012]),
    slab('white', [-L / 2, W * 0.2, H * 0.56], [L / 2, W / 2, H * 0.76]),
    slab('white', [-L / 2, y0 + 0.06, H * 0.74], [L / 2, W / 2, H * 0.84], { bevel: 0.01, edge: true }),
    slab('charcoal', [-L / 2 + 0.02, y0 + 0.1, H * 0.84], [L / 2 - 0.02, W / 2 - 0.02, H * 0.92], { bevel: 0.012, edge: true }),
    { k: 'prism', m: 'white', plane: 'yz', outline: [[W * 0.0, H * 0.92], [W * 0.36, H * 0.92], [W * 0.36, H]], from: -L * 0.36, to: L * 0.2 },
    { k: 'box', m: 'screen', c: [L * 0.28, -W / 2 + 0.06, H * 0.8], s: [L * 0.3, 0.02, 0.1], rot: [-0.5, 0, 0] },
  ];
}

function posTerminal({ L, W, H }: Size): UnitPart[] {
  return [
    slab('charcoal', [-L * 0.3, -W * 0.3, 0], [L * 0.3, W / 2, 0.03], { bevel: 0.01 }),
    slab('charcoal', [-0.04, W * 0.1, 0.02], [0.04, W * 0.24, H * 0.55]),
    { k: 'prism', m: 'charcoal', plane: 'yz', outline: [[-W * 0.2, H * 0.3], [-W * 0.12, H * 0.24], [W * 0.26, H * 0.95], [W * 0.18, H]], from: -L / 2, to: L / 2, edge: true },
    { k: 'prism', m: 'screen', plane: 'yz', outline: [[-W * 0.19, H * 0.345], [-W * 0.2, H * 0.355], [W * 0.15, H * 0.985], [W * 0.16, H * 0.975]], from: -L / 2 + 0.014, to: L / 2 - 0.014 },
    slab('white', [L * 0.32, -W / 2, 0], [L / 2, -W * 0.14, 0.05], { bevel: 0.006 }),
  ];
}

function register({ L, W, H }: Size): UnitPart[] {
  return [
    slab('charcoal', [-L / 2, -W / 2 + 0.015, 0], [L / 2, W / 2, H * 0.36], { bevel: 0.006, edge: true }),
    onFace(frontAt(-W / 2 + 0.015), 'base', -L * 0.46, L * 0.46, H * 0.05, H * 0.3, 0.012, { edge: true }),
    { k: 'prism', m: 'white', plane: 'yz', outline: [[-W / 2 + 0.03, H * 0.36], [W / 2 - 0.02, H * 0.36], [W / 2 - 0.02, H * 0.72], [0, H * 0.66]], from: -L * 0.44, to: L * 0.44, edge: true },
    ...range(12).map((i): UnitPart => ({ k: 'box', m: i % 4 === 3 ? 'knob' : 'base', c: [-L * 0.3 + (i % 4) * L * 0.18, -W * 0.36 + Math.floor(i / 4) * W * 0.1, H * 0.43 + Math.floor(i / 4) * H * 0.065], s: [L * 0.12, W * 0.07, 0.014], rot: [0.55, 0, 0] })),
    slab('charcoal', [L * 0.02, W * 0.3, H * 0.7], [L * 0.4, W * 0.38, H], { bevel: 0.006 }),
    slab('screen', [L * 0.04, W * 0.3 - 0.003, H * 0.76], [L * 0.38, W * 0.3, H * 0.95]),
    slab('linen', [-L * 0.36, W * 0.1, H * 0.66], [-L * 0.12, W * 0.28, H * 0.82]),
  ];
}

function coffeeMaker({ L, W, H }: Size): UnitPart[] {
  const r = Math.min(L * 0.36, W * 0.3);
  return [
    slab('charcoal', [-L / 2, -W / 2, 0], [L / 2, W / 2, 0.035], { bevel: 0.008, edge: true }),
    slab('charcoal', [-L / 2, W * 0.16, 0.02], [L / 2, W / 2, H], { bevel: 0.01, edge: true }),
    slab('stainless', [-L / 2, -W / 2 + 0.01, H * 0.66], [L / 2, W / 2, H - 0.005], { bevel: 0.01, edge: true }),
    { k: 'lathe', m: 'brick', c: [0, -W * 0.14, 0.036], profile: [[0, 0], [r * 0.9, 0], [r * 0.92, H * 0.22], [0, H * 0.22]] },
    { k: 'lathe', m: 'glass', c: [0, -W * 0.14, 0.036], profile: [[r * 0.95, 0], [r, H * 0.2], [r * 0.8, H * 0.42], [r * 0.6, H * 0.46]] },
    { k: 'ring', m: 'iron', c: [0, -W * 0.14, 0.036 + H * 0.46], r: r * 0.6, tube: 0.008 },
    slab('screen', [-0.03, -W / 2 + 0.006, H * 0.76], [0.03, -W / 2 + 0.012, H * 0.86]),
  ];
}

function build(id: string, size: Size): UnitPart[] | null {
  switch (id) {
    case 'cook-e-range-6':
      return rangeTop(size, 'electric');
    case 'cook-g-range-6':
      return rangeTop(size, 'gas');
    case 'cook-e-hot-top':
      return rangeTop(size, 'hot-top');
    case 'cook-g-wok':
      return wokRange(size);
    case 'cook-e-fryer-open':
    case 'cook-g-fryer-open':
    case 'cook-u-fryer':
      return fryer(size, 'open');
    case 'cook-e-fryer-pressure':
    case 'cook-g-fryer-pressure':
      return fryer(size, 'pressure');
    case 'cook-e-pasta':
    case 'cook-g-pasta':
      return fryer(size, 'pasta');
    case 'cook-e-griddle-flat':
    case 'cook-u-griddle':
      return griddle(size, 'electric');
    case 'cook-g-griddle-flat':
      return griddle(size, 'gas');
    case 'cook-e-broiler-underfired':
    case 'cook-g-broiler-underfired':
      return broiler(size, false);
    case 'cook-s-charcoal':
    case 'cook-s-mesquite':
      return broiler(size, true);
    case 'cook-g-broiler-chain':
      return chainBroiler(size);
    case 'cook-e-cheesemelter':
    case 'cook-e-salamander':
    case 'cook-g-salamander':
    case 'cook-u-cheesemelter':
      return cheesemelter(size);
    case 'cook-e-induction':
      return inductionTop(size);
    case 'cook-e-combi':
    case 'cook-g-combi':
      return combiOven(size);
    case 'cook-e-convection':
    case 'cook-g-convection':
      return convectionOven(size);
    case 'cook-g-pizza-conveyor':
    case 'cook-u-conveyor-oven':
      return conveyorOven(size, { food: 'food' });
    case 'cook-u-toaster':
      return conveyorOven(size, { food: 'sand', hot: true });
    case 'cook-g-deck':
      return deckOven(size);
    case 'cook-e-rotisserie':
      return rotisserie(size);
    case 'cook-e-steamer':
      return compartmentSteamer(size);
    case 'cook-e-skillet':
    case 'cook-g-skillet':
      return tiltingSkillet(size);
    case 'cook-g-kettle':
      return steamKettle(size);
    case 'cook-u-coffee-urn':
      return coffeeUrn(size);
    case 'cook-u-espresso':
      return espresso(size);
    case 'cook-u-steam-table':
      return steamTable(size);
    case 'cook-u-hot-case':
      return displayCase(size);
    case 'cook-u-microwave':
      return microwave(size, 'stainless');
    case 'plug-microwave':
      return microwave(size, 'white');
    case 'cook-u-rapid':
      return rapidOven(size);
    case 'cook-u-panini':
      return clamshell(size, true);
    case 'cook-u-tortilla':
      return clamshell(size, false);
    case 'cook-u-rice':
      return riceCooker(size);
    case 'cook-u-soup':
      return soupWarmer(size);
    case 'ware-sink-3':
      return sinkTable(size, 3);
    case 'ware-prerinse':
      return preRinse(size);
    case 'ware-uc-low':
    case 'ware-uc-high':
      return undercounterWasher(size);
    case 'ware-door-high':
    case 'ware-door-high-hr':
    case 'ware-door-hood':
    case 'ware-potpan':
      return doorWasher(size);
    case 'ware-conveyor-1120':
    case 'ware-conveyor-hood':
    case 'ware-conveyor-ducted':
      return conveyorWasher(size);
    case 'fridge-reach-in':
      return reachIn(size, { m: 'stainless', glass: false });
    case 'fridge-freezer-small':
      return reachIn(size, { m: 'white', glass: false });
    case 'fridge-510':
      return reachIn(size, { m: 'stainless', glass: true });
    case 'fridge-prep':
      return prepTable(size);
    case 'fridge-ice':
      return iceMaker(size);
    case 'fridge-vending':
      return vending(size);
    case 'fix-toilet':
      return toilet(size);
    case 'fix-urinal':
      return urinal(size);
    case 'fix-lavatory':
      return lavatory(size);
    case 'fix-hand-sink':
      return handSink(size);
    case 'fix-sink-2':
      return sinkTable(size, 2);
    case 'fix-mop-sink':
      return mopSink(size);
    case 'fix-table':
      return workTable(size);
    case 'fix-pass':
      return passCounter(size);
    case 'fix-dish-table':
      return dishTable(size);
    case 'fix-shelf':
      return wireShelves(size);
    case 'fix-table-4':
    case 'fix-table-2':
      return tableSet(size, 'wood', chair('wood', 'iron'));
    case 'fix-booth':
      return booth();
    case 'fix-bar':
      return barSet(size);
    case 'fix-back-bar':
      return barBack(size.L);
    case 'fix-chair':
      return chair('wood', 'iron');
    case 'fix-bench':
      return waitBench(size.L);
    case 'fix-sofa':
      return sofa(size);
    case 'fix-low-table':
      return [slab('wood', [-size.L / 2, -size.W / 2, size.H - 0.04], [size.L / 2, size.W / 2, size.H], { bevel: 0.01, edge: true }), ...legs(size.L, size.W, size.H - 0.03, 'iron', 0.015, 0.06)];
    case 'fix-reception':
      return reception(size);
    case 'fix-plant':
      return pottedPlant(size);
    case 'fix-partition':
      return partition(size);
    case 'fix-changing':
      return changingStation(size);
    case 'fix-shower':
      return shower(size);
    case 'fix-bathtub':
      return bathtub(size);
    case 'fix-bin':
      return wasteBin(size);
    case 'fix-armchair':
      return sofa(size);
    case 'fix-side-table':
      return sideTable(size);
    case 'fix-planter':
      return planterBox(size);
    case 'fix-rug':
      return rug(size);
    case 'fix-picture':
      return framed(size, false);
    case 'fix-mirror':
      return framed(size, true);
    case 'fix-curtains':
      return curtains(size);
    case 'fix-screen':
      return foldingScreen(size);
    case 'fix-coat-stand':
      return coatStand(size);
    case 'fix-bookcase':
      return bookcase(size);
    case 'fix-bed':
      return bed(size);
    case 'fix-wardrobe':
      return wardrobe(size);
    case 'fix-desk':
      return [...shifted(furniture('desk-laptop', 0), 0, size.W / 2 - 0.36, 0), ...shifted(turned(officeChair()), 0, -size.W / 2 + 0.28, 0)];
    case 'fix-meeting':
      return tableSet(size, 'wood', officeChair());
    case 'fix-cabinet':
      return fileCabinet(size);
    case 'fix-lockers':
      return lockers(size);
    case 'plug-desktop':
      return tower(size);
    case 'plug-monitor':
      return monitor(size);
    case 'plug-laptop':
      return laptop(size);
    case 'plug-mfp':
      return printer(size);
    case 'plug-pos':
      return posTerminal(size);
    case 'plug-register':
      return register(size);
    case 'plug-coffee':
      return coffeeMaker(size);
    default:
      return null;
  }
}

/** Sizes drawn for appliances whose source gives none, so they are not lost as a floor dot. */
const NOMINAL: Record<string, Size> = { 'ware-prerinse': { L: 0.6, W: 0.6, H: 1.4 } };

const cache = new Map<string, UnitModel | null>();

function cached(key: string, parts: () => UnitPart[] | null): UnitModel | null {
  if (!cache.has(key)) {
    const made = parts();
    cache.set(key, made ? { key, parts: made } : null);
  }
  return cache.get(key)!;
}

/**
 * The model for an appliance, or null when it has none (people, lights and area loads are laid out by `loadScene.ts`).
 * `size` is the item's own size; without one, only appliances with a nominal size get a model.
 */
export function applianceModel(product: LoadProduct, size: { lengthM: number; widthM: number; heightM: number } | null): { model: UnitModel; size: Size } | null {
  const at = size ? { L: size.lengthM, W: size.widthM, H: size.heightM } : NOMINAL[product.id];
  if (!at) return null;
  const model = cached(`load|${product.id}|${at.L}|${at.W}|${at.H}`, () => build(product.id, at));
  return model ? { model, size: at } : null;
}

/** Appliances that sit on a counter or a desk, and how high it is. They stand on a plain table unless something is under them. */
export function standHeight(product: LoadProduct, heightM: number): number {
  if (product.id === 'plug-monitor' || product.id === 'plug-laptop') return 0.74;
  if (product.id === 'plug-pos' || product.id === 'plug-register' || product.id === 'plug-coffee' || product.id === 'plug-microwave') return 0.9;
  if (product.id === 'cook-e-combi' || product.id === 'cook-g-combi') return 0.6;
  if (product.id.includes('griddle')) return 0.6;
  if (product.category === 'cooking' && heightM < 0.75) return 0.88;
  return 0;
}

/** Tops of fixtures that are taller than their top. */
const COUNTER_TOP: Record<string, number> = { 'fix-pass': 0.9, 'fix-dish-table': 0.9, 'fix-table-4': 0.745, 'fix-table-2': 0.745, 'fix-meeting': 0.745, 'fix-desk': 0.74, 'fix-bar': 1.07, 'fix-back-bar': 0.93 };

/** How high a counter appliance dropped on this one stands. */
export function topHeight(loadId: string, heightM: number): number {
  return COUNTER_TOP[loadId] != null ? Math.min(COUNTER_TOP[loadId], heightM) : heightM;
}

/** The plain table a counter appliance stands on. */
export function standModel(kind: 'kitchen' | 'desk', L: number, W: number, H: number): UnitModel {
  return cached(`stand|${kind}|${L}|${W}|${H}`, () =>
    kind === 'kitchen'
      ? [slab('stainless', [-L / 2, -W / 2, H - 0.04], [L / 2, W / 2, H], { bevel: 0.006, edge: true }), ...legs(L, W, H - 0.03, 'stainless', 0.02, 0.05), slab('galvanized', [-L / 2 + 0.05, -W / 2 + 0.05, 0.22], [L / 2 - 0.05, W / 2 - 0.05, 0.24])]
      : [slab('wood', [-L / 2, -W / 2, H - 0.03], [L / 2, W / 2, H], { bevel: 0.006, edge: true }), ...legs(L, W, H - 0.02, 'charcoal', 0.018, 0.05)],
  )!;
}

// ---------------------------------------------------------------------------------------------------------------
// People

export type Pose = 'stand' | 'walk' | 'work' | 'sit' | 'watch';
export type Outfit = LoadOutfit;
/** How many different people there are. */
export const PEOPLE_VARIANTS = 6;

const SKIN = ['skinA', 'skinB', 'skinC'] as const;
const TOPS: UnitMaterial[] = ['air', 'linen', 'brick', 'slate', 'air', 'sand'];
const TROUSERS: UnitMaterial[] = ['slate', 'denim', 'slate', 'sand', 'denim', 'slate'];

/** A person 1.65 to 1.8 m tall, facing −y, their feet (or seat) over the origin. */
/** A walk is drawn in this many steps, over two strides. */
export const GAIT_FRAMES = 12;
/** How far one round of them carries someone. */
export const GAIT_STRIDE_M = 1.33;
const THIGH_M = 0.4;
const SHIN_M = 0.42;

/** One leg part way through a walk: knee and ankle below and in front (−y) of the hip. */
function gaitLeg(phase: number): { knee: [number, number]; ankle: [number, number] } {
  const thigh = 0.06 + 0.42 * Math.sin(phase);
  // The knee bends while the leg swings forward.
  const shin = thigh - (0.12 + 0.85 * Math.max(0, Math.cos(phase)) ** 1.5);
  const knee: [number, number] = [-Math.sin(thigh) * THIGH_M, -Math.cos(thigh) * THIGH_M];
  return { knee, ankle: [knee[0] - Math.sin(shin) * SHIN_M, knee[1] - Math.cos(shin) * SHIN_M] };
}

function person(variant: number, pose: Pose, outfit: Outfit, gait: number | null = null): UnitPart[] {
  const skin = SKIN[variant % 3];
  const top: UnitMaterial = outfit === 'kitchen' ? 'linen' : outfit === 'heavy' ? 'food' : outfit === 'service' ? 'charcoal' : outfit === 'office' ? (variant % 2 ? 'linen' : 'slate') : TOPS[variant % 6];
  const legsM: UnitMaterial = outfit === 'kitchen' || outfit === 'service' || outfit === 'office' ? 'slate' : outfit === 'heavy' ? 'denim' : TROUSERS[variant % 6];
  const k = [1, 0.95, 1.03, 0.97, 1.02, 0.94][variant % 6];
  const seated = pose === 'sit' || pose === 'watch';
  const phase = gait == null ? 0 : (gait / GAIT_FRAMES) * Math.PI * 2;
  const legAt = { 1: gaitLeg(phase), [-1]: gaitLeg(phase + Math.PI) } as Record<1 | -1, ReturnType<typeof gaitLeg>>;
  // Everything above the hips moves down together when seated, and bobs in a walk: the lower foot is on the floor.
  const drop = seated ? -0.4 : gait == null ? 0 : 0.085 - 0.9 - Math.min(legAt[1].ankle[1], legAt[-1].ankle[1]);
  const up = (x: number, y: number, z: number): V3 => [x, y, z + drop];
  const parts: UnitPart[] = [
    // Head, hair, neck.
    { k: 'ball', m: skin, c: up(0, -0.015, 1.58), r: 0.1, scale: [0.82, 0.95, 1.18] },
    { k: 'ball', m: skin, c: up(0, -0.112, 1.565), r: 0.016, scale: [0.8, 1, 1.3] },
    { k: 'ball', m: 'hair', c: up(0, 0.012, 1.612), r: 0.103, scale: [0.88, 0.98, 0.98] },
    ...(variant % 2 ? [{ k: 'ball', m: 'hair', c: up(0, 0.055, 1.52), r: 0.085, scale: [1, 0.6, 1.25] } as UnitPart] : []),
    { k: 'limb', m: skin, a: up(0, 0.005, 1.4), b: up(0, -0.005, 1.5), r: 0.05 },
    // Body.
    { k: 'lathe', m: top, c: [0, 0, drop], scale: [1, 0.6, 1], profile: [[0, 0.9], [0.15, 0.9], [0.15, 1.02], [0.165, 1.15], [0.185, 1.3], [0.185, 1.36], [0.15, 1.42], [0.06, 1.455], [0, 1.46]] },
    { k: 'ball', m: legsM, c: up(0, 0.005, 0.91), r: 0.15, scale: [1.02, 0.7, 0.62] },
  ];
  // Arms: shoulder, elbow, wrist for the left and right side.
  const arm = (s: 1 | -1, elbow: V3, wrist: V3) => {
    const sleeve = variant % 2 && outfit === 'casual' ? skin : top;
    parts.push(
      { k: 'limb', m: top, a: up(s * 0.19, 0, 1.375), b: up(...elbow), r: 0.052, r2: 0.043 },
      { k: 'limb', m: sleeve, a: up(...elbow), b: up(...wrist), r: 0.041, r2: 0.031 },
      { k: 'ball', m: skin, c: up(wrist[0], wrist[1] - 0.03, wrist[2] - (pose === 'stand' || pose === 'walk' ? 0.05 : 0)), r: 0.042, scale: [0.8, 1.1, pose === 'stand' || pose === 'walk' ? 1.3 : 0.8] },
    );
  };
  if (gait != null) {
    ([1, -1] as const).forEach(s => {
      const swing = -0.42 * Math.sin(phase + (s > 0 ? 0 : Math.PI));
      const elbow: V3 = [s * 0.235, -Math.sin(swing) * 0.26, 1.375 - Math.cos(swing) * 0.26];
      const fore = swing + 0.3;
      arm(s, elbow, [s * 0.225, elbow[1] - Math.sin(fore) * 0.23, elbow[2] - Math.cos(fore) * 0.23]);
    });
  } else if (pose === 'stand') {
    arm(1, [0.235, 0.02, 1.12], [0.225, -0.05, 0.9]);
    if (variant % 3 === 0) arm(-1, [-0.25, -0.02, 1.13], [-0.12, -0.23, 1.16]);
    else arm(-1, [-0.235, 0.02, 1.12], [-0.225, -0.05, 0.9]);
  } else if (pose === 'walk') {
    arm(1, [0.235, -0.1, 1.14], [0.22, -0.25, 0.98]);
    arm(-1, [-0.235, 0.12, 1.14], [-0.22, 0.12, 0.9]);
  } else if (pose === 'work') {
    arm(1, [0.24, -0.06, 1.13], [0.14, -0.3, 1.06]);
    arm(-1, [-0.24, -0.06, 1.13], [-0.14, -0.3, 1.08]);
  } else if (pose === 'sit') {
    arm(1, [0.24, -0.1, 1.15], [0.13, -0.36, 1.19]);
    arm(-1, [-0.24, -0.1, 1.15], [-0.13, -0.34, 1.19]);
  } else {
    arm(1, [0.23, -0.02, 1.13], [0.12, -0.24, 1.03]);
    arm(-1, [-0.23, -0.02, 1.13], [-0.12, -0.24, 1.03]);
  }
  // Legs: hip, knee, ankle, shoe.
  const leg = (s: 1 | -1, knee: V3, ankle: V3) => {
    parts.push(
      { k: 'limb', m: legsM, a: [s * 0.085, 0, 0.9 + drop], b: knee, r: 0.082, r2: 0.058 },
      { k: 'limb', m: legsM, a: knee, b: ankle, r: 0.056, r2: 0.04 },
      { k: 'ball', m: 'iron', c: [ankle[0], ankle[1] - 0.05, ankle[2] - 0.035], r: 0.05, scale: [0.95, 2.4, 0.95] },
    );
  };
  if (gait != null) {
    ([1, -1] as const).forEach(s => {
      const { knee, ankle } = legAt[s];
      leg(s, [s * 0.09, knee[0], 0.9 + drop + knee[1]], [s * 0.09, ankle[0], 0.9 + drop + ankle[1]]);
    });
  } else if (seated) {
    leg(1, [0.1, -0.42, 0.5], [0.1, -0.4, 0.085]);
    leg(-1, [-0.1, -0.42, 0.5], [-0.1, -0.38, 0.085]);
  } else if (pose === 'walk') {
    leg(1, [0.09, -0.06, 0.5], [0.09, 0.2, 0.12]);
    leg(-1, [-0.09, -0.14, 0.5], [-0.09, -0.22, 0.085]);
  } else {
    leg(1, [0.1, -0.015, 0.5], [0.105, 0, 0.085]);
    leg(-1, [-0.1, -0.015, 0.5], [-0.105, 0, 0.085]);
  }
  if (outfit === 'kitchen') {
    // A toque or cap, and an apron.
    parts.push({ k: 'lathe', m: 'linen', c: up(0, 0.005, 1.63), profile: [[0.093, 0], [0.093, 0.07], [0.12, 0.1], [0.115, 0.13], [0, 0.15]] });
    parts.push({ k: 'box', m: 'air', c: [0, -0.115, 0.82], s: [0.28, 0.018, 0.46], bevel: 0.008 });
  }
  // A waist apron.
  if (outfit === 'service') parts.push({ k: 'box', m: 'air', c: [0, -0.115, 0.74 + drop * 0.6], s: [0.3, 0.018, 0.44], bevel: 0.008 }, { k: 'box', m: 'linen', c: [0, -0.118, 1.39 + drop], s: [0.07, 0.02, 0.05], bevel: 0.006 });
  if (outfit === 'office' && variant % 2 === 0) parts.push({ k: 'box', m: 'linen', c: [0, -0.112, 1.34 + drop], s: [0.07, 0.02, 0.14], bevel: 0.006 });
  if (outfit === 'heavy') parts.push({ k: 'lathe', m: 'gas', c: up(0, -0.005, 1.62), profile: [[0.14, 0], [0.14, 0.012], [0.11, 0.015], [0.1, 0.07], [0.06, 0.11], [0, 0.12]] });
  if (k === 1) return parts;
  // Taller and shorter people, with the seat kept at chair height.
  const z0 = seated ? 0.5 : 0;
  const z = (v: number) => (seated && v < z0 ? v : z0 + (v - z0) * k);
  return parts.map((part): UnitPart => {
    if (part.k === 'limb') return { ...part, a: [part.a[0], part.a[1], z(part.a[2])], b: [part.b[0], part.b[1], z(part.b[2])] };
    if (part.k === 'lathe') return { ...part, c: [part.c[0], part.c[1], part.scale ? z(part.c[2] + 0.9) - 0.9 * k : z(part.c[2])], profile: part.profile.map(([r, h]): [number, number] => [r, h * k]) };
    if (!('c' in part)) return part;
    return { ...part, c: [part.c[0], part.c[1], z(part.c[2])] };
  });
}

export function personModel(variant: number, pose: Pose, outfit: Outfit): UnitModel {
  return cached(`person|${variant % PEOPLE_VARIANTS}|${pose}|${outfit}`, () => person(variant, pose, outfit))!;
}

/** Someone part way through a walk: frame 0 up to `GAIT_FRAMES`. */
export function walkingModel(variant: number, outfit: Outfit, frame: number): UnitModel {
  return cached(`person|${variant % PEOPLE_VARIANTS}|walk|${outfit}|${frame}`, () => person(variant, 'walk', outfit, frame))!;
}

// ---------------------------------------------------------------------------------------------------------------
// Furniture

function chair(m: UnitMaterial, frameM: UnitMaterial): UnitPart[] {
  return [
    slab(m, [-0.21, -0.22, 0.4], [0.21, 0.2, 0.44], { bevel: 0.015 }),
    slab(m, [-0.2, 0.17, 0.56], [0.2, 0.2, 0.86], { bevel: 0.012 }),
    ...[-1, 1].flatMap(s => [cyl(frameM, [s * 0.18, -0.18, 0.2], 0.014, 0.4), cyl(frameM, [s * 0.18, 0.18, 0.42], 0.014, 0.84)]),
  ];
}

function officeChair(): UnitPart[] {
  return [
    slab('slate', [-0.23, -0.22, 0.39], [0.23, 0.2, 0.45], { bevel: 0.025 }),
    slab('slate', [-0.2, 0.18, 0.55], [0.2, 0.23, 0.98], { bevel: 0.025 }),
    slab('iron', [-0.03, 0.16, 0.38], [0.03, 0.22, 0.6]),
    cyl('base', [0, 0, 0.24], 0.025, 0.3),
    ...range(5).map((i): UnitPart => ({ k: 'limb', m: 'iron', a: [0, 0, 0.09], b: [Math.cos((i * Math.PI * 2) / 5) * 0.27, Math.sin((i * Math.PI * 2) / 5) * 0.27, 0.04], r: 0.02 })),
  ];
}

export type Furniture = 'chair' | 'office-chair' | 'theater-seat' | 'table-4' | 'table-2' | 'booth' | 'stool' | 'bar-counter' | 'bar-back' | 'wait-bench' | 'desk' | 'desk-laptop' | 'desk-desktop' | 'bench';

/** Two high-backed benches and a table between them. */
function booth(): UnitPart[] {
  return [
    ...[-1, 1].flatMap((s): UnitPart[] => [
      slab('wood', [-0.56, s * 0.38, 0], [0.56, s * 0.86, 0.36], { bevel: 0.01 }),
      slab('brick', [-0.56, s * 0.36, 0.36], [0.56, s * 0.82, 0.46], { bevel: 0.03 }),
      slab('brick', [-0.56, s * 0.78, 0.4], [0.56, s * 0.89, 1.1], { bevel: 0.03 }),
      slab('wood', [-0.57, s * 0.775, 1.09], [0.57, s * 0.9, 1.13], { bevel: 0.01, edge: true }),
    ]),
    slab('wood', [-0.56, -0.34, 0.71], [0.56, 0.34, 0.75], { bevel: 0.01, edge: true }),
    cyl('iron', [0, 0, 0.36], 0.045, 0.7),
    cyl('iron', [0, 0, 0.015], 0.24, 0.03),
    ...[-0.27, 0.27].flatMap(x => [-1, 1].flatMap((s): UnitPart[] => [cyl('linen', [x, s * 0.19, 0.757], 0.11, 0.014), { k: 'ball', m: s > 0 ? 'food' : 'greens', c: [x, s * 0.19, 0.77], r: 0.055, scale: [1.2, 1, 0.45] }])),
  ];
}

function stool(): UnitPart[] {
  return [
    cyl('brick', [0, 0, 0.71], 0.18, 0.07),
    { k: 'lathe', m: 'brick', c: [0, 0, 0.74], profile: [[0.18, 0], [0.15, 0.02], [0, 0.025]] },
    cyl('iron', [0, 0, 0.35], 0.03, 0.66),
    { k: 'ring', m: 'stainless', c: [0, 0, 0.28], r: 0.16, tube: 0.012 },
    { k: 'lathe', m: 'iron', c: [0, 0, 0], profile: [[0.22, 0], [0.2, 0.02], [0.03, 0.04], [0, 0.04]] },
  ];
}

/** The front of a bar, guests on its −y side: panelled, a thick top over their knees, a foot rail, taps and a few glasses. */
function barCounter(L: number): UnitPart[] {
  const panels = Math.max(1, Math.round(L / 0.8));
  const step = L / panels;
  const seats = Math.max(1, Math.round((L - 0.15) / 0.6));
  return [
    slab('wood', [-L / 2, -0.12, 0.1], [L / 2, 0.24, 1.02], { edge: true }),
    slab('charcoal', [-L / 2 + 0.02, -0.08, 0], [L / 2 - 0.02, 0.24, 0.1]),
    ...range(panels).map(i => slab('brick', [-L / 2 + i * step + 0.07, -0.135, 0.24], [-L / 2 + (i + 1) * step - 0.07, -0.12, 0.9], { bevel: 0.006, edge: true })),
    slab('wood', [-L / 2 - 0.02, -0.33, 1.02], [L / 2 + 0.02, 0.26, 1.07], { bevel: 0.012, edge: true }),
    // The staff's working shelf and sink behind it.
    slab('stainless', [-L / 2 + 0.05, 0.24, 0.8], [L / 2 - 0.05, 0.33, 0.84], { edge: true }),
    { k: 'limb', m: 'copper', a: [-L / 2 + 0.05, -0.25, 0.2], b: [L / 2 - 0.05, -0.25, 0.2], r: 0.02 },
    ...range(panels + 1).map((i): UnitPart => ({ k: 'limb', m: 'copper', a: [Math.max(-L / 2 + 0.06, Math.min(L / 2 - 0.06, -L / 2 + i * step)), -0.12, 0.2], b: [Math.max(-L / 2 + 0.06, Math.min(L / 2 - 0.06, -L / 2 + i * step)), -0.25, 0.2], r: 0.01 })),
    // Beer taps.
    cyl('copper', [0, 0.1, 1.2], 0.035, 0.26),
    { k: 'limb', m: 'copper', a: [-0.2, 0.1, 1.33], b: [0.2, 0.1, 1.33], r: 0.032 },
    ...[-0.16, 0, 0.16].flatMap((x): UnitPart[] => [cyl('copper', [x, 0.02, 1.3], 0.012, 0.1), { k: 'limb', m: 'iron', a: [x, 0.1, 1.35], b: [x, 0.08, 1.5], r: 0.014, r2: 0.02 }]),
    ...range(seats).map((i): UnitPart => ({ k: 'lathe', m: 'glass', c: [(i - (seats - 1) / 2) * 0.6 + 0.12, -0.16, 1.07], profile: [[0.03, 0], [0.036, 0.13], [0.032, 0.13], [0.027, 0.006], [0, 0.006]] })),
  ];
}

/** Behind a bar: undercounter coolers with glass doors, and lit shelves of bottles to eye height. */
function barBack(L: number): UnitPart[] {
  const doors = Math.max(1, Math.round(L / 0.62));
  const step = L / doors;
  const bottles: UnitMaterial[] = ['greens', 'copper', 'glazing', 'food', 'brick', 'screen'];
  const across = Math.max(3, Math.floor((L - 0.2) / 0.105));
  return [
    slab('charcoal', [-L / 2, -0.28, 0.05], [L / 2, 0.28, 0.88], { edge: true }),
    ...range(doors).flatMap(i => [slab('glass', [-L / 2 + i * step + 0.05, -0.29, 0.16], [-L / 2 + (i + 1) * step - 0.05, -0.28, 0.82], { edge: true }), slab('stainless', [-L / 2 + (i + 1) * step - 0.1, -0.315, 0.4], [-L / 2 + (i + 1) * step - 0.08, -0.29, 0.7])]),
    slab('wood', [-L / 2 - 0.01, -0.3, 0.88], [L / 2 + 0.01, 0.28, 0.93], { bevel: 0.008, edge: true }),
    slab('wood', [-L / 2, 0.24, 0.93], [L / 2, 0.28, 2.05]),
    ...[-1, 1].map(s => slab('wood', [s * (L / 2) - (s > 0 ? 0.05 : 0), -0.02, 0.93], [s * (L / 2) + (s > 0 ? 0 : 0.05), 0.26, 2.1], { edge: true })),
    slab('wood', [-L / 2, -0.04, 2.05], [L / 2, 0.28, 2.1], { edge: true }),
    ...[1.22, 1.6].flatMap((z, row): UnitPart[] => [
      slab('wood', [-L / 2 + 0.05, 0, z], [L / 2 - 0.05, 0.24, z + 0.03], { edge: true }),
      slab('lamp', [-L / 2 + 0.06, 0.225, z - 0.03], [L / 2 - 0.06, 0.238, z - 0.01]),
      ...range(across).flatMap((i): UnitPart[] => {
        const x = -L / 2 + 0.13 + (i * (L - 0.26)) / Math.max(1, across - 1);
        const tall = 0.2 + ((i * 7 + row * 3) % 4) * 0.015;
        return (i * 3 + row) % 7 === 0 ? [] : [{ k: 'lathe', m: bottles[(i * 5 + row * 2) % bottles.length], c: [x, 0.11, z + 0.03], profile: [[0.034, 0], [0.034, tall * 0.62], [0.013, tall * 0.78], [0.013, tall], [0, tall]] }];
      }),
    ]),
    ...range(Math.max(2, Math.floor(L / 0.4))).map((i): UnitPart => ({ k: 'lathe', m: 'glass', c: [-L / 2 + 0.25 + i * 0.38, -0.1, 0.93], profile: [[0.032, 0], [0.038, 0.12], [0.034, 0.12], [0.028, 0.006], [0, 0.006]] })),
  ];
}

/** An upholstered bench for waiting, its back on the +y side. */
function waitBench(L: number): UnitPart[] {
  const feet = Math.max(2, Math.round(L / 1.1) + 1);
  return [
    slab('sand', [-L / 2, -0.26, 0.36], [L / 2, 0.22, 0.46], { bevel: 0.03 }),
    slab('sand', [-L / 2, 0.2, 0.44], [L / 2, 0.29, 0.86], { bevel: 0.03 }),
    slab('wood', [-L / 2, -0.24, 0.31], [L / 2, 0.28, 0.36]),
    ...range(feet).flatMap(i => [-0.2, 0.22].map(y => cyl('wood', [-L / 2 + 0.06 + (i * (L - 0.12)) / (feet - 1), y, 0.155], 0.025, 0.31))),
  ];
}

function furniture(kind: Furniture, length: number): UnitPart[] {
  if (kind === 'booth') return booth();
  if (kind === 'stool') return stool();
  if (kind === 'bar-counter') return barCounter(length);
  if (kind === 'bar-back') return barBack(length);
  if (kind === 'wait-bench') return waitBench(length);
  if (kind === 'chair') return chair('wood', 'iron');
  if (kind === 'office-chair') return officeChair();
  if (kind === 'theater-seat') return [slab('brick', [-0.24, -0.24, 0.36], [0.24, 0.2, 0.44], { bevel: 0.03 }), slab('brick', [-0.24, 0.16, 0.4], [0.24, 0.26, 1.0], { bevel: 0.03 }), ...[-1, 1].map(s => slab('charcoal', [s * 0.24, -0.2, 0], [s * 0.28, 0.22, 0.6], { bevel: 0.01 }))];
  if (kind === 'bench') return [slab('wood', [-0.6, -0.3, 0.88], [0.6, 0.3, 0.93], { edge: true }), ...legs(1.2, 0.6, 0.88, 'base', 0.025), slab('charcoal', [-0.2, -0.1, 0.93], [0.15, 0.15, 1.05], { bevel: 0.01 }), cyl('galvanized', [0.36, 0.05, 0.97], 0.06, 0.08)];
  if (kind === 'table-4' || kind === 'table-2') {
    const L = kind === 'table-4' ? 1.2 : 0.7;
    const seats = kind === 'table-4' ? [-0.3, 0.3] : [0];
    return [
      slab('wood', [-L / 2, -0.36, 0.71], [L / 2, 0.36, 0.745], { bevel: 0.01, edge: true }),
      cyl('iron', [0, 0, 0.36], 0.04, 0.7),
      slab('iron', [-L * 0.3, -0.04, 0], [L * 0.3, 0.04, 0.03]),
      slab('iron', [-0.04, -0.26, 0], [0.04, 0.26, 0.03]),
      ...seats.flatMap(x => [-1, 1].flatMap((s): UnitPart[] => [cyl('linen', [x, s * 0.2, 0.752], 0.11, 0.014), { k: 'ball', m: s > 0 ? 'food' : 'greens', c: [x, s * 0.2, 0.765], r: 0.055, scale: [1.2, 1, 0.45] }, { k: 'lathe', m: 'glass', c: [x + 0.16, s * 0.12, 0.745], profile: [[0.03, 0], [0.034, 0.11], [0.03, 0.11], [0.026, 0.005], [0, 0.005]] }])),
    ];
  }
  // Desks face their chair on the −y side, so the person at it faces +y.
  const desk: UnitPart[] = [
    slab('wood', [-0.7, -0.35, 0.71], [0.7, 0.35, 0.74], { bevel: 0.008, edge: true }),
    ...[-1, 1].map(s => slab('charcoal', [s * 0.64 - 0.02, -0.3, 0], [s * 0.64 + 0.02, 0.3, 0.71], { edge: true })),
    slab('charcoal', [-0.62, 0.26, 0.3], [0.62, 0.275, 0.7]),
  ];
  if (kind === 'desk-laptop') desk.push(...shifted(laptop({ L: 0.33, W: 0.23, H: 0.2 }), 0, 0, 0.74));
  if (kind === 'desk-desktop') desk.push(...shifted(monitor({ L: 0.53, W: 0.2, H: 0.41 }), 0, 0.14, 0.74), ...shifted(tower({ L: 0.18, W: 0.38, H: 0.36 }), 0.48, 0.05, 0), slab('charcoal', [-0.2, -0.2, 0.74], [0.2, -0.07, 0.757], { bevel: 0.004 }), slab('charcoal', [0.27, -0.18, 0.74], [0.33, -0.08, 0.765], { bevel: 0.012 }));
  if (kind === 'desk') desk.push(slab('linen', [-0.3, -0.2, 0.74], [-0.08, 0.1, 0.752]), cyl('linen', [0.42, 0.08, 0.785], 0.04, 0.09));
  return desk;
}

export function furnitureModel(kind: Furniture, length = 0): UnitModel {
  return cached(`furniture|${kind}|${length.toFixed(2)}`, () => furniture(kind, length))!;
}

// ---------------------------------------------------------------------------------------------------------------
// Light fixtures: the origin is on the ceiling, so they hang down into −z.

export type Fixture = LoadFixture;

export function fixtureModel(kind: Fixture): UnitModel {
  return cached(`fixture|${kind}`, () => {
    if (kind === 'troffer') {
      return [slab('white', [-0.61, -0.305, -0.06], [0.61, 0.305, 0], { edge: true }), slab('lamp', [-0.57, -0.265, -0.066], [0.57, -0.02, -0.058]), slab('lamp', [-0.57, 0.02, -0.066], [0.57, 0.265, -0.058])];
    }
    if (kind === 'pendant') {
      return [cyl('iron', [0, 0, -0.012], 0.06, 0.024), cyl('iron', [0, 0, -0.32], 0.006, 0.62), { k: 'lathe', m: 'iron', c: [0, 0, 0], profile: [[0.03, -0.6], [0.05, -0.63], [0.19, -0.8], [0.185, -0.8], [0.04, -0.64]] }, { k: 'ball', m: 'lamp', c: [0, 0, -0.76], r: 0.065 }];
    }
    return [cyl('white', [0, 0, -0.02], 0.2, 0.04), { k: 'lathe', m: 'lamp', c: [0, 0, 0], profile: [[0.175, -0.04], [0.16, -0.07], [0.1, -0.085], [0, -0.09]] }];
  })!;
}

/** A thin line on the floor round an appliance, in the load's category colour, like the plan's rectangle. */
export function outlineModel(L: number, W: number): UnitModel {
  const w = Math.min(0.03, L * 0.2, W * 0.2);
  return cached(`outline|${L}|${W}`, () => [
    ...[-1, 1].map(s => slab('air', [-L / 2, s * (W / 2 - w), 0], [L / 2, (s * W) / 2, 0.01])),
    ...[-1, 1].map(s => slab('air', [s * (L / 2 - w), -W / 2 + w, 0], [(s * L) / 2, W / 2 - w, 0.01])),
  ])!;
}
