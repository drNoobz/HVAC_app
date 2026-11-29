/**
 * Ways round walls and furniture for the people who walk in a simulation: a grid over the building and what is next to
 * it, with the shortest clear way between two points.
 */
import type { ScenePiece } from './scene3d';
import type { UnitPart } from './unitModels';
import type { WalkWorld } from './walk';

const CELL_M = 0.18;
/** Half a person. */
const WALL_GAP_M = 0.24;
const THING_GAP_M = 0.16;
/** How far out of the building the grid goes. */
const APRON_M = 9;
/** Things under this height are stepped over or stand on tables; things over it hang above. */
const LOW_M = 0.12;
const HIGH_M = 1.4;

type Point = { x: number; y: number };

export interface NavGrid {
  x0: number;
  y0: number;
  cols: number;
  rows: number;
  /** 0 free, 1 free but close to something, 2 blocked. */
  cells: Uint8Array;
}

/** The plan rectangle of the parts of a model that are in someone's way. */
function footprint(parts: readonly UnitPart[]): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const add = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number) => {
    if (cz - hz > HIGH_M || cz + hz < LOW_M) return;
    x0 = Math.min(x0, cx - hx);
    x1 = Math.max(x1, cx + hx);
    y0 = Math.min(y0, cy - hy);
    y1 = Math.max(y1, cy + hy);
  };
  for (const part of parts) {
    if (part.k === 'box') {
      const [hx, hy] = part.rot ? [Math.hypot(part.s[0], part.s[1]) / 2, Math.hypot(part.s[0], part.s[1]) / 2] : [part.s[0] / 2, part.s[1] / 2];
      add(part.c[0], part.c[1], part.c[2], hx, hy, part.s[2] / 2);
    } else if (part.k === 'cyl') {
      const r = Math.max(part.r, part.r2 ?? 0);
      const h = part.h / 2;
      add(part.c[0], part.c[1], part.c[2], part.axis === 'x' ? h : r, part.axis === 'y' ? h : r, part.axis && part.axis !== 'z' ? r : h);
    } else if (part.k === 'ring') add(part.c[0], part.c[1], part.c[2], part.r, part.r, part.tube);
    else if (part.k === 'ball') add(part.c[0], part.c[1], part.c[2], part.r, part.r, part.r);
    else if (part.k === 'lathe') {
      const r = Math.max(...part.profile.map(point => point[0]));
      const zs = part.profile.map(point => point[1]);
      add(part.c[0], part.c[1], part.c[2] + (Math.min(...zs) + Math.max(...zs)) / 2, r, r, (Math.max(...zs) - Math.min(...zs)) / 2);
    } else if (part.k === 'prism') {
      const us = part.outline.map(point => point[0]);
      const vs = part.outline.map(point => point[1]);
      const [u, hu] = [(Math.min(...us) + Math.max(...us)) / 2, (Math.max(...us) - Math.min(...us)) / 2];
      const [v, hv] = [(Math.min(...vs) + Math.max(...vs)) / 2, (Math.max(...vs) - Math.min(...vs)) / 2];
      const [w, hw] = [(part.from + part.to) / 2, Math.abs(part.to - part.from) / 2];
      if (part.plane === 'xz') add(u, w, v, hu, hw, hv);
      else add(w, u, v, hw, hu, hv);
    }
  }
  return Number.isFinite(x0) ? { x0, y0, x1, y1 } : null;
}

export function navGrid(world: WalkWorld, pieces: readonly ScenePiece[], floorM: number): NavGrid {
  const points = world.rooms.filter(room => Math.abs(room.z - floorM) < 0.5).flatMap(room => room.loop);
  const x0 = Math.max(world.min.x, Math.min(...points.map(point => point.x)) - APRON_M);
  const y0 = Math.max(world.min.y, Math.min(...points.map(point => point.y)) - APRON_M);
  const x1 = Math.min(world.max.x, Math.max(...points.map(point => point.x)) + APRON_M);
  const y1 = Math.min(world.max.y, Math.max(...points.map(point => point.y)) + APRON_M);
  const cols = Math.max(1, Math.ceil((x1 - x0) / CELL_M));
  const rows = Math.max(1, Math.ceil((y1 - y0) / CELL_M));
  const cells = new Uint8Array(cols * rows);
  /** Everything within `grow` of a turned rectangle. */
  const block = (cx: number, cy: number, dx: number, dy: number, u0: number, u1: number, v0: number, v1: number, grow: number, value: 1 | 2) => {
    const corners = [[u0 - grow, v0 - grow], [u1 + grow, v0 - grow], [u1 + grow, v1 + grow], [u0 - grow, v1 + grow]].map(([u, v]) => [cx + u * dx - v * dy, cy + u * dy + v * dx]);
    const c0 = Math.max(0, Math.floor((Math.min(...corners.map(c => c[0])) - x0) / CELL_M));
    const c1 = Math.min(cols - 1, Math.ceil((Math.max(...corners.map(c => c[0])) - x0) / CELL_M));
    const r0 = Math.max(0, Math.floor((Math.min(...corners.map(c => c[1])) - y0) / CELL_M));
    const r1 = Math.min(rows - 1, Math.ceil((Math.max(...corners.map(c => c[1])) - y0) / CELL_M));
    for (let r = r0; r <= r1; r += 1) {
      for (let c = c0; c <= c1; c += 1) {
        const x = x0 + (c + 0.5) * CELL_M - cx;
        const y = y0 + (r + 0.5) * CELL_M - cy;
        const u = x * dx + y * dy;
        const v = y * dx - x * dy;
        if (u > u0 - grow && u < u1 + grow && v > v0 - grow && v < v1 + grow) cells[r * cols + c] = Math.max(cells[r * cols + c], value);
      }
    }
  };
  for (const wall of world.walls) {
    if (wall.z0 > floorM + HIGH_M || wall.z1 < floorM + LOW_M) continue;
    block(wall.ax, wall.ay, wall.dx, wall.dy, wall.u0, wall.u1, wall.v0, wall.v1, WALL_GAP_M, 2);
    block(wall.ax, wall.ay, wall.dx, wall.dy, wall.u0, wall.u1, wall.v0, wall.v1, WALL_GAP_M + 0.22, 1);
  }
  for (const piece of pieces) {
    if ((piece.category !== 'loads' && piece.category !== 'fixtures') || piece.shape !== 'model' || piece.model.key.startsWith('person|')) continue;
    const low = footprint(piece.model.parts);
    if (!low) continue;
    for (const copy of piece.copies ?? [{ at: piece.at, yaw: piece.yaw }]) {
      // On the floor, or on something that is.
      if (copy.at[2] < floorM - 0.3 || copy.at[2] > floorM + 1.2) continue;
      const dx = Math.cos(copy.yaw);
      const dy = Math.sin(copy.yaw);
      block(copy.at[0], copy.at[1], dx, dy, low.x0, low.x1, low.y0, low.y1, THING_GAP_M, 2);
      block(copy.at[0], copy.at[1], dx, dy, low.x0, low.x1, low.y0, low.y1, THING_GAP_M + 0.2, 1);
    }
  }
  return { x0, y0, cols, rows, cells };
}

const cellOf = (grid: NavGrid, x: number, y: number) => ({ c: Math.floor((x - grid.x0) / CELL_M), r: Math.floor((y - grid.y0) / CELL_M) });
const centreOf = (grid: NavGrid, index: number): Point => ({ x: grid.x0 + ((index % grid.cols) + 0.5) * CELL_M, y: grid.y0 + (Math.floor(index / grid.cols) + 0.5) * CELL_M });

/** The nearest free cell, within about a metre and a half. */
function freeNear(grid: NavGrid, x: number, y: number, accept: (point: Point) => boolean = () => true): number | null {
  const { c, r } = cellOf(grid, x, y);
  for (let ring = 0; ring < 9; ring += 1) {
    let best: number | null = null;
    let least = Infinity;
    for (let dr = -ring; dr <= ring; dr += 1) {
      for (let dc = -ring; dc <= ring; dc += 1) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring) continue;
        const cc = c + dc;
        const rr = r + dr;
        if (cc < 0 || rr < 0 || cc >= grid.cols || rr >= grid.rows) continue;
        const index = rr * grid.cols + cc;
        const far = dc * dc + dr * dr;
        if (grid.cells[index] < 2 && far < least && accept(centreOf(grid, index))) {
          best = index;
          least = far;
        }
      }
    }
    if (best !== null) return best;
  }
  return null;
}

export const isFree = (grid: NavGrid, x: number, y: number): boolean => {
  const { c, r } = cellOf(grid, x, y);
  return c >= 0 && r >= 0 && c < grid.cols && r < grid.rows && grid.cells[r * grid.cols + c] === 0;
};

const open = (grid: NavGrid, a: Point, b: Point, most: number): boolean => {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (CELL_M * 0.5));
  for (let s = 0; s <= steps; s += 1) {
    const { c, r } = cellOf(grid, a.x + ((b.x - a.x) * s) / Math.max(1, steps), a.y + ((b.y - a.y) * s) / Math.max(1, steps));
    if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows || grid.cells[r * grid.cols + c] > most) return false;
  }
  return true;
};

/** The shortest clear way, or null. Keeps off walls and furniture where there is room to. */
export function findWay(grid: NavGrid, from: Point, to: Point): Point[] | null {
  const start = freeNear(grid, from.x, from.y);
  const goal = freeNear(grid, to.x, to.y);
  if (start === null || goal === null) return null;
  const { cols, rows, cells } = grid;
  const cost = new Float32Array(cols * rows).fill(Infinity);
  const came = new Int32Array(cols * rows).fill(-1);
  const end = { c: goal % cols, r: Math.floor(goal / cols) };
  const guess = (index: number) => Math.hypot((index % cols) - end.c, Math.floor(index / cols) - end.r);
  // A binary heap of [priority, cell].
  const heap: [number, number][] = [];
  const push = (priority: number, cell: number) => {
    let i = heap.push([priority, cell]) - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heap[parent][0] <= heap[i][0]) break;
      [heap[parent], heap[i]] = [heap[i], heap[parent]];
      i = parent;
    }
  };
  const pop = (): number => {
    const top = heap[0][1];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const next = l + 1 < heap.length && heap[l + 1][0] < heap[l][0] ? l + 1 : l;
        if (next >= heap.length || heap[i][0] <= heap[next][0]) break;
        [heap[next], heap[i]] = [heap[i], heap[next]];
        i = next;
      }
    }
    return top;
  };
  cost[start] = 0;
  push(guess(start), start);
  const done = new Uint8Array(cols * rows);
  while (heap.length > 0) {
    const cell = pop();
    if (cell === goal) break;
    if (done[cell]) continue;
    done[cell] = 1;
    const c = cell % cols;
    const r = Math.floor(cell / cols);
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (!dc && !dr) continue;
        const cc = c + dc;
        const rr = r + dr;
        if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
        const next = rr * cols + cc;
        if (cells[next] === 2 || (dc && dr && (cells[r * cols + cc] === 2 || cells[rr * cols + c] === 2))) continue;
        const through = cost[cell] + Math.hypot(dc, dr) * (cells[next] === 1 ? 2.2 : 1);
        if (through >= cost[next]) continue;
        cost[next] = through;
        came[next] = cell;
        push(through + guess(next), next);
      }
    }
  }
  if (came[goal] < 0 && goal !== start) return null;
  const cellsBack: number[] = [];
  for (let cell = goal; cell >= 0; cell = came[cell]) cellsBack.push(cell);
  const raw = cellsBack.reverse().map(cell => centreOf(grid, cell));
  // Straight where the way is clear: as many steps at once as can be walked in a line.
  const way: Point[] = [raw[0]];
  let i = 0;
  while (i < raw.length - 1) {
    let j = Math.min(raw.length - 1, i + 40);
    while (j > i + 1 && !open(grid, raw[i], raw[j], raw.slice(i, j + 1).some(point => !isFree(grid, point.x, point.y)) ? 1 : 0)) j -= 1;
    way.push(raw[j]);
    i = j;
  }
  return way;
}
