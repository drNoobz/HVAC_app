/**
 * Heat stored in the building: how long heat takes to come through a wall or roof, and to come back out of what a
 * space's surfaces soaked up. Both are worked out from the layers by finite differences, so any construction a user
 * makes or imports has its own series; no published table is copied. `tests/heatStorage.test.ts` compares them with
 * ASHRAE's examples. Planning values.
 */

export interface HeatLayer {
  /** m²·K/W. */
  r: number;
  /** Heat the layer holds, J/(m²·K). 0 for one that holds next to none. */
  c: number;
}

const HOURS = 24;
const STEP_S = 300;
const STEPS_PER_HOUR = 3600 / STEP_S;
/** J/(m²·K) in one slice of a layer, at most: fine enough to follow an hour's change. */
const SLICE_C = 18000;
const MAX_SLICES = 14;

/** Nodes with heat capacity, and the resistances between them: `r[0]` before the first, `r[n]` after the last. */
function nodesOf(layers: readonly HeatLayer[], before: number, after: number): { c: number[]; r: number[] } {
  const c: number[] = [];
  const r: number[] = [];
  let run = before;
  for (const layer of layers) {
    if (layer.c < 500) {
      run += layer.r;
      continue;
    }
    const slices = Math.min(MAX_SLICES, Math.max(2, Math.ceil(layer.c / SLICE_C), Math.ceil(Math.sqrt((layer.c * layer.r) / 900))));
    for (let i = 0; i < slices; i += 1) {
      r.push(run + layer.r / slices / 2);
      c.push(layer.c / slices);
      run = layer.r / slices / 2;
    }
  }
  r.push(run + after);
  return { c, r };
}

/** Solves a[i]·x[i−1] + b[i]·x[i] + d[i]·x[i+1] = f[i] in place. */
function tridiagonal(a: number[], b: number[], d: number[], f: number[], x: number[], work: number[]): void {
  const n = b.length;
  let pivot = b[0];
  x[0] = f[0] / pivot;
  for (let i = 1; i < n; i += 1) {
    work[i] = d[i - 1] / pivot;
    pivot = b[i] - a[i] * work[i];
    x[i] = (f[i] - a[i] * x[i - 1]) / pivot;
  }
  for (let i = n - 2; i >= 0; i -= 1) x[i] -= work[i + 1] * x[i + 1];
}

/**
 * Conduction series: of the heat a change outside would drive through, the share that reaches the inside face 0, 1 …
 * 23 hours later. Layers from outside to inside. Adds up to 1.
 */
export function conductionSeries(layers: readonly HeatLayer[], rOut: number, rIn: number): number[] {
  const series = new Array<number>(HOURS).fill(0);
  const { c, r } = nodesOf(layers, rOut, rIn);
  if (c.length === 0) {
    series[0] = 1;
    return series;
  }
  const n = c.length;
  const g = r.map(value => 1 / Math.max(1e-4, value));
  const total = 1 / r.reduce((sum, value) => sum + Math.max(1e-4, value), 0);
  const a = c.map((_, i) => (i > 0 ? -g[i] : 0));
  const d = c.map((_, i) => (i < n - 1 ? -g[i + 1] : 0));
  const b = c.map((value, i) => value / STEP_S + g[i] + g[i + 1]);
  const x = new Array<number>(n).fill(0);
  const f = new Array<number>(n).fill(0);
  const work = new Array<number>(n).fill(0);
  // The outside temperature goes up over an hour and down over the next, with its peak at hour 0.
  let reached = 0;
  for (let hour = 0; hour < HOURS * 12 && reached < 0.9998; hour += 1) {
    for (let step = 1; step <= STEPS_PER_HOUR; step += 1) {
      const t = hour - 1 + step / STEPS_PER_HOUR;
      const outside = Math.max(0, 1 - Math.abs(t));
      for (let i = 0; i < n; i += 1) f[i] = (c[i] / STEP_S) * x[i] + (i === 0 ? g[0] * outside : 0);
      tridiagonal(a, b, d, f, x, work);
    }
    const share = (g[n] * x[n - 1]) / total;
    series[hour % HOURS] += share;
    reached += share;
  }
  const sum = series.reduce((all, value) => all + value, 0);
  return series.map(value => value / sum);
}

export type RoomFace = 'floor' | 'ceiling' | 'wall' | 'window' | 'furniture';

export interface RoomSurface {
  face: RoomFace;
  areaM2: number;
  /** From the space outwards. */
  layers: readonly HeatLayer[];
}

/** Convection from each face to air stirred by diffusers, and radiation between faces, W/(m²·K). */
const CONVECTION = 4.5;
const RADIATION = 5.1;
/** Of sun coming in, what the floor and furniture take up first. The rest is spread over every face. */
const SUN_ON_FLOOR = 0.6;

/**
 * Radiant series: of heat that lands on a space's surfaces, the share its air takes up 0, 1 … 23 hours later. `of`
 * says where it lands: sun mostly on the floor and furniture, other heat on every surface. Nothing is lost through the surfaces: what they
 * lose is counted as conduction. Adds up to 1.
 */
export function radiantSeries(surfaces: readonly RoomSurface[], of: 'sun' | 'other'): number[] {
  const series = new Array<number>(HOURS).fill(0);
  const faces = surfaces
    .filter(surface => surface.areaM2 > 0)
    .map(surface => {
      // A thin skin lets the face's own temperature follow a massless finish such as carpet.
      const { c, r } = nodesOf([{ r: 0.001, c: 600 }, ...surface.layers], 0, 0);
      const n = c.length;
      const g = r.map(value => 1 / Math.max(1e-4, value));
      const hc = CONVECTION;
      const a = c.map((_, i) => (i > 0 ? -g[i] : 0));
      const d = c.map((_, i) => (i < n - 1 ? -g[i + 1] : 0));
      const b = c.map((value, i) => value / STEP_S + (i === 0 ? hc + RADIATION : g[i]) + (i < n - 1 ? g[i + 1] : 0));
      return { area: surface.areaM2, face: surface.face, hc, n, c, a, b, d, x: new Array<number>(n).fill(0), f: new Array<number>(n).fill(0), work: new Array<number>(n).fill(0) };
    });
  const all = faces.reduce((sum, face) => sum + face.area, 0);
  if (faces.length === 0) {
    series[0] = 1;
    return series;
  }
  const low = faces.filter(face => face.face === 'floor' || face.face === 'furniture');
  const lowArea = low.reduce((sum, face) => sum + face.area, 0);
  const onLow = of === 'sun' && lowArea > 0 ? SUN_ON_FLOOR / lowArea : 0;
  const onAll = (1 - onLow * lowArea) / all;
  let star = 0;
  let reached = 0;
  for (let hour = 0; hour < HOURS * 10 && reached < 0.99; hour += 1) {
    let load = 0;
    for (let step = 0; step < STEPS_PER_HOUR; step += 1) {
      const starts = faces.map(face => face.x.slice());
      for (let pass = 0; pass < 2; pass += 1) {
        faces.forEach((face, index) => {
          const flux = hour === 0 ? onAll + (low.includes(face) ? onLow : 0) : 0;
          for (let i = 0; i < face.n; i += 1) face.f[i] = (face.c[i] / STEP_S) * starts[index][i];
          face.f[0] += RADIATION * star + flux;
          tridiagonal(face.a, face.b, face.d, face.f, face.x, face.work);
        });
        star = faces.reduce((sum, face) => sum + face.area * face.x[0], 0) / all;
      }
      load += faces.reduce((sum, face) => sum + face.area * face.hc * face.x[0], 0) / STEPS_PER_HOUR;
    }
    series[hour % HOURS] += load;
    reached += load;
  }
  const sum = series.reduce((total, value) => total + value, 0);
  return series.map(value => value / sum);
}

/** What a 24-hour profile of heat becomes after a series has delayed it. Every day is like the last. */
export function delayed(profile: readonly number[], series: readonly number[]): number[] {
  return profile.map((_, hour) => {
    let sum = 0;
    for (let past = 0; past < HOURS; past += 1) sum += series[past] * profile[(hour - past + HOURS) % HOURS];
    return sum;
  });
}
