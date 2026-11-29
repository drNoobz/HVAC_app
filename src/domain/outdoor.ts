/**
 * The site around the building: ground areas (lawn, road, parking…) and objects (trees, cars, fences, neighbouring
 * buildings). Context for the drawing, with real sizes and heights so shading can use them later. It takes no part in
 * schedules, checks or clashes. Called "outdoor" in code because `Project.site` already holds the climate.
 * Every size is a planning assumption.
 */
import { createId } from './ids';
import type { OutdoorItem, Project, Room, WallFace } from './types';
import { pointInOutline, roomLoop } from './wallDraw';

export type OutdoorGroup = 'area' | 'object';
/** Drawn as: a ground area, something round seen from above, or a rectangle with a height. */
export type OutdoorForm = 'area' | 'round' | 'box';

export interface OutdoorProduct {
  id: string;
  name: string;
  group: OutdoorGroup;
  form: OutdoorForm;
  lengthM: number;
  widthM: number;
  /** 0 for ground areas. */
  heightM: number;
  /** Plan data colour. */
  color: string;
  /** Stops someone walking in 3D. */
  solid?: boolean;
  /** Keeps its shape when resized: no corner handles, sizes set in the inspector. */
  fixedShape?: boolean;
  hint: string;
}

/** Areas are drawn in this order, whatever order they were added in. Greys are exactly neutral: ink() and wash() turn near-greys pink. */
export const OUTDOOR_CATALOG: readonly OutdoorProduct[] = [
  { id: 'lawn', name: 'Lawn', group: 'area', form: 'area', lengthM: 12, widthM: 8, heightM: 0, color: '#dce8cb', hint: 'Grass' },
  { id: 'planting', name: 'Planting bed', group: 'area', form: 'area', lengthM: 5, widthM: 1.5, heightM: 0, color: '#b9a98c', hint: 'Mulch or soil' },
  { id: 'gravel', name: 'Gravel', group: 'area', form: 'area', lengthM: 6, widthM: 4, heightM: 0, color: '#d8d2c4', hint: 'Loose stone' },
  { id: 'water', name: 'Water', group: 'area', form: 'area', lengthM: 8, widthM: 5, heightM: 0, color: '#a9cfe0', hint: 'Pond or pool' },
  { id: 'driveway', name: 'Driveway', group: 'area', form: 'area', lengthM: 12, widthM: 6, heightM: 0, color: '#bababa', hint: 'Asphalt, no markings' },
  { id: 'road', name: 'Road', group: 'area', form: 'area', lengthM: 30, widthM: 7, heightM: 0, color: '#adadad', hint: 'Two lanes, centre line' },
  { id: 'parking', name: 'Parking', group: 'area', form: 'area', lengthM: 13.5, widthM: 5.5, heightM: 0, color: '#b3b3b3', hint: 'A row of stalls' },
  { id: 'paving', name: 'Sidewalk', group: 'area', form: 'area', lengthM: 10, widthM: 1.8, heightM: 0, color: '#e0e0e0', hint: 'Concrete paving' },
  { id: 'pad', name: 'Equipment pad', group: 'area', form: 'area', lengthM: 2, widthM: 1.5, heightM: 0.1, color: '#cacaca', hint: 'Raised concrete' },
  { id: 'tree', name: 'Tree', group: 'object', form: 'round', lengthM: 5, widthM: 5, heightM: 7, color: '#7fa562', hint: 'Broadleaf' },
  { id: 'conifer', name: 'Conifer', group: 'object', form: 'round', lengthM: 3.6, widthM: 3.6, heightM: 8, color: '#5f8a63', hint: 'Pine or spruce' },
  { id: 'shrub', name: 'Shrub', group: 'object', form: 'round', lengthM: 1.2, widthM: 1.2, heightM: 1, color: '#86a86a', hint: 'Low planting' },
  { id: 'hedge', name: 'Hedge', group: 'object', form: 'box', lengthM: 5, widthM: 0.7, heightM: 1.3, color: '#78995c', solid: true, hint: 'Clipped row' },
  { id: 'car', name: 'Car', group: 'object', form: 'box', lengthM: 4.6, widthM: 1.85, heightM: 1.5, color: '#8c9aa8', solid: true, fixedShape: true, hint: 'Parked car' },
  { id: 'truck', name: 'Delivery truck', group: 'object', form: 'box', lengthM: 7.2, widthM: 2.4, heightM: 3.1, color: '#a0a0a0', solid: true, fixedShape: true, hint: 'Box truck' },
  { id: 'lamp', name: 'Street lamp', group: 'object', form: 'round', lengthM: 0.5, widthM: 0.5, heightM: 5.5, color: '#6f7a84', fixedShape: true, hint: 'Pole light' },
  { id: 'bench', name: 'Bench', group: 'object', form: 'box', lengthM: 1.8, widthM: 0.6, heightM: 0.85, color: '#a58a63', fixedShape: true, hint: 'Seat' },
  { id: 'fence', name: 'Fence', group: 'object', form: 'box', lengthM: 6, widthM: 0.12, heightM: 1.8, color: '#a88d66', solid: true, hint: 'Wood boards' },
  { id: 'screen', name: 'Screen wall', group: 'object', form: 'box', lengthM: 5, widthM: 0.2, heightM: 2, color: '#c4bcae', solid: true, hint: 'Masonry screen' },
  { id: 'building', name: 'Neighbouring building', group: 'object', form: 'box', lengthM: 15, widthM: 12, heightM: 6, color: '#c6c6c6', solid: true, hint: 'A plain block' },
];

const byId = new Map(OUTDOOR_CATALOG.map(item => [item.id, item]));
export const getOutdoorProduct = (id: string): OutdoorProduct | undefined => byId.get(id);

/** Car paint, picked by item. */
export const CAR_COLORS = ['#8c9aa8', '#b24a3f', '#3f5f8a', '#d8d8d8', '#454545', '#7d8a5c'];

export const OUTDOOR_MIN_M = 0.1;
const MAX_M = 500;

export function outdoorName(item: OutdoorItem): string {
  return item.name || getOutdoorProduct(item.kind)?.name || 'Site item';
}

/** A steady number for an item, so its look (leaf shape, car colour) does not change between redraws. */
export function outdoorSeed(item: Pick<OutdoorItem, 'id'>): number {
  let hash = 2166136261;
  for (let index = 0; index < item.id.length; index += 1) hash = Math.imul(hash ^ item.id.charCodeAt(index), 16777619) >>> 0;
  return hash;
}

/** The colour an item is drawn in: vehicles each have their own paint. */
export const outdoorColor = (item: Pick<OutdoorItem, 'id' | 'kind'>): string => (item.kind === 'car' || item.kind === 'truck' ? CAR_COLORS[outdoorSeed(item) % CAR_COLORS.length] : byId.get(item.kind)?.color ?? '#808080');

/** Bottom to top, as drawn: areas by kind, then objects, each in the order they were added. */
export function outdoorOrder(items: readonly OutdoorItem[]): OutdoorItem[] {
  const rank = (item: OutdoorItem) => OUTDOOR_CATALOG.findIndex(product => product.id === item.kind);
  return items.map((item, index) => ({ item, index })).sort((a, b) => Math.min(rank(a.item), 9) - Math.min(rank(b.item), 9) || a.index - b.index).map(entry => entry.item);
}

/** The order a kind of area is drawn in, 0 first. */
export const outdoorRank = (kind: string) => OUTDOOR_CATALOG.findIndex(product => product.id === kind);

/** A point of an item's own frame (x along its length) on the plan. */
export function outdoorPoint(item: Pick<OutdoorItem, 'xM' | 'yM' | 'yawDeg'>, x: number, y: number): { x: number; y: number } {
  const yaw = (item.yawDeg * Math.PI) / 180;
  return { x: item.xM + x * Math.cos(yaw) - y * Math.sin(yaw), y: item.yM + x * Math.sin(yaw) + y * Math.cos(yaw) };
}

export function outdoorCorners(item: OutdoorItem): { x: number; y: number }[] {
  const l = item.lengthM / 2;
  const w = item.widthM / 2;
  return [outdoorPoint(item, -l, -w), outdoorPoint(item, l, -w), outdoorPoint(item, l, w), outdoorPoint(item, -l, w)];
}

const STALL_M = 2.7;
const LINE_M = 0.1;
const DASH_M = 3;
const DASH_PITCH_M = 8;

/** Painted lines of a road or a parking row, in the item's own frame. */
export function outdoorMarkings(item: OutdoorItem): { x0: number; y0: number; x1: number; y1: number }[] {
  const l = item.lengthM / 2;
  const w = item.widthM / 2;
  if (item.kind === 'road' && item.widthM >= 5) {
    const count = Math.max(1, Math.floor(item.lengthM / DASH_PITCH_M));
    return Array.from({ length: count }, (_, index) => {
      const x = (index - (count - 1) / 2) * (item.lengthM / count);
      return { x0: x - DASH_M / 2, y0: -LINE_M / 2, x1: x + DASH_M / 2, y1: LINE_M / 2 };
    });
  }
  if (item.kind === 'parking') {
    const stalls = parkingStalls(item);
    const pitch = item.lengthM / stalls;
    return Array.from({ length: stalls + 1 }, (_, index) => {
      const x = Math.max(-l + LINE_M / 2, Math.min(l - LINE_M / 2, -l + index * pitch));
      return { x0: x - LINE_M / 2, y0: -w + 0.15, x1: x + LINE_M / 2, y1: w - 0.15 };
    });
  }
  return [];
}

export function parkingStalls(item: Pick<OutdoorItem, 'lengthM'>): number {
  return Math.max(1, Math.round(item.lengthM / STALL_M));
}

const num = (value: number, places = 3) => Number(value.toFixed(places));

export function buildOutdoor(kind: string, at: { xM: number; yM: number }, patch: Partial<OutdoorItem> = {}): OutdoorItem | null {
  const product = getOutdoorProduct(kind);
  if (!product) return null;
  return { id: createId('out'), kind, xM: num(at.xM), yM: num(at.yM), lengthM: product.lengthM, widthM: product.widthM, heightM: product.heightM, yawDeg: 0, ...patch };
}

export function addOutdoor(project: Project, kind: string, at: { xM: number; yM: number }, patch: Partial<OutdoorItem> = {}): { project: Project; id: string | null } {
  const item = buildOutdoor(kind, at, patch);
  return item ? { project: { ...project, outdoor: [...(project.outdoor ?? []), item] }, id: item.id } : { project, id: null };
}

export function updateOutdoor(project: Project, id: string, patch: Partial<OutdoorItem>): Project {
  return { ...project, outdoor: (project.outdoor ?? []).map(item => (item.id === id ? { ...item, ...patch } : item)) };
}

/** Another kind for the same item: an area keeps its size, and everything else takes the new kind's own. */
export function swapOutdoor(item: OutdoorItem, kind: string): Partial<OutdoorItem> {
  const from = getOutdoorProduct(item.kind);
  const to = getOutdoorProduct(kind);
  if (!to) return {};
  const keep = from?.form === 'area' && to.form === 'area';
  return { kind, heightM: to.heightM, ...(keep ? {} : { lengthM: to.lengthM, widthM: to.widthM }) };
}

export function removeOutdoor(project: Project, id: string): Project {
  return { ...project, outdoor: (project.outdoor ?? []).filter(item => item.id !== id) };
}

export function duplicateOutdoor(project: Project, id: string): { project: Project; id: string | null } {
  const item = (project.outdoor ?? []).find(entry => entry.id === id);
  if (!item) return { project, id: null };
  const off = Math.min(1, Math.max(0.5, item.widthM / 2));
  const copy = { ...item, id: createId('out'), xM: num(item.xM + off), yM: num(item.yM - off) };
  return { project: { ...project, outdoor: [...(project.outdoor ?? []), copy] }, id: copy.id };
}

/** Saved items, cleaned: unknown kinds and broken numbers are dropped. */
export function normalizeOutdoor(items: unknown): OutdoorItem[] {
  if (!Array.isArray(items)) return [];
  return items.flatMap((item: Partial<OutdoorItem> | null): OutdoorItem[] => {
    const product = item && typeof item.kind === 'string' ? getOutdoorProduct(item.kind) : undefined;
    if (!item || !product || !Number.isFinite(item.xM) || !Number.isFinite(item.yM)) return [];
    const size = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.min(MAX_M, Math.max(OUTDOOR_MIN_M, value)) : fallback);
    const yaw = Number(item.yawDeg);
    return [{
      id: item.id || createId('out'),
      kind: product.id,
      xM: item.xM as number,
      yM: item.yM as number,
      lengthM: size(item.lengthM, product.lengthM),
      widthM: size(item.widthM, product.widthM),
      heightM: product.heightM === 0 ? 0 : size(item.heightM, product.heightM),
      yawDeg: Number.isFinite(yaw) ? yaw : 0,
      ...(typeof item.name === 'string' && item.name ? { name: item.name } : {}),
    }];
  });
}

/* Default surroundings */

const OUT: Record<WallFace, { x: number; y: number }> = { px: { x: 1, y: 0 }, nx: { x: -1, y: 0 }, py: { x: 0, y: 1 }, ny: { x: 0, y: -1 } };

interface Door {
  face: WallFace;
  x: number;
  y: number;
  width: number;
  room: Room;
}

/** Doors that lead straight outside, on the ground floor. */
function outsideDoors(project: Project): Door[] {
  const loops = project.rooms.map(room => roomLoop(room));
  return project.rooms
    .filter(room => Math.abs(room.zM) < 0.6 && (room.outline?.length ?? 0) < 3)
    .flatMap(room =>
      room.openings
        .filter(opening => opening.kind !== 'window')
        .map((opening): Door => {
          const along = opening.offsetM + opening.widthM / 2;
          const at =
            opening.face === 'px' || opening.face === 'nx'
              ? { x: room.xM + (opening.face === 'px' ? room.lengthM : 0), y: room.yM + along }
              : { x: room.xM + along, y: room.yM + (opening.face === 'py' ? room.widthM : 0) };
          return { face: opening.face, ...at, width: opening.widthM, room };
        })
        .filter(door => {
          const x = door.x + OUT[door.face].x * 0.6;
          const y = door.y + OUT[door.face].y * 0.6;
          return !loops.some(loop => pointInOutline(loop, x, y));
        }),
    );
}

function entrance(doors: readonly Door[]): Door | undefined {
  const score = (door: Door) => {
    const text = `${door.room.use} ${door.room.name}`;
    return (/vestibule/i.test(text) ? 4 : /lobby|reception|waiting|entry|entrance/i.test(text) ? 3 : /dining|sales|retail|office/i.test(text) ? 2 : /kitchen|storage|mechanical|electrical/i.test(text) ? 0 : 1) + Math.min(door.width, 3) / 10;
  };
  return [...doors].sort((a, b) => score(b) - score(a))[0];
}

/** Can the ground around this project be laid out? It needs something to lay it out around. */
export const canSurround = (project: Project) => project.rooms.length > 0 || (project.wallRuns ?? []).length > 0;

/**
 * A typical setting: lawn, a street in front of the entrance with a sidewalk and a path to the door, a driveway with
 * a row of parking beside the building, trees, shrubs, lamps and a few cars. Ordinary items, to move or delete.
 */
export function defaultSurroundings(project: Project): OutdoorItem[] {
  const points = [
    ...project.rooms.flatMap(room => roomLoop(room)),
    ...(project.wallRuns ?? []).flatMap(run => [{ x: run.x0, y: run.y0 }, { x: run.x1, y: run.y1 }]),
  ];
  if (points.length === 0) return [];
  const doors = outsideDoors(project);
  const main = entrance(doors);
  const out = OUT[main?.face ?? 'ny'];
  /** Along the street: the way out turned a quarter left. */
  const along = { x: -out.y, y: out.x };
  const us = points.map(point => point.x * along.x + point.y * along.y);
  const vs = points.map(point => point.x * out.x + point.y * out.y);
  const u0 = Math.min(...us);
  const u1 = Math.max(...us);
  const front = Math.max(...vs);
  const back = Math.min(...vs);
  const depth = front - back;
  const streetYaw = Math.round((Math.atan2(along.y, along.x) * 180) / Math.PI);
  const turn = (deg: number) => {
    const yaw = (((streetYaw + deg) % 360) + 360) % 360;
    return yaw > 180 ? yaw - 360 : yaw;
  };
  const world = (u: number, v: number) => ({ xM: num(u * along.x + v * out.x, 2), yM: num(u * along.y + v * out.y, 2) });
  const items: OutdoorItem[] = [];
  const put = (kind: string, u: number, v: number, patch: Partial<OutdoorItem> = {}, deg = 0) => {
    const item = buildOutdoor(kind, world(u, v), { yawDeg: turn(deg), ...patch });
    if (item) items.push(item);
  };
  const area = (kind: string, uu0: number, uu1: number, v0: number, v1: number) =>
    put(kind, (uu0 + uu1) / 2, (v0 + v1) / 2, { lengthM: num(uu1 - uu0, 2), widthM: num(v1 - v0, 2) });

  // Outdoor units standing on the ground keep their place.
  const loops = project.rooms.map(room => roomLoop(room));
  const units = project.equipment.filter(item => !item.roomId && item.zM < 1.5).map(item => ({ u: item.xM * along.x + item.yM * along.y, v: item.xM * out.x + item.yM * out.y }));
  const inRoom = (u: number, v: number) => {
    const at = world(u, v);
    return loops.some(loop => pointInOutline(loop, at.xM, at.yM));
  };
  const clear = (u: number, v: number, gap: number) => !inRoom(u, v) && units.every(unit => Math.hypot(unit.u - u, unit.v - v) > gap);

  const walk0 = front + 6;
  const walk1 = walk0 + 1.8;
  const street0 = walk1 + 0.4;
  const street1 = street0 + 7;
  // Parking goes on the side with room for it.
  const lotDepth = Math.min(Math.max(depth, 8), 21.6);
  const blocked = (side: 1 | -1) => units.some(unit => (side > 0 ? unit.u > u1 + 1.5 && unit.u < u1 + 16 : unit.u < u0 - 1.5 && unit.u > u0 - 16) && unit.v > front - lotDepth - 1);
  const side: 1 | -1 | 0 = !blocked(1) ? 1 : !blocked(-1) ? -1 : 0;
  const edge = side > 0 ? u1 : u0;
  const lot = (from: number, to: number): [number, number] => (side > 0 ? [edge + from, edge + to] : [edge - to, edge - from]);
  const left = u0 - (side < 0 ? 24 : 14);
  const right = u1 + (side > 0 ? 24 : 14);

  area('lawn', left, right, back - 12, street1 + 8);
  area('road', left, right, street0, street1);
  area('paving', left, right, walk0, walk1);
  if (side !== 0) {
    const [d0, d1] = lot(3, 9.5);
    area('driveway', d0, d1, front - lotDepth, street0);
    const [p0, p1] = lot(9.5, 15);
    const stalls = Math.max(2, Math.floor(lotDepth / STALL_M));
    const length = stalls * STALL_M;
    put('parking', (p0 + p1) / 2, front - length / 2, { lengthM: num(length, 2), widthM: 5.5 }, 90);
    // Noses out, a few stalls taken.
    const taken = [0, 2, 3, 5].filter(index => index < stalls);
    taken.forEach((stall, index) => put('car', (p0 + p1) / 2, front - STALL_M * (stall + 0.5), {}, (side > 0 ? 0 : 180) + (index === 1 ? 180 : 0)));
  }
  put('car', left + (right - left) * 0.3, street0 + 1.9, {}, 180);
  const doorU = main ? main.x * along.x + main.y * along.y : (u0 + u1) / 2;
  const doorV = main ? main.x * out.x + main.y * out.y : front;
  area('paving', doorU - 1.2, doorU + 1.2, doorV + 0.05, walk0);

  const onLot = (u: number, gap: number) => side !== 0 && (side > 0 ? u > edge + 3 - gap && u < edge + 15 + gap : u < edge - 3 + gap && u > edge - 15 - gap);
  for (let u = left + 4; u < right - 2; u += 8.5) {
    if (Math.abs(u - doorU) < 3.6 || onLot(u, 2.6) || !clear(u, front + 3.6, 4)) continue;
    put('tree', u, front + 3.6, { lengthM: 4.2, widthM: 4.2, heightM: 6.2 });
  }
  let index = 0;
  for (let u = left + 5; u < right - 3; u += 7.5, index += 1) {
    const v = back - 7 - (index % 3) * 1.2;
    if (clear(u, v, 4)) put(index % 3 === 1 ? 'conifer' : 'tree', u, v);
  }
  for (let u = left + 8; u < right - 4; u += 13) put('tree', u, street1 + 5);
  const far = side > 0 ? u0 - 8 : u1 + 8;
  for (const v of [front - depth * 0.3, front - depth * 0.75]) if (clear(far, v, 4)) put('tree', far, v);
  // Shrubs along the front, clear of its doors.
  const frontDoors = doors.filter(door => door.face === (main?.face ?? 'ny')).map(door => ({ u: door.x * along.x + door.y * along.y, half: door.width / 2 }));
  for (let u = u0 + 1; u <= u1 - 0.8; u += 1.7) {
    if (frontDoors.some(door => Math.abs(door.u - u) < door.half + 1.3)) continue;
    if (clear(u, front + 0.9, 1.6)) put('shrub', u, front + 0.9);
  }
  for (const share of [0.22, 0.62]) {
    const u = left + (right - left) * share;
    put('lamp', Math.abs(u - doorU) < 2 ? u + 3 : u, walk1 + 0.2, {}, 90);
  }
  return items;
}
