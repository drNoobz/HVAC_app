/**
 * Simulation mode in 3D: what moves, and along which lines. Air follows the planned airflows and duct directions
 * (`ductFlows`), from outside through the ducts and the rooms and out again. It is a picture of the plan, not a
 * calculation: there is no CFD, and nothing here is read by a load, a check or a clash.
 */
import { designFlow } from './airUnits';
import { outdoorOpening, OUTSIDE_IN_COLOR } from './airColors';
import { equipmentSizeM, getProduct } from './catalog';
import { openingEnds } from './doorSwing';
import { SERVICE_COLOR } from './ductCatalog';
import { ductAreaM2, ductFlows, ductViewOf } from './ducts';
import { walkWalls, type WalkWall } from './buildingScene';
import type { Scene3D, ScenePiece, Vec3 } from './scene3d';
import { terminalService } from './tags';
import type { Project, Room } from './types';
import { pointInOutline, roomLoop } from './wallDraw';

export interface SimulationSettings {
  air: boolean;
  people: boolean;
  vehicles: boolean;
  /** Roofs and ceilings nearly clear while looking from outside. */
  seeInside: boolean;
  speed: number;
}

export const SIMULATION_SPEEDS = [0.5, 1, 2] as const;
const STORAGE_KEY = 'hvac-simulation';

export const defaultSimulation = (): SimulationSettings => ({ air: true, people: true, vehicles: true, seeInside: true, speed: 1 });

export function loadSimulation(): SimulationSettings {
  const base = defaultSimulation();
  if (typeof window === 'undefined') return base;
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<SimulationSettings> | null;
    if (!raw || typeof raw !== 'object') return base;
    return {
      air: raw.air !== false,
      people: raw.people !== false,
      vehicles: raw.vehicles !== false,
      seeInside: raw.seeInside !== false,
      speed: (SIMULATION_SPEEDS as readonly number[]).includes(Number(raw.speed)) ? Number(raw.speed) : 1,
    };
  } catch {
    return base;
  }
}

export function saveSimulation(settings: SimulationSettings): void {
  if (typeof window !== 'undefined') window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

/** A line that air moves along, evenly filled with marks. */
export interface AirStream {
  points: Vec3[];
  /** Metres from the start to each point. */
  at: number[];
  /** Drawn speed. In a duct it goes up with the air's own speed. */
  speed: number;
  count: number;
  /** Colour at the start and the end (hex). */
  from: string;
  to: string;
  /** Length of a mark. */
  size: number;
  /** In a duct: its marks keep this far to one side of the middle. */
  side: number;
  /** Marks grow in at the start and shrink away at the end. */
  fade: boolean;
  /** 0 to 1: where the first mark starts. */
  phase: number;
}

/** Steady numbers from 0 to 1. */
export function dice(seed: number): () => number {
  let state = (seed * 2654435761) | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const gap = (a: Vec3, b: Vec3) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

function measured(points: Vec3[]): number[] {
  const at = [0];
  for (let i = 1; i < points.length; i += 1) at.push(at[i - 1] + gap(points[i - 1], points[i]));
  return at;
}

/** The same line with its corners cut off, again and again. It never strays outside its points, as a curve through them would. */
function smooth(points: Vec3[], rounds = 3): Vec3[] {
  let line = points;
  for (let round = 0; round < rounds; round += 1) {
    const next: Vec3[] = [line[0]];
    for (let i = 0; i < line.length - 1; i += 1) {
      const a = line[i];
      const b = line[i + 1];
      const mix = (t: number) => [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * t) as Vec3;
      if (i > 0) next.push(mix(0.25));
      if (i < line.length - 2) next.push(mix(0.75));
    }
    next.push(line[line.length - 1]);
    line = next;
  }
  return line;
}

/** Does a line run through a wall? */
function throughWall(points: readonly Vec3[], walls: readonly WalkWall[]): boolean {
  for (let i = 1; i < points.length; i += 1) {
    const steps = Math.max(1, Math.ceil(gap(points[i - 1], points[i]) / 0.08));
    for (let s = 0; s < steps; s += 1) {
      const t = s / steps;
      const [x, y, z] = [0, 1, 2].map(k => points[i - 1][k] + (points[i][k] - points[i - 1][k]) * t);
      for (const wall of walls) {
        if (z < wall.z0 || z > wall.z1) continue;
        const u = (x - wall.ax) * wall.dx + (y - wall.ay) * wall.dy;
        const v = (y - wall.ay) * wall.dx - (x - wall.ax) * wall.dy;
        if (u > wall.u0 && u < wall.u1 && v > wall.v0 && v < wall.v1) return true;
      }
    }
  }
  return false;
}

/** The point and direction `s` metres along a line. */
export function along(points: readonly Vec3[], at: readonly number[], s: number, out: { p: Vec3; d: Vec3 }): void {
  let lo = 0;
  let hi = at.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (at[mid] <= s) lo = mid;
    else hi = mid;
  }
  const span = at[hi] - at[lo] || 1;
  const t = Math.min(1, Math.max(0, (s - at[lo]) / span));
  for (let k = 0; k < 3; k += 1) {
    out.p[k] = points[lo][k] + (points[hi][k] - points[lo][k]) * t;
    out.d[k] = (points[hi][k] - points[lo][k]) / span;
  }
}

/** 1 m³/s is about 2,119 CFM. */
const CFM_PER_M3S = 2118.88;
/** One mark in the rooms stands for about this much air. */
const CFM_PER_MARK = 9;
const ROOM_SPEED_M_S = 0.55;
/** Air in a duct is drawn at this share of its own speed. */
const DUCT_SPEED_SHARE = 0.35;
const MARKS_MOST = 2600;

/** How a run's ends carry on past its points in 3D: risers into units and hoods, necks down to terminals. */
function runTail(pieces: ReadonlyMap<string, ScenePiece>, runId: string, which: 'start' | 'end', equipmentId: string | null | undefined): Vec3[] {
  const tail: Vec3[] = [];
  for (const part of ['in', 'riser']) {
    const piece = pieces.get(`duct:${runId}:${which}:${part}`);
    if (piece && (piece.shape === 'tube' || piece.shape === 'beam')) tail.push(piece.to);
  }
  const neck = equipmentId ? pieces.get(`eq:${equipmentId}:neck`) : undefined;
  if (neck?.shape === 'tube' && neck.pick.kind === 'duct' && neck.pick.id === runId) {
    const lower = pieces.get(`eq:${equipmentId}:neck2`);
    tail.push(lower?.shape === 'tube' ? lower.from : neck.from);
  }
  return tail;
}

function ductStreams(project: Project, pieces: ReadonlyMap<string, ScenePiece>): AirStream[] {
  const flows = ductFlows(project).runs;
  return (project.ducts ?? []).flatMap((run, index): AirStream[] => {
    const flow = flows.get(run.id);
    if (ductViewOf(run) !== 'plan' || run.points.length < 2 || !flow?.toward) return [];
    const line: Vec3[] = [
      ...runTail(pieces, run.id, 'start', run.start.equipmentId).reverse(),
      ...run.points.map((point): Vec3 => [point.x, point.y, run.zM]),
      ...runTail(pieces, run.id, 'end', run.end.equipmentId),
    ];
    const points = flow.toward === 'end' ? line : line.reverse();
    const at = measured(points);
    const length = at[at.length - 1];
    if (length < 0.1) return [];
    const depth = run.shape === 'round' ? run.widthM : run.heightM ?? run.widthM * 0.67;
    const speed = Math.min(3, Math.max(0.5, ((flow.flowM3s ?? 0) / Math.max(0.005, ductAreaM2(run))) * DUCT_SPEED_SHARE));
    const lanes = run.widthM > 0.55 ? 3 : run.widthM > 0.32 ? 2 : 1;
    const size = Math.min(0.3, Math.max(0.14, Math.min(run.widthM, depth) * 0.75));
    return Array.from({ length: lanes }, (_, lane) => ({
      points,
      at,
      speed,
      count: Math.max(1, Math.round(length / 0.6)),
      from: SERVICE_COLOR[run.service],
      to: SERVICE_COLOR[run.service],
      size,
      side: lanes === 1 ? 0 : ((lane / (lanes - 1)) * 2 - 1) * run.widthM * 0.27,
      fade: false,
      phase: (index * 0.37 + lane / lanes) % 1,
    }));
  });
}

interface AirEnd {
  x: number;
  y: number;
  z: number;
  flow: number;
  color: string;
  /** Half the size of its face. */
  reach: number;
}

interface RoomAir {
  room: Room;
  loop: { x: number; y: number }[];
  supply: AirEnd[];
  out: AirEnd[];
}

interface Way {
  to: string;
  at: { x: number; y: number };
  /** Across the opening, toward `to`. */
  dx: number;
  dy: number;
}

/** The ways from room to room, through doors and openings. */
function waysBetween(project: Project, rooms: ReadonlyMap<string, RoomAir>): Map<string, Way[]> {
  const ways = new Map<string, Way[]>();
  const roomAt = (x: number, y: number, z: number) => [...rooms.values()].find(entry => Math.abs(entry.room.zM - z) < 0.5 && pointInOutline(entry.loop, x, y))?.room.id;
  for (const room of project.rooms) {
    for (const opening of room.openings) {
      if (opening.kind === 'window' || opening.sillM > 1) continue;
      const ends = openingEnds(room, opening);
      const at = { x: (ends.x0 + ends.x1) / 2, y: (ends.y0 + ends.y1) / 2 };
      const alongY = Math.abs(ends.x1 - ends.x0) < 1e-6;
      const a = roomAt(at.x - (alongY ? 0.4 : 0), at.y - (alongY ? 0 : 0.4), room.zM);
      const b = roomAt(at.x + (alongY ? 0.4 : 0), at.y + (alongY ? 0 : 0.4), room.zM);
      if (!a || !b || a === b) continue;
      const push = (from: string, to: string, sign: number) => {
        if (!ways.has(from)) ways.set(from, []);
        if (ways.get(from)!.some(way => way.to === to && Math.hypot(way.at.x - at.x, way.at.y - at.y) < 0.2)) return;
        ways.get(from)!.push({ to, at, dx: alongY ? sign : 0, dy: alongY ? 0 : sign });
      };
      push(a, b, 1);
      push(b, a, -1);
    }
  }
  return ways;
}

/** The fewest doors from one room to the nearest of some others. */
function route(ways: ReadonlyMap<string, Way[]>, from: string, goal: (id: string) => boolean): Way[] | null {
  const seen = new Set([from]);
  let front: { id: string; path: Way[] }[] = [{ id: from, path: [] }];
  while (front.length > 0) {
    const next: typeof front = [];
    for (const { id, path } of front) {
      for (const way of ways.get(id) ?? []) {
        if (seen.has(way.to)) continue;
        seen.add(way.to);
        if (goal(way.to)) return [...path, way];
        next.push({ id: way.to, path: [...path, way] });
      }
    }
    front = next;
  }
  return null;
}

/** Where a piece of equipment takes or gives air in the 3D view: the middle of its underside. */
function faceOf(pieces: ReadonlyMap<string, ScenePiece>, id: string): { x: number; y: number; z: number; reach: number } | null {
  const piece = pieces.get(`eq:${id}`);
  if (piece?.shape === 'box') return { x: piece.center[0], y: piece.center[1], z: piece.center[2] - piece.size[2] / 2, reach: Math.min(piece.size[0], piece.size[1]) / 2 };
  if (piece?.shape === 'model') return { x: piece.at[0], y: piece.at[1], z: piece.at[2], reach: 0.3 };
  return null;
}

function roomAirOf(project: Project, pieces: ReadonlyMap<string, ScenePiece>): Map<string, RoomAir> {
  const rooms = new Map<string, RoomAir>(project.rooms.filter(room => room.heightM > 0).map(room => [room.id, { room, loop: roomLoop(room), supply: [], out: [] }]));
  for (const item of project.equipment) {
    const product = getProduct(item.catalogId);
    const entry = item.roomId ? rooms.get(item.roomId) : undefined;
    if (!product || !entry || outdoorOpening(item.catalogId)) continue;
    const hood = product.category === 'kitchen-hood';
    const service = hood || product.category === 'bathroom-exhaust' ? 'exhaust' : terminalService(product);
    const face = faceOf(pieces, item.id);
    const flow = designFlow(item);
    if (!service || !face || !flow || flow <= 0) continue;
    if (product.category === 'air-terminal' && product.terminal !== 'room') continue;
    const end: AirEnd = { ...face, flow: flow * Math.max(1, item.quantity), color: SERVICE_COLOR[service] };
    if (service === 'supply' || service === 'outdoor') entry.supply.push(end);
    else entry.out.push(end);
  }
  return rooms;
}

const total = (ends: readonly AirEnd[]) => ends.reduce((sum, end) => sum + end.flow, 0);

/** A point pulled toward the middle until it is inside the room. */
function inside(loop: { x: number; y: number }[], from: { x: number; y: number }, x: number, y: number): { x: number; y: number } {
  for (let t = 1; t > 0.05; t -= 0.1) {
    const point = { x: from.x + (x - from.x) * t, y: from.y + (y - from.y) * t };
    if (pointInOutline(loop, from.x + (x - from.x) * Math.min(1, t + 0.1), from.y + (y - from.y) * Math.min(1, t + 0.1))) return point;
  }
  return from;
}

/** From a diffuser out along the ceiling, down into the room, and on to where the air leaves it. */
function roomStream(home: RoomAir, from: AirEnd, doors: readonly Way[], target: RoomAir, to: AirEnd | null, flow: number, seed: number): AirStream {
  const roll = dice(seed);
  const angle = roll() * Math.PI * 2;
  const throwM = 1 + roll() * 1.4;
  const floor = home.room.zM;
  const near = inside(home.loop, from, from.x + Math.cos(angle) * (from.reach + 0.25), from.y + Math.sin(angle) * (from.reach + 0.25));
  const far = inside(home.loop, from, from.x + Math.cos(angle) * (from.reach + throwM), from.y + Math.sin(angle) * (from.reach + throwM));
  const low = floor + 0.7 + roll() * 0.9;
  const points: Vec3[] = [
    [from.x + Math.cos(angle) * from.reach * 0.4, from.y + Math.sin(angle) * from.reach * 0.4, from.z - 0.03],
    [near.x, near.y, from.z - 0.12],
    [far.x, far.y, from.z - 0.4 - roll() * 0.35],
  ];
  let last = far;
  const toward = doors[0]?.at ?? to;
  if (toward) {
    const t = 0.3 + roll() * 0.25;
    last = inside(home.loop, far, far.x + (toward.x - far.x) * t + (roll() - 0.5) * 1.2, far.y + (toward.y - far.y) * t + (roll() - 0.5) * 1.2);
    points.push([last.x, last.y, low]);
  } else points.push([far.x + Math.cos(angle) * 0.4, far.y + Math.sin(angle) * 0.4, low]);
  for (const door of doors) {
    const z = floor + 0.4 + roll() * 1.3;
    const off = (roll() - 0.5) * 0.4;
    const x = door.at.x - door.dy * off;
    const y = door.at.y + door.dx * off;
    points.push([x - door.dx * 0.35, y - door.dy * 0.35, z], [x + door.dx * 0.35, y + door.dy * 0.35, z]);
  }
  if (to) {
    const spread = () => (roll() - 0.5) * to.reach * 1.4;
    const x = to.x + spread();
    const y = to.y + spread();
    const tall = Math.max(0.3, to.z - target.room.zM);
    points.push([x + (roll() - 0.5) * 0.7, y + (roll() - 0.5) * 0.7, target.room.zM + tall * 0.55], [x, y, to.z - 0.12], [to.x + (x - to.x) * 0.5, to.y + (y - to.y) * 0.5, to.z + 0.02]);
  }
  const line = smooth(points);
  return {
    points: line,
    at: measured(line),
    speed: ROOM_SPEED_M_S * (0.85 + roll() * 0.3),
    count: Math.max(1, Math.round((flow * CFM_PER_M3S) / CFM_PER_MARK)),
    from: from.color,
    to: to?.color ?? from.color,
    size: 0.13,
    side: 0,
    fade: true,
    phase: roll(),
  };
}

const LINES_A_DIFFUSER = 9;

function roomStreams(project: Project, pieces: ReadonlyMap<string, ScenePiece>): AirStream[] {
  const rooms = roomAirOf(project, pieces);
  const ways = waysBetween(project, rooms);
  const walls = walkWalls(project);
  const streams: AirStream[] = [];
  let seed = 11;
  const spread = (home: RoomAir, share: number, doors: Way[], target: RoomAir) => {
    // Every diffuser sends its share; grilles and hoods take theirs, the near ones first.
    const sinks = target.out;
    const all = total(sinks);
    for (const from of home.supply) {
      const flow = from.flow * share;
      const lines = Math.max(2, Math.min(LINES_A_DIFFUSER, Math.round((flow * CFM_PER_M3S) / 28)));
      const weights = sinks.map(sink => (sink.flow / all) / (1 + (doors.length > 0 ? 0 : Math.hypot(sink.x - from.x, sink.y - from.y) / 2.5)));
      const sum = weights.reduce((a, b) => a + b, 0) || 1;
      for (let i = 0; i < lines; i += 1) {
        let pick = ((i + 0.5) / lines) * sum;
        const index = Math.max(0, weights.findIndex(weight => (pick -= weight) <= 0));
        // A few tries for a line that keeps clear of the walls.
        for (let tries = 0; tries < 12; tries += 1) {
          const stream = roomStream(home, from, doors, target, sinks[index] ?? null, flow / lines, (seed += 1));
          if (throughWall(stream.points, walls)) continue;
          streams.push(stream);
          break;
        }
      }
    }
  };
  const spare = new Map<string, number>();
  for (const [id, entry] of rooms) {
    const supply = total(entry.supply);
    const out = total(entry.out);
    const local = Math.min(supply, out);
    if (local > 0) spread(entry, local / supply, [], entry);
    if (supply > out) spare.set(id, supply - out);
  }
  // Rooms that take out more than they are given draw the rest through their doors, from the nearest room with some over.
  const short = [...rooms].map(([id, entry]) => ({ id, entry, needs: total(entry.out) - total(entry.supply) })).filter(item => item.needs > 1e-4);
  for (const { id, entry, needs } of short) {
    let left = needs;
    while (left > 1e-4) {
      const path = route(ways, id, other => (spare.get(other) ?? 0) > 1e-4);
      if (!path) break;
      const giver = path[path.length - 1].to;
      const moved = Math.min(left, spare.get(giver)!);
      const home = rooms.get(giver)!;
      // The way there, turned round.
      const doors = [...path].reverse().map(way => ({ ...way, dx: -way.dx, dy: -way.dy }));
      spread(home, moved / total(home.supply), doors, entry);
      spare.set(giver, spare.get(giver)! - moved);
      left -= moved;
    }
  }
  return streams;
}

/** Outside air drawn down into intakes, and air thrown up out of relief and exhaust. */
function outsideStreams(scene: Scene3D): AirStream[] {
  const streams: AirStream[] = [];
  scene.pieces.forEach((piece, index) => {
    if (piece.shape !== 'tube' || !/:oa:\d+:shaft$/.test(piece.key)) return;
    const inward = piece.color === OUTSIDE_IN_COLOR;
    for (let i = 0; i < 7; i += 1) {
      const roll = dice(index * 31 + i);
      const angle = (i / 7) * Math.PI * 2 + roll();
      const [x, y] = piece.from;
      const wide = 0.7 + roll() * 0.9;
      const z = Math.min(piece.from[2], piece.to[2]) - 0.1;
      const points: Vec3[] = inward
        ? [[x + Math.cos(angle) * wide, y + Math.sin(angle) * wide, z + 1.8 + roll() * 0.8], [x + Math.cos(angle) * wide * 0.5, y + Math.sin(angle) * wide * 0.5, z + 1], [x, y, z]]
        : [[x, y, z], [x + Math.cos(angle) * 0.12, y + Math.sin(angle) * 0.12, z + 1.2], [x + Math.cos(angle) * 0.6 + 0.5, y + Math.sin(angle) * 0.6 + 0.3, z + 2.6], [x + Math.cos(angle) * wide + 1.3, y + Math.sin(angle) * wide + 0.8, z + 3.6 + roll()]];
      const line = smooth(points);
      streams.push({ points: line, at: measured(line), speed: inward ? 1 : 1.5, count: 4, from: piece.color, to: piece.color, size: 0.18, side: 0, fade: true, phase: roll() });
    }
  });
  return streams;
}

/** Heat and steam off the cooking line, up into its hood. */
function plumeStreams(project: Project, pieces: ReadonlyMap<string, ScenePiece>): AirStream[] {
  const streams: AirStream[] = [];
  for (const item of project.equipment) {
    const product = getProduct(item.catalogId);
    if (product?.category !== 'kitchen-hood') continue;
    const hood = pieces.get(`eq:${item.id}`);
    if (hood?.shape !== 'model') continue;
    const yaw = (item.yawDeg * Math.PI) / 180;
    const { lengthM: length, widthM: deep } = equipmentSizeM(product);
    const floor = project.rooms.find(room => room.id === item.roomId)?.zM ?? 0;
    for (let i = 0; i < Math.round(length * 5); i += 1) {
      const roll = dice(i * 17 + 5);
      const u = (roll() - 0.5) * length * 0.8;
      const v = (roll() - 0.5) * deep * 0.45;
      const at = (a: number, b: number, z: number): Vec3 => [item.xM + a * Math.cos(yaw) - b * Math.sin(yaw), item.yM + a * Math.sin(yaw) + b * Math.cos(yaw), z];
      const line = smooth([at(u, v, floor + 0.95), at(u * 0.96 + 0.05, v * 0.9, floor + 1.5), at(u * 0.8, v * 0.5, hood.at[2] + 0.15)]);
      streams.push({ points: line, at: measured(line), speed: 0.75, count: 2, from: '#c98a5a', to: SERVICE_COLOR.exhaust, size: 0.1, side: 0, fade: true, phase: roll() });
    }
  }
  return streams;
}

/** All the air that moves, with the number of marks kept drawable. */
export function airStreams(project: Project, scene: Scene3D): AirStream[] {
  const pieces = new Map(scene.pieces.map(piece => [piece.key, piece]));
  const streams = [...ductStreams(project, pieces), ...roomStreams(project, pieces), ...outsideStreams(scene), ...plumeStreams(project, pieces)].filter(stream => stream.at[stream.at.length - 1] > 0.05);
  const marks = streams.reduce((sum, stream) => sum + stream.count, 0);
  if (marks <= MARKS_MOST) return streams;
  return streams.map(stream => ({ ...stream, count: Math.max(1, Math.round((stream.count * MARKS_MOST) / marks)) }));
}
