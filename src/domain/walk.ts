/**
 * Walking through the building in 3D: what stops you (walls; doors and doorways let you through), the floor you stand
 * on, and where a walk starts. Furniture, people and equipment do not stop you, so nobody gets stuck in a tight
 * kitchen. Only a way of looking: nothing here changes the project.
 */
import { FLOOR_TOP_M, walkWalls, type WalkWall } from './buildingScene';
import { equipmentSizeM, getProduct } from './catalog';
import { isPassable } from './loadCatalog';
import { loadPlanSize } from './loads';
import { outdoorCorners } from './outdoor';
import { outdoorWalls } from './outdoorScene';
import type { ScenePiece } from './scene3d';
import type { Project, Room, Selection } from './types';
import { outlineCentroid, pointInOutline, polygonArea, roomLoop } from './wallDraw';

/** Where someone stands: plan position and floor level. */
export interface Walker {
  x: number;
  y: number;
  z: number;
}

/** A standing place and the way it faces (radians, 0 is +x, counter-clockwise). */
export interface WalkStart extends Walker {
  yaw: number;
}

interface WalkRoom {
  id: string;
  loop: { x: number; y: number }[];
  z: number;
}

export interface WalkWorld {
  walls: WalkWall[];
  rooms: WalkRoom[];
  min: { x: number; y: number };
  max: { x: number; y: number };
}

export const EYE_M = 1.6;
export { FLOOR_TOP_M };
const BODY_M = 0.2;
/** A wall counts when it stands between knee and eye height of the walker. */
const KNEE_M = 0.3;
const STEP_UP_M = 0.5;
const SUBSTEP_M = 0.05;
/** How far past the building someone can walk. */
const OUTSIDE_M = 15;
/** And past the edge of the site's ground areas. */
const SITE_EDGE_M = 5;

const usable = (room: Room) => room.heightM > 0 && ((room.outline?.length ?? 0) >= 3 || (room.lengthM > 0 && room.widthM > 0));

export function walkWorld(project: Project): WalkWorld {
  const rooms = project.rooms.filter(usable).map(room => ({ id: room.id, loop: roomLoop(room), z: room.zM }));
  const points = rooms.flatMap(room => room.loop);
  // The site's ground is there to walk on too.
  const site = (project.outdoor ?? []).filter(item => item.heightM <= 0.2).flatMap(outdoorCorners);
  const limit = (axis: 'x' | 'y', of: (...list: number[]) => number, way: 1 | -1) =>
    of(of(...points.map(point => point[axis]), 0) + way * OUTSIDE_M, ...site.map(point => point[axis] + way * SITE_EDGE_M));
  return {
    walls: [...walkWalls(project), ...outdoorWalls(project)],
    rooms,
    min: { x: limit('x', Math.min, -1), y: limit('y', Math.min, -1) },
    max: { x: limit('x', Math.max, 1), y: limit('y', Math.max, 1) },
  };
}

/** The room someone at this point stands in: of those stacked here, the nearest in level. */
export function roomAt(world: WalkWorld, x: number, y: number, z: number): WalkRoom | null {
  return world.rooms
    .filter(room => pointInOutline(room.loop, x, y))
    .reduce<WalkRoom | null>((best, room) => (best && Math.abs(best.z - z) <= Math.abs(room.z - z) ? best : room), null);
}

const wallsAt = (world: WalkWorld, z: number) => world.walls.filter(wall => wall.z0 < z + EYE_M && wall.z1 > z + KNEE_M);

/** From a wall's nearest point to a point, and whether the point is inside it. */
function offWall(wall: WalkWall, x: number, y: number): { x: number; y: number; distance: number } {
  const u = (x - wall.ax) * wall.dx + (y - wall.ay) * wall.dy;
  const v = (x - wall.ax) * -wall.dy + (y - wall.ay) * wall.dx;
  const du = u - Math.min(wall.u1, Math.max(wall.u0, u));
  const dv = v - Math.min(wall.v1, Math.max(wall.v0, v));
  return { x: du * wall.dx - dv * wall.dy, y: du * wall.dy + dv * wall.dx, distance: Math.hypot(du, dv) };
}

/** One short step, pushed back out of any wall it brushes, which is what makes it slide along. Null: no way there. */
function step(world: WalkWorld, walls: readonly WalkWall[], from: Walker, dx: number, dy: number): Walker | null {
  let x = Math.min(world.max.x, Math.max(world.min.x, from.x + dx));
  let y = Math.min(world.max.y, Math.max(world.min.y, from.y + dy));
  for (let pass = 0; pass < 4; pass += 1) {
    let touched = false;
    for (const wall of walls) {
      const off = offWall(wall, x, y);
      if (off.distance >= BODY_M - 1e-6) continue;
      // Inside the wall: only a start in the wrong place gets there. Leave it to the caller.
      if (off.distance < 1e-6) return null;
      const push = (BODY_M - off.distance) / off.distance;
      x += off.x * push;
      y += off.y * push;
      touched = true;
    }
    if (!touched) break;
    if (pass === 3 && walls.some(wall => offWall(wall, x, y).distance < BODY_M - 0.01)) return null;
  }
  const z = roomAt(world, x, y, from.z)?.z ?? 0;
  return Math.abs(z - from.z) <= STEP_UP_M ? { x, y, z } : null;
}

/** Walks by a distance, sliding along walls and stopping at drops. */
export function walkBy(world: WalkWorld, from: Walker, dx: number, dy: number): Walker {
  const count = Math.max(1, Math.ceil(Math.hypot(dx, dy) / SUBSTEP_M));
  let at = from;
  for (let index = 0; index < count; index += 1) {
    const walls = wallsAt(world, at.z);
    const next = step(world, walls, at, dx / count, dy / count) ?? step(world, walls, at, dx / count, 0) ?? step(world, walls, at, 0, dy / count);
    if (!next) break;
    at = next;
  }
  return at;
}

/** How far it is to the first wall in a direction. */
function reach(walls: readonly WalkWall[], x: number, y: number, yaw: number, most: number): number {
  const dx = Math.cos(yaw);
  const dy = Math.sin(yaw);
  let best = most;
  for (const wall of walls) {
    const ou = (x - wall.ax) * wall.dx + (y - wall.ay) * wall.dy;
    const ov = (x - wall.ax) * -wall.dy + (y - wall.ay) * wall.dx;
    const du = dx * wall.dx + dy * wall.dy;
    const dv = dx * -wall.dy + dy * wall.dx;
    let near = 0;
    let far = best;
    for (const [o, d, low, high] of [[ou, du, wall.u0, wall.u1], [ov, dv, wall.v0, wall.v1]]) {
      if (Math.abs(d) < 1e-9) {
        if (o < low || o > high) near = Infinity;
        continue;
      }
      const a = (low - o) / d;
      const b = (high - o) / d;
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
    }
    if (near <= far) best = Math.min(best, near);
  }
  return best;
}

/** The room a selection is in, if any. */
export function selectionRoomId(project: Project, selection: Selection): string | null {
  if (selection.kind === 'room') return selection.id;
  if (selection.kind === 'surface' || selection.kind === 'opening') return selection.roomId;
  if (selection.kind === 'load') return project.loads?.find(item => item.id === selection.id)?.roomId ?? null;
  if (selection.kind === 'equipment') return project.equipment.find(item => item.id === selection.id)?.roomId ?? null;
  return null;
}

/** Where people come in, then the largest space people use. */
function firstRoom(project: Project): Room | undefined {
  const rooms = project.rooms.filter(usable);
  const ground = rooms.filter(room => room.zM < STEP_UP_M);
  const pool = ground.length > 0 ? ground : rooms;
  const named = (pattern: RegExp) => pool.find(room => pattern.test(`${room.use} ${room.name}`));
  return named(/lobby|reception|waiting|entry|entrance/i) ?? named(/vestibule/i) ?? [...pool].sort((a, b) => polygonArea(roomLoop(b)) - polygonArea(roomLoop(a)))[0];
}

/** Where a walk starts: clear of walls and furniture, standing back from the middle of the room and facing it. */
export function walkStart(project: Project, world: WalkWorld, roomId: string | null, pieces: readonly ScenePiece[] = []): WalkStart | null {
  const room = project.rooms.find(item => item.id === roomId && usable(item)) ?? firstRoom(project);
  if (!room) return null;
  const loop = roomLoop(room);
  const centre = outlineCentroid(loop);
  const z = room.zM;
  const walls = wallsAt(world, z);
  const things = [
    // Doors stand ajar: not behind one.
    ...pieces.flatMap(piece => (piece.shape === 'model' && piece.category === 'openings' && Math.abs(piece.at[2] - z) < KNEE_M ? [{ x: piece.at[0], y: piece.at[1], r: 1 }] : [])),
    // People, chairs and desks, where they are drawn.
    ...pieces.flatMap(piece =>
      piece.shape === 'model' && piece.category === 'loads' ? (piece.copies ?? []).filter(copy => copy.at[2] > z - 0.1 && copy.at[2] < z + 1).map(copy => ({ x: copy.at[0], y: copy.at[1], r: 0.5 })) : [],
    ),
    ...(project.loads ?? []).filter(item => !isPassable(item.loadId)).map(item => {
      const size = loadPlanSize(item);
      return { x: item.xM, y: item.yM, r: size ? Math.hypot(size.lengthM, size.widthM) / 2 : 0.5 };
    }),
    ...project.equipment
      .filter(item => item.roomId === room.id && item.zM < z + EYE_M)
      .map(item => {
        const product = getProduct(item.catalogId);
        const size = product ? equipmentSizeM(product) : null;
        return { x: item.xM, y: item.yM, r: size ? Math.hypot(size.lengthM, size.widthM) / 2 : 0.5 };
      }),
  ];
  const xs = loop.map(point => point.x);
  const ys = loop.map(point => point.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const width = Math.max(...xs) - x0;
  const depth = Math.max(...ys) - y0;
  const pitch = Math.max(0.25, Math.sqrt((width * depth) / 1200));
  let best: (WalkStart & { score: number }) | null = null;
  for (let x = x0 + pitch / 2; x < x0 + width; x += pitch) {
    for (let y = y0 + pitch / 2; y < y0 + depth; y += pitch) {
      if (!pointInOutline(loop, x, y)) continue;
      const wallGap = Math.min(...walls.map(wall => offWall(wall, x, y).distance), 2);
      if (wallGap < BODY_M) continue;
      const gap = Math.min(wallGap, ...things.map(thing => Math.hypot(thing.x - x, thing.y - y) - thing.r));
      const away = Math.hypot(centre.x - x, centre.y - y);
      let yaw = Math.atan2(centre.y - y, centre.x - x);
      // Too near the middle, or the middle is round a corner (an L-shaped room): face the longest view instead.
      const seen = away > 0.8 && pointInOutline(loop, centre.x, centre.y) && reach(walls, x, y, yaw, away) >= away - 0.01;
      if (!seen) {
        const turns = Array.from({ length: 16 }, (_, index) => (index * Math.PI) / 8);
        yaw = turns.reduce((far, turn) => (reach(walls, x, y, turn, 30) > reach(walls, x, y, far, 30) + 0.05 ? turn : far), yaw);
      }
      const score = Math.min(gap, 0.7) * 8 + Math.min(away, 6) * 0.5 - (seen ? 0 : 0.5);
      if (!best || score > best.score) best = { x, y, z, yaw, score };
    }
  }
  return best ? { x: best.x, y: best.y, z: best.z, yaw: best.yaw } : null;
}
