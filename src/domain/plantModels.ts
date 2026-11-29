/**
 * Trees, conifers, shrubs and hedges as plain data: tapered branches, and foliage made of many small cards that carry a
 * drawn spray of leaves or needles (`foliageTextures.ts`). Steady for a given kind, size and variant, so a plant keeps
 * its look between redraws, and every plant stays inside the spread and height on the plan.
 */
import { range, type LeafCard, type UnitModel, type UnitPart, type V3 } from './unitModels';

/** How many different plants of one kind and size there are. */
export const PLANT_VARIANTS = 5;

type Roll = () => number;

/** Steady numbers from 0 to 1 for one look. */
function dice(seed: number): Roll {
  let state = (seed * 2654435761) | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GOLDEN = 2.399963;
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Even directions over a sphere, jittered. */
const around = (index: number, count: number, roll: Roll): V3 => {
  const z = clamp(1 - (2 * (index + 0.5)) / count + ((roll() - 0.5) * 1.2) / Math.sqrt(count), -1, 1);
  const out = Math.sqrt(1 - z * z);
  const turn = index * GOLDEN + (roll() - 0.5) * 0.7;
  return [Math.cos(turn) * out, Math.sin(turn) * out, z];
};
const jitter = (roll: Roll): V3 => [roll() - 0.5, roll() - 0.5, roll() - 0.5];

/** A square card facing about `facing`, turned at random, lit as `normal` so a crown shades as one rounded mass. */
function card(at: V3, facing: V3, size: number, normal: V3, tone: number, roll: Roll): LeafCard {
  const face = unit(facing);
  const side = unit(cross(face, Math.abs(face[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]));
  const rise = cross(side, face);
  const spin = roll() * Math.PI * 2;
  const u = add(mul(side, Math.cos(spin)), rise, Math.sin(spin));
  const v = add(mul(side, -Math.sin(spin)), rise, Math.cos(spin));
  return { at, u: mul(u, size / 2), v: mul(v, size / 2), n: unit(normal), tone, tile: Math.floor(roll() * 4) };
}

/** A branch that leaves its parent along `lead` and bends toward its end. */
function branch(a: V3, lead: V3, b: V3, r0: number, r1: number, roll: Roll, sides: number, steps = 4): UnitPart {
  const reach = len(sub(b, a));
  const elbow = add(a, unit(lead), reach * 0.45);
  const wander = reach * 0.07;
  const path = range(steps + 1).map((index): V3 => {
    const t = index / steps;
    const q = 1 - t;
    const on: V3 = [0, 1, 2].map(k => q * q * a[k] + 2 * q * t * elbow[k] + t * t * b[k]) as V3;
    return index === 0 || index === steps ? on : add(on, jitter(roll), wander);
  });
  return { k: 'tube', m: 'bark', path, radii: path.map((_, index) => mix(r0, r1, (index / steps) ** 0.8)), sides };
}

/** Broadleaf: a trunk that forks into limbs, each limb ending in its own mass of leaves, with gaps between them. */
function tree(variant: number, d: number, h: number): UnitPart[] {
  const roll = dice(variant * 31 + 7);
  const r = d / 2;
  const crown0 = h * (0.24 + roll() * 0.07);
  const rise = (h - crown0) / 2;
  const centre: V3 = [0, 0, crown0 + rise];
  const trunk = clamp(h * 0.024, 0.06, 0.28);
  const lean: V3 = [(roll() - 0.5) * 0.12 * r, (roll() - 0.5) * 0.12 * r, 0];
  const fork: V3 = [lean[0], lean[1], crown0 + rise * 0.35];
  const top: V3 = [lean[0] * 2, lean[1] * 2, centre[2] + rise * 0.45];
  const parts: UnitPart[] = [
    // The root flare, then the trunk and its leader.
    { k: 'tube', m: 'bark', sides: 10, path: [[0, 0, -0.06], [0, 0, 0.12], [lean[0] * 0.2, lean[1] * 0.2, Math.min(0.5, crown0 * 0.4)], [lean[0] * 0.6, lean[1] * 0.6, crown0 * 0.75], fork], radii: [trunk * 1.75, trunk * 1.25, trunk, trunk * 0.88, trunk * 0.72] },
    branch(fork, [roll() - 0.5, roll() - 0.5, 3], top, trunk * 0.7, trunk * 0.14, roll, 7),
  ];
  // Round, egg-shaped or spreading, by variant: how wide the crown is at each height.
  const belly = [0, -0.25, 0.15, -0.12, 0.28][variant % 5];
  const width = (level: number) => Math.sqrt(Math.max(0, 1 - level * level)) * (1 - 0.18 * Math.abs(belly) + belly * level * 0.55);
  const masses = Math.round(clamp(9 + r * 2.4, 11, 20));
  const cards: LeafCard[] = [];
  range(masses).forEach(index => {
    const level = clamp(mix(0.92, -0.86, (index + 0.5) / masses) + (roll() - 0.5) * 0.12, -0.9, 0.94);
    const turn = index * GOLDEN + roll() * 0.8;
    const size = r * mix(0.3, 0.46, roll()) * (1 - 0.22 * Math.abs(level));
    const out = Math.max(0, width(level) * r - size * 0.8) * mix(0.82, 1, roll());
    const tall = size * 0.78;
    const at: V3 = [Math.cos(turn) * out, Math.sin(turn) * out, clamp(centre[2] + level * rise, crown0 + tall * 0.7, h - tall * 0.95)];
    const start: V3 = at[2] > fork[2] + rise * 0.25 ? add(fork, sub(top, fork), clamp((at[2] - fork[2]) / (top[2] - fork[2]) - 0.45, 0, 0.9)) : add(fork, [0, 0, -1], Math.min(fork[2] - crown0 * 0.8, rise * 0.25) * roll());
    const limb = trunk * mix(0.28, 0.46, clamp(out / r, 0, 1));
    parts.push(branch(start, [Math.cos(turn), Math.sin(turn), 0.9 + level * 0.8], at, limb, limb * 0.3, roll, 6));
    for (let twig = 0; twig < 3; twig += 1) {
      const way = around(twig, 3, roll);
      const tip = add(at, [way[0], way[1], Math.abs(way[2]) * 0.6], size * 0.75);
      parts.push(branch(at, [...way] as V3, tip, limb * 0.3, limb * 0.08, roll, 4, 2));
    }
    const count = Math.round(clamp(40 + size * 34, 46, 84));
    for (let leaf = 0; leaf < count; leaf += 1) {
      const way = around(leaf, count, roll);
      // Fuller above than below, and loose at the rim.
      if (way[2] < -0.55 && roll() < 0.45) continue;
      const depth = mix(0.55, 1, Math.sqrt(roll()));
      const p = add(at, [way[0] * size * depth, way[1] * size * depth, way[2] * tall * depth]);
      const rel: V3 = [p[0] / r, p[1] / r, (p[2] - centre[2]) / rise];
      const outness = len(rel);
      const tone = mix(0.55, 1, smooth(0.2, 0.9, outness)) * mix(0.7, 1.08, way[2] * 0.5 + 0.5) * mix(0.88, 1.08, smooth(-0.9, 0.9, rel[2])) * mix(0.94, 1.06, roll());
      const cardSize = clamp(r * 0.36, 0.45, 0.95) * mix(0.72, 1.12, roll());
      cards.push(card(p, add(way, jitter(roll), 1.5), cardSize, add(add(mul(unit(rel), 0.75), way, 0.55), [0, 0, 0.15]), tone, roll));
    }
  });
  return [...parts, { k: 'leaves', m: 'leaf', cards, tint: [[1, 1, 1], [1.08, 1.03, 0.86], [0.88, 0.96, 0.92], [1, 1.04, 0.9], [0.94, 0.95, 0.84]][variant % 5] as V3 }];
}

/** Spruce: a straight trunk with whorls of drooping boughs, long below and short on top. */
function conifer(variant: number, d: number, h: number): UnitPart[] {
  const roll = dice(variant * 17 + 5);
  const r = d / 2;
  const skirt = h * 0.07;
  const trunk = clamp(h * 0.018, 0.07, 0.24);
  const cards: LeafCard[] = [];
  const whorls = Math.round(clamp(h * 3.6, 12, 40));
  range(whorls).forEach(index => {
    const t = (index + 0.5) / whorls;
    const z = mix(skirt, h * 0.965, t ** 0.94);
    const reach = Math.max(0.28, r * (1 - t) ** 0.82);
    const boughs = Math.round(mix(12, 6, t));
    range(boughs).forEach(bough => {
      const turn = (bough / boughs) * Math.PI * 2 + index * 1.1 + (roll() - 0.5) * 0.5;
      const long = reach * mix(0.78, 1, roll());
      // Lower boughs hang, upper ones lift.
      const drop = mix(0.42, -0.5, t) + (roll() - 0.5) * 0.16;
      const way: V3 = [Math.cos(turn), Math.sin(turn), 0];
      const side: V3 = [-way[1], way[0], 0];
      const wide = clamp(long * 0.66, 0.3, 1.1);
      // Started behind the trunk, so the boughs close over it.
      const root: V3 = [-way[0] * Math.min(0.3, long * 0.25), -way[1] * Math.min(0.3, long * 0.25), z];
      const tip: V3 = [way[0] * long, way[1] * long, clamp(z - long * drop, 0.06, h - 0.02)];
      const along = sub(tip, root);
      const mid = add(root, along, 0.5);
      const tone = mix(0.72, 1.04, t) * mix(0.86, 1.1, roll());
      const tile = Math.floor(roll() * 4);
      const normal = unit([way[0] * 0.8, way[1] * 0.8, 0.75]);
      // A flat spray, and one on edge under it so the bough has depth from the side.
      const roll2 = (roll() - 0.5) * 0.7;
      const flat = unit(add(side, [0, 0, 1], roll2));
      cards.push({ at: mid, u: mul(flat, wide / 2), v: mul(along, 0.5), n: normal, tone, tile, inner: 0.5 });
      const hang = unit(add([0, 0, 1], side, (roll() - 0.5) * 0.9));
      cards.push({ at: add(mid, [0, 0, -wide * 0.1]), u: mul(hang, wide * 0.36), v: mul(along, 0.48), n: normal, tone: tone * 0.86, tile: (tile + 1) % 4, inner: 0.5 });
    });
  });
  // The leader at the top.
  for (const turn of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
    const tall = Math.min(h * 0.12, 1);
    cards.push({ at: [0, 0, h - tall / 2], u: [Math.cos(turn) * tall * 0.3, Math.sin(turn) * tall * 0.3, 0], v: [0, 0, tall / 2], n: [0, 0, 1], tone: 1.05, tile: 0 });
  }
  return [
    { k: 'tube', m: 'bark', sides: 8, path: [[0, 0, -0.06], [0, 0, 0.15], [0, 0, h * 0.5], [0, 0, h * 0.95]], radii: [trunk * 1.5, trunk, trunk * 0.6, trunk * 0.08] },
    { k: 'leaves', m: 'needle', cards, tint: [[1, 1, 1], [0.94, 1, 1.06], [1.06, 1.02, 0.9], [0.96, 1, 1], [1, 1, 0.94]][variant % 5] as V3 },
  ];
}

/** Stems from the ground under a loose dome of small leaves. */
function shrub(variant: number, d: number, h: number): UnitPart[] {
  const roll = dice(variant * 13 + 3);
  const r = d / 2;
  const centre: V3 = [0, 0, h * 0.46];
  const cards: LeafCard[] = [];
  const size = clamp(Math.min(r, h) * 0.52, 0.16, 0.55);
  const count = Math.round(clamp(170 + (d * d + d * h) * 45, 170, 560));
  for (let index = 0; index < count; index += 1) {
    const way = around(index, count, roll);
    const lump = 0.86 + 0.14 * Math.sin(way[0] * 5 + variant) * Math.cos(way[1] * 5 + way[2] * 4);
    const depth = mix(0.5, 1, Math.sqrt(roll())) * lump;
    const p: V3 = [way[0] * (r - size * 0.3) * depth, way[1] * (r - size * 0.3) * depth, clamp(centre[2] + way[2] * (h * 0.54 - size * 0.25) * depth, size * 0.2, h - size * 0.2)];
    const tone = mix(0.48, 1.02, smooth(0.35, 0.95, depth)) * mix(0.62, 1.05, p[2] / h) * mix(0.88, 1.12, roll());
    cards.push(card(p, add(way, jitter(roll), 1.3), size * mix(0.75, 1.15, roll()), add(way, [0, 0, 0.35]), tone, roll));
  }
  return [
    ...range(5).map((index): UnitPart => {
      const turn = index * GOLDEN + roll();
      return branch([Math.cos(turn) * r * 0.1, Math.sin(turn) * r * 0.1, -0.03], [0, 0, 1], [Math.cos(turn) * r * 0.5, Math.sin(turn) * r * 0.5, h * 0.6], 0.022, 0.008, roll, 4, 2);
    }),
    { k: 'leaves', m: 'leafDark', cards, tint: [[1, 1, 1], [1.1, 1.06, 0.8], [0.9, 0.98, 1], [1.02, 1, 0.9], [0.92, 0.98, 0.86]][variant % 5] as V3 },
  ];
}

/** A clipped row: a dark core under a skin of small leaves on its sides, ends and top. */
function hedge(l: number, w: number, h: number): UnitPart[] {
  const roll = dice(Math.round(l * 10) + 3);
  const skin = Math.min(0.07, w * 0.15);
  const size = 0.3;
  const cards: LeafCard[] = [];
  const cover = (area: number, place: (a: number, b: number) => { p: V3; n: V3 }) => {
    const count = Math.min(900, Math.round(area * 30));
    for (let index = 0; index < count; index += 1) {
      const { p, n } = place(roll(), roll());
      cards.push(card(add(p, n, -roll() * skin), add(n, jitter(roll), 1.1), size * mix(0.75, 1.1, roll()), add(n, [0, 0, 0.3]), mix(0.6, 1.02, clamp(p[2] / h, 0, 1)) * mix(0.85, 1.12, roll()), roll));
    }
  };
  for (const sign of [-1, 1]) {
    cover(l * h, (a, b) => ({ p: [(a - 0.5) * l, sign * (w / 2 - 0.03), b * h], n: [0, sign, 0] }));
    cover(w * h, (a, b) => ({ p: [sign * (l / 2 - 0.03), (a - 0.5) * w, b * h], n: [sign, 0, 0] }));
  }
  cover(l * w, (a, b) => ({ p: [(a - 0.5) * l, (b - 0.5) * w, h - 0.04], n: [0, 0, 1] }));
  return [
    { k: 'box', m: 'leafCore', c: [0, 0, (h - skin) / 2], s: [Math.max(0.05, l - skin * 2), Math.max(0.04, w - skin * 2), h - skin], bevel: 0.04 },
    { k: 'leaves', m: 'leafDark', cards, tint: [1, 1, 1] },
  ];
}

const cache = new Map<string, UnitModel>();

/** A plant's model, or null for anything else. Made once per kind, size and variant: they have hundreds of cards. */
export function plantModel(kind: string, seed: number, l: number, w: number, h: number): UnitModel | null {
  if (kind !== 'tree' && kind !== 'conifer' && kind !== 'shrub' && kind !== 'hedge') return null;
  const variant = kind === 'hedge' ? 0 : seed % PLANT_VARIANTS;
  const key = `plant:${kind}:${variant}:${l.toFixed(2)}x${w.toFixed(2)}x${h.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const parts = kind === 'tree' ? tree(variant, l, h) : kind === 'conifer' ? conifer(variant, l, h) : kind === 'shrub' ? shrub(variant, l, h) : hedge(l, w, h);
  const made = { key, parts };
  cache.set(key, made);
  return made;
}
