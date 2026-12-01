import { getProduct } from './catalog';
import type { Opening, Project, Room, Selection } from './types';
import { anchorWall, offsetOnWall, openingLine, openingWall, uniqueOpenings, wallLineOf, wallsOf, type WallLine } from './openingWalls';
import { isCookingUse } from './spaceUses';
import { outlinesOverlap, roomLoop } from './wallDraw';
import { WALL_FACE_IDS, interfaceTargets, wallNameInText, type InterfaceTarget } from './walls';

export interface PlanningIssue {
  id: string;
  message: string;
  selection: Selection;
  /** Missing: planning. */
  severity?: 'warning';
}

const TOUCH_M = 0.08;

function footprintsOverlap(a: Room, b: Room): boolean {
  const x = Math.min(a.xM + a.lengthM, b.xM + b.lengthM) - Math.max(a.xM, b.xM);
  const y = Math.min(a.yM + a.widthM, b.yM + b.widthM) - Math.max(a.yM, b.yM);
  const z = Math.min(a.zM + a.heightM, b.zM + b.heightM) - Math.max(a.zM, b.zM);
  return x > TOUCH_M && y > TOUCH_M && z > TOUCH_M;
}

function hasStack(constructionId: string | null | undefined, layers: { materialId: string }[] | undefined): boolean {
  return Boolean(constructionId) || Boolean(layers && layers.length > 0);
}

function covers(targets: readonly InterfaceTarget[], roomId: string, anchor: string): boolean {
  return targets.some(target => target.sides.some(side => side.roomId === roomId && side.anchor === anchor));
}

interface Place {
  room: Room;
  opening: Opening;
  line: WallLine;
}

const meetsHeight = (a: Room, b: Room) => Math.min(a.zM + a.heightM, b.zM + b.heightM) - Math.max(a.zM, b.zM) > TOUCH_M;

function samePlace(one: Place, two: Place): boolean {
  const z = (place: Place) => [place.room.zM + place.opening.sillM, place.room.zM + place.opening.sillM + place.opening.heightM];
  const [low1, high1] = z(one);
  const [low2, high2] = z(two);
  if (Math.min(high1, high2) - Math.max(low1, low2) <= TOUCH_M) return false;
  const a = one.line;
  const b = two.line;
  if (Math.abs(a.dx * b.dy - a.dy * b.dx) > 0.02 || Math.abs((b.x0 - a.x0) * -a.dy + (b.y0 - a.y0) * a.dx) > TOUCH_M) return false;
  const along = (line: WallLine, at: number) => (line.x0 + line.dx * at - a.x0) * a.dx + (line.y0 + line.dy * at - a.y0) * a.dy;
  const span = ({ line, opening }: Place) => [along(line, opening.offsetM), along(line, opening.offsetM + opening.widthM)].sort((p, q) => p - q);
  const [s1, e1] = span(one);
  const [s2, e2] = span(two);
  return Math.min(e1, e2) - Math.max(s1, s2) > 0.05;
}

/** Plain-language planning checks. These are not a code review and they do not size equipment. */
export function planningIssues(project: Project): PlanningIssue[] {
  const issues: PlanningIssue[] = [];
  const rooms = project.rooms;
  for (let i = 0; i < rooms.length; i += 1) {
    for (let j = i + 1; j < rooms.length; j += 1) {
      const shaped = (rooms[i].outline?.length ?? 0) >= 3 || (rooms[j].outline?.length ?? 0) >= 3;
      const z = Math.min(rooms[i].zM + rooms[i].heightM, rooms[j].zM + rooms[j].heightM) - Math.max(rooms[i].zM, rooms[j].zM);
      if (shaped ? z <= TOUCH_M || !outlinesOverlap(roomLoop(rooms[i]), roomLoop(rooms[j])) : !footprintsOverlap(rooms[i], rooms[j])) continue;
      issues.push({
        id: `overlap-${rooms[i].id}-${rooms[j].id}`,
        severity: 'warning',
        message: `${rooms[i].name} overlaps ${rooms[j].name}.`,
        selection: { kind: 'room', id: rooms[i].id },
      });
    }
  }
  const targets = interfaceTargets(rooms);
  const ways = uniqueOpenings(rooms).map(({ room, opening }): Place => ({ room, opening, line: openingLine(room, opening) }));
  for (const [index, one] of ways.entries())
    for (const two of ways.slice(index + 1)) {
      if (!samePlace(one, two)) continue;
      issues.push({
        id: `twice-${one.opening.id}-${two.opening.id}`,
        severity: 'warning',
        message: `${one.opening.kind === two.opening.kind ? `Two ${one.opening.kind}s` : `A ${one.opening.kind} and a ${two.opening.kind}`} are in one place on the ${wallNameInText(one.room, openingWall(one.opening), rooms, project.northDeg)} of ${one.room.name}.`,
        selection: { kind: 'opening', roomId: two.room.id, id: two.opening.id },
      });
    }
  const named = new Map<string, Room[]>();
  for (const room of rooms) {
    const key = room.name.trim().toLowerCase();
    if (key) named.set(key, [...(named.get(key) ?? []), room]);
  }
  for (const same of named.values())
    if (same.length > 1)
      issues.push({
        id: `name-${same[0].id}`,
        message: `${same.length} spaces are called ${same[0].name}. Give each its own name.`,
        selection: { kind: 'room', id: same[1].id },
      });
  for (const room of rooms) {
    // A door placed before this space was drawn beside it is kept by the other side only.
    const access = ways.some(way => way.opening.kind !== 'window' && (way.room.id === room.id || (meetsHeight(way.room, room) && wallsOf(room).some(wall => {
      const line = wallLineOf(room, wall);
      return line != null && offsetOnWall(way.line, way.opening.offsetM, way.opening.widthM, line) != null;
    }))));
    if (!access) {
      issues.push({
        id: `access-${room.id}`,
        message: `${room.name} has no door or passage.`,
        selection: { kind: 'room', id: room.id },
      });
    }
    if (isCookingUse(room.use)) {
      const hood = project.equipment.some(item => item.roomId === room.id && getProduct(item.catalogId)?.category === 'kitchen-hood');
      if (!hood) {
        issues.push({
          id: `hood-${room.id}`,
          message: `${room.name} has no hood.`,
          selection: { kind: 'room', id: room.id },
        });
      }
    }
    for (const target of targets) {
      const host = target.sides[0];
      if (!host || host.roomId !== room.id) continue;
      const assignment = project.interfaceWalls?.[target.key];
      if (hasStack(assignment?.constructionId, assignment?.layers)) continue;
      const other = target.sides[1]?.name;
      const wall = anchorWall(host.anchor);
      const where = wall ? wallNameInText(room, wall, rooms, project.northDeg) : 'wall';
      issues.push({
        id: `iface-${target.key}`,
        message: other ? `The wall between ${host.name} and ${other} has no construction.` : `${host.name} ${where} has no construction.`,
        selection: { kind: 'interface', key: target.key },
      });
    }
    if (room.outline && room.outline.length >= 3) {
      room.outline.forEach((_, index) => {
        if (covers(targets, room.id, `e:${index}`)) return;
        const assignment = room.edgeWalls?.[index];
        if (!hasStack(assignment?.constructionId, assignment?.layers)) {
          issues.push({
            id: `wall-${room.id}-e${index}`,
            message: `${room.name} ${wallNameInText(room, { edge: index }, rooms, project.northDeg)} has no construction.`,
            selection: { kind: 'surface', roomId: room.id, face: 'walls', edge: index },
          });
        }
      });
    } else {
      for (const face of WALL_FACE_IDS) {
        if (covers(targets, room.id, `f:${face}`)) continue;
        const assignment = room.surfaces.walls[face];
        if (!hasStack(assignment.constructionId, assignment.layers)) {
          issues.push({
            id: `wall-${room.id}-${face}`,
            message: `${room.name} ${wallNameInText(room, { face }, rooms, project.northDeg)} has no construction.`,
            selection: { kind: 'surface', roomId: room.id, face: 'walls', wallFace: face },
          });
        }
      }
    }
    for (const opening of room.openings) {
      // A plain opening is a hole: it has nothing to be built of.
      if (opening.kind !== 'opening' && !hasStack(opening.constructionId, opening.layers)) {
        issues.push({
          id: `opening-stack-${opening.id}`,
          message: `${room.name} ${opening.kind} on the ${wallNameInText(room, openingWall(opening), rooms, project.northDeg)} has no construction.`,
          selection: { kind: 'opening', roomId: room.id, id: opening.id },
        });
      }
      const span = openingLine(room, opening).length;
      if (opening.offsetM < -TOUCH_M || opening.offsetM + opening.widthM > span + TOUCH_M) {
        const side = wallNameInText(room, openingWall(opening), rooms, project.northDeg);
        issues.push({
          id: `past-${opening.id}`,
          severity: 'warning',
          message: `${room.name} ${opening.kind} extends past the ${side}.`,
          selection: { kind: 'opening', roomId: room.id, id: opening.id },
        });
      }
    }
  }
  return issues;
}
