import { openingCopies, openingLine, openingMid, type WallLine } from './openingWalls';
import type { Opening, Project, Room } from './types';
import { polygonArea, pointInOutline, roomLoop } from './wallDraw';

export { openingEnds } from './openingWalls';

export type DoorHinge = 'start' | 'end';
export type DoorSwingSide = 'in' | 'out';

export function doorCopies(rooms: readonly Room[], room: Room, opening: Opening): { room: Room; opening: Opening }[] {
  return opening.kind === 'door' ? openingCopies(rooms, room, opening) : [{ room, opening }];
}

export function doorHinge(opening: Opening): DoorHinge {
  return opening.hinge === 'end' ? 'end' : 'start';
}

export function doorSwingSide(opening: Opening): DoorSwingSide {
  return opening.swing === 'out' ? 'out' : 'in';
}

/** What to call the two ends of a wall on the plan. */
export function hingeEnds(wall: Pick<WallLine, 'dx' | 'dy'>): { start: string; end: string } {
  const [low, high, forward] = Math.abs(wall.dx) < Math.abs(wall.dy) ? ['Lower end', 'Upper end', wall.dy > 0] : ['Left end', 'Right end', wall.dx > 0];
  return forward ? { start: low, end: high } : { start: high, end: low };
}

/** Quarter-circle from the closed leaf to the open leaf. nx/ny is the open direction. */
export function doorArc(wall: Pick<WallLine, 'dx' | 'dy' | 'ox' | 'oy'>, hinge: DoorHinge, side: DoorSwingSide): { nx: number; ny: number; from: number; to: number } {
  const nx = side === 'out' ? wall.ox : -wall.ox;
  const ny = side === 'out' ? wall.oy : -wall.oy;
  const closedX = hinge === 'end' ? -wall.dx : wall.dx;
  const closedY = hinge === 'end' ? -wall.dy : wall.dy;
  const from = Math.atan2(closedY, closedX);
  let delta = Math.atan2(ny, nx) - from;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta <= -Math.PI) delta += Math.PI * 2;
  return { nx, ny, from, to: from + delta };
}

function roomBeyond(rooms: readonly Room[], room: Room, opening: Opening): Room | null {
  const mid = openingMid(room, opening);
  const wall = openingLine(room, opening);
  const x = mid.x + wall.ox * 0.2;
  const y = mid.y + wall.oy * 0.2;
  const hits = rooms.filter(other => other.id !== room.id && pointInOutline(roomLoop(other), x, y));
  hits.sort((a, b) => polygonArea(roomLoop(a)) - polygonArea(roomLoop(b)));
  return hits[0] ?? null;
}

export function doorDirection(rooms: readonly Room[], room: Room, opening: Opening): {
  into: string;
  hinge: DoorHinge;
  wall: WallLine;
  choices: { id: string; label: string }[];
} {
  const drawn = doorCopies(rooms, room, opening)[0];
  const far = roomBeyond(rooms, drawn.room, drawn.opening);
  const into = doorSwingSide(drawn.opening) === 'in' ? drawn.room.id : far ? far.id : 'outside';
  const choices = [
    { id: drawn.room.id, label: drawn.room.name },
    far && far.id !== drawn.room.id ? { id: far.id, label: far.name } : { id: 'outside', label: 'Outside' },
  ];
  return { into, hinge: doorHinge(drawn.opening), wall: openingLine(drawn.room, drawn.opening), choices };
}

/** `hinge` is an end of the wall `doorDirection` gives; a copy on a wall drawn the other way keeps the same post. */
export function setDoorDirection(project: Project, roomId: string, openingId: string, next: { into: string; hinge: DoorHinge }): Project {
  const room = project.rooms.find(item => item.id === roomId);
  const opening = room?.openings.find(item => item.id === openingId);
  if (!room || !opening || opening.kind !== 'door') return project;
  const copies = doorCopies(project.rooms, room, opening);
  const first = openingLine(copies[0].room, copies[0].opening);
  const other: DoorHinge = next.hinge === 'start' ? 'end' : 'start';
  const changes = new Map(
    copies.map(copy => {
      const wall = openingLine(copy.room, copy.opening);
      const same = wall.dx * first.dx + wall.dy * first.dy >= 0;
      return [`${copy.room.id}:${copy.opening.id}`, { swing: next.into === copy.room.id ? ('in' as const) : ('out' as const), hinge: same ? next.hinge : other }];
    }),
  );
  return {
    ...project,
    rooms: project.rooms.map(item => ({
      ...item,
      openings: item.openings.map(candidate => {
        const change = changes.get(`${item.id}:${candidate.id}`);
        return change ? { ...candidate, ...change } : candidate;
      }),
    })),
  };
}
