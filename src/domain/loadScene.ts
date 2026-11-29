/**
 * Internal loads in the 3D view. An appliance is drawn as what it is (`loadModels.ts`), in its own size and place, with
 * a thin line round it on the floor in its category colour. People, lights and office loads per area have no size or
 * exact place in the project: people are drawn one by one, sitting at tables or desks or standing, spread out from the
 * plan's marker; lights as fixtures under the ceiling; area plug loads as workstations. Where those stand is an
 * illustration. The numbers stay the load's own.
 */
import { equipmentSizeM, getProduct } from './catalog';
import { ductViewOf } from './ducts';
import { getLoadProduct, LOAD_CATEGORY_COLOR, type LoadProduct } from './loadCatalog';
import { loadLabel, loadPlanSize, roomAreaM2 } from './loads';
import { applianceModel, fixtureModel, furnitureModel, outlineModel, PEOPLE_VARIANTS, personModel, standHeight, standModel, type Fixture, type Furniture, type Outfit, type Pose } from './loadModels';
import type { SceneLabel, ScenePiece, Vec3 } from './scene3d';
import type { LoadItem, Project, Room, Selection } from './types';
import type { UnitModel } from './unitModels';
import { LABEL_PRIORITY } from './viewRules';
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

type Copy = { at: Vec3; yaw: number };

/** People and workstations drawn for one load at most; lights per room at most. */
const MOST_PEOPLE = 200;
const MOST_DESKS = 60;
const MOST_LIGHTS = 60;
/** One workstation per 11.6 m² (ASHRAE Fundamentals 2025, Ch. 18, Table 14, as the catalogue notes say). */
const M2_PER_WORKSTATION = 11.6;
const WALL_GAP_M = 0.12;

/** Plan half-sizes of a turned rectangle. */
function reach(length: number, width: number, yawDeg: number): { hx: number; hy: number } {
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
function facing(item: LoadItem, width: number, loop: Spot[] | null): number {
  const yaw = (item.yawDeg * Math.PI) / 180;
  if (!loop) return yaw;
  const off = width / 2 + 0.3;
  const front = { x: item.xM + Math.sin(yaw) * off, y: item.yM - Math.cos(yaw) * off };
  const back = { x: item.xM - Math.sin(yaw) * off, y: item.yM + Math.cos(yaw) * off };
  return !pointInOutline(loop, front.x, front.y) && pointInOutline(loop, back.x, back.y) ? yaw + Math.PI : yaw;
}

interface Seat {
  x: number;
  y: number;
  yaw: number;
}

/** How a kind of person is drawn: what they do, the furniture of one group, and where each of them is in it. */
interface Group {
  pose: Pose;
  outfit: Outfit;
  w: number;
  d: number;
  furniture: { kind: Furniture; x: number; y: number; yaw: number }[];
  seats: Seat[];
  /** Turn each group its own way (people on their feet). */
  turn?: boolean;
}

const TABLE_4: Pick<Group, 'w' | 'd' | 'furniture' | 'seats'> = (() => {
  const seats = [-0.3, 0.3].flatMap(x => [{ x, y: -0.62, yaw: Math.PI }, { x, y: 0.62, yaw: 0 }]);
  return { w: 1.5, d: 2.1, seats, furniture: [{ kind: 'table-4', x: 0, y: 0, yaw: 0 }, ...seats.map(seat => ({ kind: 'chair' as const, ...seat }))] };
})();

const TABLE_2: Pick<Group, 'w' | 'd' | 'furniture' | 'seats'> = (() => {
  const seats = [{ x: 0, y: -0.62, yaw: Math.PI }, { x: 0, y: 0.62, yaw: 0 }];
  return { w: 1.05, d: 2.1, seats, furniture: [{ kind: 'table-2', x: 0, y: 0, yaw: 0 }, ...seats.map(seat => ({ kind: 'chair' as const, ...seat }))] };
})();

const DESK_CELL = { w: 1.8, d: 1.9 };
const DESK_AT = { x: 0, y: 0.4 };
const DESK_SEAT: Seat = { x: 0, y: -0.2, yaw: Math.PI };

function groupOf(product: LoadProduct, room: Room | undefined): Group {
  const use = room?.use ?? '';
  const kitchen = /kitchen|hot line|prep|dish/i.test(use);
  const outfit: Outfit = kitchen ? 'kitchen' : 'casual';
  switch (product.id) {
    case 'people-restaurant':
      return { pose: 'sit', outfit: 'casual', ...(/bar|lounge/i.test(use) ? TABLE_2 : TABLE_4) };
    case 'people-theater':
      return { pose: 'watch', outfit: 'casual', w: 0.62, d: 1.0, furniture: [{ kind: 'theater-seat', x: 0, y: 0, yaw: Math.PI }], seats: [{ x: 0, y: 0, yaw: Math.PI }] };
    case 'people-seated-light':
    case 'people-office':
      return { pose: 'sit', outfit, ...DESK_CELL, furniture: [{ kind: 'desk', ...DESK_AT, yaw: 0 }, { kind: 'office-chair', ...DESK_SEAT }], seats: [DESK_SEAT] };
    case 'people-bench':
      return { pose: 'work', outfit, w: 1.6, d: 1.5, furniture: [{ kind: 'bench', x: 0, y: 0.2, yaw: 0 }], seats: [{ x: 0, y: -0.36, yaw: Math.PI }] };
    case 'people-walking':
    case 'people-machine':
      return { pose: 'walk', outfit, w: 1, d: 1, furniture: [], seats: [{ x: 0, y: 0, yaw: 0 }], turn: true };
    case 'people-heavy':
      return { pose: 'work', outfit: 'heavy', w: 1.1, d: 1.1, furniture: [], seats: [{ x: 0, y: 0, yaw: 0 }], turn: true };
    default:
      return { pose: kitchen ? 'work' : 'stand', outfit, w: 0.95, d: 0.95, furniture: [], seats: [{ x: 0, y: 0, yaw: 0 }], turn: true };
  }
}

/** A mix of people, the same each time. */
const variantOf = (n: number) => (n * 5 + Math.floor(n / PEOPLE_VARIANTS)) % PEOPLE_VARIANTS;

const fixtureFor = (loadId: string): Fixture => (/dining|breakroom/.test(loadId) ? 'pendant' : /restroom|storage-small/.test(loadId) ? 'disc' : 'troffer');
const FIXTURE: Record<Fixture, { pitch: number; hx: number; hy: number }> = {
  troffer: { pitch: 2.6, hx: 0.61, hy: 0.31 },
  pendant: { pitch: 2.4, hx: 0.2, hy: 0.2 },
  disc: { pitch: 1.8, hx: 0.2, hy: 0.2 },
};

/** A pendant's length, and how high its lower edge hangs over the floor at least. */
const PENDANT_DROP_M = 0.83;
const PENDANT_CLEAR_M = 2;

/** Fixtures on an even grid over the room, each moved aside a little when a diffuser, hood or duct is in its way. */
function lightSpots(fixture: Fixture, loop: Spot[], blocks: readonly Block[], anchor: Spot): Spot[] {
  const { pitch, hx, hy } = FIXTURE[fixture];
  const xs = loop.map(p => p.x);
  const ys = loop.map(p => p.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const L = Math.max(...xs) - x0;
  const W = Math.max(...ys) - y0;
  let columns = Math.max(1, Math.round(L / pitch));
  let rows = Math.max(1, Math.round(W / pitch));
  while (columns * rows > MOST_LIGHTS) {
    if (columns >= rows) columns -= 1;
    else rows -= 1;
  }
  const found: Spot[] = [];
  for (let i = 0; i < columns; i += 1) {
    for (let j = 0; j < rows; j += 1) {
      const at = { x: x0 + (L * (i + 0.5)) / columns, y: y0 + (W * (j + 0.5)) / rows };
      const spot = [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6], [0.6, 0.6], [-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6]]
        .map(([dx, dy]) => ({ x: at.x + dx, y: at.y + dy, hx: hx + 0.05, hy: hy + 0.05 }))
        .find(box => fits(loop, box) && !blocks.some(block => overlaps(block, box)));
      if (spot) found.push({ x: spot.x, y: spot.y });
    }
  }
  return found.sort((a, b) => Math.hypot(a.x - anchor.x, a.y - anchor.y) - Math.hypot(b.x - anchor.x, b.y - anchor.y));
}

export function addLoads(pieces: ScenePiece[], labels: SceneLabel[], project: Project, slabM: number, hung: ReadonlyMap<string, number>): void {
  const loads = project.loads ?? [];
  if (loads.length === 0) return;
  const rooms = new Map(project.rooms.map(room => [room.id, room]));
  const { floor: floorBlocks, ceiling } = blocksOf(project);
  const loops = new Map<string, Spot[]>();
  const loopOf = (room: Room | undefined): Spot[] | null => {
    if (!room) return null;
    if (!loops.has(room.id)) loops.set(room.id, roomLoop(room));
    return loops.get(room.id)!;
  };

  // Desks are shared: office people sit at the workstations of an area plug load in the same room.
  const isDeskPerson = (item: LoadItem) => item.loadId === 'people-office' || item.loadId === 'people-seated-light';
  const isWorkstation = (item: LoadItem) => item.loadId === 'plug-office-laptop' || item.loadId === 'plug-office-desktop';
  const desks = new Map<string, { spots: Spot[]; stations: number; seated: number; placed: number }>();
  const desksOf = (room: Room) => {
    const known = desks.get(room.id);
    if (known) return known;
    const here = loads.filter(item => item.roomId === room.id);
    const people = here.filter(isDeskPerson).reduce((sum, item) => sum + Math.min(MOST_PEOPLE, Math.max(0, Math.round(item.quantity))), 0);
    const stations = here.some(isWorkstation) ? Math.min(MOST_DESKS, Math.max(1, Math.round(roomAreaM2(room) / M2_PER_WORKSTATION))) : 0;
    const anchor = here.find(isDeskPerson) ?? here.find(isWorkstation)!;
    const spots = places(Math.max(people, stations), DESK_CELL.w, DESK_CELL.d, { x: anchor.xM, y: anchor.yM }, loopOf(room), floorBlocks);
    spots.forEach(spot => floorBlocks.push({ ...spot, hx: DESK_CELL.w / 2, hy: DESK_CELL.d / 2 }));
    const made = { spots, stations: Math.min(stations, spots.length), seated: 0, placed: 0 };
    desks.set(room.id, made);
    return made;
  };

  /** Kitchen staff face the nearest appliance within reach. */
  const appliances = loads.filter(item => loadPlanSize(item));
  const toward = (spot: Spot): number | null => {
    const near = appliances.map(item => ({ dx: item.xM - spot.x, dy: item.yM - spot.y })).sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy))[0];
    return near && Math.hypot(near.dx, near.dy) < 2.2 ? Math.atan2(near.dx, -near.dy) : null;
  };

  for (const item of loads) {
    const product = getLoadProduct(item.loadId);
    const color = product ? LOAD_CATEGORY_COLOR[product.category] : '#7a7f85';
    const room = item.roomId ? rooms.get(item.roomId) : undefined;
    const base = (room?.zM ?? 0) + slabM;
    const loop = loopOf(room);
    const pick: Selection = { kind: 'load', id: item.id };
    const common = { category: 'loads' as const, color, pick };
    let labelAt: Vec3 = [item.xM, item.yM, base + 0.35];
    let count = 0;
    /** Copies of one model, drawn together. */
    const draw = (model: UnitModel, copies: Copy[], extra: { noShadow?: boolean } = {}) => {
      if (copies.length === 0) return;
      count += 1;
      pieces.push({ ...common, ...extra, key: `load:${item.id}:${count}`, shape: 'model', at: copies[0].at, yaw: copies[0].yaw, model, ...(copies.length > 1 ? { copies } : {}) });
    };
    const byModel = new Map<UnitModel, Copy[]>();
    const add = (model: UnitModel, spot: Spot, part: Seat, turn: number) => {
      const c = Math.cos(turn);
      const s = Math.sin(turn);
      if (!byModel.has(model)) byModel.set(model, []);
      byModel.get(model)!.push({ at: [spot.x + part.x * c - part.y * s, spot.y + part.x * s + part.y * c, base], yaw: part.yaw + turn });
    };
    const flush = () => byModel.forEach((copies, model) => draw(model, copies));

    const planSize = loadPlanSize(item);
    const heightM = planSize?.heightM ?? product?.size?.heightM ?? 0.9;
    const appliance = product ? applianceModel(product, planSize ? { lengthM: planSize.lengthM, widthM: planSize.widthM, heightM } : null) : null;
    const quantity = Math.max(0, Math.round(item.quantity));

    if (product && appliance) {
      const { L, W, H } = appliance.size;
      const yaw = facing(item, W, loop);
      let lift = standHeight(product, H);
      if (lift > 0) {
        // On whatever it was dropped on, else on a plain table.
        const under = loads.find(other => {
          const size = other.id === item.id ? null : loadPlanSize(other);
          const otherProduct = size ? getLoadProduct(other.loadId) : undefined;
          if (!size || !otherProduct || standHeight(otherProduct, size.heightM ?? 0.9) > 0) return false;
          const half = reach(size.lengthM, size.widthM, other.yawDeg);
          return Math.abs(other.xM - item.xM) < half.hx && Math.abs(other.yM - item.yM) < half.hy;
        });
        if (under) lift = under.heightM ?? 0.9;
        else draw(standModel(product.category === 'plug' && lift < 0.8 ? 'desk' : 'kitchen', Math.max(L + 0.04, 0.5), Math.max(W + 0.04, 0.5), lift), [{ at: [item.xM, item.yM, base], yaw }]);
      }
      if (planSize) draw(outlineModel(L, W), [{ at: [item.xM, item.yM, base], yaw }]);
      draw(appliance.model, [{ at: [item.xM, item.yM, base + lift], yaw }]);
      labelAt = [item.xM, item.yM, base + lift + H + 0.3];
    } else if (product && product.basis === 'person' && quantity > 0) {
      const group = groupOf(product, room);
      const people = Math.min(MOST_PEOPLE, quantity);
      const top = group.pose === 'sit' || group.pose === 'watch' ? 1.45 : 1.85;
      if (isDeskPerson(item) && room) {
        const shared = desksOf(room);
        const mine = shared.spots.slice(shared.seated, shared.seated + people);
        mine.forEach((spot, index) => {
          if (shared.seated + index >= shared.stations) group.furniture.forEach(part => add(furnitureModel(part.kind), spot, part, 0));
          add(personModel(variantOf(index), group.pose, group.outfit), spot, DESK_SEAT, 0);
        });
        shared.seated += mine.length;
        if (mine[0]) labelAt = [mine[0].x, mine[0].y, base + top + 0.3];
      } else {
        const size = group.seats.length;
        const spots = places(Math.ceil(people / size), group.w, group.d, { x: item.xM, y: item.yM }, loop, floorBlocks);
        // Always show someone, even where nothing fits.
        if (spots.length === 0) spots.push({ x: item.xM, y: item.yM });
        spots.forEach((spot, index) => {
          floorBlocks.push({ ...spot, hx: group.w / 2, hy: group.d / 2 });
          const turn = group.turn ? (group.outfit === 'kitchen' && toward(spot)) || ((index * 5 + (item.id.charCodeAt(item.id.length - 1) % 8)) % 8) * (Math.PI / 4) : 0;
          group.furniture.forEach(part => add(furnitureModel(part.kind), spot, part, turn));
          group.seats.slice(0, people - index * size).forEach((seat, k) => add(personModel(variantOf(index * size + k), group.pose, group.outfit), spot, seat, turn));
        });
        labelAt = [spots[0].x, spots[0].y, base + top + 0.3];
      }
      flush();
    } else if (product && room && isWorkstation(item)) {
      const shared = desksOf(room);
      const mine = shared.spots.slice(shared.placed, shared.stations);
      mine.forEach(spot => {
        add(furnitureModel(item.loadId === 'plug-office-desktop' ? 'desk-desktop' : 'desk-laptop'), spot, { ...DESK_AT, yaw: 0 }, 0);
        add(furnitureModel('office-chair'), spot, DESK_SEAT, 0);
      });
      shared.placed += mine.length;
      if (mine[0]) labelAt = [mine[0].x, mine[0].y, base + 1.35];
      flush();
    } else if (product && room && loop && product.category === 'lighting') {
      const fixture = fixtureFor(item.loadId);
      const ceilingZ = hung.get(room.id);
      // In a hung ceiling troffers are recessed, and pendants keep clear of people's heads.
      const top =
        ceilingZ == null ? room.zM + room.heightM - slabM - 0.02 : fixture === 'troffer' ? ceilingZ + 0.056 : fixture === 'pendant' ? Math.max(ceilingZ, base + PENDANT_CLEAR_M + PENDANT_DROP_M) : ceilingZ;
      const spots = lightSpots(fixture, loop, ceiling, { x: item.xM, y: item.yM });
      draw(fixtureModel(fixture), spots.map(spot => ({ at: [spot.x, spot.y, top] as Vec3, yaw: 0 })), { noShadow: true });
      spots.forEach(spot => ceiling.push({ ...spot, hx: FIXTURE[fixture].hx, hy: FIXTURE[fixture].hy }));
      if (spots[0]) labelAt = [spots[0].x, spots[0].y, top - 1];
    } else if (planSize) {
      labelAt = [item.xM, item.yM, base + heightM + 0.3];
      count += 1;
      pieces.push({ ...common, key: `load:${item.id}`, shape: 'box', center: [item.xM, item.yM, base + heightM / 2], size: [planSize.lengthM, planSize.widthM, heightM], yaw: (item.yawDeg * Math.PI) / 180, fill: true, edges: true });
    }
    // Nothing to draw (no room, none of it, or no space for it): a marker on the floor, as on the plan.
    if (count === 0) pieces.push({ ...common, key: `load:${item.id}`, shape: 'puck', at: [item.xM, item.yM, base + 0.04], radius: 0.3, height: 0.08 });
    labels.push({ key: `load:${item.id}:label`, category: 'loads', text: loadLabel(item, product), at: labelAt, priority: LABEL_PRIORITY.load, detailOnly: true, pick });
  }
}
