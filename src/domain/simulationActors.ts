/**
 * Who and what moves in a simulation: people, the doors they go through, and vehicles. Each is a small script that says
 * which model to draw where at every moment. Only a picture: the people of the loads stay the people of the loads, and
 * passers-by and cars on a road are scenery.
 */
import { doorModel, type DoorLook } from './buildingScene';
import { openingEnds } from './doorSwing';
import { GAIT_FRAMES, GAIT_STRIDE_M, personModel, walkingModel, type Outfit, type Pose } from './loadModels';
import { findWay, isFree, navGrid, type NavGrid } from './navGrid';
import { CAR_COLORS, outdoorSeed } from './outdoor';
import type { Scene3D, ScenePiece, Vec3 } from './scene3d';
import { dice } from './simulation';
import type { OutdoorItem, Project } from './types';
import type { UnitModel } from './unitModels';
import { roomAt, walkWorld, type WalkWorld } from './walk';
import { pointInOutline } from './wallDraw';

type Point = { x: number; y: number };
type ModelPiece = Extract<ScenePiece, { shape: 'model' }>;

/** Where one model is drawn just now. */
export interface Pose3D {
  look: string;
  at: Vec3;
  yaw: number;
  /** Leaning about its own axis across, for a seated sway. */
  lean?: number;
}

/** A model that some actor may show, and how many at once. */
export interface LookNeed {
  key: string;
  model: UnitModel;
  color: string;
  category: 'loads' | 'openings' | 'site';
  most: number;
}

export interface Actor {
  step(dt: number, time: number): void;
  show(push: (pose: Pose3D) => void): void;
}

export interface Cast {
  actors: Actor[];
  looks: LookNeed[];
  /** Pieces the scene leaves out: the actors draw them. */
  hidden: Set<string>;
}

const WALK_M_S = 1.1;
const VISITORS = 3;
const ease = (from: number, to: number, share: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * share;

/** The models needed, and the most of each that are drawn together. */
class Looks {
  private readonly needs = new Map<string, LookNeed>();
  need(model: UnitModel, color: string, category: LookNeed['category'], count = 1): string {
    const key = `${model.key}|${color}`;
    const had = this.needs.get(key);
    if (had) had.most += count;
    else this.needs.set(key, { key, model, color, category, most: count });
    return key;
  }
  all(): LookNeed[] {
    return [...this.needs.values()];
  }
}

/** Someone who walks: the frames of a walk along a line, turning smoothly. */
class Walker {
  x: number;
  y: number;
  z: number;
  yaw: number;
  private way: Point[] = [];
  private leg = 0;
  private gone = 0;
  readonly frames: string[];

  constructor(looks: Looks, variant: number, outfit: Outfit, color: string, at: Vec3, yaw: number, readonly pace: number) {
    [this.x, this.y, this.z] = at;
    this.yaw = yaw;
    this.frames = Array.from({ length: GAIT_FRAMES }, (_, frame) => looks.need(walkingModel(variant, outfit, frame), color, 'loads'));
  }
  go(way: Point[]): void {
    this.way = way;
    this.leg = 0;
  }
  get walking(): boolean {
    return this.leg < this.way.length;
  }
  step(dt: number): void {
    let left = this.pace * dt;
    while (left > 0 && this.leg < this.way.length) {
      const to = this.way[this.leg];
      const dx = to.x - this.x;
      const dy = to.y - this.y;
      const far = Math.hypot(dx, dy);
      if (far < 0.02) {
        this.leg += 1;
        continue;
      }
      // People face −y of their own frame.
      this.yaw = ease(this.yaw, Math.atan2(dy, dx) + Math.PI / 2, 1 - Math.exp(-dt * 9));
      const move = Math.min(left, far);
      this.x += (dx / far) * move;
      this.y += (dy / far) * move;
      this.gone += move;
      left -= move;
      if (move >= far - 1e-6) this.leg += 1;
    }
  }
  pose(): Pose3D {
    const frame = Math.floor((this.gone / GAIT_STRIDE_M) * GAIT_FRAMES) % GAIT_FRAMES;
    return { look: this.frames[frame], at: [this.x, this.y, this.z], yaw: this.yaw };
  }
}

/** Someone seated or at one place: a slight sway and turn. */
class Idler implements Actor {
  private time = 0;
  constructor(private readonly look: string, private readonly at: Vec3, private readonly yaw: number, private readonly seed: number, private readonly busy: boolean) {}
  step(dt: number): void {
    this.time += dt;
  }
  show(push: (pose: Pose3D) => void): void {
    const t = this.time + this.seed * 7;
    const turn = this.busy ? 0.14 * Math.sin(t * 0.9) + 0.08 * Math.sin(t * 2.3) : 0.06 * Math.sin(t * 0.5) + 0.03 * Math.sin(t * 1.7);
    push({ look: this.look, at: this.at, yaw: this.yaw + turn, lean: 0.018 * Math.sin(t * 0.7) });
  }
}

/** Stands at a place, then walks somewhere and back, again and again. With no place of its own it only walks. */
class Rover implements Actor {
  private wait: number;
  private out = false;
  private time = 0;
  constructor(
    private readonly walker: Walker,
    private readonly still: string,
    private readonly home: { at: Point; yaw: number } | null,
    private readonly rest: [number, number],
    private readonly nextGoal: (from: Point) => Point[] | null,
    private readonly roll: () => number,
  ) {
    this.wait = roll() * rest[1];
  }
  step(dt: number): void {
    this.time += dt;
    const { walker } = this;
    if (walker.walking) {
      walker.step(dt);
      if (!walker.walking) this.wait = this.rest[0] + this.roll() * (this.rest[1] - this.rest[0]);
      return;
    }
    if (this.home && !this.out) walker.yaw = ease(walker.yaw, this.home.yaw, 1 - Math.exp(-dt * 5));
    this.wait -= dt;
    if (this.wait > 0) return;
    const way = this.home && this.out ? this.back() : this.nextGoal(walker);
    if (!way) {
      this.wait = 4;
      return;
    }
    this.out = !this.out;
    walker.go(way);
  }
  private way: ((from: Point, to: Point) => Point[] | null) | null = null;
  withWays(way: (from: Point, to: Point) => Point[] | null): this {
    this.way = way;
    return this;
  }
  private back(): Point[] | null {
    const way = this.way?.(this.walker, this.home!.at);
    return way ? [...way, this.home!.at] : null;
  }
  get at(): Point {
    return this.walker;
  }
  show(push: (pose: Pose3D) => void): void {
    if (this.walker.walking) push(this.walker.pose());
    else push({ look: this.still, at: [this.walker.x, this.walker.y, this.walker.z], yaw: this.walker.yaw + 0.05 * Math.sin(this.time * 1.1), lean: 0.015 * Math.sin(this.time * 0.8) });
  }
}

/** Goes back and forth along a set way, with a stop at each end. */
class Shuttle implements Actor {
  private wait: number;
  private forth = true;
  constructor(private readonly walker: Walker, private readonly still: string, private readonly way: Point[], private readonly stops: [number, number], start: number) {
    this.wait = start;
  }
  step(dt: number): void {
    if (this.walker.walking) {
      this.walker.step(dt);
      if (!this.walker.walking) this.wait = this.stops[this.forth ? 0 : 1];
      return;
    }
    this.wait -= dt;
    if (this.wait > 0) return;
    this.walker.go(this.forth ? this.way : [...this.way].reverse());
    this.forth = !this.forth;
  }
  get at(): Point {
    return this.walker;
  }
  show(push: (pose: Pose3D) => void): void {
    push(this.walker.walking ? this.walker.pose() : { look: this.still, at: [this.walker.x, this.walker.y, this.walker.z], yaw: this.walker.yaw });
  }
}

const DOOR_ANGLES = [0, 18, 36, 54, 72, 90];
const DOOR_NEAR_M = 1.25;

/** A door that opens for whoever comes near, and shuts behind them. */
class Door implements Actor {
  private open = 0;
  private readonly frames: string[];
  constructor(looks: Looks, private readonly piece: ModelPiece, look: DoorLook, private readonly people: readonly { at: Point }[]) {
    this.frames = DOOR_ANGLES.map(angle => looks.need(doorModel(look, angle), piece.color, 'openings'));
  }
  step(dt: number): void {
    const [x, y] = this.piece.at;
    const wanted = this.people.some(person => Math.hypot(person.at.x - x, person.at.y - y) < DOOR_NEAR_M) ? 1 : 0;
    this.open += Math.sign(wanted - this.open) * Math.min(Math.abs(wanted - this.open), dt * (wanted ? 2.2 : 1.1));
  }
  show(push: (pose: Pose3D) => void): void {
    push({ look: this.frames[Math.round(this.open * (DOOR_ANGLES.length - 1))], at: this.piece.at, yaw: this.piece.yaw });
  }
}

/** A vehicle that keeps its lane, over and over. */
class Vehicle implements Actor {
  private s: number;
  constructor(private readonly look: string, private readonly from: Point, private readonly dir: Point, private readonly length: number, start: number, private readonly speed: () => number) {
    this.s = start;
  }
  step(dt: number): void {
    this.s = (this.s + this.speed() * dt) % this.length;
  }
  show(push: (pose: Pose3D) => void): void {
    push({ look: this.look, at: [this.from.x + this.dir.x * this.s, this.from.y + this.dir.y * this.s, 0], yaw: Math.atan2(this.dir.y, this.dir.x) });
  }
}

/** A rotated rectangle's own frame. */
function local(item: OutdoorItem, x: number, y: number): { u: number; v: number } {
  const yaw = (item.yawDeg * Math.PI) / 180;
  const dx = x - item.xM;
  const dy = y - item.yM;
  return { u: dx * Math.cos(yaw) + dy * Math.sin(yaw), v: dy * Math.cos(yaw) - dx * Math.sin(yaw) };
}

function world(item: OutdoorItem, u: number, v: number): Point {
  const yaw = (item.yawDeg * Math.PI) / 180;
  return { x: item.xM + u * Math.cos(yaw) - v * Math.sin(yaw), y: item.yM + u * Math.sin(yaw) + v * Math.cos(yaw) };
}

const CAR_SPEED_M_S = 6;
const CAR_GAP_M = 17;

function vehicles(project: Project, scene: Scene3D, looks: Looks, hidden: Set<string>): Actor[] {
  const outdoor = project.outdoor ?? [];
  const pieces = new Map(scene.pieces.flatMap(piece => (piece.shape === 'model' && piece.key.startsWith('out:') ? [[piece.key, piece] as const] : [])));
  const actors: Actor[] = [];
  const parked = outdoor.filter(item => item.kind === 'car' || item.kind === 'truck');
  const spare = parked.map(item => pieces.get(`out:${item.id}`)).find(piece => piece?.model.key.includes(':car:'));
  for (const road of outdoor.filter(item => item.kind === 'road')) {
    // Along its longer side; traffic keeps right.
    const long = Math.max(road.lengthM, road.widthM);
    const wide = Math.min(road.lengthM, road.widthM);
    if (long < 12) continue;
    const turned = road.widthM > road.lengthM;
    const at = (u: number, v: number) => (turned ? world(road, -v, u) : world(road, u, v));
    const here = parked.filter(item => {
      const { u, v } = local(road, item.xM, item.yM);
      return Math.abs(u) < road.lengthM / 2 && Math.abs(v) < road.widthM / 2;
    });
    for (const side of wide >= 5 ? [1, -1] : [1]) {
      const a = at((-long / 2) * side, (-wide / 4) * side);
      const b = at((long / 2) * side, (-wide / 4) * side);
      const dir = { x: (b.x - a.x) / long, y: (b.y - a.y) / long };
      const lane = { from: a, dir, length: long };
      const mine = here.filter(item => {
        const { u, v } = local(road, item.xM, item.yM);
        const across = turned ? -u : v;
        return wide < 5 || across * -side >= 0;
      });
      const count = Math.max(1, Math.floor(long / CAR_GAP_M / 1.6));
      const pace = CAR_SPEED_M_S * (side > 0 ? 1 : 0.9);
      const starts = mine.map(item => Math.max(0, Math.min(long - 0.1, (item.xM - a.x) * dir.x + (item.yM - a.y) * dir.y)));
      mine.forEach((item, index) => {
        const piece = pieces.get(`out:${item.id}`);
        if (!piece) return;
        hidden.add(piece.key);
        actors.push(new Vehicle(looks.need(piece.model, piece.color, 'site'), lane.from, lane.dir, lane.length, starts[index], () => pace));
      });
      // More of the same, spread over the rest of the lane.
      if (!spare) continue;
      for (let n = 0; n < count; n += 1) {
        const start = ((n + 0.35 + (side > 0 ? 0 : 0.4)) * long) / count;
        const near = (other: number) => Math.abs(((start - other + long * 1.5) % long) - long / 2) < CAR_GAP_M * 0.5;
        if (starts.some(near)) continue;
        starts.push(start);
        const color = CAR_COLORS[(outdoorSeed(road) + n * 2 + (side > 0 ? 1 : 3)) % CAR_COLORS.length];
        actors.push(new Vehicle(looks.need(spare.model, color, 'site'), lane.from, lane.dir, lane.length, start, () => pace));
      }
    }
  }
  return actors;
}

/** People who pass along the site's walks. */
function passersBy(project: Project, looks: Looks, people: { at: Point }[]): Actor[] {
  const actors: Actor[] = [];
  for (const walk of (project.outdoor ?? []).filter(item => item.kind === 'paving')) {
    const long = Math.max(walk.lengthM, walk.widthM);
    const wide = Math.min(walk.lengthM, walk.widthM);
    if (long < 14 || wide > 6) continue;
    const turned = walk.widthM > walk.lengthM;
    const at = (u: number, v: number) => (turned ? world(walk, -v, u) : world(walk, u, v));
    const roll = dice(outdoorSeed(walk) + 3);
    const count = Math.min(4, Math.max(1, Math.round(long / 16)));
    for (let n = 0; n < count; n += 1) {
      const side = n % 2 ? 1 : -1;
      const lane = side * wide * 0.2;
      const u = -long / 2 + 1 + roll() * (long - 2);
      const variant = Math.floor(roll() * 6);
      const start = at(u, lane);
      const end = at(side * (long / 2 - 0.8), lane);
      const back = at(-side * (long / 2 - 0.8), lane);
      const walker = new Walker(looks, variant, 'casual', '#6b7f94', [start.x, start.y, 0.02], 0, WALK_M_S * (0.85 + roll() * 0.4));
      const actor = new Shuttle(walker, looks.need(personModel(variant, 'stand', 'casual'), '#6b7f94', 'loads'), [start, end, back, start], [0.1, 0.1], roll() * 2);
      actors.push(actor);
      people.push(actor);
    }
  }
  return actors;
}

/** From a street door in to where people wait or sit, and out again. */
function visitors(project: Project, walkable: WalkWorld, grid: NavGrid, looks: Looks, people: { at: Point }[]): Actor[] {
  const ENTRY = /vestibule|lobby|waiting|entr|reception/i;
  const doors = project.rooms.flatMap(room =>
    room.openings.flatMap(opening => {
      if (opening.kind === 'window' || opening.sillM > 0.3 || Math.abs(room.zM) > 0.5) return [];
      const ends = openingEnds(room, opening);
      const at = { x: (ends.x0 + ends.x1) / 2, y: (ends.y0 + ends.y1) / 2 };
      const alongY = Math.abs(ends.x1 - ends.x0) < 1e-6;
      const sides = [-1, 1].map(sign => ({ x: at.x + (alongY ? sign * 0.5 : 0), y: at.y + (alongY ? 0 : sign * 0.5) }));
      const out = sides.find(point => !roomAt(walkable, point.x, point.y, 0));
      if (!out || sides.every(point => !roomAt(walkable, point.x, point.y, 0))) return [];
      return [{ room, at, out: { x: at.x + (out.x - at.x) * 8, y: at.y + (out.y - at.y) * 8 }, near: { x: at.x + (out.x - at.x) * 2, y: at.y + (out.y - at.y) * 2 } }];
    }),
  );
  const door = doors.find(item => ENTRY.test(item.room.use) || ENTRY.test(item.room.name)) ?? doors[0];
  if (!door) return [];
  const others = (uses: RegExp) => project.rooms.filter(room => room.id !== door.room.id && uses.test(`${room.use} ${room.name}`));
  const publicRooms = others(/lobby|waiting|reception|dining|retail|sales/i);
  const goals = publicRooms.length > 0 ? publicRooms : others(/office/i);
  const actors: Actor[] = [];
  for (let n = 0; n < VISITORS; n += 1) {
    const roll = dice(n * 97 + 13);
    const goalRoom = goals[n % Math.max(1, goals.length)] ?? door.room;
    const loop = walkable.rooms.find(room => room.id === goalRoom.id)?.loop;
    if (!loop) continue;
    const xs = loop.map(point => point.x);
    const ys = loop.map(point => point.y);
    let way: Point[] | null = null;
    for (let tries = 0; tries < 25 && !way; tries += 1) {
      const goal = { x: Math.min(...xs) + roll() * (Math.max(...xs) - Math.min(...xs)), y: Math.min(...ys) + roll() * (Math.max(...ys) - Math.min(...ys)) };
      if (!pointInOutline(loop, goal.x, goal.y) || !isFree(grid, goal.x, goal.y)) continue;
      const inner = findWay(grid, door.near, goal);
      if (inner) way = [door.out, door.near, ...inner];
    }
    if (!way) continue;
    const variant = (n * 2 + 1) % 6;
    const walker = new Walker(looks, variant, 'casual', '#6b7f94', [way[0].x, way[0].y, 0.05], 0, WALK_M_S * (0.9 + roll() * 0.2));
    const actor = new Shuttle(walker, looks.need(personModel(variant, 'stand', 'casual'), '#6b7f94', 'loads'), way, [9 + roll() * 6, 5 + roll() * 6], 1 + n * 9);
    actors.push(actor);
    people.push(actor);
  }
  return actors;
}

const parseLook = (model: UnitModel): { variant: number; pose: Pose; outfit: Outfit } | null => {
  const [kind, variant, pose, outfit] = model.key.split('|');
  return kind === 'person' ? { variant: Number(variant), pose: pose as Pose, outfit: outfit as Outfit } : null;
};

/** Everyone and everything that moves in this project. */
export function castOf(project: Project, scene: Scene3D, want: { people: boolean; vehicles: boolean }): Cast {
  const looks = new Looks();
  const hidden = new Set<string>();
  const actors: Actor[] = [];
  if (want.vehicles) actors.push(...vehicles(project, scene, looks, hidden));
  if (!want.people) return { actors, looks: looks.all(), hidden };

  const walkable = walkWorld(project);
  const loads = new Map((project.loads ?? []).map(item => [item.id, item]));
  const rooms = new Map(project.rooms.map(room => [room.id, room]));
  const ground = project.rooms.filter(room => Math.abs(room.zM) < 0.5 && room.heightM > 0);
  const grid = ground.length > 0 ? navGrid(walkable, scene.pieces, 0) : null;
  const ways = (from: Point, to: Point) => (grid ? findWay(grid, from, to) : null);
  const people: { at: Point }[] = [];
  let seed = 1;

  for (const piece of scene.pieces) {
    if (piece.shape !== 'model' || piece.pick.kind !== 'load') continue;
    const look = parseLook(piece.model);
    if (!look) continue;
    const load = loads.get(piece.pick.id);
    const room = load?.roomId ? rooms.get(load.roomId) : undefined;
    const loop = room ? walkable.rooms.find(entry => entry.id === room.id)?.loop : undefined;
    hidden.add(piece.key);
    const still = looks.need(piece.model, piece.color, 'loads', piece.copies?.length ?? 1);
    for (const copy of piece.copies ?? [{ at: piece.at, yaw: piece.yaw }]) {
      const roll = dice((seed += 1) * 13);
      const upright = look.pose === 'walk' || look.pose === 'stand' || look.pose === 'work';
      if (!upright || !grid || !loop || Math.abs(room!.zM) > 0.5) {
        actors.push(new Idler(still, copy.at, copy.yaw, seed, upright));
        continue;
      }
      const roams = look.pose === 'walk';
      // Servers also go to the kitchen and back; everyone else keeps to their room.
      const beats = [loop];
      if (roams && look.outfit === 'service') {
        for (const other of ground) if (/kitchen|bar/i.test(other.use) && other.id !== room!.id) beats.push(walkable.rooms.find(entry => entry.id === other.id)!.loop);
      }
      const goal = (from: Point): Point[] | null => {
        const beat = beats[roll() < 0.6 ? 0 : Math.floor(roll() * beats.length)];
        const xs = beat.map(point => point.x);
        const ys = beat.map(point => point.y);
        for (let tries = 0; tries < 30; tries += 1) {
          const to = { x: Math.min(...xs) + roll() * (Math.max(...xs) - Math.min(...xs)), y: Math.min(...ys) + roll() * (Math.max(...ys) - Math.min(...ys)) };
          if (!pointInOutline(beat, to.x, to.y) || !isFree(grid, to.x, to.y)) continue;
          const far = Math.hypot(to.x - from.x, to.y - from.y);
          if (far < 1 || (!roams && far > 4.5)) continue;
          return findWay(grid, from, to);
        }
        return null;
      };
      const walker = new Walker(looks, look.variant, look.outfit, piece.color, copy.at, copy.yaw, WALK_M_S * (0.9 + roll() * 0.25));
      const stance = roams ? looks.need(personModel(look.variant, 'stand', look.outfit), piece.color, 'loads') : still;
      const actor = new Rover(walker, stance, roams ? null : { at: { x: copy.at[0], y: copy.at[1] }, yaw: copy.yaw }, roams ? [1.5, 5] : [7, 18], goal, roll).withWays(ways);
      actors.push(actor);
      people.push(actor);
    }
  }
  actors.push(...passersBy(project, looks, people));
  if (grid) actors.push(...visitors(project, walkable, grid, looks, people));
  for (const piece of scene.pieces) {
    if (piece.shape !== 'model' || !piece.door) continue;
    hidden.add(piece.key);
    actors.push(new Door(looks, piece, piece.door, people));
  }
  return { actors, looks: looks.all(), hidden };
}
