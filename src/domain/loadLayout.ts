/**
 * Where a project's people, furniture and lights stand: one layout for the plan and the 3D view. People, lights and
 * office loads per area have no place of their own in the project; they spread out from the load's point, so this is an
 * illustration, and the numbers stay the load's own. A load for one table, booth, bar or bench stands exactly where
 * the user put it, turned as they turned it.
 */
import { equipmentSizeM, getProduct } from './catalog';
import { ductViewOf } from './ducts';
import { getLoadProduct, type LoadProduct } from './loadCatalog';
import { loadPlanSize, roomAreaM2 } from './loads';
import { PEOPLE_VARIANTS, type Fixture, type Furniture, type Outfit, type Pose } from './loadModels';
import type { LoadItem, LoadSeating, Project, Room } from './types';
import { pointInOutline, roomLoop } from './wallDraw';

/** One thing on the floor or ceiling that people, desks or lights keep clear of: its plan box. */
interface Block {
  x: number;
  y: number;
  hx: number;
  hy: number;
}

interface Spot {
  x: number;
  y: number;
}

/** People and workstations drawn for one load at most; lights per room at most. */
const MOST_PEOPLE = 200;
const MOST_DESKS = 60;
const MOST_LIGHTS = 60;
/** One workstation per 11.6 m² (ASHRAE Fundamentals 2025, Ch. 18, Table 14, as the catalogue notes say). */
const M2_PER_WORKSTATION = 11.6;
const WALL_GAP_M = 0.12;
/** Kept clear in front of a door. */
const DOOR_CLEAR_M = 0.95;
/** Between the backs of chairs at neighbouring tables: 0.9 m (36 in), an accessible route and a server's way through. */
const AISLE_M = 0.92;
/** Along a bar or a bench, each. */
const STOOL_M = 0.6;
const BENCH_SEAT_M = 0.56;

/** Plan half-sizes of a turned rectangle. */
export function reach(length: number, width: number, yawDeg: number): { hx: number; hy: number } {
  const c = Math.abs(Math.cos((yawDeg * Math.PI) / 180));
  const s = Math.abs(Math.sin((yawDeg * Math.PI) / 180));
  return { hx: (length * c + width * s) / 2, hy: (length * s + width * c) / 2 };
}

const overlaps = (a: Block, b: Block) => Math.abs(a.x - b.x) < a.hx + b.hx && Math.abs(a.y - b.y) < a.hy + b.hy;

/** A box wholly inside a room, off its walls. Without a room, anywhere will do. */
function fits(loop: Spot[] | null, box: Block): boolean {
  if (!loop) return true;
  const hx = box.hx + WALL_GAP_M;
  const hy = box.hy + WALL_GAP_M;
  const inside = [-1, 0, 1].every(i => [-1, 0, 1].every(j => pointInOutline(loop, box.x + i * hx, box.y + j * hy)));
  return inside && !loop.some(point => Math.abs(point.x - box.x) < hx && Math.abs(point.y - box.y) < hy);
}

/**
 * Up to n clear places for something `w` by `d`, nearest the anchor first, on a grid through the anchor. If they do
 * not all fit, a grid centred on the room and then tighter grids are tried, and the one that fits most wins.
 */
function places(n: number, w: number, d: number, anchor: Spot, loop: Spot[] | null, blocks: readonly Block[]): Spot[] {
  if (n <= 0) return [];
  const span = Math.ceil(Math.sqrt(n));
  const min = loop ? { x: Math.min(...loop.map(p => p.x)), y: Math.min(...loop.map(p => p.y)) } : { x: anchor.x - span * w, y: anchor.y - span * d };
  const max = loop ? { x: Math.max(...loop.map(p => p.x)), y: Math.max(...loop.map(p => p.y)) } : { x: anchor.x + span * w, y: anchor.y + span * d };
  const centre = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2 };
  const tries: { origin: Spot; k: number }[] = [1, 0.92, 0.84].flatMap(k => {
    const columns = Math.floor((max.x - min.x - WALL_GAP_M * 2) / (w * k));
    const rows = Math.floor((max.y - min.y - WALL_GAP_M * 2) / (d * k));
    return [
      { origin: anchor, k },
      { origin: { x: centre.x + (columns % 2 === 0 ? (w * k) / 2 : 0), y: centre.y + (rows % 2 === 0 ? (d * k) / 2 : 0) }, k },
    ];
  });
  let best: Spot[] = [];
  for (const { origin, k } of tries) {
    const found: Spot[] = [];
    const sx = w * k;
    const sy = d * k;
    for (let i = Math.ceil((min.x - origin.x) / sx); origin.x + i * sx <= max.x; i += 1) {
      for (let j = Math.ceil((min.y - origin.y) / sy); origin.y + j * sy <= max.y; j += 1) {
        const box = { x: origin.x + i * sx, y: origin.y + j * sy, hx: sx / 2 - 0.01, hy: sy / 2 - 0.01 };
        if (fits(loop, box) && !blocks.some(block => overlaps(block, box))) found.push({ x: box.x, y: box.y });
      }
    }
    found.sort((a, b) => Math.hypot(a.x - anchor.x, a.y - anchor.y) - Math.hypot(b.x - anchor.x, b.y - anchor.y) || a.x - b.x || a.y - b.y);
    if (found.length > best.length) best = found;
    if (best.length >= n) break;
  }
  return best.slice(0, n);
}

/** Boxes on the floor and near the ceiling of the whole project. */
function blocksOf(project: Project): { floor: Block[]; ceiling: Block[] } {
  const floor: Block[] = [];
  const ceiling: Block[] = [];
  const rooms = new Map(project.rooms.map(room => [room.id, room]));
  for (const item of project.loads ?? []) {
    const size = loadPlanSize(item);
    if (size) floor.push({ x: item.xM, y: item.yM, ...reach(size.lengthM, size.widthM, item.yawDeg) });
  }
  // Doors keep a clear metre on both sides, so nobody is seated in the way.
  for (const room of project.rooms) {
    if ((room.outline?.length ?? 0) >= 3) continue;
    for (const opening of room.openings) {
      if (opening.kind === 'window' || opening.sillM > 0.3) continue;
      const along = opening.offsetM + opening.widthM / 2;
      const across = opening.face === 'px' || opening.face === 'nx';
      const at = across
        ? { x: room.xM + (opening.face === 'px' ? room.lengthM : 0), y: room.yM + along }
        : { x: room.xM + along, y: room.yM + (opening.face === 'py' ? room.widthM : 0) };
      const half = opening.widthM / 2 + 0.05;
      floor.push({ ...at, hx: across ? DOOR_CLEAR_M : half, hy: across ? half : DOOR_CLEAR_M });
    }
  }
  for (const item of project.equipment) {
    const product = getProduct(item.catalogId);
    if (!product || product.mount === 'roof') continue;
    const size = equipmentSizeM(product);
    const box = { x: item.xM, y: item.yM, ...reach(size.lengthM, size.widthM, item.yawDeg) };
    ceiling.push(box);
    if (product.mount !== 'ceiling' && item.zM < (rooms.get(item.roomId ?? '')?.zM ?? 0) + 1.8) floor.push(box);
  }
  for (const run of project.ducts ?? []) {
    if (ductViewOf(run) !== 'plan') continue;
    for (let i = 1; i < run.points.length; i += 1) {
      const a = run.points[i - 1];
      const b = run.points[i];
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.4));
      for (let k = 0; k <= steps; k += 1) ceiling.push({ x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps, hx: run.widthM / 2, hy: run.widthM / 2 });
    }
  }
  return { floor, ceiling };
}

/** Turn an appliance half round when its front would face a wall right behind it: the plan does not say which side is the front. */
export function facing(item: LoadItem, width: number, loop: { x: number; y: number }[] | null): number {
  const yaw = (item.yawDeg * Math.PI) / 180;
  if (!loop) return yaw;
  const off = width / 2 + 0.3;
  const front = { x: item.xM + Math.sin(yaw) * off, y: item.yM - Math.cos(yaw) * off };
  const back = { x: item.xM - Math.sin(yaw) * off, y: item.yM + Math.cos(yaw) * off };
  return !pointInOutline(loop, front.x, front.y) && pointInOutline(loop, back.x, back.y) ? yaw + Math.PI : yaw;
}

export interface Seat {
  x: number;
  y: number;
  yaw: number;
  /** Seat height above a chair's, for stools. */
  lift?: number;
}

/** How a kind of person is drawn: what they do, the furniture of one group, and where each of them is in it. */
interface Group {
  pose: Pose;
  /** Plan size of one group, people included, and the way kept clear round it when several are laid out. */
  w: number;
  d: number;
  aisle: number;
  furniture: { kind: Furniture; x: number; y: number; yaw: number; length?: number }[];
  seats: Seat[];
  /** What it stands on, when that is not all of w by d: a bar has a way through for its staff. */
  boxes?: { x: number; y: number; hx: number; hy: number }[];
  /** Turn each group its own way (people on their feet). */
  turn?: boolean;
}

export const SEATING_LABEL: Record<LoadSeating, string> = {
  'tables-4': 'Tables of four',
  'tables-2': 'Tables of two',
  booths: 'Booths',
  bar: 'Bar counter',
  bench: 'Waiting benches',
  rows: 'Auditorium rows',
  desks: 'Desks',
  workbench: 'Workbenches',
  standing: 'Standing',
};

export const OUTFIT_LABEL: Record<Outfit, string> = {
  casual: 'Everyday clothes',
  service: 'Service staff',
  kitchen: 'Kitchen uniform',
  office: 'Office clothes',
  heavy: 'Work gear and hard hat',
};

const useOf = (room: Room | undefined) => `${room?.use ?? ''}`;

/** How people sit, when the user has not said: by what they do and the space they are in. */
export function seatingOf(item: LoadItem, room: Room | undefined): LoadSeating {
  if (item.seating) return item.seating;
  const use = useOf(room);
  switch (item.loadId) {
    case 'people-restaurant':
      return /bar|lounge/i.test(use) ? 'bar' : item.quantity <= 2 ? 'tables-2' : 'tables-4';
    case 'people-theater':
      return /auditorium|theater|theatre|cinema|worship|lecture|assembly/i.test(use) ? 'rows' : 'bench';
    case 'people-seated-light':
    case 'people-office':
      return 'desks';
    case 'people-bench':
      return 'workbench';
    default:
      return 'standing';
  }
}

/** Does it turn with the load? Several people on their feet face their own ways, and desks stay square to the room. */
export function seatingTurns(item: LoadItem, rooms: readonly Room[]): boolean {
  const seating = seatingOf(item, rooms.find(room => room.id === item.roomId));
  return seating === 'standing' ? item.quantity === 1 : seating !== 'desks';
}

/** What people wear, when the user has not said: by what they do and the space they are in. */
export function outfitOf(item: LoadItem, room: Room | undefined): Outfit {
  if (item.outfit) return item.outfit;
  const use = useOf(room);
  if (/kitchen|hot line|prep|dish/i.test(use)) return 'kitchen';
  if (item.loadId === 'people-heavy') return 'heavy';
  // Guests sit; someone on their feet in a dining room or a bar works there.
  if (/dining|bar|lounge|cafeteria/i.test(use) && seatingOf(item, room) === 'standing') return 'service';
  return 'casual';
}

const TABLE = (kind: 'table-4' | 'table-2'): Group => {
  const xs = kind === 'table-4' ? [-0.3, 0.3] : [0];
  const seats = xs.flatMap(x => [{ x, y: -0.62, yaw: Math.PI }, { x, y: 0.62, yaw: 0 }]);
  return { pose: 'sit', w: kind === 'table-4' ? 1.2 : 0.75, d: 1.75, aisle: AISLE_M, seats, furniture: [{ kind, x: 0, y: 0, yaw: 0 }, ...seats.map(seat => ({ kind: 'chair' as const, ...seat }))] };
};
const TABLE_4 = TABLE('table-4');
const TABLE_2 = TABLE('table-2');

const BOOTH: Group = {
  pose: 'sit',
  w: 1.15,
  d: 1.8,
  aisle: 0,
  seats: [-0.27, 0.27].flatMap(x => [{ x, y: -0.6, yaw: Math.PI }, { x, y: 0.6, yaw: 0 }]),
  furniture: [{ kind: 'booth', x: 0, y: 0, yaw: 0 }],
};

/** A bar seen from its guests: stools, the counter, the way behind it for the staff, and the back bar. */
function barGroup(stools: number): Group {
  const L = stools * STOOL_M + 0.15;
  const seats = Array.from({ length: stools }, (_, index) => ({ x: (index - (stools - 1) / 2) * STOOL_M, y: -1.2, yaw: Math.PI, lift: 0.3 }));
  return {
    pose: 'sit',
    w: L,
    d: 2.7,
    aisle: 0,
    seats,
    furniture: [{ kind: 'bar-counter', x: 0, y: -0.62, yaw: 0, length: L }, { kind: 'bar-back', x: 0, y: 1.08, yaw: 0, length: L }, ...seats.map(({ x, y, yaw }) => ({ kind: 'stool' as const, x, y, yaw }))],
    boxes: [{ x: 0, y: -0.87, hx: L / 2, hy: 0.62 }, { x: 0, y: 1.08, hx: L / 2, hy: 0.28 }],
  };
}

function benchGroup(seats: number): Group {
  const L = seats * BENCH_SEAT_M + 0.06;
  return { pose: 'watch', w: L, d: 0.75, aisle: 0.5, furniture: [{ kind: 'wait-bench', x: 0, y: 0, yaw: 0, length: L }], seats: Array.from({ length: seats }, (_, index) => ({ x: (index - (seats - 1) / 2) * BENCH_SEAT_M, y: 0, yaw: 0 })) };
}

const DESK_CELL = { w: 1.8, d: 1.9 };
const DESK_AT = { x: 0, y: 0.4 };
const DESK_SEAT: Seat = { x: 0, y: -0.2, yaw: Math.PI };

function groupOf(item: LoadItem, people: number, room: Room | undefined): Group {
  const on = (w: number, pose: Pose): Group => ({ pose, w, d: w, aisle: 0, furniture: [], seats: [{ x: 0, y: 0, yaw: 0 }], turn: true });
  const kitchen = outfitOf(item, room) === 'kitchen';
  const longest = room ? Math.max(room.lengthM, room.widthM) - 1.2 : 8;
  switch (seatingOf(item, room)) {
    case 'tables-4':
      return TABLE_4;
    case 'tables-2':
      return TABLE_2;
    case 'booths':
      return BOOTH;
    case 'bar':
      return barGroup(Math.max(1, Math.min(people, 12, Math.floor(longest / STOOL_M))));
    case 'bench':
      return benchGroup(Math.max(1, Math.min(people, 6, Math.floor(longest / BENCH_SEAT_M))));
    case 'rows':
      return { pose: 'watch', w: 0.62, d: 1.0, aisle: 0, furniture: [{ kind: 'theater-seat', x: 0, y: 0, yaw: Math.PI }], seats: [{ x: 0, y: 0, yaw: Math.PI }] };
    case 'desks':
      return { pose: 'sit', ...DESK_CELL, aisle: 0, furniture: [{ kind: 'desk', ...DESK_AT, yaw: 0 }, { kind: 'office-chair', ...DESK_SEAT }], seats: [DESK_SEAT] };
    case 'workbench':
      return { pose: 'work', w: 1.6, d: 1.5, aisle: 0, furniture: [{ kind: 'bench', x: 0, y: 0.2, yaw: 0 }], seats: [{ x: 0, y: -0.36, yaw: Math.PI }] };
    default:
      if (item.loadId === 'people-walking' || item.loadId === 'people-machine') return on(1, 'walk');
      if (item.loadId === 'people-heavy') return on(1.1, 'work');
      return on(0.95, kitchen ? 'work' : 'stand');
  }
}

/** A mix of people, the same each time. */
const variantOf = (n: number) => (n * 5 + Math.floor(n / PEOPLE_VARIANTS)) % PEOPLE_VARIANTS;

/** The fixture drawn, when the user has not said: by the kind of space the lighting is for. */
const fixtureFor = (loadId: string): Fixture => (/dining|breakroom/.test(loadId) ? 'pendant' : /restroom|storage-small/.test(loadId) ? 'disc' : 'troffer');
export const FIXTURE: Record<Fixture, { pitch: number; hx: number; hy: number }> = {
  troffer: { pitch: 2.6, hx: 0.61, hy: 0.31 },
  pendant: { pitch: 2.4, hx: 0.2, hy: 0.2 },
  disc: { pitch: 1.8, hx: 0.2, hy: 0.2 },
};

export const FIXTURE_LABEL: Record<Fixture, string> = { troffer: 'Panels, 2 × 4 ft', pendant: 'Pendants', disc: 'Round ceiling lights' };

export const fixtureOf = (item: LoadItem): Fixture => item.lights?.fixture ?? fixtureFor(item.loadId);

interface LightSpot extends Spot {
  cell: string;
  /** Its place on the grid, before anything moved it. */
  gridX: number;
  gridY: number;
}

/** Fixtures on an even grid over the room, each moved aside a little when a diffuser, hood or duct is in its way. */
function lightSpots(item: LoadItem, loop: Spot[], blocks: readonly Block[]): LightSpot[] {
  const { pitch, hx, hy } = FIXTURE[fixtureOf(item)];
  const lights = item.lights;
  const xs = loop.map(p => p.x);
  const ys = loop.map(p => p.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const L = Math.max(...xs) - x0;
  const W = Math.max(...ys) - y0;
  let columns = lights?.columns ?? Math.max(1, Math.round(L / pitch));
  let rows = lights?.rows ?? Math.max(1, Math.round(W / pitch));
  while (columns * rows > MOST_LIGHTS) {
    if (columns >= rows) columns -= 1;
    else rows -= 1;
  }
  const found: LightSpot[] = [];
  for (let i = 0; i < columns; i += 1) {
    for (let j = 0; j < rows; j += 1) {
      const at = { x: x0 + (L * (i + 0.5)) / columns, y: y0 + (W * (j + 0.5)) / rows };
      const cell = `${i},${j}`;
      const by = lights?.moved?.[cell];
      if (by && pointInOutline(loop, at.x + by[0], at.y + by[1])) {
        found.push({ x: at.x + by[0], y: at.y + by[1], cell, gridX: at.x, gridY: at.y });
        continue;
      }
      const spot = [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6], [0.6, 0.6], [-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]]
        .map(([dx, dy]) => ({ x: at.x + dx, y: at.y + dy, hx: hx + 0.05, hy: hy + 0.05 }))
        .find(box => fits(loop, box) && !blocks.some(block => overlaps(block, box)));
      // A grid the user asked for is drawn whole, whatever is in its way.
      if (!spot && (lights?.columns || lights?.rows) && fits(loop, { ...at, hx, hy })) found.push({ ...at, cell, gridX: at.x, gridY: at.y });
      if (spot) found.push({ x: spot.x, y: spot.y, cell, gridX: at.x, gridY: at.y });
    }
  }
  return found.sort((a, b) => Math.hypot(a.x - item.xM, a.y - item.yM) - Math.hypot(b.x - item.xM, b.y - item.yM));
}

/** One thing a load puts in the room. */
export type LoadPlaced = { x: number; y: number; yaw: number; lift?: number } & (
  | { k: 'person'; variant: number; pose: Pose; outfit: Outfit }
  | { k: 'furniture'; kind: Furniture; length?: number }
  | { k: 'light'; fixture: Fixture; cell: string; gridX: number; gridY: number }
);

export const isDeskPerson = (item: LoadItem, room: Room | undefined) => item.loadId.startsWith('people-') && seatingOf(item, room) === 'desks';
export const isWorkstation = (item: LoadItem) => item.loadId === 'plug-office-laptop' || item.loadId === 'plug-office-desktop';

/** What each people, lighting and office load puts where. Appliances are not here: they have a place of their own. */
export function layoutLoads(project: Project): Map<string, LoadPlaced[]> {
  const loads = project.loads ?? [];
  const made = new Map<string, LoadPlaced[]>();
  if (loads.length === 0) return made;
  const rooms = new Map(project.rooms.map(room => [room.id, room]));
  const roomOf = (item: LoadItem) => (item.roomId ? rooms.get(item.roomId) : undefined);
  const { floor: floorBlocks, ceiling } = blocksOf(project);
  const loops = new Map<string, Spot[]>();
  const loopOf = (room: Room | undefined): Spot[] | null => {
    if (!room) return null;
    if (!loops.has(room.id)) loops.set(room.id, roomLoop(room));
    return loops.get(room.id)!;
  };
  const put = (list: LoadPlaced[], part: LoadPlaced, spot: Spot, turn: number) => {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    list.push({ ...part, x: spot.x + part.x * c - part.y * s, y: spot.y + part.x * s + part.y * c, yaw: part.yaw + turn });
  };
  const peopleIn = (item: LoadItem) => Math.min(MOST_PEOPLE, Math.max(0, Math.round(item.quantity)));
  const isPeople = (item: LoadItem, product: LoadProduct | undefined) => !!product && product.basis === 'person' && peopleIn(item) > 0;

  // Desks are shared: office people sit at the workstations of an area plug load in the same room.
  const desks = new Map<string, { spots: Spot[]; stations: number; seated: number; placed: number }>();
  const desksOf = (room: Room) => {
    const known = desks.get(room.id);
    if (known) return known;
    const here = loads.filter(item => item.roomId === room.id);
    const people = here.filter(item => isDeskPerson(item, room)).reduce((sum, item) => sum + peopleIn(item), 0);
    const stations = here.some(isWorkstation) ? Math.min(MOST_DESKS, Math.max(1, Math.round(roomAreaM2(room) / M2_PER_WORKSTATION))) : 0;
    const anchor = here.find(item => isDeskPerson(item, room)) ?? here.find(isWorkstation)!;
    const spots = places(Math.max(people, stations), DESK_CELL.w, DESK_CELL.d, { x: anchor.xM, y: anchor.yM }, loopOf(room), floorBlocks);
    spots.forEach(spot => floorBlocks.push({ ...spot, hx: DESK_CELL.w / 2, hy: DESK_CELL.d / 2 }));
    const result = { spots, stations: Math.min(stations, spots.length), seated: 0, placed: 0 };
    desks.set(room.id, result);
    return result;
  };

  /** Kitchen staff face the nearest appliance within reach. */
  const appliances = loads.filter(item => loadPlanSize(item));
  const toward = (spot: Spot): number | null => {
    const near = appliances.map(item => ({ dx: item.xM - spot.x, dy: item.yM - spot.y })).sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy))[0];
    return near && Math.hypot(near.dx, near.dy) < 2.2 ? Math.atan2(near.dx, -near.dy) : null;
  };

  const seat = (item: LoadItem, group: Group, spots: readonly Spot[], outfit: Outfit, turnOf: (spot: Spot, index: number) => number) => {
    const list: LoadPlaced[] = [];
    const size = group.seats.length;
    const people = peopleIn(item);
    spots.forEach((spot, index) => {
      const turn = turnOf(spot, index);
      const c = Math.cos(turn);
      const s = Math.sin(turn);
      for (const box of group.boxes ?? [{ x: 0, y: 0, hx: group.w / 2, hy: group.d / 2 }]) {
        const half = group.turn ? { hx: box.hx, hy: box.hy } : reach(box.hx * 2, box.hy * 2, (turn * 180) / Math.PI);
        floorBlocks.push({ x: spot.x + box.x * c - box.y * s, y: spot.y + box.x * s + box.y * c, ...half });
      }
      group.furniture.forEach(part => put(list, { ...part, k: 'furniture' }, spot, turn));
      group.seats.slice(0, Math.max(0, people - index * size)).forEach((at, k) => put(list, { ...at, k: 'person', variant: variantOf(index * size + k + item.id.charCodeAt(item.id.length - 1)), pose: group.pose, outfit }, spot, turn));
    });
    made.set(item.id, list);
  };

  // One group stands where the user put it; everyone else is laid out round those.
  const later: LoadItem[] = [];
  for (const item of loads) {
    const room = roomOf(item);
    if (!isPeople(item, getLoadProduct(item.loadId)) || (isDeskPerson(item, room) && room)) {
      later.push(item);
      continue;
    }
    const group = groupOf(item, peopleIn(item), room);
    if (group.furniture.length > 0 && peopleIn(item) <= group.seats.length) seat(item, group, [{ x: item.xM, y: item.yM }], outfitOf(item, room), () => (item.yawDeg * Math.PI) / 180);
    else if (group.turn && peopleIn(item) === 1) {
      const outfit = outfitOf(item, room);
      seat(item, group, [{ x: item.xM, y: item.yM }], outfit, spot => (item.yawDeg ? (item.yawDeg * Math.PI) / 180 : (outfit === 'kitchen' && toward(spot)) || 0));
    }
    else later.push(item);
  }

  for (const item of later) {
    const product = getLoadProduct(item.loadId);
    const room = roomOf(item);
    const loop = loopOf(room);
    if (isPeople(item, product)) {
      const people = peopleIn(item);
      const group = groupOf(item, people, room);
      const outfit = outfitOf(item, room);
      if (isDeskPerson(item, room) && room) {
        const shared = desksOf(room);
        const list: LoadPlaced[] = [];
        shared.spots.slice(shared.seated, shared.seated + people).forEach((spot, index) => {
          if (shared.seated + index >= shared.stations) group.furniture.forEach(part => put(list, { ...part, k: 'furniture' }, spot, 0));
          put(list, { ...DESK_SEAT, k: 'person', variant: variantOf(index), pose: group.pose, outfit }, spot, 0);
        });
        shared.seated += Math.min(people, Math.max(0, shared.spots.length - shared.seated));
        made.set(item.id, list);
        continue;
      }
      const yaw = group.turn ? 0 : item.yawDeg;
      const cell = reach(group.w + group.aisle, group.d + group.aisle, yaw);
      const spots = places(Math.ceil(people / group.seats.length), cell.hx * 2, cell.hy * 2, { x: item.xM, y: item.yM }, loop, floorBlocks);
      // Always show someone, even where nothing fits.
      if (spots.length === 0) spots.push({ x: item.xM, y: item.yM });
      seat(item, group, spots, outfit, (spot, index) =>
        group.turn ? (outfit === 'kitchen' && toward(spot)) || ((index * 5 + (item.id.charCodeAt(item.id.length - 1) % 8)) % 8) * (Math.PI / 4) : (yaw * Math.PI) / 180,
      );
    } else if (product && room && isWorkstation(item)) {
      const shared = desksOf(room);
      const list: LoadPlaced[] = [];
      shared.spots.slice(shared.placed, shared.stations).forEach(spot => {
        put(list, { k: 'furniture', kind: item.loadId === 'plug-office-desktop' ? 'desk-desktop' : 'desk-laptop', ...DESK_AT, yaw: 0 }, spot, 0);
        put(list, { k: 'furniture', kind: 'office-chair', ...DESK_SEAT }, spot, 0);
      });
      shared.placed += list.length / 2;
      made.set(item.id, list);
    } else if (product && room && loop && product.category === 'lighting') {
      const fixture = fixtureOf(item);
      const spots = lightSpots(item, loop, ceiling);
      spots.forEach(spot => ceiling.push({ ...spot, hx: FIXTURE[fixture].hx, hy: FIXTURE[fixture].hy }));
      made.set(item.id, spots.map(spot => ({ k: 'light', fixture, ...spot, yaw: 0 })));
    }
  }
  return made;
}
