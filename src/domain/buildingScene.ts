/**
 * The building in 3D, drawn the way it is built: walls at their construction's thickness with the materials of its
 * layers, openings cut through both rooms' walls, doors and windows with frames, roofs with an edge, floors by finish.
 * Plain data, like the rest of the scene. Finishes are names; their colours and patterns are in the renderer.
 *
 * This is only a look. Nothing here feeds areas, loads or checks, and the plan colours stay on the wall tops.
 */
import { allAssemblies, allMaterials, assemblyFamily, getMaterial, layerResistance, resolveStack } from './constructionLibrary';
import { doorArc, doorHinge, doorSwingSide, openingEnds } from './doorSwing';
import { openingLine, uniqueOpenings } from './openingWalls';
import type { ScenePiece, Vec3 } from './scene3d';
import type { Opening, Project, Room, Selection, StackLayer, SurfaceAssignment, WallFace } from './types';
import { slab, type UnitMaterial, type UnitModel, type UnitPart } from './unitModels';
import { pointInOutline, runGeom } from './wallDraw';
import { edgePortions, facePortions, INTERFACE_COLOR, interfaceConstructionColor, MARK_COLOR, portionFill, portionInterfaceKey, roomFill, type WallPortion } from './walls';

/** What a building surface is made of, as seen. 'plan' is the piece's own flat plan colour; 'shade' is corner shading. */
export type SurfaceFinish =
  | 'plan'
  | 'shade'
  // walls
  | 'brick'
  | 'block'
  | 'precast'
  | 'stucco'
  | 'ribbed'
  | 'imp'
  | 'coolerPanel'
  | 'gypsum'
  | 'trim'
  // floors
  | 'carpet'
  | 'tile'
  | 'vinyl'
  | 'hardwood'
  | 'concrete'
  | 'plywood'
  | 'floorPanel'
  // ceilings and roofs
  | 'acoustic'
  | 'deck'
  | 'membrane'
  | 'seam'
  | 'shingle'
  // the site
  | 'grass'
  | 'soil'
  | 'gravel'
  | 'water'
  | 'asphalt'
  | 'paving'
  | 'marking';

/** A flat polygon. `u` and `v` are the directions its pattern runs in; it faces u × v. */
export interface ShellFace {
  finish: SurfaceFinish;
  outline: Vec3[];
  u: Vec3;
  v: Vec3;
  /** Shading strength at each corner ('shade' only). */
  alpha?: number[];
}

type Point = { x: number; y: number };

const SLAB_M = 0.05;
/** Height of a floor's top above the room's base, and of a baseboard. */
export const FLOOR_TOP_M = 0.062;
const BASEBOARD_M = 0.1;
const PARAPET_M = 0.22;
const DRAWN_WALL_M = 0.15;
/** Shading on the ground: over the site's ground areas (outdoorScene.ts), under the floors. */
const GROUND_SHADE_Z = 0.008;
const DRAWN_WALL_HEIGHT_M = 3.05;
/** An opening cuts a wall whose line is this near its own. */
const CUT_REACH_M = 0.12;

const stackOf = (assignment: SurfaceAssignment | undefined): StackLayer[] => (assignment ? resolveStack(assignment, allAssemblies(), allMaterials()) : []);

/** Words in a user's material that say what it looks like, and the word the finishes below go by. */
const SAYS: [RegExp, string][] = [
  [/\bblock/, 'cmu'],
  [/walk[- ]?in|cooler|freezer/, 'walkin'],
  [/drywall|plaster|\bgyp\b/, 'gypsum'],
  [/\brender\b|\beifs\b/, 'stucco'],
  [/(metal|steel|alumin\w+) (panel|siding|cladding|sheet|deck)|standing seam/, 'metal-building'],
  [/\bvct\b|lino|rubber/, 'vinyl'],
  [/wood floor|\boak\b|parquet|laminate/, 'hardwood'],
  [/ceramic|porcelain|quarry|terrazzo/, 'tile'],
  [/mineral fib|lay-?in|t-?bar/, 'acoustic'],
  [/shingle/, 'attic'],
  [/\bosb\b|timber|wood siding/, 'plywood'],
  [/insulat|foam/, 'polyiso'],
];

/** What a layer is, in words. A built-in material's id says it best; a user's own says it in its name. */
function nameOf(layer: StackLayer): string {
  const material = getMaterial(layer.materialId);
  if (!material?.database) return `${layer.materialId} ${material?.name ?? ''}`.toLowerCase();
  const name = `${material.category}-${material.name}`.toLowerCase();
  return [name, ...SAYS.filter(([pattern]) => pattern.test(name)).map(([, word]) => word)].join(' ');
}

function wallFinish(layer: StackLayer, side: 'out' | 'in'): SurfaceFinish {
  const name = nameOf(layer);
  if (name.includes('brick')) return 'brick';
  if (name.includes('cmu') || name.includes('masonry') || name.includes('mass')) return 'block';
  if (name.includes('concrete')) return 'precast';
  if (name.includes('stucco')) return 'stucco';
  if (name.includes('metal-building')) return side === 'out' ? 'ribbed' : 'imp';
  if (name.includes('walkin')) return 'coolerPanel';
  if (name.includes('gypsum')) return 'gypsum';
  if (name.includes('plywood')) return 'plywood';
  if (name.includes('polyiso') || name.includes('polyurethane') || name.includes('xps')) return 'imp';
  return side === 'out' ? 'stucco' : 'gypsum';
}

/** Thinnest a wall of each class can be, where its layers leave out the studs or the frame. */
const LEAST_THICKNESS_M: Record<string, number> = { 'steel-framed': 0.19, 'wood-framed': 0.17, mass: 0.2, 'metal-building': 0.16, partition: 0.12, 'wall-panel': 0.1, glazed: 0.11 };

interface WallLook {
  thickness: number;
  out: SurfaceFinish;
  inside: SurfaceFinish;
  glazed: boolean;
}

/** How an assigned wall looks; null is a wall without a construction, drawn in its flat plan colour. */
function wallLook(assignment: SurfaceAssignment | undefined): WallLook | null {
  const layers = stackOf(assignment);
  if (layers.length === 0) return null;
  const family = assemblyFamily(assignment?.constructionId);
  const sum = layers.reduce((total, layer) => total + (layerResistance(layer, allMaterials()).thicknessMm ?? 0), 0) / 1000;
  return {
    thickness: Math.min(0.4, Math.max(sum, LEAST_THICKNESS_M[family ?? ''] ?? 0.12)),
    out: wallFinish(layers[0], 'out'),
    inside: wallFinish(layers[layers.length - 1], 'in'),
    glazed: family === 'glazed' || layers.every(layer => layer.materialId.startsWith('window-') || getMaterial(layer.materialId)?.category === 'window'),
  };
}

function floorFinish(assignment: SurfaceAssignment): SurfaceFinish {
  const layers = stackOf(assignment);
  if (layers.length === 0) return 'plan';
  const name = nameOf(layers[0]);
  if (name.includes('carpet')) return 'carpet';
  if (name.includes('resilient') || name.includes('vinyl')) return 'vinyl';
  if (name.includes('tile')) return 'tile';
  if (name.includes('hardwood')) return 'hardwood';
  if (name.includes('plywood') || name.includes('joist')) return 'plywood';
  if (name.includes('walkin')) return 'floorPanel';
  return 'concrete';
}

/** A ceiling's two faces: what the room sees, and what the sky sees. */
function ceilingFinish(assignment: SurfaceAssignment): { under: SurfaceFinish; top: SurfaceFinish } {
  const layers = stackOf(assignment);
  if (layers.length === 0) return { under: 'plan', top: 'plan' };
  const names = layers.map(nameOf);
  const roof = names.find(name => name.startsWith('roof-')) ?? names[names.length - 1];
  const top: SurfaceFinish = roof.includes('metal-building')
    ? 'seam'
    : roof.includes('attic')
      ? 'shingle'
      : roof.includes('walkin')
        ? 'coolerPanel'
        : roof.includes('concrete') || roof.startsWith('floor-')
          ? 'concrete'
          : 'membrane';
  // Roofs are listed from the outside in and have no ceiling below them: the deck shows.
  const first = names[0];
  const under: SurfaceFinish = first.startsWith('roof-') ? 'deck' : first.includes('acoustic') ? 'acoustic' : first.includes('walkin') ? 'coolerPanel' : first.includes('concrete') ? 'concrete' : 'gypsum';
  return { under, top };
}

/** Does a room have a ceiling hung below its structure? A bare roof or floor above, or a cold room's panels, is none. */
export function hasHungCeiling(room: Room): boolean {
  return ['acoustic', 'gypsum', 'plan'].includes(ceilingFinish(room.surfaces.ceiling).under);
}

/** A hole through every wall on its line. */
interface Hole {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  z0: number;
  z1: number;
}

/** A stretch of wall along a room's outline, taken counter-clockwise, so the room is on its left. */
interface Stretch {
  portion: WallPortion | null;
  start: number;
  end: number;
  thickness: number;
  look: WallLook | null;
  color: string;
  outside: boolean;
  interfaceKey?: string;
}

interface Edge {
  a: Point;
  b: Point;
  dx: number;
  dy: number;
  length: number;
  wallFace?: WallFace;
  edge?: number;
  stretches: Stretch[];
}

function signedArea(loop: readonly Point[]): number {
  return loop.reduce((sum, point, index) => {
    const next = loop[(index + 1) % loop.length];
    return sum + (point.x * next.y - next.x * point.y) / 2;
  }, 0);
}

function outlineOf(room: Room): Point[] | null {
  if (room.heightM <= 0) return null;
  if (room.outline && room.outline.length >= 3) return room.outline;
  if (room.lengthM <= 0 || room.widthM <= 0) return null;
  return [
    { x: room.xM, y: room.yM },
    { x: room.xM + room.lengthM, y: room.yM },
    { x: room.xM + room.lengthM, y: room.yM + room.widthM },
    { x: room.xM, y: room.yM + room.widthM },
  ];
}

/** A room's outline as edges with the room on their left, each split where its neighbour changes. */
function roomEdges(project: Project, room: Room): Edge[] {
  const outlined = !!room.outline && room.outline.length >= 3;
  const loop = outlineOf(room);
  if (!loop) return [];
  const clockwise = signedArea(loop) < 0;
  const faces: WallFace[] = ['ny', 'px', 'py', 'nx'];
  const edges = loop.map((from, index): Edge => {
    const to = loop[(index + 1) % loop.length];
    const geom = runGeom({ x0: from.x, y0: from.y, x1: to.x, y1: to.y });
    const face = outlined ? undefined : faces[index];
    const raw = face ? facePortions(room, face, project.rooms) : edgePortions(room, index, project.rooms);
    const own = face ? room.surfaces.walls[face] : room.edgeWalls?.[index];
    // A rectangle's py and nx faces are measured the other way round its outline.
    const reverse = (face === 'py' || face === 'nx') !== clockwise;
    const spans = raw.length > 0 ? raw : [null];
    let stretches = spans.map((portion): Stretch => {
      const start = portion?.startM ?? 0;
      const end = portion?.endM ?? geom.length;
      const interfaceKey = portion ? portionInterfaceKey(room, portion, face ? { wallFace: face } : { edge: index }, raw) ?? undefined : undefined;
      const shared = interfaceKey ? project.interfaceWalls?.[interfaceKey] : undefined;
      const sharedColor = interfaceConstructionColor(shared);
      const outside = portion?.kind !== 'interface';
      const look = wallLook(sharedColor ? shared : outside ? own : undefined);
      const whole = look?.thickness ?? (outside ? 0.15 : 0.12);
      return {
        portion,
        start: reverse ? geom.length - end : start,
        end: reverse ? geom.length - start : end,
        // Each room draws its own half of a wall it shares.
        thickness: outside ? whole : whole / 2,
        look,
        color: sharedColor ?? (outside ? portionFill(own?.constructionId, 'outside') : INTERFACE_COLOR),
        outside,
        interfaceKey,
      };
    });
    if (reverse) stretches = stretches.reverse();
    stretches = stretches.filter(stretch => stretch.end - stretch.start > 0.02);
    const a = clockwise ? to : from;
    const b = clockwise ? from : to;
    return { a, b, dx: clockwise ? -geom.dx : geom.dx, dy: clockwise ? -geom.dy : geom.dy, length: geom.length, wallFace: face, edge: outlined ? index : undefined, stretches };
  });
  const usable = edges.filter(edge => edge.length > 0.05 && edge.stretches.length > 0);
  const ordered = clockwise ? usable.reverse() : usable;
  const least = Math.min(...ordered.map(edge => edge.length));
  for (const edge of ordered) for (const stretch of edge.stretches) stretch.thickness = Math.min(stretch.thickness, least * 0.35);
  return ordered;
}

/** Where two walls' room faces meet, inside the corner they share. */
function innerCorner(corner: Point, before: Edge, t0: number, after: Edge, t1: number): { before: Point; after: Point; mitred: boolean } {
  const n0 = { x: -before.dy, y: before.dx };
  const n1 = { x: -after.dy, y: after.dx };
  const own = { before: { x: corner.x + n0.x * t0, y: corner.y + n0.y * t0 }, after: { x: corner.x + n1.x * t1, y: corner.y + n1.y * t1 }, mitred: false };
  const cross = before.dx * after.dy - before.dy * after.dx;
  if (Math.abs(cross) < 0.15) return own;
  const s = ((own.after.x - own.before.x) * after.dy - (own.after.y - own.before.y) * after.dx) / cross;
  if (Math.abs(s) > 4 * Math.max(t0, t1)) return own;
  const meet = { x: own.before.x + before.dx * s, y: own.before.y + before.dy * s };
  return { before: meet, after: meet, mitred: true };
}

type Rect = { u0: number; u1: number; z0: number; z1: number };

function cut(rects: Rect[], hole: Rect): Rect[] {
  return rects.flatMap(rect => {
    const u0 = Math.max(rect.u0, hole.u0);
    const u1 = Math.min(rect.u1, hole.u1);
    const z0 = Math.max(rect.z0, hole.z0);
    const z1 = Math.min(rect.z1, hole.z1);
    if (u1 - u0 < 0.005 || z1 - z0 < 0.005) return [rect];
    const parts: Rect[] = [
      { ...rect, u1: u0 },
      { ...rect, u0: u1 },
      { u0, u1, z0: rect.z0, z1: z0 },
      { u0, u1, z0: z1, z1: rect.z1 },
    ];
    return parts.filter(part => part.u1 - part.u0 > 0.004 && part.z1 - part.z0 > 0.004);
  });
}

const UP: Vec3 = [0, 0, 1];

/** Upright faces along a line: `at(u)` is the plan point u metres along it. */
function upright(finish: SurfaceFinish, rect: Rect, at: (u: number) => Point, dir: Point, outward: boolean): ShellFace {
  const a = at(rect.u0);
  const b = at(rect.u1);
  // Facing u × up: to the right of the direction it runs in.
  const u: Vec3 = outward ? [dir.x, dir.y, 0] : [-dir.x, -dir.y, 0];
  const [p, q] = outward ? [a, b] : [b, a];
  return {
    finish,
    outline: [
      [p.x, p.y, rect.z0],
      [q.x, q.y, rect.z0],
      [q.x, q.y, rect.z1],
      [p.x, p.y, rect.z1],
    ],
    u,
    v: UP,
  };
}

/** A level polygon facing up or down. Its points run counter-clockwise seen from above. */
function level(finish: SurfaceFinish, outline: readonly Point[], z: number, up: boolean, dir: Point = { x: 1, y: 0 }): ShellFace {
  const points: Vec3[] = outline.map(point => [point.x, point.y, z]);
  return { finish, outline: up ? points : points.reverse(), u: [dir.x, dir.y, 0], v: up ? [-dir.y, dir.x, 0] : [dir.y, -dir.x, 0] };
}

/** Signature of a piece's faces: same signature, same geometry. */
const round = (value: number) => Math.round(value * 1000) / 1000;
function shellSig(faces: readonly ShellFace[]): string {
  return faces.map(face => `${face.finish}${face.outline.map(point => point.map(round).join(',')).join(' ')}${face.alpha ? `a${face.alpha.join(',')}` : ''}${face.u.map(round).join(',')}`).join('|');
}

type Place = { room: Room; opening: Opening };

/** Each door, window and opening once, though both rooms may hold a copy of it. */
function openingPlaces(project: Project): Place[] {
  return uniqueOpenings(project.rooms.filter(room => outlineOf(room)));
}

function holesOf(project: Project, places: readonly Place[]): Hole[] {
  const rooms = places.map(({ room, opening }): Hole => {
    const z0 = room.zM + Math.max(0, opening.sillM);
    return { ...openingEnds(room, opening), z0: opening.sillM < 0.03 ? room.zM - 0.01 : z0, z1: Math.min(z0 + opening.heightM, room.zM + room.heightM - 0.06) };
  });
  const runs = (project.wallRuns ?? []).flatMap(run => {
    const geom = runGeom(run);
    return run.openings.map((opening): Hole => {
      const size = runOpeningSize(opening);
      const at = (along: number) => ({ x: geom.x0 + geom.dx * along, y: geom.y0 + geom.dy * along });
      const from = at(opening.offsetM);
      const to = at(opening.offsetM + opening.widthM);
      return { x0: from.x, y0: from.y, x1: to.x, y1: to.y, z0: size.sill < 0.03 ? -0.01 : size.sill, z1: size.sill + size.height };
    });
  });
  return [...rooms, ...runs];
}

function runOpeningSize(opening: { kind: 'door' | 'window'; heightM: number; sillM: number }): { sill: number; height: number } {
  const sill = Math.max(0, opening.kind === 'door' ? 0 : opening.sillM || 0.9);
  const height = opening.heightM > 0.1 ? opening.heightM : opening.kind === 'door' ? 2.13 : 1.2;
  return { sill, height: Math.min(height, DRAWN_WALL_HEIGHT_M - 0.06 - sill) };
}

/** The holes on a wall's line, as ranges along it. */
function holesOn(line: { a: Point; dx: number; dy: number; length: number }, holes: readonly Hole[]): Rect[] {
  return holes.flatMap(hole => {
    const along = (x: number, y: number) => (x - line.a.x) * line.dx + (y - line.a.y) * line.dy;
    const off = (x: number, y: number) => Math.abs((x - line.a.x) * -line.dy + (y - line.a.y) * line.dx);
    if (off(hole.x0, hole.y0) > CUT_REACH_M || off(hole.x1, hole.y1) > CUT_REACH_M) return [];
    const u = [along(hole.x0, hole.y0), along(hole.x1, hole.y1)].sort((p, q) => p - q);
    if (u[1] < 0.01 || u[0] > line.length - 0.01) return [];
    return [{ u0: u[0], u1: u[1], z0: hole.z0, z1: hole.z1 }];
  });
}

/** The room on the other side of a shared stretch, where the two rooms' walls touch. */
function neighbourOf(project: Project, stretch: Stretch): Room | undefined {
  return stretch.outside ? undefined : project.rooms.find(room => room.id === stretch.portion?.roomIds[0]);
}

function insideRoom(rooms: readonly Room[], at: Point, z: number, except: string): boolean {
  return rooms.some(room => {
    if (room.id === except || z < room.zM - 0.05 || z > room.zM + room.heightM + 0.05) return false;
    const outline = outlineOf(room);
    return !!outline && pointInOutline(outline, at.x, at.y);
  });
}

const SHADE = 0.15;
const SHADE_WIDE_M = 0.55;
const SHADE_CORNER_M = 0.4;

function addRoomShell(pieces: ScenePiece[], project: Project, room: Room, holes: readonly Hole[], hung: number | undefined): void {
  const outline = outlineOf(room);
  const edges = roomEdges(project, room);
  if (!outline || edges.length === 0) return;
  const z0 = room.zM;
  const z1 = room.zM + room.heightM;
  const floorZ = z0 + FLOOR_TOP_M;
  const fill = roomFill(room.use);

  // Room-side corner points, and the points at each end of every stretch.
  const corners = edges.map((after, index) => {
    const before = edges[(index + edges.length - 1) % edges.length];
    return innerCorner(after.a, before, before.stretches[before.stretches.length - 1].thickness, after, after.stretches[0].thickness);
  });
  const ceiling = ceilingFinish(room.surfaces.ceiling);
  const roofed = !insideRoom(project.rooms, centre(outline), z1 + 0.3, room.id);
  const innerLoop: Point[] = [];
  const floorShade: ShellFace[] = [];
  const roofEdge: ShellFace[] = [];
  let roofColor = '';

  edges.forEach((edge, index) => {
    const dir = { x: edge.dx, y: edge.dy };
    const inward = { x: -edge.dy, y: edge.dx };
    const line = (offset: number) => (u: number): Point => ({ x: edge.a.x + dir.x * u + inward.x * offset, y: edge.a.y + dir.y * u + inward.y * offset });
    const along = (point: Point) => (point.x - edge.a.x) * dir.x + (point.y - edge.a.y) * dir.y;
    const startCorner = corners[index];
    const endCorner = corners[(index + 1) % edges.length];
    const onLine = holesOn(edge, holes);

    edge.stretches.forEach((stretch, order) => {
      const t = stretch.thickness;
      const first = order === 0;
      const last = order === edge.stretches.length - 1;
      const i0 = first ? along(startCorner.after) : stretch.start;
      const i1 = last ? along(endCorner.before) : stretch.end;
      const outer = line(0);
      const inner = line(t);
      innerLoop.push(inner(i0), inner(i1));
      const look = stretch.look;
      const finishIn: SurfaceFinish = look ? look.inside : 'plan';
      // Above a lower neighbour's roof a shared wall shows its flashing.
      const finishOut: SurfaceFinish = look ? (stretch.outside ? look.out : 'membrane') : 'plan';
      const mine = onLine
        .map(hole => ({ ...hole, u0: Math.max(hole.u0, stretch.start), u1: Math.min(hole.u1, stretch.end), z0: hole.z0 < z0 + 0.03 ? z0 : hole.z0, z1: Math.min(hole.z1, z1 - 0.01) }))
        .filter(hole => hole.u1 - hole.u0 > 0.01 && hole.z1 - hole.z0 > 0.01);
      const surface = {
        roomId: room.id,
        face: 'walls' as const,
        wallFace: edge.wallFace,
        edge: edge.edge,
        interfaceKey: stretch.interfaceKey,
        color: stretch.color,
      };
      const pick: Selection = stretch.interfaceKey
        ? { kind: 'interface', key: stretch.interfaceKey }
        : edge.edge != null
          ? { kind: 'surface', roomId: room.id, face: 'walls', edge: edge.edge }
          : { kind: 'surface', roomId: room.id, face: 'walls', wallFace: edge.wallFace! };
      const key = `${room.id}:w${edge.wallFace ?? edge.edge}:${order}`;

      if (look?.glazed) {
        pieces.push(glassWall(key, surface, pick, outer, inward, dir, stretch, mine, z0, z1));
      } else {
        const faces: ShellFace[] = [];
        // Outside face: not where a neighbour's wall stands against it.
        const neighbour = neighbourOf(project, stretch);
        const bands: Rect[] = neighbour
          ? cut([{ u0: stretch.start, u1: stretch.end, z0, z1 }], { u0: stretch.start - 1, u1: stretch.end + 1, z0: neighbour.zM, z1: neighbour.zM + neighbour.heightM })
          : [{ u0: stretch.start, u1: stretch.end, z0, z1 }];
        mine.reduce(cut, bands).forEach(rect => faces.push(upright(finishOut, rect, outer, dir, true)));
        // Room face.
        const room0 = mine.map(hole => ({ ...hole, u0: Math.max(hole.u0, i0), u1: Math.min(hole.u1, i1) })).filter(hole => hole.u1 - hole.u0 > 0.01);
        const insidePanels = room0.reduce(cut, [{ u0: i0, u1: i1, z0, z1 }]);
        insidePanels.forEach(rect => faces.push(upright(finishIn, rect, inner, dir, false)));
        // Reveals: the wall's thickness seen inside each hole.
        const revealFinish: SurfaceFinish = look ? (finishIn === 'gypsum' ? 'trim' : finishIn) : 'plan';
        for (const hole of mine) {
          const across = (u: number, from: number, to: number, forward: boolean): ShellFace => {
            const p = line(from)(u);
            const q = line(to)(u);
            return upright(revealFinish, { u0: 0, u1: Math.abs(to - from), z0: hole.z0, z1: hole.z1 }, s => ({ x: p.x + ((q.x - p.x) * s) / Math.abs(to - from), y: p.y + ((q.y - p.y) * s) / Math.abs(to - from) }), inward, forward);
          };
          // The jamb at the start of the hole looks along the wall; the one at its end looks back.
          if (hole.u0 > stretch.start + 0.011) faces.push(across(hole.u0, 0, t, true));
          if (hole.u1 < stretch.end - 0.011) faces.push(across(hole.u1, 0, t, false));
          const quad = [outer(hole.u0), outer(hole.u1), inner(hole.u1), inner(hole.u0)];
          faces.push(level(revealFinish, quad, hole.z1, false, dir));
          if (hole.z0 > z0 + 0.03) faces.push(level(revealFinish, quad, hole.z0, true, dir));
        }
        // The cut top carries the plan colour.
        faces.push(level('plan', [outer(stretch.start), outer(stretch.end), inner(i1), inner(i0)], z1, true, dir));
        // Ends where the next stretch is thinner or glass.
        const beside = (other: Stretch | undefined, u: number, forward: boolean) => {
          if (!other || (other.thickness >= t - 0.001 && !other.look?.glazed)) return;
          const p = outer(u);
          faces.push(upright(finishIn, { u0: 0, u1: t, z0, z1 }, s => ({ x: p.x + inward.x * s, y: p.y + inward.y * s }), inward, forward));
        };
        if (!last) beside(edge.stretches[order + 1], stretch.end, true);
        if (!first) beside(edge.stretches[order - 1], stretch.start, false);
        // Baseboard on painted walls.
        if (finishIn === 'gypsum') {
          const board = line(t + 0.012);
          insidePanels
            .filter(rect => rect.z0 < z0 + 0.05 && rect.z1 > floorZ + BASEBOARD_M)
            .forEach(rect => {
              const strip = { ...rect, z0: floorZ - 0.005, z1: floorZ + BASEBOARD_M };
              faces.push(upright('trim', strip, board, dir, false));
              faces.push(level('trim', [inner(rect.u0), inner(rect.u1), board(rect.u1), board(rect.u0)], strip.z1, true, dir));
            });
        }
        // Soft shading up the corners of the room, on top of the wall's own face.
        const shadeLine = line(t + 0.004);
        const cornerShade = (from: number, to: number) => {
          const lo = Math.min(from, to);
          const hi = Math.max(from, to);
          if (hi - lo < 0.1 || lo < i0 - 0.01 || hi > i1 + 0.01 || room0.some(hole => hole.u0 < hi && hole.u1 > lo)) return;
          const face = upright('shade', { u0: lo, u1: hi, z0: floorZ, z1: z1 - 0.01 }, shadeLine, dir, false);
          const dark = SHADE * 0.7;
          // The outline starts at the high end of the range.
          faces.push({ ...face, alpha: from === lo ? [0, dark, dark, 0] : [dark, 0, 0, dark] });
        };
        if (first && startCorner.mitred && turnsLeft(edges[(index + edges.length - 1) % edges.length], edge)) cornerShade(i0, i0 + SHADE_CORNER_M);
        if (last && endCorner.mitred && turnsLeft(edge, edges[(index + 1) % edges.length])) cornerShade(i1, i1 - SHADE_CORNER_M);
        pieces.push({ key, category: 'walls', shape: 'shell', faces, sig: shellSig(faces), ...surface, pick });
      }

      // Contact shading along the foot of the wall, off the openings that reach the floor.
      const foot = mine.filter(hole => hole.z0 < z0 + 0.05).reduce(cut, [{ u0: i0, u1: i1, z0: 0, z1: 1 }]);
      const deep = Math.min(SHADE_WIDE_M, shortSide(edges) * 0.4);
      for (const rect of foot) {
        const near = line(t);
        const far = line(t + deep);
        floorShade.push({ ...level('shade', [near(rect.u0), near(rect.u1), far(rect.u1), far(rect.u0)], floorZ + 0.004, true, dir), alpha: [SHADE, SHADE, 0, 0] });
      }
      // And on the ground outside.
      if (stretch.outside && Math.abs(z0) < 0.1) {
        const far = line(-0.9);
        floorShade.push({ ...level('shade', [far(stretch.start), far(stretch.end), outer(stretch.end), outer(stretch.start)], GROUND_SHADE_Z, true, dir), alpha: [0, 0, SHADE * 1.3, SHADE * 1.3] });
        // Carried round the building's corners.
        const after = edges[(index + 1) % edges.length];
        if (last && after.stretches[0].outside && turnsLeft(edge, after)) {
          const n0 = { x: edge.dy * 0.9, y: -edge.dx * 0.9 };
          const n1 = { x: after.dy * 0.9, y: -after.dx * 0.9 };
          const at = edge.b;
          const fan = [at, { x: at.x + n0.x, y: at.y + n0.y }, { x: at.x + (n0.x + n1.x) * 0.72, y: at.y + (n0.y + n1.y) * 0.72 }, { x: at.x + n1.x, y: at.y + n1.y }];
          floorShade.push({ ...level('shade', fan, GROUND_SHADE_Z, true, dir), alpha: [SHADE * 1.3, 0, 0, 0] });
        }
      }

      // Roof edge: a low parapet with a cap in the wall's plan colour, or a plain eave on a metal or shingle roof.
      const beyond = line(-0.15)((stretch.start + stretch.end) / 2);
      if (roofed && stretch.outside && ceiling.top !== 'plan' && ceiling.top !== 'coolerPanel' && !insideRoom(project.rooms, beyond, z1, room.id)) {
        const tall = ceiling.top === 'membrane' || ceiling.top === 'concrete' ? PARAPET_M : 0.07;
        const before = first ? edges[(index + edges.length - 1) % edges.length].stretches.slice(-1)[0] : undefined;
        const next = last ? edges[(index + 1) % edges.length].stretches[0] : undefined;
        const p0 = before?.outside ? i0 : stretch.start;
        const p1 = next?.outside ? i1 : stretch.end;
        const capOut = line(-0.025);
        // The cap oversails its corners too.
        const c0 = stretch.start - (before?.outside && startCorner.mitred ? 0.025 : 0);
        const c1 = stretch.end + (next?.outside && endCorner.mitred ? 0.025 : 0);
        const capIn = line(t + 0.02);
        const skin: SurfaceFinish = look && !look.glazed ? look.out : 'imp';
        const rect = (u0: number, u1: number, lo: number, hi: number): Rect => ({ u0, u1, z0: lo, z1: hi });
        const capZ = z1 + tall;
        if (tall > 0.1) {
          // Lapped over the wall and roof by a hair, so their shared edge never shows as a dashed line.
          roofEdge.push(upright(skin, rect(stretch.start, stretch.end, z1 - 0.03, capZ), line(-0.004), dir, true));
          roofEdge.push(upright('membrane', rect(p0, p1, z1 - 0.03, capZ), line(t + 0.006), dir, false));
        }
        const drop = tall > 0.1 ? 0.06 : tall + 0.1;
        roofEdge.push(upright('plan', rect(c0, c1, capZ - drop, capZ + 0.02), capOut, dir, true));
        roofEdge.push(upright('plan', rect(p0, p1, tall > 0.1 ? capZ - drop : z1 - 0.03, capZ + 0.02), capIn, dir, false));
        roofEdge.push(level('plan', [capOut(c0), capOut(c1), capIn(p1), capIn(p0)], capZ + 0.02, true, dir));
        for (const [end, u, forward] of [[first ? before : edge.stretches[order - 1], stretch.start, false], [last ? next : edge.stretches[order + 1], stretch.end, true]] as const) {
          if (end?.outside && (first || last)) continue;
          const p = capOut(u);
          roofEdge.push(upright('plan', rect(0, t + 0.045, z1, capZ + 0.02), s => ({ x: p.x + inward.x * s, y: p.y + inward.y * s }), inward, forward));
        }
        roofColor ||= stretch.color;
      }
    });
  });

  const surface = { roomId: room.id, fill: true as const, color: fill };
  const floor = floorFinish(room.surfaces.floor);
  const ccw = signedArea(outline) < 0 ? [...outline].reverse() : outline;
  const floorLoop = shrink(ccw, 0.004);
  const floorFaces = [level(floor, floorLoop, floorZ, true), ...sides(floor === 'plan' ? 'plan' : 'concrete', floorLoop, floorZ - SLAB_M, floorZ), level('concrete', floorLoop, floorZ - SLAB_M, false), ...floorShade];
  pieces.push({ key: `${room.id}:floor`, category: 'floors', shape: 'shell', faces: floorFaces, sig: shellSig(floorFaces), tint: 0.55, ...surface, face: 'floor', pick: { kind: 'surface', roomId: room.id, face: 'floor' } });
  const top = clean(innerLoop);
  const ceilingPick: Selection = { kind: 'surface', roomId: room.id, face: 'ceiling' };
  // A ceiling is drawn apart from the roof over it, so either can be hidden. It is seen from below only.
  const finished = hasHungCeiling(room);
  const deck: SurfaceFinish = finished ? (ceiling.top === 'plan' ? 'plan' : ceiling.top === 'concrete' ? 'concrete' : 'deck') : ceiling.under;
  const roofFaces = [level(ceiling.top, top, z1, true), level(deck, top, z1 - SLAB_M, false), ...sides('plan', top, z1 - SLAB_M, z1)];
  pieces.push({ key: `${room.id}:roof`, category: 'roofs', shape: 'shell', faces: roofFaces, sig: shellSig(roofFaces), tint: 0.5, ...surface, face: 'ceiling', pick: ceilingPick });
  if (finished) {
    const ceilingFaces = [level(ceiling.under, top, hung ?? z1 - SLAB_M - 0.012, false)];
    pieces.push({ key: `${room.id}:ceiling`, category: 'ceilings', shape: 'shell', faces: ceilingFaces, sig: shellSig(ceilingFaces), tint: 0.15, ...surface, face: 'ceiling', pick: ceilingPick });
  }
  if (roofEdge.length > 0) {
    pieces.push({ key: `${room.id}:roof-edge`, category: 'roofs', shape: 'shell', faces: roofEdge, sig: shellSig(roofEdge), color: roofColor, roomId: room.id, face: 'ceiling', pick: ceilingPick });
  }
}

function turnsLeft(before: Edge, after: Edge): boolean {
  return before.dx * after.dy - before.dy * after.dx > 0.2;
}

function shortSide(edges: readonly Edge[]): number {
  return Math.min(...edges.map(edge => edge.length));
}

function centre(loop: readonly Point[]): Point {
  return { x: loop.reduce((sum, point) => sum + point.x, 0) / loop.length, y: loop.reduce((sum, point) => sum + point.y, 0) / loop.length };
}

/** A loop without repeated points. */
function clean(loop: readonly Point[]): Point[] {
  return loop.filter((point, index) => {
    const before = loop[(index + loop.length - 1) % loop.length];
    return Math.hypot(point.x - before.x, point.y - before.y) > 0.002;
  });
}

/** A counter-clockwise loop pulled in a hair, so its sides don't share a plane with the walls. */
function shrink(loop: readonly Point[], by: number): Point[] {
  return loop.map((point, index) => {
    const before = loop[(index + loop.length - 1) % loop.length];
    const after = loop[(index + 1) % loop.length];
    const d0 = runGeom({ x0: before.x, y0: before.y, x1: point.x, y1: point.y });
    const d1 = runGeom({ x0: point.x, y0: point.y, x1: after.x, y1: after.y });
    return { x: point.x + (d0.nx + d1.nx) * by, y: point.y + (d0.ny + d1.ny) * by };
  });
}

/** The sides of a slab, facing out. */
function sides(finish: SurfaceFinish, loop: readonly Point[], z0: number, z1: number): ShellFace[] {
  return loop.flatMap((from, index) => {
    const to = loop[(index + 1) % loop.length];
    const geom = runGeom({ x0: from.x, y0: from.y, x1: to.x, y1: to.y });
    if (geom.length < 0.002) return [];
    return [upright(finish, { u0: 0, u1: geom.length, z0, z1 }, u => ({ x: from.x + geom.dx * u, y: from.y + geom.dy * u }), { x: geom.dx, y: geom.dy }, true)];
  });
}

/** A glass wall: panes between mullions, with rails at the foot and head, and the plan colour along its top. */
function glassWall(
  key: string,
  surface: object & { color: string },
  pick: Selection,
  outer: (u: number) => Point,
  inward: Point,
  dir: Point,
  stretch: Stretch,
  holes: readonly Rect[],
  z0: number,
  z1: number,
): ScenePiece {
  const t = stretch.thickness;
  const length = stretch.end - stretch.start;
  const height = z1 - z0;
  const origin = outer(stretch.start + length / 2);
  const at: Vec3 = [origin.x + (inward.x * t) / 2, origin.y + (inward.y * t) / 2, z0];
  const local = holes.map(hole => ({ u0: hole.u0 - stretch.start - length / 2, u1: hole.u1 - stretch.start - length / 2, z0: hole.z0 - z0, z1: hole.z1 - z0 }));
  const parts: UnitPart[] = [];
  const bar = 0.06;
  const half = length / 2;
  const clear = (u: number) => local.filter(hole => hole.u0 < u && hole.u1 > u);
  const bars = (u0: number, u1: number, lo: number, hi: number, depth = t) => {
    if (u1 - u0 > 0.005 && hi - lo > 0.005) parts.push(slab('frame', [u0, -depth / 2, lo], [u1, depth / 2, hi]));
  };
  const bays = Math.max(1, Math.round(length / 1.4));
  for (let index = 0; index <= bays; index += 1) {
    const u = Math.max(-half + bar / 2, Math.min(half - bar / 2, -half + (length * index) / bays));
    const from = clear(u).reduce((lo, hole) => (hole.z0 < 0.05 ? Math.max(lo, hole.z1) : lo), 0);
    bars(u - bar / 2, u + bar / 2, from, height - 0.03);
  }
  for (const rect of local.reduce(cut, [{ u0: -half, u1: half, z0: 0.02, z1: 0.1 }])) bars(rect.u0, rect.u1, rect.z0, rect.z1);
  bars(-half, half, height - 0.1, height - 0.03);
  const transom = 2.2;
  if (height > 2.7) for (const rect of local.reduce(cut, [{ u0: -half, u1: half, z0: transom, z1: transom + 0.06 }])) bars(rect.u0, rect.u1, rect.z0, rect.z1);
  for (const hole of local) {
    bars(hole.u0 - 0.04, hole.u0, hole.z0, hole.z1);
    bars(hole.u1, hole.u1 + 0.04, hole.z0, hole.z1);
    bars(hole.u0 - 0.04, hole.u1 + 0.04, hole.z1, hole.z1 + 0.05);
  }
  for (const rect of local.reduce(cut, [{ u0: -half + 0.02, u1: half - 0.02, z0: 0.08, z1: height - 0.08 }])) parts.push(slab('glazing', [rect.u0, -0.012, rect.z0], [rect.u1, 0.012, rect.z1]));
  parts.push(slab('air', [-half, -t / 2, height - 0.03], [half, t / 2, height]));
  const model: UnitModel = { key: `glass-wall|${[length, height, t].map(round).join('|')}|${local.map(hole => [hole.u0, hole.u1, hole.z0, hole.z1].map(round).join(',')).join(';')}`, parts };
  return { key, category: 'walls', shape: 'model', at, yaw: Math.atan2(dir.y, dir.x), model, ...surface, pick };
}

export interface DoorLook {
  width: number;
  height: number;
  depth: number;
  hinge: 1 | -1;
  leaf: UnitMaterial;
  frame: UnitMaterial;
}

/** How far a door stands open when nothing moves. */
const AJAR_DEG = 48;

/** A door in its frame. y points the way it opens; the hinge is at the +x or −x jamb. */
export function doorModel({ width, height, depth, hinge, leaf: leafMaterial, frame: frameMaterial }: DoorLook, openDeg = AJAR_DEG): UnitModel {
  const parts: UnitPart[] = [];
  const half = width / 2;
  const jamb = 0.05;
  const face = depth / 2 + 0.012;
  parts.push(slab(frameMaterial, [-half, -face, 0], [-half + jamb, face, height], { edge: true }));
  parts.push(slab(frameMaterial, [half - jamb, -face, 0], [half, face, height], { edge: true }));
  parts.push(slab(frameMaterial, [-half + jamb, -face, height - jamb], [half - jamb, face, height]));
  parts.push(slab('aluminum', [-half + jamb, -depth / 2, 0.05], [half - jamb, depth / 2, 0.068]));
  const thick = 0.045;
  const leaf = width - jamb * 2 - 0.008;
  const tall = height - jamb - 0.085;
  const pivot = { x: hinge * (half - jamb - 0.004), y: depth / 2 - 0.03 };
  const angle = (openDeg * Math.PI) / 180;
  // Along the leaf from its hinge, and the direction its opening face looks.
  const along = { x: -hinge * Math.cos(angle), y: Math.sin(angle) };
  const normal = { x: hinge * Math.sin(angle), y: Math.cos(angle) };
  const turn = Math.atan2(along.y, along.x);
  const put = (m: UnitMaterial, s: number, off: number, z: number, size: Vec3, extra: { bevel?: number; edge?: boolean } = {}) =>
    parts.push({ k: 'box', m, c: [pivot.x + along.x * s + normal.x * off, pivot.y + along.y * s + normal.y * off, z], s: size, rot: [0, 0, turn], ...extra });
  put(leafMaterial, leaf / 2, -thick / 2, 0.075 + tall / 2, [leaf, thick, tall], { edge: true });
  for (const z of [0.28, height / 2, height - 0.32]) parts.push({ k: 'cyl', m: 'stainless', c: [pivot.x, pivot.y + 0.008, z], r: 0.012, h: 0.1 });
  for (const side of [0, 1]) {
    const off = side ? 0.008 : -thick - 0.008;
    const proud = side ? 0.05 : -thick - 0.05;
    put('stainless', leaf - 0.075, off, 1.0, [0.06, 0.016, 0.2]);
    put('stainless', leaf - 0.075, (off + proud) / 2, 1.03, [0.02, 0.05, 0.02]);
    put('stainless', leaf - 0.13, proud, 1.03, [0.13, 0.02, 0.02]);
    if (leafMaterial !== 'wood') put('stainless', leaf / 2, side ? 0.002 : -thick - 0.002, 0.075 + 0.14, [leaf - 0.06, 0.004, 0.24]);
  }
  return { key: `door|${[width, height, depth].map(round).join('|')}|${hinge}|${leafMaterial}|${frameMaterial}|${openDeg}`, parts };
}

/** A framed window: y points outward. */
function windowModel(width: number, height: number, depth: number, frame: UnitMaterial): UnitModel {
  const parts: UnitPart[] = [];
  const half = width / 2;
  const bar = Math.min(0.055, width * 0.12);
  const deep = Math.min(0.09, depth);
  const y0 = depth / 2 - deep - Math.min(0.03, depth - deep);
  const y1 = y0 + deep;
  parts.push(slab(frame, [-half, y0, 0], [-half + bar, y1, height], { edge: true }));
  parts.push(slab(frame, [half - bar, y0, 0], [half, y1, height], { edge: true }));
  parts.push(slab(frame, [-half + bar, y0, height - bar], [half - bar, y1, height]));
  parts.push(slab(frame, [-half + bar, y0, 0], [half - bar, y1, bar]));
  const bays = Math.max(1, Math.round(width / 0.95));
  for (let index = 1; index < bays; index += 1) {
    const x = -half + (width * index) / bays;
    parts.push(slab(frame, [x - bar * 0.4, y0 + 0.01, bar], [x + bar * 0.4, y1 - 0.01, height - bar]));
  }
  if (height > 1.9) parts.push(slab(frame, [-half + bar, y0 + 0.01, height * 0.72], [half - bar, y1 - 0.01, height * 0.72 + bar * 0.8]));
  const mid = (y0 + y1) / 2;
  parts.push(slab('glazing', [-half + bar, mid - 0.011, bar], [half - bar, mid + 0.011, height - bar]));
  // Sill outside, stool inside.
  parts.push(slab('aluminum', [-half - 0.03, y1 - 0.01, -0.02], [half + 0.03, depth / 2 + 0.05, 0.012]));
  parts.push(slab('panel', [-half - 0.04, -depth / 2 - 0.05, -0.015], [half + 0.04, y0 + 0.005, 0.012]));
  return { key: `window|${[width, height, depth].map(round).join('|')}|${frame}`, parts };
}

/** A trimmed hole. */
function casedOpening(width: number, height: number, depth: number, sill: boolean): UnitModel {
  const parts: UnitPart[] = [];
  const half = width / 2;
  const trim = 0.07;
  const face = depth / 2 + 0.014;
  const foot = sill ? -trim : 0;
  for (const side of [-1, 1]) {
    const [y0, y1] = side < 0 ? [-face, -depth / 2] : [depth / 2, face];
    parts.push(slab('white', [-half - trim, y0, foot], [-half + 0.005, y1, height + trim], { edge: true }));
    parts.push(slab('white', [half - 0.005, y0, foot], [half + trim, y1, height + trim], { edge: true }));
    parts.push(slab('white', [-half + 0.005, y0, height - 0.005], [half - 0.005, y1, height + trim]));
    if (sill) parts.push(slab('white', [-half + 0.005, y0, -trim], [half - 0.005, y1, 0.005]));
  }
  return { key: `cased|${[width, height, depth].map(round).join('|')}|${sill}`, parts };
}

function leafMaterial(opening: { constructionId?: string | null; layers?: StackLayer[] }): UnitMaterial {
  const layers = resolveStack(opening, allAssemblies(), allMaterials());
  if (layers.length === 0) return 'air';
  return nameOf(layers[0]).includes('wood') ? 'wood' : 'doorPaint';
}

function addOpenings(pieces: ScenePiece[], project: Project, places: readonly Place[]): void {
  const edgesOf = new Map<string, Edge[]>();
  for (const { room, opening } of places) {
    if (!edgesOf.has(room.id)) edgesOf.set(room.id, roomEdges(project, room));
    const edge = edgesOf.get(room.id)!.find(item => (opening.edge != null ? item.edge === opening.edge : item.wallFace === opening.face));
    if (!edge) continue;
    const ends = openingEnds(room, opening);
    const mid = { x: (ends.x0 + ends.x1) / 2, y: (ends.y0 + ends.y1) / 2 };
    const u = (mid.x - edge.a.x) * edge.dx + (mid.y - edge.a.y) * edge.dy;
    const stretch = edge.stretches.find(item => u >= item.start && u <= item.end) ?? edge.stretches[0];
    const depth = stretch.outside ? stretch.thickness : stretch.thickness * 2;
    const inward = { x: -edge.dy, y: edge.dx };
    const shift = stretch.outside ? stretch.thickness / 2 : 0;
    const sill = Math.max(0, opening.sillM);
    const height = Math.max(0.1, Math.min(opening.heightM, room.heightM - 0.06 - sill));
    const width = Math.max(opening.widthM, 0.1);
    const at: Vec3 = [mid.x + inward.x * shift, mid.y + inward.y * shift, room.zM + sill];
    const color = opening.kind === 'window' ? MARK_COLOR.window : opening.kind === 'door' ? MARK_COLOR.door : MARK_COLOR.opening;
    const base = { key: `${room.id}:open:${opening.id}`, category: 'openings' as const, shape: 'model' as const, at, color, roomId: room.id, pick: { kind: 'opening' as const, roomId: room.id, id: opening.id } };
    if (opening.kind === 'door') {
      const wall = openingLine(room, opening);
      const arc = doorArc(wall, doorHinge(opening), doorSwingSide(opening));
      // The hinge is at the start or end of the opening, along its wall.
      const towardHinge = (doorHinge(opening) === 'end' ? 1 : -1) * (wall.dx * arc.ny - wall.dy * arc.nx);
      const material = leafMaterial(opening);
      const door: DoorLook = { width, height, depth, hinge: towardHinge >= 0 ? 1 : -1, leaf: material, frame: material === 'air' ? 'air' : material === 'wood' ? 'wood' : 'doorFrame' };
      pieces.push({ ...base, yaw: Math.atan2(arc.ny, arc.nx) - Math.PI / 2, model: doorModel(door), door });
    } else if (opening.kind === 'window') {
      pieces.push({ ...base, yaw: Math.atan2(-inward.y, -inward.x) - Math.PI / 2, model: windowModel(width, height, depth, 'frame') });
    } else {
      pieces.push({ ...base, yaw: Math.atan2(-inward.y, -inward.x) - Math.PI / 2, model: casedOpening(width, height, depth, sill > 0.05) });
    }
  }
}

/** Walls drawn freehand have no construction: flat, but with their openings cut to size. */
function addDrawnWalls(pieces: ScenePiece[], project: Project, holes: readonly Hole[]): void {
  for (const run of project.wallRuns ?? []) {
    const geom = runGeom(run);
    if (geom.length < 0.05) continue;
    const dir = { x: geom.dx, y: geom.dy };
    const half = DRAWN_WALL_M / 2;
    const line = (offset: number) => (u: number): Point => ({ x: geom.x0 + geom.dx * u + geom.nx * offset, y: geom.y0 + geom.dy * u + geom.ny * offset });
    const right = line(-half);
    const left = line(half);
    const pick: Selection = { kind: 'wallRun', id: run.id };
    const cuts = holesOn({ a: { x: geom.x0, y: geom.y0 }, dx: geom.dx, dy: geom.dy, length: geom.length }, holes).map(hole => ({ ...hole, u0: Math.max(0, hole.u0), u1: Math.min(geom.length, hole.u1) }));
    const faces: ShellFace[] = [level('plan', [right(0), right(geom.length), left(geom.length), left(0)], DRAWN_WALL_HEIGHT_M, true, dir)];
    for (const rect of cuts.reduce(cut, [{ u0: 0, u1: geom.length, z0: 0, z1: DRAWN_WALL_HEIGHT_M }])) {
      faces.push(upright('plan', rect, right, dir, true), upright('plan', rect, left, dir, false));
      const quad = [right(rect.u0), right(rect.u1), left(rect.u1), left(rect.u0)];
      if (rect.z1 < DRAWN_WALL_HEIGHT_M - 0.01) faces.push(level('plan', quad, rect.z1, true, dir));
      if (rect.z0 > 0.05) faces.push(level('plan', quad, rect.z0, false, dir));
      for (const [u, forward] of [[rect.u0, false], [rect.u1, true]] as const) {
        const p = right(u);
        faces.push(upright('plan', { u0: 0, u1: DRAWN_WALL_M, z0: rect.z0, z1: rect.z1 }, s => ({ x: p.x + geom.nx * s, y: p.y + geom.ny * s }), { x: geom.nx, y: geom.ny }, forward));
      }
    }
    pieces.push({ key: `${run.id}:wall`, category: 'walls', shape: 'shell', faces, sig: shellSig(faces), color: INTERFACE_COLOR, pick });
    for (const opening of run.openings) {
      const size = runOpeningSize(opening);
      const mid = opening.offsetM + opening.widthM / 2;
      const centreAt = line(0)(mid);
      const door = opening.kind === 'door';
      const drawnDoor: DoorLook = { width: opening.widthM, height: size.height, depth: DRAWN_WALL_M, hinge: -1, leaf: 'air', frame: 'air' };
      pieces.push({
        key: `${run.id}:open:${opening.id}`,
        category: 'openings',
        shape: 'model',
        at: [centreAt.x, centreAt.y, size.sill],
        yaw: Math.atan2(geom.dy, geom.dx),
        ...(door ? { model: doorModel(drawnDoor), door: drawnDoor } : { model: windowModel(opening.widthM, size.height, DRAWN_WALL_M, 'frame') }),
        color: door ? MARK_COLOR.door : MARK_COLOR.window,
        pick: { kind: 'wallOpening', wallId: run.id, id: opening.id },
      });
    }
  }
}

/** Walls, openings, floors, ceilings and roofs of the whole project, in their materials. `hung`: ceiling heights by room. */
export function addBuilding(pieces: ScenePiece[], project: Project, hung: ReadonlyMap<string, number>): void {
  const places = openingPlaces(project);
  const holes = holesOf(project, places);
  for (const room of project.rooms) addRoomShell(pieces, project, room, holes, hung.get(room.id));
  addOpenings(pieces, project, places);
  addDrawnWalls(pieces, project, holes);
}

/** How far a room's wall reaches in from its line, at the point of it nearest here. */
export function wallDepthAt(project: Project, room: Room, x: number, y: number): number {
  let best = { distance: Infinity, depth: 0.15 };
  for (const edge of roomEdges(project, room)) {
    const u = Math.min(edge.length, Math.max(0, (x - edge.a.x) * edge.dx + (y - edge.a.y) * edge.dy));
    const distance = Math.hypot(edge.a.x + edge.dx * u - x, edge.a.y + edge.dy * u - y);
    const stretch = edge.stretches.find(item => u >= item.start - 0.001 && u <= item.end + 0.001);
    if (distance < best.distance && stretch) best = { distance, depth: stretch.thickness };
  }
  return best.depth;
}

/** A solid stretch of wall, for walking in 3D: a box along a line, from offset `v0` to `v1` on the line's left. */
export interface WalkWall {
  ax: number;
  ay: number;
  dx: number;
  dy: number;
  u0: number;
  u1: number;
  v0: number;
  v1: number;
  z0: number;
  z1: number;
}

/** An opening this near the floor, and this tall, can be walked through. */
const WALK_STEP_M = 0.3;
const WALK_HEADROOM_M = 1.5;

/** What stops someone walking: the walls as drawn, with gaps where a door or a doorway opens. Windows stay shut. */
export function walkWalls(project: Project): WalkWall[] {
  const runs = project.wallRuns ?? [];
  const doorsOnly = { ...project, wallRuns: runs.map(run => ({ ...run, openings: run.openings.filter(opening => opening.kind === 'door') })) };
  const holes = holesOf(doorsOnly, openingPlaces(project).filter(place => place.opening.kind !== 'window'));
  const solid = (line: { a: Point; dx: number; dy: number; length: number }, span: { u0: number; u1: number; v0: number; v1: number }, z0: number, z1: number): WalkWall[] => {
    const gaps = holesOn(line, holes).filter(hole => hole.z0 <= z0 + WALK_STEP_M && hole.z1 >= z0 + WALK_HEADROOM_M);
    return gaps
      .reduce((rects, gap) => cut(rects, { ...gap, z0: 0, z1: 1 }), [{ u0: span.u0, u1: span.u1, z0: 0, z1: 1 }])
      .map(rect => ({ ax: line.a.x, ay: line.a.y, dx: line.dx, dy: line.dy, u0: rect.u0, u1: rect.u1, v0: span.v0, v1: span.v1, z0, z1 }));
  };
  return [
    ...project.rooms.flatMap(room =>
      roomEdges(project, room).flatMap(edge =>
        edge.stretches.flatMap(stretch => solid(edge, { u0: stretch.start, u1: stretch.end, v0: 0, v1: stretch.thickness }, room.zM, room.zM + room.heightM)),
      ),
    ),
    ...runs.flatMap(run => {
      const geom = runGeom(run);
      if (geom.length < 0.05) return [];
      return solid({ a: { x: geom.x0, y: geom.y0 }, dx: geom.dx, dy: geom.dy, length: geom.length }, { u0: 0, u1: geom.length, v0: -DRAWN_WALL_M / 2, v1: DRAWN_WALL_M / 2 }, 0, DRAWN_WALL_HEIGHT_M);
    }),
  ];
}
