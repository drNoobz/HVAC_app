/**
 * What the 3D view draws, as plain data: one list of pieces and labels built from the project with the same helpers
 * the Plan view uses, so the two views cannot drift apart. The 3D component only renders this list. Colours here
 * are the plan's data colours (hex); the renderer passes them through ink() / wash() for the theme.
 *
 * Every piece has a category, for the Visibility and graphics settings, the phase fade and the Layers menu.
 */
import { isUnit, placedPorts, unitSections } from './airUnits';
import { outdoorOpening, OUTSIDE_IN_COLOR, OUTSIDE_OUT_COLOR, terminalAirColor } from './airColors';
import { addBuilding, hasHungCeiling, wallDepthAt, type DoorLook, type ShellFace } from './buildingScene';
import { equipmentSizeM, getProduct } from './catalog';
import { ductPointAt, onRoomWall, roomPointAt, SENSOR_HEIGHT_M, SENSOR_OFF_WALL_M } from './controlDrops';
import { pointModel } from './controlModels';
import { SERVICE_COLOR } from './ductCatalog';
import { doorArc, doorHinge, doorSwingSide } from './doorSwing';
import { ductFlows, ductSizeLabel, ductViewOf, endRise, portWorld } from './ducts';
import { addLoads } from './loadScene';
import { addOutdoorScene } from './outdoorScene';
import type { DuctService, Project, Room, Selection, WallFace } from './types';
import { formatArea, formatFlow } from './units';
import { equipmentTag } from './tags';
import { unitModel, type UnitModel } from './unitModels';
import { fade, ink } from './theme';
import { LABEL_PRIORITY } from './viewRules';
import { openingLine, openingMid, openingsOn, wallLineOf } from './openingWalls';
import { outlineCentroid, pointInOutline, polygonArea, roomLoop, runGeom, solidSpans, WALL_THICK_M } from './wallDraw';
import { edgePortions, facePortions, INTERFACE_COLOR, interfaceConstructionColor, MARK_COLOR, portionFill, portionInterfaceKey, roomFill } from './walls';

export type Vec3 = [number, number, number];

export type SceneCategory = 'walls' | 'floors' | 'ceilings' | 'roofs' | 'openings' | 'equipment' | 'terminals' | 'ducts' | 'loads' | 'fixtures' | 'controls' | 'site';

/** Which Layers row shows a category, and which phase-fade value applies to it (`stepFade` keys). */
export const SCENE_CATEGORIES: { id: SceneCategory; label: string; layer: 'spaces' | 'loads' | 'equipment' | 'ducts' | 'controls' | 'site'; fade?: 'fixtures' }[] = [
  { id: 'walls', label: 'Walls', layer: 'spaces' },
  { id: 'floors', label: 'Floors', layer: 'spaces' },
  { id: 'ceilings', label: 'Ceilings', layer: 'spaces' },
  { id: 'roofs', label: 'Roofs', layer: 'spaces' },
  { id: 'openings', label: 'Doors and windows', layer: 'spaces' },
  { id: 'equipment', label: 'Equipment', layer: 'equipment' },
  { id: 'terminals', label: 'Air terminals', layer: 'equipment' },
  { id: 'ducts', label: 'Ducts', layer: 'ducts' },
  { id: 'loads', label: 'Loads', layer: 'loads' },
  { id: 'fixtures', label: 'Fixtures', layer: 'loads', fade: 'fixtures' },
  { id: 'controls', label: 'Sensors', layer: 'controls' },
  { id: 'site', label: 'Site', layer: 'site' },
];

/** Building surfaces: the categories that ghost surfaces make see-through. */
export const SURFACE_CATEGORIES: readonly SceneCategory[] = ['walls', 'floors', 'ceilings', 'roofs', 'openings'];

interface PieceBase {
  key: string;
  category: SceneCategory;
  /** What a click selects. */
  pick: Selection;
  /** Plan data colour (hex). */
  color: string;
  /** Fills (floors, ceilings, loads) are washed in dark; everything else is inked. */
  fill?: boolean;
  /** For highlighting: the room a surface or opening belongs to, its interface stretch, its system. */
  roomId?: string;
  face?: 'floor' | 'ceiling' | 'walls';
  wallFace?: WallFace;
  edge?: number;
  interfaceKey?: string;
  systemId?: string | null;
  /** Glass and translucent leaves keep this opacity at most. */
  maxOpacity?: number;
  /** Draw crisp outline edges (boxes). */
  edges?: boolean;
  /** Painted marks (flow chevrons): flat colour, no lighting or shadow. */
  unlit?: boolean;
  /** Only drawn, where the 3D view sets an item lower than it is mounted: the clash check ignores it. */
  lookOnly?: boolean;
  /** Casts no sun shadow (light fixtures). */
  noShadow?: boolean;
}

export type ScenePiece =
  | (PieceBase & { shape: 'box'; center: Vec3; size: Vec3; yaw: number })
  | (PieceBase & { shape: 'slab'; outline: { x: number; y: number }[]; z: number; depth: number })
  | (PieceBase & { shape: 'tube'; from: Vec3; to: Vec3; radius: number })
  | (PieceBase & { shape: 'beam'; from: Vec3; to: Vec3; width: number; height: number })
  | (PieceBase & { shape: 'ball'; at: Vec3; radius: number })
  | (PieceBase & { shape: 'cone'; at: Vec3; toward: Vec3; radius: number; length: number })
  | (PieceBase & { shape: 'puck'; at: Vec3; radius: number; height: number })
  | (PieceBase & { shape: 'chevron'; at: Vec3; yaw: number; width: number; length: number })
  /**
   * Building surfaces in their materials (`buildingScene.ts`): flat faces, each with a finish. `sig` changes when the
   * faces do; `tint` is how much of the plan colour (a room's fill) shows in the materials.
   */
  | (PieceBase & { shape: 'shell'; faces: ShellFace[]; sig: string; tint?: number })
  /**
   * Equipment, a load, a door or a window drawn part by part (`unitModels.ts`, `loadModels.ts`, `buildingScene.ts`). `at` is the centre of its underside.
   * With `copies`, the same model stands at each of them instead (people, chairs, lights). `door`: what it takes to draw
   * it at another angle, for the simulation.
   */
  | (PieceBase & { shape: 'model'; at: Vec3; yaw: number; model: UnitModel; copies?: { at: Vec3; yaw: number }[]; door?: DoorLook });

/** The plain box an item fills, for the clash check. It stays the same however the item is drawn. */
export interface SolidBox {
  equipmentId: string;
  center: Vec3;
  size: Vec3;
  yaw: number;
}

export interface SceneLabel {
  key: string;
  category: SceneCategory;
  text: string;
  detail?: string;
  at: Vec3;
  priority: number;
  /** Shown only with "Details on all items" or when its item is selected. */
  detailOnly: boolean;
  pick?: Selection;
  /** Text colour (hex data colour) for coloured tags such as OUTSIDE AIR. */
  color?: string;
}

export interface Scene3D {
  pieces: ScenePiece[];
  labels: SceneLabel[];
  /** Equipment envelopes, for the clash check. */
  solids: SolidBox[];
  /** Air types drawn, for the air key. */
  services: DuctService[];
  /** Bounding box of the rooms (or a default), for camera poses. */
  bounds: { min: Vec3; max: Vec3 };
}

const SHELL_M = 0.15;
const SLAB_M = 0.05;
const DRAWN_WALL_HEIGHT_M = 3.05;

type Panel = { u: number; v: number; du: number; dv: number };

function subtractPanel(panel: Panel, hole: Panel): Panel[] {
  const x0 = panel.u;
  const y0 = panel.v;
  const x1 = panel.u + panel.du;
  const y1 = panel.v + panel.dv;
  const ix0 = Math.max(x0, hole.u);
  const iy0 = Math.max(y0, hole.v);
  const ix1 = Math.min(x1, hole.u + hole.du);
  const iy1 = Math.min(y1, hole.v + hole.dv);
  if (ix1 <= ix0 + 1e-4 || iy1 <= iy0 + 1e-4) return [panel];
  const parts: Panel[] = [];
  if (iy0 > y0 + 0.01) parts.push({ u: x0, v: y0, du: x1 - x0, dv: iy0 - y0 });
  if (y1 > iy1 + 0.01) parts.push({ u: x0, v: iy1, du: x1 - x0, dv: y1 - iy1 });
  if (ix0 > x0 + 0.01) parts.push({ u: x0, v: iy0, du: ix0 - x0, dv: iy1 - iy0 });
  if (x1 > ix1 + 0.01) parts.push({ u: ix1, v: iy0, du: x1 - ix1, dv: iy1 - iy0 });
  return parts;
}

function wallPanels(span: number, height: number, openings: Room['openings']): Panel[] {
  let panels: Panel[] = [{ u: 0, v: 0, du: span, dv: height }];
  openings.forEach(opening => {
    const hole = { u: opening.offsetM, v: opening.sillM, du: opening.widthM, dv: opening.heightM };
    panels = panels.flatMap(panel => subtractPanel(panel, hole));
  });
  return panels;
}

function rectOutline(room: Room): { x: number; y: number }[] {
  return [
    { x: room.xM, y: room.yM },
    { x: room.xM + room.lengthM, y: room.yM },
    { x: room.xM + room.lengthM, y: room.yM + room.widthM },
    { x: room.xM, y: room.yM + room.widthM },
  ];
}

function insetRect(room: Room, inset: number): { x: number; y: number }[] {
  const ix = Math.min(inset, room.lengthM * 0.45);
  const iy = Math.min(inset, room.widthM * 0.45);
  return [
    { x: room.xM + ix, y: room.yM + iy },
    { x: room.xM + room.lengthM - ix, y: room.yM + iy },
    { x: room.xM + room.lengthM - ix, y: room.yM + room.widthM - iy },
    { x: room.xM + ix, y: room.yM + room.widthM - iy },
  ];
}

function surfaceColor(own: string | null, kind: 'interface' | 'outside', constructionId: string | null | undefined): string {
  return own ?? (kind === 'interface' ? INTERFACE_COLOR : portionFill(constructionId, 'outside'));
}

/** A room's surfaces and openings as plain coloured boxes (Realistic materials off). */
function addRoom(pieces: ScenePiece[], project: Project, room: Room, hung: number | undefined): void {
  const rooms = project.rooms;
  if (room.heightM <= 0) return;
  const outline = room.outline && room.outline.length >= 3 ? room.outline : room.lengthM > 0 && room.widthM > 0 ? rectOutline(room) : null;
  if (!outline) return;
  const fill = roomFill(room.use);
  const surface = { roomId: room.id, fill: true as const };
  // Rectangular rooms' slabs stop inside their walls, so floor and wall faces never fight for the same pixels.
  const slab = room.outline && room.outline.length >= 3 ? outline : insetRect(room, SHELL_M + 0.015);
  pieces.push({ key: `${room.id}:floor`, category: 'floors', shape: 'slab', outline: slab, z: room.zM + 0.012, depth: SLAB_M, color: fill, ...surface, face: 'floor', pick: { kind: 'surface', roomId: room.id, face: 'floor' } });
  if (hung != null) pieces.push({ key: `${room.id}:ceiling`, category: 'ceilings', shape: 'slab', outline: slab, z: hung, depth: 0.02, color: fill, ...surface, face: 'ceiling', pick: { kind: 'surface', roomId: room.id, face: 'ceiling' } });
  pieces.push({ key: `${room.id}:roof`, category: 'roofs', shape: 'slab', outline: slab, z: room.zM + room.heightM - SLAB_M, depth: SLAB_M, color: fill, ...surface, face: 'ceiling', pick: { kind: 'surface', roomId: room.id, face: 'ceiling' } });

  if (room.outline && room.outline.length >= 3) {
    const loop = room.outline;
    for (let edge = 0; edge < loop.length; edge += 1) {
      const a = loop[edge];
      const wall = wallLineOf(room, { edge })!;
      if (wall.length < 0.05) continue;
      const panels = wallPanels(wall.length, room.heightM, openingsOn(room, { edge }));
      const constructionId = room.edgeWalls?.[edge]?.constructionId;
      const spans = edgePortions(room, edge, rooms);
      const list = spans.length > 0 ? spans : [{ startM: 0, endM: wall.length, kind: 'outside' as const, names: [], roomIds: [], anchors: [] }];
      list.forEach((portion, index) => {
        if (portion.endM - portion.startM < 0.05) return;
        const interfaceKey = portionInterfaceKey(room, portion, { edge }, spans) ?? undefined;
        const own = interfaceKey ? interfaceConstructionColor(project.interfaceWalls?.[interfaceKey]) : null;
        // Inset the wall into its own room so two rooms' walls sit side by side, not inside each other.
        panels.forEach((panel, panelIndex) => {
          const from = Math.max(panel.u, portion.startM);
          const to = Math.min(panel.u + panel.du, portion.endM);
          if (to - from < 0.01) return;
          const mid = (from + to) / 2;
          pieces.push({
            key: `${room.id}:e${edge}:${index}:${panelIndex}`,
            category: 'walls',
            shape: 'box',
            center: [a.x + wall.dx * mid - wall.ox * (SHELL_M / 2), a.y + wall.dy * mid - wall.oy * (SHELL_M / 2), room.zM + panel.v + panel.dv / 2],
            size: [to - from, SHELL_M, panel.dv],
            yaw: Math.atan2(wall.dy, wall.dx),
            color: surfaceColor(own, portion.kind, constructionId),
            roomId: room.id,
            face: 'walls',
            edge,
            interfaceKey,
            edges: true,
            pick: interfaceKey ? { kind: 'interface', key: interfaceKey } : { kind: 'surface', roomId: room.id, face: 'walls', edge },
          });
        });
      });
    }
  } else {
    (['px', 'nx', 'py', 'ny'] as const).forEach(face => {
      const alongX = face === 'py' || face === 'ny';
      const span = alongX ? room.lengthM : room.widthM;
      const trim = alongX ? Math.min(SHELL_M + 0.004, Math.max(0, span / 2 - 0.02)) : 0;
      const constructionId = room.surfaces.walls[face].constructionId;
      const portions = facePortions(room, face, rooms);
      wallPanels(span, room.heightM, room.openings.filter(opening => opening.face === face)).forEach((panel, panelIndex) => {
        let u = panel.u;
        let du = panel.du;
        if (trim > 0) {
          const u0 = Math.max(panel.u, trim);
          const u1 = Math.min(panel.u + panel.du, span - trim);
          if (u1 - u0 <= 0.01) return;
          u = u0;
          du = u1 - u0;
        }
        const slices = portions.flatMap(portion => {
          const s0 = Math.max(u, portion.startM);
          const s1 = Math.min(u + du, portion.endM);
          return s1 - s0 <= 0.01 ? [] : [{ u: s0, du: s1 - s0, kind: portion.kind, portion }];
        });
        (slices.length > 0 ? slices : [{ u, du, kind: 'outside' as const, portion: undefined }]).forEach((slice, sliceIndex) => {
          const x = alongX ? room.xM + slice.u + slice.du / 2 : face === 'px' ? room.xM + room.lengthM - SHELL_M / 2 : room.xM + SHELL_M / 2;
          const y = alongX ? (face === 'py' ? room.yM + room.widthM - SHELL_M / 2 : room.yM + SHELL_M / 2) : room.yM + slice.u + slice.du / 2;
          const interfaceKey = slice.portion ? portionInterfaceKey(room, slice.portion, { wallFace: face }, portions) ?? undefined : undefined;
          const own = interfaceKey ? interfaceConstructionColor(project.interfaceWalls?.[interfaceKey]) : null;
          pieces.push({
            key: `${room.id}:${face}:${panelIndex}:${sliceIndex}`,
            category: 'walls',
            shape: 'box',
            center: [x, y, room.zM + panel.v + panel.dv / 2],
            size: alongX ? [slice.du, SHELL_M, panel.dv] : [SHELL_M, slice.du, panel.dv],
            yaw: 0,
            color: surfaceColor(own, slice.kind, constructionId),
            roomId: room.id,
            face: 'walls',
            wallFace: face,
            interfaceKey,
            edges: true,
            pick: interfaceKey ? { kind: 'interface', key: interfaceKey } : { kind: 'surface', roomId: room.id, face: 'walls', wallFace: face },
          });
        });
      });
    });
  }
  for (const opening of room.openings) {
    const wall = openingLine(room, opening);
    const mid = openingMid(room, opening);
    const door = opening.kind === 'door';
    // A door stands on the side it opens to; anything else in the middle of the wall.
    const arc = door ? doorArc(wall, doorHinge(opening), doorSwingSide(opening)) : { nx: -wall.ox, ny: -wall.oy };
    pieces.push({
      key: `${room.id}:open:${opening.id}`,
      category: 'openings',
      shape: 'box',
      center: [mid.x + arc.nx * (SHELL_M / 2), mid.y + arc.ny * (SHELL_M / 2), room.zM + opening.sillM + opening.heightM / 2],
      size: [Math.max(opening.widthM, 0.05) * (door ? 0.94 : 0.9), door ? SHELL_M * 0.5 : SHELL_M * 0.22, Math.max(opening.heightM, 0.05) * (door ? 0.97 : 0.9)],
      yaw: Math.atan2(wall.dy, wall.dx),
      color: opening.kind === 'window' ? MARK_COLOR.window : door ? MARK_COLOR.door : MARK_COLOR.opening,
      roomId: room.id,
      maxOpacity: door ? 1 : 0.42,
      edges: true,
      pick: { kind: 'opening', roomId: room.id, id: opening.id },
    });
  }
}

function addRoomLabel(labels: SceneLabel[], project: Project, room: Room): void {
  if (room.heightM <= 0) return;
  const outline = room.outline && room.outline.length >= 3 ? room.outline : room.lengthM > 0 && room.widthM > 0 ? rectOutline(room) : null;
  if (!outline) return;
  const center = outlineCentroid(outline);
  const area = Math.abs(polygonArea(outline));
  labels.push({
    key: `${room.id}:label`,
    category: 'floors',
    text: room.name || 'Space',
    detail: formatArea(area, project.units),
    at: [center.x, center.y, room.zM + room.heightM + 0.35],
    priority: LABEL_PRIORITY.room,
    detailOnly: false,
    pick: { kind: 'room', id: room.id },
  });
}

function addDrawnWalls(pieces: ScenePiece[], project: Project): void {
  for (const run of project.wallRuns ?? []) {
    const geom = runGeom(run);
    if (geom.length < 0.05) continue;
    const yaw = Math.atan2(geom.dy, geom.dx);
    solidSpans(geom.length, run.openings).forEach(([start, end], index) => {
      const length = end - start;
      if (length < 0.02) return;
      const mid = (start + end) / 2;
      pieces.push({
        key: `${run.id}:${index}`,
        category: 'walls',
        shape: 'box',
        center: [geom.x0 + geom.dx * mid, geom.y0 + geom.dy * mid, DRAWN_WALL_HEIGHT_M / 2],
        size: [length, WALL_THICK_M, DRAWN_WALL_HEIGHT_M],
        yaw,
        color: INTERFACE_COLOR,
        edges: true,
        pick: { kind: 'wallRun', id: run.id },
      });
    });
    for (const opening of run.openings) {
      const mid = opening.offsetM + opening.widthM / 2;
      const door = opening.kind === 'door';
      const height = door ? 2.13 : 1.2;
      pieces.push({
        key: `${run.id}:open:${opening.id}`,
        category: 'openings',
        shape: 'box',
        center: [geom.x0 + geom.dx * mid, geom.y0 + geom.dy * mid, door ? height / 2 : 0.9 + height / 2],
        size: [opening.widthM, 0.04, height],
        yaw,
        color: door ? MARK_COLOR.door : MARK_COLOR.window,
        maxOpacity: door ? 1 : 0.42,
        edges: true,
        pick: { kind: 'wallOpening', wallId: run.id, id: opening.id },
      });
    }
  }
}

/** Gap between a duct's underside and the top of the terminal hanging from it: the neck. */
const NECK_M = 0.12;

/** A ceiling terminal fed by a duct: it hangs under the duct's end on a short neck, so the two always meet. */
interface Hang {
  /** Duct centreline height and depth at the terminal. */
  z: number;
  depth: number;
  neckRadius: number;
  color: string;
  runId: string;
  systemId: string | null;
}

function ductDepth(run: { shape: string; widthM: number; heightM?: number | null }): number {
  return run.shape === 'round' ? run.widthM : run.heightM ?? run.widthM * 0.67;
}

/** Where the 3D view draws an item's underside: ceiling items just under the ceiling slab, rooftop items on the roof. */
function drawnBottom(rooms: Map<string, Room>, item: Project['equipment'][number], hang: Hang | undefined): number {
  const product = getProduct(item.catalogId);
  const size = equipmentSizeM(product);
  const room = item.roomId ? rooms.get(item.roomId) : undefined;
  if (hang) return hang.z - hang.depth / 2 - NECK_M - size.heightM;
  if (product?.mount === 'ceiling') {
    const underside = (room ? room.zM + room.heightM : item.zM + size.heightM) - SLAB_M - 0.02;
    return Math.min(item.zM, underside - size.heightM);
  }
  if (product?.mount === 'roof') return Math.max(item.zM, (room ? room.zM + room.heightM : item.zM) + 0.03);
  return item.zM;
}

/**
 * Where a duct rises into a rooftop item: its connection pulled in under the casing by the duct's radius and a
 * margin, so the riser goes up into the underside rather than up the unit's edge.
 */
function roofEntry(item: { xM: number; yM: number }, at: { x: number; y: number }, radius: number): { x: number; y: number } {
  const distance = Math.hypot(item.xM - at.x, item.yM - at.y);
  if (distance < 1e-6) return at;
  const pull = Math.min(distance, radius + 0.1);
  return { x: at.x + ((item.xM - at.x) / distance) * pull, y: at.y + ((item.yM - at.y) / distance) * pull };
}

/** Half the larger cross-section dimension of a run: how far it reaches from its centreline. */
function ductReach(run: { shape: string; widthM: number; heightM?: number | null }): number {
  return Math.max(run.widthM, ductDepth(run)) / 2;
}

/** A hung ceiling is never lower than this over the floor, nor than the door heads. */
const LOWEST_CEILING_M = 2.3;
/** Where a kitchen hood's lower edge hangs over the floor: within 4 ft of the cooking surface, over people's heads. */
const HOOD_LIP_M = 2.03;
/** A face plate stands this far below the ceiling it is set in. */
const FACE_M = 0.012;
/** Ceiling items that go above a hung ceiling. Terminals and bathroom fans are set in it; hoods and wall units hang below. */
const CONCEALED: readonly string[] = ['exhaust-fan', 'air-path', 'air-handling', 'system-equipment'];

/**
 * How high each hung ceiling is drawn (its underside): just under the ducts, so they run hidden above it, with the
 * diffusers set in it. The project stores one height per room, to the structure; this is a look, and only the 3D view
 * has it. Rooms open to the structure have none, nor do rooms with nothing up there to hide.
 */
function hungCeilings(project: Project, hangs: Map<string, Hang>): Map<string, number> {
  const rooms = new Map(project.rooms.map(room => [room.id, room]));
  const loops = project.rooms.filter(room => room.heightM > 0 && hasHungCeiling(room)).map(room => ({ room, loop: roomLoop(room) }));
  const lowest = new Map<string, number>();
  const hide = (x: number, y: number, z: number) => {
    for (const { room, loop } of loops) {
      if (z < room.zM + 1.8 || z > room.zM + room.heightM || z >= (lowest.get(room.id) ?? Infinity) || !pointInOutline(loop, x, y)) continue;
      lowest.set(room.id, z);
    }
  };
  for (const run of project.ducts ?? []) {
    if (ductViewOf(run) !== 'plan') continue;
    for (let index = 1; index < run.points.length; index += 1) {
      const a = run.points[index - 1];
      const b = run.points[index];
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.25));
      for (let step = 0; step <= steps; step += 1) hide(a.x + ((b.x - a.x) * step) / steps, a.y + ((b.y - a.y) * step) / steps, run.zM - ductDepth(run) / 2 - 0.03);
    }
  }
  for (const item of project.equipment) {
    const product = getProduct(item.catalogId);
    if (product?.mount !== 'ceiling') continue;
    const hang = hangs.get(item.id);
    if (hang || CONCEALED.includes(product.category)) hide(item.xM, item.yM, drawnBottom(rooms, item, hang) + (hang ? FACE_M : -0.03));
  }
  const found = new Map<string, number>();
  lowest.forEach((z, id) => {
    const room = rooms.get(id)!;
    const heads = room.openings.filter(opening => opening.kind !== 'window').map(opening => opening.sillM + opening.heightM + 0.05);
    const least = room.zM + Math.max(LOWEST_CEILING_M, ...heads);
    found.set(id, Math.min(room.zM + room.heightM - 0.1, Math.max(least, z)));
  });
  return found;
}

/** Where an item is drawn: as `drawnBottom`, but set in a hung ceiling, under it, or a hood at its working height. */
function shownBottom(rooms: Map<string, Room>, item: Project['equipment'][number], hang: Hang | undefined, hung: ReadonlyMap<string, number>): number {
  const bottom = drawnBottom(rooms, item, hang);
  const product = getProduct(item.catalogId);
  const room = item.roomId ? rooms.get(item.roomId) : undefined;
  if (!product || product.mount !== 'ceiling' || !room) return bottom;
  if (product.category === 'kitchen-hood') return Math.min(bottom, room.zM + HOOD_LIP_M);
  const ceiling = hung.get(room.id);
  if (ceiling == null || outdoorOpening(item.catalogId) || CONCEALED.includes(product.category)) return bottom;
  if (product.category === 'air-terminal' || product.category === 'bathroom-exhaust') return ceiling - FACE_M;
  return Math.min(bottom, ceiling - equipmentSizeM(product).heightM - 0.08);
}

function hangingTerminals(project: Project): Map<string, Hang> {
  const items = new Map(project.equipment.map(item => [item.id, item]));
  const hangs = new Map<string, Hang>();
  for (const run of project.ducts ?? []) {
    if (ductViewOf(run) !== 'plan' || run.points.length < 2) continue;
    for (const end of [run.start, run.end]) {
      const item = end.equipmentId ? items.get(end.equipmentId) : undefined;
      const product = item ? getProduct(item.catalogId) : undefined;
      if (!item || product?.category !== 'air-terminal' || product.mount !== 'ceiling' || hangs.has(item.id)) continue;
      const size = equipmentSizeM(product);
      const depth = ductDepth(run);
      const duct = run.shape === 'round' ? run.widthM / 2 : (Math.min(run.widthM, depth) / 2) * 0.8;
      hangs.set(item.id, {
        z: run.zM,
        depth,
        neckRadius: Math.max(0.04, Math.min(duct, Math.min(size.lengthM, size.widthM) * 0.3)),
        color: SERVICE_COLOR[run.service],
        runId: run.id,
        systemId: run.systemId,
      });
    }
  }
  return hangs;
}

function addEquipment(pieces: ScenePiece[], labels: SceneLabel[], solids: SolidBox[], project: Project, hangs: Map<string, Hang>, hung: ReadonlyMap<string, number>): void {
  const ducted = new Set<string>();
  // Each ducted connection of a rooftop item: where its riser enters the underside, and the duct's reach.
  const entries = new Map<string, { at: { x: number; y: number }; reach: number }>();
  const byId = new Map(project.equipment.map(item => [item.id, item]));
  for (const run of project.ducts ?? []) {
    ([['start', run.start], ['end', run.end]] as const).forEach(([which, end]) => {
      if (!end.equipmentId || !end.portId) return;
      ducted.add(`${end.equipmentId}|${end.portId}`);
      const item = byId.get(end.equipmentId);
      if (!item || ductViewOf(run) !== 'plan' || run.points.length < 2) return;
      const point = which === 'start' ? run.points[0] : run.points[run.points.length - 1];
      entries.set(`${end.equipmentId}|${end.portId}`, { at: roofEntry(item, point, ductReach(run)), reach: ductReach(run) });
    });
  }
  const rooms = new Map(project.rooms.map(room => [room.id, room]));
  for (const item of project.equipment) {
    const product = getProduct(item.catalogId);
    const size = equipmentSizeM(product);
    // Ceiling items hang just under the ceiling slab; rooftop items sit just on the roof.
    const hang = hangs.get(item.id);
    // The clash check keeps the plain box where the item is mounted; the drawing may set it in a hung ceiling.
    const mounted = drawnBottom(rooms, item, hang);
    const bottom = shownBottom(rooms, item, hang, hung);
    const airColor = terminalAirColor(item.catalogId);
    const terminal = product?.category === 'air-terminal';
    const color = airColor ?? (size.stated ? MARK_COLOR.equipment : MARK_COLOR.unsized);
    const pick: Selection = { kind: 'equipment', id: item.id };
    const top = bottom + size.heightM;
    const yaw = (item.yawDeg * Math.PI) / 180;
    const base = { category: terminal ? ('terminals' as const) : ('equipment' as const), yaw, color, systemId: item.systemId, pick };
    const solid = (center: Vec3, box: Vec3) => solids.push({ equipmentId: item.id, center, size: box, yaw });
    const model = unitModel(item);
    if (model) {
      pieces.push({ ...base, key: `eq:${item.id}`, shape: 'model', at: [item.xM, item.yM, bottom], model });
      solid([item.xM, item.yM, mounted + size.heightM / 2], [size.lengthM, size.widthM, size.heightM]);
    } else if (terminal && product?.mount === 'ceiling') {
      // A ceiling diffuser or grille: a face plate with a plenum box above it, and a darker core on its face.
      const plate = Math.min(0.04, size.heightM * 0.3);
      pieces.push({ ...base, key: `eq:${item.id}`, shape: 'box', center: [item.xM, item.yM, bottom + plate / 2], size: [size.lengthM, size.widthM, plate], edges: true });
      pieces.push({ ...base, key: `eq:${item.id}:body`, shape: 'box', center: [item.xM, item.yM, bottom + plate + (size.heightM - plate) / 2], size: [size.lengthM * 0.76, size.widthM * 0.76, size.heightM - plate], edges: true });
      pieces.push({ ...base, key: `eq:${item.id}:core`, shape: 'box', center: [item.xM, item.yM, bottom - 0.003], size: [size.lengthM * 0.56, size.widthM * 0.56, 0.006], color: fade(color, 0.45), unlit: true });
      solid([item.xM, item.yM, mounted + plate / 2], [size.lengthM, size.widthM, plate]);
      solid([item.xM, item.yM, mounted + plate + (size.heightM - plate) / 2], [size.lengthM * 0.76, size.widthM * 0.76, size.heightM - plate]);
    } else {
      pieces.push({ ...base, key: `eq:${item.id}`, shape: 'box', center: [item.xM, item.yM, bottom + size.heightM / 2], size: [size.lengthM, size.widthM, size.heightM], edges: true });
      solid([item.xM, item.yM, mounted + size.heightM / 2], [size.lengthM, size.widthM, size.heightM]);
    }
    if (hang) {
      // The neck: from the top of the terminal up into the duct, part of the duct run.
      const neck = { category: 'ducts' as const, shape: 'tube' as const, radius: hang.neckRadius, color: hang.color, systemId: hang.systemId, pick: { kind: 'duct' as const, id: hang.runId } };
      const neckEnd = mounted + size.heightM - 0.01;
      pieces.push({ ...neck, key: `eq:${item.id}:neck`, from: [item.xM, item.yM, neckEnd], to: [item.xM, item.yM, hang.z] });
      if (neckEnd - top > 0.005) pieces.push({ ...neck, key: `eq:${item.id}:neck2`, from: [item.xM, item.yM, top - 0.01], to: [item.xM, item.yM, neckEnd], lookOnly: true });
    }
    // The tag, as on the plan and in the Systems tree; the model shows as detail.
    const name = equipmentTag(item);
    labels.push({
      key: `eq:${item.id}:label`,
      category: terminal ? 'terminals' : 'equipment',
      text: item.quantity > 1 ? `${name} ×${item.quantity}` : name,
      ...(product?.model ? { detail: product.model } : {}),
      at: [item.xM, item.yM, top + 0.3],
      priority: LABEL_PRIORITY.equipment,
      detailOnly: true,
      pick,
    });

    // Units show where each duct joins: a stub in the colour of the air at that connection.
    if (product && isUnit(product)) {
      for (const port of placedPorts(item)) {
        const world = portWorld(item, port);
        if (!world) continue;
        // A rooftop unit's ducts rise through the roof into its underside, so its collars sit under it, pulled in
        // from the edge and sized to the duct. Others: on the side at mid-height when the port is on an edge, else
        // on top.
        const onEdge = Math.max(Math.abs(port.u), Math.abs(port.v)) >= 0.95;
        const roof = product.mount === 'roof';
        const entry = entries.get(`${item.id}|${port.id}`);
        const at = roof ? entry?.at ?? roofEntry(item, world, 0.16) : world;
        // Collars of neighbouring ports must not run into each other.
        const gaps = placedPorts(item).flatMap(other => {
          const there = other.id === port.id ? null : portWorld(item, other);
          if (!there) return [];
          const spot = roof ? entries.get(`${item.id}|${other.id}`)?.at ?? roofEntry(item, there, 0.16) : there;
          return [Math.hypot(spot.x - at.x, spot.y - at.y)];
        });
        const side = Math.max(0.1, Math.min(roof && entry ? entry.reach * 2 + 0.08 : 0.32, ...gaps.map(gap => gap - 0.02)));
        const [stubZ, stubH] = roof ? [bottom - 0.06, 0.12] : onEdge ? [bottom + size.heightM / 2, 0.24] : [top + 0.06, 0.12];
        pieces.push({
          key: `eq:${item.id}:port:${port.id}`,
          category: 'equipment',
          shape: 'box',
          center: [at.x, at.y, stubZ],
          size: [side, side, stubH],
          yaw: (item.yawDeg * Math.PI) / 180,
          color: SERVICE_COLOR[port.service],
          systemId: item.systemId,
          pick,
        });
        solid([at.x, at.y, stubZ + mounted - bottom], [side, side, stubH]);
      }
    }

    // Where air crosses the envelope: a vertical arrow, green coming in, brown going out.
    const crossings: { role: 'oa' | 'ea'; x: number; y: number }[] = [];
    const opening = outdoorOpening(item.catalogId);
    if (opening) crossings.push({ role: opening, x: item.xM, y: item.yM });
    if (product?.unit) {
      const sections = unitSections(item);
      const rad = (item.yawDeg * Math.PI) / 180;
      const at = (u: number, v: number) => {
        const lx = (u * size.lengthM) / 2;
        const ly = (v * size.widthM) / 2;
        return { x: item.xM + lx * Math.cos(rad) - ly * Math.sin(rad), y: item.yM + lx * Math.sin(rad) + ly * Math.cos(rad) };
      };
      const oa = sections.find(section => section.kind === 'oa-damper');
      if (oa && (oa.ducted === false || !ducted.has(`${item.id}|${product.unit.portAt.oa.id}`))) crossings.push({ role: 'oa', ...at(product.unit.portAt.oa.u, product.unit.portAt.oa.v) });
      const ea = sections.find(section => section.kind === 'exhaust-damper' || section.kind === 'relief-fan');
      if (ea && (ea.ducted === false || !ducted.has(`${item.id}|${product.unit.portAt.ea.id}`))) crossings.push({ role: 'ea', ...at(product.unit.portAt.ea.u, product.unit.portAt.ea.v) });
    }
    crossings.forEach((crossing, index) => {
      const inward = crossing.role === 'oa';
      const arrowColor = inward ? OUTSIDE_IN_COLOR : OUTSIDE_OUT_COLOR;
      const base = top + 0.15;
      const length = 0.9;
      // In: the arrow points down at the item. Out: it points up, away from it.
      const tail: Vec3 = [crossing.x, crossing.y, inward ? base + length : base];
      const tip: Vec3 = [crossing.x, crossing.y, inward ? base : base + length];
      pieces.push({ key: `eq:${item.id}:oa:${index}:shaft`, category: terminal ? 'terminals' : 'equipment', shape: 'tube', from: tail, to: [tip[0], tip[1], inward ? tip[2] + 0.28 : tip[2] - 0.28], radius: 0.05, color: arrowColor, pick });
      pieces.push({ key: `eq:${item.id}:oa:${index}:head`, category: terminal ? 'terminals' : 'equipment', shape: 'cone', at: tip, toward: [0, 0, inward ? -1 : 1], radius: 0.16, length: 0.3, color: arrowColor, pick });
      labels.push({
        key: `eq:${item.id}:oa:${index}:label`,
        category: terminal ? 'terminals' : 'equipment',
        text: 'OUTSIDE AIR',
        at: [crossing.x, crossing.y, base + length + 0.25],
        priority: LABEL_PRIORITY.outside,
        detailOnly: false,
        color: arrowColor,
        pick,
      });
    });
  }
}

/** Room sensors on their walls and duct sensors on top of their ducts. What is inside a unit is not seen from outside. */
function addControls(pieces: ScenePiece[], labels: SceneLabel[], project: Project, realistic: boolean): void {
  for (const point of project.controlPoints ?? []) {
    const pick: Selection = { kind: 'point', id: point.id };
    const location = point.location;
    let at: Vec3 | null = null;
    let yaw = 0;
    if (location.kind === 'room') {
      const room = project.rooms.find(item => item.id === location.roomId);
      const spot = roomPointAt(project, point);
      if (room && spot) {
        const wall = onRoomWall(room, spot, 0.8);
        // Its back is on the wall's face; on no wall, it hangs where it was put.
        at = wall.yawDeg == null ? [spot.xM, spot.yM, room.zM + SENSOR_HEIGHT_M] : [wall.xM, wall.yM, room.zM + SENSOR_HEIGHT_M];
        if (wall.yawDeg != null) {
          const turn = (wall.yawDeg * Math.PI) / 180;
          const move = (realistic ? wallDepthAt(project, room, wall.xM, wall.yM) : SHELL_M) - SENSOR_OFF_WALL_M + 0.002;
          yaw = turn + Math.PI;
          at = [at[0] - Math.sin(turn) * move, at[1] + Math.cos(turn) * move, at[2]];
        }
      }
    } else if (location.kind === 'duct') {
      const spot = ductPointAt(project, point);
      if (spot?.run) at = [spot.xM, spot.yM, spot.run.zM + ductDepth(spot.run) / 2];
    }
    if (!at) continue;
    pieces.push({ key: `point:${point.id}`, category: 'controls', shape: 'model', at, yaw, model: pointModel(point), color: MARK_COLOR.equipment, pick });
    labels.push({ key: `point:${point.id}:label`, category: 'controls', text: point.tag, at: [at[0], at[1], at[2] + 0.32], priority: LABEL_PRIORITY.equipment, detailOnly: true, pick });
  }
}

function addDucts(pieces: ScenePiece[], labels: SceneLabel[], project: Project, services: Set<DuctService>, hangs: Map<string, Hang>, hung: ReadonlyMap<string, number>): void {
  const flows = ductFlows(project).runs;
  const nodes = new Map((project.ductNodes ?? []).map(node => [node.id, node]));
  const runs = (project.ducts ?? []).filter(run => ductViewOf(run) === 'plan' && run.points.length >= 2);
  const items = new Map(project.equipment.map(item => [item.id, item]));
  const rooms = new Map(project.rooms.map(room => [room.id, room]));
  // A tee or junction sits at the height of its largest run; smaller runs rise or drop to meet it.
  const jointAt = new Map<string, { at: Vec3; radius: number; color: string; run: string; systemId: string | null }>();
  for (const run of runs) {
    for (const end of [run.start, run.end]) {
      const node = end.nodeId ? nodes.get(end.nodeId) : undefined;
      if (!node) continue;
      const radius = Math.max(run.widthM, ductDepth(run)) / 2;
      const prev = jointAt.get(node.id);
      if (!prev || prev.radius < radius) jointAt.set(node.id, { at: [node.x, node.y, run.zM], radius, color: SERVICE_COLOR[run.service], run: run.id, systemId: run.systemId });
    }
  }
  for (const run of runs) {
    services.add(run.service);
    const color = SERVICE_COLOR[run.service];
    const round = run.shape === 'round';
    const depth = ductDepth(run);
    const z = run.zM;
    const pick: Selection = { kind: 'duct', id: run.id };
    const base = { category: 'ducts' as const, color, systemId: run.systemId, pick };
    const segment = (key: string, from: Vec3, to: Vec3, lookOnly = false) => {
      if (Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) < 0.01) return;
      const drawn = { ...base, ...(lookOnly ? { lookOnly } : {}), key, from, to };
      pieces.push(round ? { ...drawn, shape: 'tube', radius: run.widthM / 2 } : { ...drawn, shape: 'beam', width: run.widthM, height: depth, edges: true });
    };
    const joint = (key: string, at: Vec3) => {
      if (round) pieces.push({ ...base, key, shape: 'ball', at, radius: run.widthM / 2 });
      else pieces.push({ ...base, key, shape: 'box', center: at, size: [run.widthM, run.widthM, depth], yaw: 0 });
    };
    run.points.forEach((point, index) => {
      if (index > 0) {
        const prev = run.points[index - 1];
        segment(`duct:${run.id}:${index}`, [prev.x, prev.y, z], [point.x, point.y, z]);
      }
      if (index > 0 && index < run.points.length - 1) joint(`duct:${run.id}:j${index}`, [point.x, point.y, z]);
    });
    // Each end meets what it connects to: a terminal hangs from an elbow; other equipment gets a riser (through the
    // roof to a rooftop unit); a tee sits at its largest run's height.
    (['start', 'end'] as const).forEach(which => {
      const point = which === 'start' ? run.points[0] : run.points[run.points.length - 1];
      const end = which === 'start' ? run.start : run.end;
      if (end.equipmentId && hangs.get(end.equipmentId)?.runId === run.id) {
        joint(`duct:${run.id}:${which}:elbow`, [point.x, point.y, z]);
        return;
      }
      // A rooftop item: carry on under its casing, then rise into its underside where the 3D view draws it.
      const item = end.equipmentId ? items.get(end.equipmentId) : undefined;
      if (item && getProduct(item.catalogId)?.mount === 'roof') {
        const entry = roofEntry(item, point, ductReach(run));
        const top = drawnBottom(rooms, item, undefined);
        segment(`duct:${run.id}:${which}:in`, [point.x, point.y, z], [entry.x, entry.y, z]);
        joint(`duct:${run.id}:${which}:bend`, [point.x, point.y, z]);
        if (top - z > 0.03) {
          joint(`duct:${run.id}:${which}:elbow`, [entry.x, entry.y, z]);
          segment(`duct:${run.id}:${which}:riser`, [entry.x, entry.y, z], [entry.x, entry.y, top]);
        }
        return;
      }
      // A hood hangs at its working height: its duct carries on down to the top of it.
      if (item && getProduct(item.catalogId)?.category === 'kitchen-hood') {
        const top = shownBottom(rooms, item, undefined, hung) + equipmentSizeM(getProduct(item.catalogId)).heightM;
        if (z - top > 0.03) {
          joint(`duct:${run.id}:${which}:elbow`, [point.x, point.y, z]);
          segment(`duct:${run.id}:${which}:riser`, [point.x, point.y, z], [point.x, point.y, top - 0.02], true);
          return;
        }
      }
      const node = end.nodeId ? jointAt.get(end.nodeId) : undefined;
      const rise = node ? node.at[2] - z : endRise(project, run, which);
      if (Math.abs(rise) > 0.03) {
        joint(`duct:${run.id}:${which}:elbow`, [point.x, point.y, z]);
        segment(`duct:${run.id}:${which}:riser`, [point.x, point.y, z], [point.x, point.y, z + rise]);
      }
    });

    // Flow: chevrons painted on top of the duct, pointing the way the air moves (the air key's Flow mark), about
    // one every 3 m, in a tint of the duct's own colour.
    const flow = flows.get(run.id);
    if (flow?.toward) {
      const forward = flow.toward === 'end';
      const width = Math.min(0.45, Math.max(0.12, run.widthM * 0.62));
      for (let index = 1; index < run.points.length; index += 1) {
        const a = forward ? run.points[index - 1] : run.points[index];
        const b = forward ? run.points[index] : run.points[index - 1];
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        if (length < width * 3) continue;
        const count = Math.max(1, Math.floor(length / 3));
        for (let step = 0; step < count; step += 1) {
          const t = (step + 0.5) / count;
          pieces.push({
            key: `duct:${run.id}:flow:${index}:${step}`,
            category: 'ducts',
            shape: 'chevron',
            at: [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, z + depth / 2 + 0.006],
            yaw: Math.atan2(b.y - a.y, b.x - a.x),
            width,
            length: width * 0.55,
            color: `color-mix(in srgb, ${ink(color)}, var(--flow-mark) 60%)`,
            unlit: true,
            systemId: run.systemId,
            pick,
          });
        }
      }
    }

    // Label on the longest stretch: airflow and size, as on the plan.
    let best = 1;
    let bestLength = 0;
    for (let index = 1; index < run.points.length; index += 1) {
      const length = Math.hypot(run.points[index].x - run.points[index - 1].x, run.points[index].y - run.points[index - 1].y);
      if (length > bestLength) {
        bestLength = length;
        best = index;
      }
    }
    const a = run.points[best - 1];
    const b = run.points[best];
    const flowText = flow?.flowM3s != null && flow.flowM3s > 0 ? `${formatFlow(flow.flowM3s, project.units)}${flow.partial ? '+' : ''} · ` : '';
    labels.push({
      key: `duct:${run.id}:label`,
      category: 'ducts',
      text: `${flowText}${ductSizeLabel(run, project.units)}`,
      at: [(a.x + b.x) / 2, (a.y + b.y) / 2, z + depth / 2 + 0.25],
      priority: LABEL_PRIORITY.duct,
      detailOnly: true,
      pick,
    });
  }
  for (const [id, joint] of jointAt) {
    pieces.push({ key: `node:${id}`, category: 'ducts', shape: 'ball', at: joint.at, radius: joint.radius * 1.04, color: joint.color, systemId: joint.systemId, pick: { kind: 'duct', id: joint.run } });
  }
}

/** Everything the 3D view draws for a project. `realistic` draws the building in its materials instead of flat colours. */
export function buildScene(project: Project, { realistic = false }: { realistic?: boolean } = {}): Scene3D {
  const pieces: ScenePiece[] = [];
  const labels: SceneLabel[] = [];
  const solids: SolidBox[] = [];
  const services = new Set<DuctService>();
  const hangs = hangingTerminals(project);
  const hung = hungCeilings(project, hangs);
  if (realistic) addBuilding(pieces, project, hung);
  else {
    for (const room of project.rooms) addRoom(pieces, project, room, hung.get(room.id));
    addDrawnWalls(pieces, project);
  }
  for (const room of project.rooms) addRoomLabel(labels, project, room);
  addEquipment(pieces, labels, solids, project, hangs, hung);
  addDucts(pieces, labels, project, services, hangs, hung);
  addControls(pieces, labels, project, realistic);
  addLoads(pieces, labels, project, SLAB_M, hung);
  addOutdoorScene(pieces, labels, project, realistic);
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const room of project.rooms) {
    const outline = room.outline && room.outline.length >= 3 ? room.outline : rectOutline(room);
    for (const point of outline) {
      min[0] = Math.min(min[0], point.x);
      min[1] = Math.min(min[1], point.y);
      max[0] = Math.max(max[0], point.x);
      max[1] = Math.max(max[1], point.y);
    }
    min[2] = Math.min(min[2], room.zM);
    max[2] = Math.max(max[2], room.zM + room.heightM);
  }
  const bounds = Number.isFinite(min[0]) ? { min, max } : { min: [0, 0, 0] as Vec3, max: [8, 8, 3] as Vec3 };
  return { pieces, labels, solids, services: [...services], bounds };
}

/** Does a piece belong to the selection, so it is highlighted? A selected room lights up its surfaces and openings. */
export function pieceSelected(piece: Pick<PieceBase, 'pick' | 'roomId' | 'face' | 'wallFace' | 'edge' | 'interfaceKey' | 'systemId'>, selection: Selection): boolean {
  if (selection.kind === 'interface') return piece.interfaceKey === selection.key;
  if (selection.kind === 'room') return piece.roomId === selection.id;
  if (selection.kind === 'system') return piece.systemId === selection.id;
  if (selection.kind === 'surface') {
    if (piece.roomId !== selection.roomId || piece.face !== selection.face) return false;
    if (selection.face !== 'walls') return true;
    if (selection.edge != null || piece.edge != null) return selection.edge === piece.edge;
    return !selection.wallFace || !piece.wallFace || selection.wallFace === piece.wallFace;
  }
  const pick = piece.pick;
  if (pick.kind !== selection.kind) return false;
  if ((pick.kind === 'equipment' || pick.kind === 'duct' || pick.kind === 'load' || pick.kind === 'outdoor' || pick.kind === 'point' || pick.kind === 'wallRun') && 'id' in selection) return pick.id === selection.id;
  if (pick.kind === 'opening' && selection.kind === 'opening') return pick.id === selection.id && pick.roomId === selection.roomId;
  if (pick.kind === 'wallOpening' && selection.kind === 'wallOpening') return pick.id === selection.id;
  return false;
}
