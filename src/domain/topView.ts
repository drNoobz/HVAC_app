/**
 * A 3D model seen from straight above, as flat outlines for the plan: the same parts that make the 3D view, so a range
 * shows its burners and a person their head and shoulders. Lower parts come first; each is filled, so what is on top
 * hides what is under it.
 */
import type { UnitMaterial, UnitModel, UnitPart, V3 } from './unitModels';

/** How dark a part is drawn: 0 is paper, 4 is nearly the load's own colour. */
export type TopTone = 0 | 1 | 2 | 3 | 4;

export type TopShape = { z: number; tone: TopTone } & (
  | { k: 'ellipse'; x: number; y: number; rx: number; ry: number }
  | { k: 'polygon'; points: [number, number][] }
);

const TONE: Partial<Record<UnitMaterial, TopTone>> = {
  linen: 0, white: 0, panel: 0, glass: 0, lamp: 0,
  stainless: 1, aluminum: 1, galvanized: 1, cabinet: 1, glazing: 1,
  wood: 1, sand: 2, skinA: 1, skinB: 2, skinC: 2, food: 2, greens: 2, glow: 2, flame: 2, air: 2, knob: 2,
  slate: 3, denim: 3, brick: 2, base: 3, copper: 2, gas: 2, coil: 2,
  iron: 4, dark: 3, hair: 4, charcoal: 3, motor: 3, screen: 4,
};

/** Smaller than this is left out: knobs, hinges, stems. */
const LEAST_M = 0.028;

type P = [number, number];

function hull(points: P[]): P[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: P[]) => {
    const out: P[] = [];
    for (const point of list) {
      while (out.length >= 2 && turn(out[out.length - 2], out[out.length - 1], point) <= 1e-9) out.pop();
      out.push(point);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/** Turned as three.js turns it with the order ZYX. */
function rotate([x, y, z]: V3, [a, b, c]: V3): V3 {
  const y1 = y * Math.cos(a) - z * Math.sin(a);
  const z1 = y * Math.sin(a) + z * Math.cos(a);
  const x2 = x * Math.cos(b) + z1 * Math.sin(b);
  const z2 = -x * Math.sin(b) + z1 * Math.cos(b);
  return [x2 * Math.cos(c) - y1 * Math.sin(c), x2 * Math.sin(c) + y1 * Math.cos(c), z2];
}

const circle = (x: number, y: number, r: number, n = 12): P[] => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r]);

function outline(part: UnitPart): { shape: { k: 'ellipse'; x: number; y: number; rx: number; ry: number } | { k: 'polygon'; points: P[] }; z: number } | null {
  if (part.k === 'limb') {
    const z = Math.max(part.a[2], part.b[2]) + part.r;
    return { shape: { k: 'polygon', points: hull([...circle(part.a[0], part.a[1], part.r, 10), ...circle(part.b[0], part.b[1], part.r2 ?? part.r, 10)]) }, z };
  }
  if (part.k === 'prism') {
    const us = part.outline.map(([u]) => u);
    const lo = Math.min(...us);
    const hi = Math.max(...us);
    const z = Math.max(...part.outline.map(([, v]) => v));
    const box: [number, number, number, number] = part.plane === 'xz' ? [lo, part.from, hi, part.to] : [part.from, lo, part.to, hi];
    return { shape: { k: 'polygon', points: [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]] }, z };
  }
  if (part.k === 'tube' || part.k === 'leaves' || part.k === 'mesh') return null;
  const [x, y, z] = part.c;
  if (!part.rot) {
    if (part.k === 'ball') {
      const s = part.scale ?? [1, 1, 1];
      return { shape: { k: 'ellipse', x, y, rx: part.r * s[0], ry: part.r * s[1] }, z: z + part.r * s[2] };
    }
    if (part.k === 'lathe') {
      const s = part.scale ?? [1, 1, 1];
      const r = Math.max(...part.profile.map(([radius]) => radius));
      return { shape: { k: 'ellipse', x, y, rx: r * s[0], ry: r * s[1] }, z: z + Math.max(...part.profile.map(([, h]) => h)) * s[2] };
    }
    if (part.k === 'ring') return { shape: { k: 'ellipse', x, y, rx: part.r + part.tube, ry: part.r + part.tube }, z: z + part.tube };
    if (part.k === 'cyl' && (part.axis ?? 'z') === 'z') return { shape: { k: 'ellipse', x, y, rx: Math.max(part.r, part.r2 ?? 0), ry: Math.max(part.r, part.r2 ?? 0) }, z: z + part.h / 2 };
  }
  // Anything else: the outline of its corners.
  let half: V3;
  if (part.k === 'box') half = [part.s[0] / 2, part.s[1] / 2, part.s[2] / 2];
  else if (part.k === 'cyl') {
    const r = Math.max(part.r, part.r2 ?? 0);
    half = part.axis === 'x' ? [part.h / 2, r, r] : part.axis === 'y' ? [r, part.h / 2, r] : [r, r, part.h / 2];
  } else if (part.k === 'lathe') {
    const r = Math.max(...part.profile.map(([radius]) => radius));
    half = [r, r, Math.max(...part.profile.map(([, h]) => Math.abs(h)))];
  } else if (part.k === 'ring') half = [part.r + part.tube, part.r + part.tube, part.tube];
  else half = [part.r, part.r, part.r];
  const corners: V3[] = [];
  for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) corners.push(rotate([half[0] * i, half[1] * j, half[2] * k], part.rot ?? [0, 0, 0]));
  return { shape: { k: 'polygon', points: hull(corners.map(([cx, cy]): P => [x + cx, y + cy])) }, z: z + Math.max(...corners.map(corner => corner[2])) };
}

const cache = new Map<string, TopShape[]>();

export function topView(model: UnitModel): TopShape[] {
  const hit = cache.get(model.key);
  if (hit) return hit;
  const shapes = model.parts
    .flatMap((part): TopShape[] => {
      const made = outline(part);
      if (!made) return [];
      const { shape } = made;
      const size = shape.k === 'ellipse' ? [shape.rx * 2, shape.ry * 2] : [0, 1].map(axis => Math.max(...shape.points.map(point => point[axis])) - Math.min(...shape.points.map(point => point[axis])));
      if (Math.max(...size) < LEAST_M * 2 || Math.min(...size) < 0.006) return [];
      return [{ ...shape, z: made.z, tone: TONE[part.m] ?? 1 }];
    })
    .sort((a, b) => a.z - b.z);
  // What a later shape hides whole is not worth drawing.
  const box = (shape: TopShape) =>
    shape.k === 'ellipse'
      ? [shape.x - shape.rx, shape.y - shape.ry, shape.x + shape.rx, shape.y + shape.ry]
      : [Math.min(...shape.points.map(p => p[0])), Math.min(...shape.points.map(p => p[1])), Math.max(...shape.points.map(p => p[0])), Math.max(...shape.points.map(p => p[1]))];
  const isBox = (shape: TopShape) => shape.k === 'polygon' && shape.points.length === 4 && shape.points.every(([px, py]) => box(shape).includes(px) && box(shape).includes(py));
  const covers = shapes.map(shape => (isBox(shape) ? box(shape) : null));
  const seen = shapes.filter((shape, index) => {
    const b = box(shape);
    return !covers.some((cover, at) => at > index && cover && cover[0] <= b[0] + 0.004 && cover[1] <= b[1] + 0.004 && cover[2] >= b[2] - 0.004 && cover[3] >= b[3] - 0.004);
  });
  cache.set(model.key, seen);
  return seen;
}
