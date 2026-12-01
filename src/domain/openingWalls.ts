/**
 * The wall a door or window sits on, whichever way its room was made: a face of a box room, or an edge of a drawn one.
 * Everything that needs an opening's place (plan, 3D, loads, walking, checks) asks here.
 */
import type { Opening, Room, Selection, WallFace } from './types';
import type { WallRef } from './walls';

type Placed = Pick<Opening, 'face' | 'edge' | 'offsetM' | 'widthM'>;

/** A wall as a line. Offsets are measured from x0, y0. `ox`, `oy` points out of the room. */
export interface WallLine {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  length: number;
  dx: number;
  dy: number;
  ox: number;
  oy: number;
}

const FACES: readonly WallFace[] = ['px', 'nx', 'py', 'ny'];

export function isDrawn(room: Pick<Room, 'outline'>): boolean {
  return (room.outline?.length ?? 0) >= 3;
}

/** Every wall of a room, in plan order. */
export function wallsOf(room: Pick<Room, 'outline'>): WallRef[] {
  return isDrawn(room) ? room.outline!.map((_, edge) => ({ edge })) : FACES.map(face => ({ face }));
}

export function sameWall(a: WallRef, b: WallRef): boolean {
  return 'edge' in a ? 'edge' in b && a.edge === b.edge : 'face' in b && a.face === b.face;
}

/** "f:px" for a face of a box room, "e:3" for an edge of a drawn one. */
export function wallAnchor(wall: WallRef): string {
  return 'edge' in wall ? `e:${wall.edge}` : `f:${wall.face}`;
}

/** The wall an anchor names. */
export function anchorWall(anchor: string): WallRef | null {
  const rest = anchor.slice(2);
  if (anchor.startsWith('f:')) return FACES.includes(rest as WallFace) ? { face: rest as WallFace } : null;
  const edge = Number(rest);
  return anchor.startsWith('e:') && rest !== '' && Number.isInteger(edge) && edge >= 0 ? { edge } : null;
}

export function wallSelection(roomId: string, wall: WallRef): Selection {
  return 'edge' in wall ? { kind: 'surface', roomId, face: 'walls', edge: wall.edge } : { kind: 'surface', roomId, face: 'walls', wallFace: wall.face };
}

function line(x0: number, y0: number, x1: number, y1: number, ox: number, oy: number): WallLine {
  const length = Math.hypot(x1 - x0, y1 - y0);
  return { x0, y0, x1, y1, length, dx: length > 1e-9 ? (x1 - x0) / length : 1, dy: length > 1e-9 ? (y1 - y0) / length : 0, ox, oy };
}

export function wallLineOf(room: Room, wall: WallRef): WallLine | null {
  if ('face' in wall) {
    const { xM: x, yM: y, lengthM: l, widthM: w } = room;
    if (wall.face === 'px') return line(x + l, y, x + l, y + w, 1, 0);
    if (wall.face === 'nx') return line(x, y, x, y + w, -1, 0);
    if (wall.face === 'py') return line(x, y + w, x + l, y + w, 0, 1);
    return line(x, y, x + l, y, 0, -1);
  }
  const loop = room.outline ?? [];
  const a = loop[wall.edge];
  const b = loop[(wall.edge + 1) % loop.length];
  if (!a || !b) return null;
  let twice = 0;
  loop.forEach((point, index) => {
    const next = loop[(index + 1) % loop.length];
    twice += point.x * next.y - next.x * point.y;
  });
  const made = line(a.x, a.y, b.x, b.y, 0, 0);
  // Counter-clockwise corners have the outside on the right of each edge.
  return twice >= 0 ? { ...made, ox: made.dy, oy: -made.dx } : { ...made, ox: -made.dy, oy: made.dx };
}

/** The face an outward direction is nearest to. */
export function faceToward(ox: number, oy: number): WallFace {
  if (Math.abs(ox) >= Math.abs(oy)) return ox >= 0 ? 'px' : 'nx';
  return oy >= 0 ? 'py' : 'ny';
}

export function openingWall(opening: Pick<Opening, 'face' | 'edge'>): WallRef {
  return opening.edge != null ? { edge: opening.edge } : { face: opening.face };
}

export function isOnWall(opening: Pick<Opening, 'face' | 'edge'>, wall: WallRef): boolean {
  return sameWall(openingWall(opening), wall);
}

export function openingsOn(room: Pick<Room, 'openings'>, wall: WallRef): Opening[] {
  return room.openings.filter(opening => isOnWall(opening, wall));
}

export function openingLine(room: Room, opening: Pick<Opening, 'face' | 'edge'>): WallLine {
  return wallLineOf(room, openingWall(opening)) ?? wallLineOf(room, { face: opening.face })!;
}

/** What stores an opening on this wall: its edge, when the room is drawn, and the face it is nearest to. */
export function wallFields(room: Room, wall: WallRef): Pick<Opening, 'face' | 'edge'> {
  if ('face' in wall) return { face: wall.face, edge: undefined };
  const at = wallLineOf(room, wall);
  return { edge: wall.edge, face: at ? faceToward(at.ox, at.oy) : 'px' };
}

/** Plan points where an opening starts and ends. */
export function openingEnds(room: Room, opening: Placed): { x0: number; y0: number; x1: number; y1: number } {
  const wall = openingLine(room, opening);
  const at = (along: number) => ({ x: wall.x0 + wall.dx * along, y: wall.y0 + wall.dy * along });
  const from = at(opening.offsetM);
  const to = at(opening.offsetM + opening.widthM);
  return { x0: from.x, y0: from.y, x1: to.x, y1: to.y };
}

export function openingMid(room: Room, opening: Placed): { x: number; y: number } {
  const ends = openingEnds(room, opening);
  return { x: (ends.x0 + ends.x1) / 2, y: (ends.y0 + ends.y1) / 2 };
}

const TOUCH_M = 0.08;

/** Where a stretch of one wall falls on another that lies on it: its offset there. Null when it does not. */
export function offsetOnWall(from: WallLine, offsetM: number, widthM: number, to: WallLine): number | null {
  if (Math.abs(from.dx * to.dy - from.dy * to.dx) > 0.02) return null;
  const ends = [offsetM, offsetM + widthM].map(along => ({ x: from.x0 + from.dx * along, y: from.y0 + from.dy * along }));
  const alongs = ends.map(point => (point.x - to.x0) * to.dx + (point.y - to.y0) * to.dy);
  if (ends.some(point => Math.abs((point.x - to.x0) * -to.dy + (point.y - to.y0) * to.dx) > TOUCH_M)) return null;
  const start = Math.min(...alongs);
  if (start < -0.05 || start + widthM > to.length + 0.05) return null;
  return Number(Math.min(Math.max(0, to.length - widthM), Math.max(0, start)).toFixed(4));
}

/** The walls of other rooms behind a stretch of a wall, with where it falls on each. */
export function wallsBehind(rooms: readonly Room[], room: Room, wall: WallRef, offsetM: number, widthM: number): { room: Room; wall: WallRef; offsetM: number }[] {
  const own = wallLineOf(room, wall);
  if (!own) return [];
  return rooms.flatMap(other => {
    if (other.id === room.id) return [];
    if (Math.min(room.zM + room.heightM, other.zM + other.heightM) - Math.max(room.zM, other.zM) <= TOUCH_M) return [];
    for (const behind of wallsOf(other)) {
      const at = wallLineOf(other, behind);
      // Back to back: what is out of one room is into the other.
      if (!at || own.ox * at.ox + own.oy * at.oy > -0.9) continue;
      const there = offsetOnWall(own, offsetM, widthM, at);
      if (there != null) return [{ room: other, wall: behind, offsetM: there }];
    }
    return [];
  });
}

export interface PlacedOpening {
  room: Room;
  opening: Opening;
}

/** Same stretch of the plan, whichever room it is measured from: rounding differs between the two. */
function sameStretch(a: PlacedOpening, b: PlacedOpening): boolean {
  const p = openingEnds(a.room, a.opening);
  const q = openingEnds(b.room, b.opening);
  const near = (x0: number, y0: number, x1: number, y1: number) => Math.abs(x0 - x1) < 0.03 && Math.abs(y0 - y1) < 0.03;
  return (near(p.x0, p.y0, q.x0, q.y0) && near(p.x1, p.y1, q.x1, q.y1)) || (near(p.x0, p.y0, q.x1, q.y1) && near(p.x1, p.y1, q.x0, q.y0));
}

function twoSides(a: PlacedOpening, b: PlacedOpening): boolean {
  return (
    a.room.id !== b.room.id &&
    a.opening.kind === b.opening.kind &&
    a.room.zM < b.room.zM + b.room.heightM &&
    b.room.zM < a.room.zM + a.room.heightM &&
    Math.abs(a.room.zM + a.opening.sillM - b.room.zM - b.opening.sillM) < 0.1 &&
    sameStretch(a, b)
  );
}

/** This opening and its other side, in the order of the rooms: a door in a wall two rooms share is kept by both. */
export function openingCopies(rooms: readonly Room[], room: Room, opening: Opening): PlacedOpening[] {
  const own = { room, opening };
  const copies = rooms.flatMap((other): PlacedOpening[] => {
    if (other.id === room.id) return [own];
    return other.openings.map(item => ({ room: other, opening: item })).filter(item => twoSides(own, item));
  });
  return copies.length > 0 ? copies : [own];
}

/** Each door, window and opening once, with its sides. */
export function uniqueOpenings(rooms: readonly Room[]): (PlacedOpening & { copies: PlacedOpening[] })[] {
  const found: (PlacedOpening & { copies: PlacedOpening[] })[] = [];
  for (const room of rooms)
    for (const opening of room.openings) {
      const own = { room, opening };
      const known = found.find(entry => entry.copies.length === 1 && twoSides(entry, own));
      if (known) known.copies.push(own);
      else found.push({ ...own, copies: [own] });
    }
  return found;
}

/**
 * Openings of a room whose walls changed under them, or that were kept without an edge: each goes on the wall of the
 * room nearest to where it was. Null when the room has no wall long enough.
 */
export function rehomed(room: Room, opening: Opening): Opening | null {
  const drawn = isDrawn(room);
  if (drawn && opening.edge != null && opening.edge < room.outline!.length) return opening;
  if (!drawn && opening.edge == null) return opening;
  if (!drawn) return { ...opening, edge: undefined };
  const box = wallLineOf(room, { face: opening.face })!;
  const along = opening.offsetM + opening.widthM / 2;
  const at = { x: box.x0 + box.dx * along, y: box.y0 + box.dy * along };
  let best: { opening: Opening; score: number } | null = null;
  for (const wall of wallsOf(room)) {
    const here = wallLineOf(room, wall);
    if (!here || here.length < opening.widthM) continue;
    const start = Math.min(here.length - opening.widthM, Math.max(0, (at.x - here.x0) * here.dx + (at.y - here.y0) * here.dy - opening.widthM / 2));
    const mid = start + opening.widthM / 2;
    const away = Math.hypot(here.x0 + here.dx * mid - at.x, here.y0 + here.dy * mid - at.y);
    const score = away + (1 - (here.ox * box.ox + here.oy * box.oy)) * 2;
    if (!best || score < best.score) best = { opening: { ...opening, ...wallFields(room, wall), offsetM: Number(start.toFixed(4)) }, score };
  }
  return best?.opening ?? null;
}
