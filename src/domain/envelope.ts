import {
  findAssembly,
  findConstruction,
  layerResistance,
  publishedU,
  resolveStack,
  type ConstructionAssembly,
  type ConstructionMaterial,
} from './constructionLibrary';
import type { HeatLayer } from './heatStorage';
import { roomAreaM2 } from './loads';
import { anchorWall, openingsOn } from './openingWalls';
import type { Opening, Project, Room, Selection, StackLayer, WallFace, WindowShade } from './types';
import { interfaceTargets, northDegrees, type InterfaceTarget } from './walls';

// TODO(next): replace fixed air changes with the ASHRAE Fundamentals Ch. 16 wind and stack model
// (effective leakage area per envelope area, stack and wind coefficients, site wind speed and shielding).
// TODO(next): hourly 8760 analysis from an uploaded EPW (dry bulb, dew point, direct/diffuse solar,
// horizontal infrared for sky temperature, wind, ground temperature).

export const U_SI_PER_IP = 5.678263337;
/** h·ft²·°F/Btu. ASHRAE Fundamentals Ch. 26, surface film resistances. */
export const FILM = { wallIn: 0.68, roofInDown: 0.92, roofInUp: 0.61, outSummer: 0.25, outWinter: 0.17 };
export const TOUCH_M = 0.05;
export type SurfaceKind = 'wall' | 'window' | 'door' | 'roof';

export interface ExteriorSurface {
  id: string;
  roomId: string;
  kind: SurfaceKind;
  label: string;
  areaM2: number;
  /** Degrees clockwise from north. 0 for roofs. */
  azimuthDeg: number;
  tiltDeg: number;
  uCool: number | null;
  uHeat: number | null;
  shgc: number | null;
  /** Outside to inside. Empty for glass and doors, which store next to nothing. */
  layers: HeatLayer[];
  shade?: WindowShade;
  /** Layer resistances were added even though the component is not marked as series layers. */
  summedNonSeries: boolean;
  selection: Selection;
}

export type Rating = { uCool: number; uHeat: number; shgc: number | null; layers: HeatLayer[]; summedNonSeries: boolean };

/** Heat a layer stores. Where its material states no density, its conductivity says what it is like: insulation, wood and board, masonry or concrete. */
export function heatLayer(layer: Pick<StackLayer, 'materialId' | 'thicknessMm'>, materials: ConstructionMaterial[]): HeatLayer | null {
  const { rIp, thicknessMm } = layerResistance(layer, materials);
  const material = findConstruction(materials, layer.materialId);
  // A rated assembly has only a U-factor, which its air films are part of.
  const rated = rIp == null && material ? publishedU(material).uIp : null;
  const r = rIp ?? (rated ? Math.max(0.1, 1 / rated - FILM.wallIn - FILM.outWinter) : null);
  if (r == null) return null;
  const rSi = r / U_SI_PER_IP;
  if (!thicknessMm || rIp == null) return { r: rSi, c: 0 };
  const thickness = thicknessMm / 1000;
  const k = thickness / Math.max(1e-6, rSi);
  const [density, specificHeat] = k < 0.07 ? [30, 1400] : k < 0.3 ? [650, 1300] : k < 0.9 ? [1500, 900] : [2100, 900];
  return { r: rSi, c: thickness * (material?.density ?? density) * (material?.specificHeat ?? specificHeat) };
}

/** Room side first: ceilings are listed that way round, walls and roofs from outside. */
function listedFromRoom(assignment: { constructionId?: string | null }, assemblies: ConstructionAssembly[], roof: boolean): boolean {
  const category = findAssembly(assemblies, assignment.constructionId)?.category;
  return category === 'ceiling' || (roof && category == null);
}

/** U-values and layers of a construction, outside to inside. `inside`: a wall between two spaces, air on both sides. `floor`: on the ground. */
export function rating(
  assignment: { constructionId?: string | null; layers?: StackLayer[] } | undefined,
  kind: SurfaceKind | 'inside' | 'floor',
  assemblies: ConstructionAssembly[],
  materials: ConstructionMaterial[],
): Rating | null {
  if (!assignment) return null;
  const layers = resolveStack(assignment, assemblies, materials);
  if (layers.length === 0) return null;
  if (layers.length === 1) {
    const material = findConstruction(materials, layers[0].materialId);
    if (material && (material.category === 'window' || material.category === 'door')) {
      const u = publishedU(material).uSi;
      if (u != null) return { uCool: u, uHeat: u, shgc: material.shgc, layers: [], summedNonSeries: false };
    }
  }
  const heat = layers.flatMap(layer => heatLayer(layer, materials) ?? []);
  if (heat.length < layers.length) return null;
  const roof = kind === 'roof';
  if (listedFromRoom(assignment, assemblies, roof)) heat.reverse();
  const r = heat.reduce((sum, layer) => sum + layer.r, 0) * U_SI_PER_IP;
  const assembly = !assignment.layers?.length ? findAssembly(assemblies, assignment.constructionId) : undefined;
  if (kind === 'floor') heat.reverse();
  const outSummer = kind === 'inside' ? FILM.wallIn : kind === 'floor' ? 0 : FILM.outSummer;
  const outWinter = kind === 'inside' ? FILM.wallIn : kind === 'floor' ? 0 : FILM.outWinter;
  return {
    uCool: U_SI_PER_IP / (r + (roof ? FILM.roofInDown : FILM.wallIn) + outSummer),
    uHeat: U_SI_PER_IP / (r + (roof ? FILM.roofInUp : FILM.wallIn) + outWinter),
    shgc: null,
    layers: heat,
    summedNonSeries: assembly ? !assembly.series : false,
  };
}

const FACE_NORMAL: Record<WallFace, [number, number]> = { px: [1, 0], nx: [-1, 0], py: [0, 1], ny: [0, -1] };

function edgeNormal(room: Room, anchor: string): [number, number] | null {
  if (anchor.startsWith('f:')) return FACE_NORMAL[anchor.slice(2) as WallFace] ?? null;
  const loop = room.outline;
  const index = Number(anchor.slice(2));
  if (!loop || !Number.isInteger(index) || !loop[index]) return null;
  let signed = 0;
  loop.forEach((point, i) => {
    const next = loop[(i + 1) % loop.length];
    signed += point.x * next.y - next.x * point.y;
  });
  const a = loop[index];
  const b = loop[(index + 1) % loop.length];
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const dx = (b.x - a.x) / length;
  const dy = (b.y - a.y) / length;
  return signed > 0 ? [dy, -dx] : [-dy, dx];
}

function azimuth(normal: [number, number], northDeg: number): number {
  const bearing = (Math.atan2(normal[0], normal[1]) * 180) / Math.PI;
  return (((bearing - northDeg) % 360) + 360) % 360;
}

function bounds(room: Room) {
  if (room.outline && room.outline.length >= 3) {
    const xs = room.outline.map(point => point.x);
    const ys = room.outline.map(point => point.y);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  }
  return { x0: room.xM, x1: room.xM + room.lengthM, y0: room.yM, y1: room.yM + room.widthM };
}

export function stacked(room: Room, rooms: readonly Room[], side: 'above' | 'below'): boolean {
  const a = bounds(room);
  const level = side === 'above' ? room.zM + room.heightM : room.zM;
  return rooms.some(other => {
    if (other.id === room.id) return false;
    const otherLevel = side === 'above' ? other.zM : other.zM + other.heightM;
    if (Math.abs(otherLevel - level) > TOUCH_M) return false;
    const b = bounds(other);
    return Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > TOUCH_M && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > TOUCH_M;
  });
}

export function exteriorSurfaces(
  project: Project,
  assemblies: ConstructionAssembly[],
  materials: ConstructionMaterial[],
): { surfaces: ExteriorSurface[]; perimeter: Map<string, number> } {
  const north = northDegrees(project.northDeg);
  const surfaces: ExteriorSurface[] = [];
  const perimeter = new Map<string, number>();
  for (const target of interfaceTargets(project.rooms)) {
    if (target.sides.length !== 1) continue;
    const side = target.sides[0];
    const room = project.rooms.find(item => item.id === side.roomId);
    if (!room) continue;
    perimeter.set(room.id, (perimeter.get(room.id) ?? 0) + target.lengthM);
    const normal = edgeNormal(room, side.anchor);
    if (!normal) continue;
    const az = azimuth(normal, north);
    const openings = openingsIn(room, side);
    let openArea = 0;
    for (const opening of openings) {
      const area = opening.widthM * opening.heightM;
      openArea += area;
      if (opening.kind === 'opening') continue;
      const kind: SurfaceKind = opening.kind === 'window' ? 'window' : 'door';
      const rated = rating(opening, kind, assemblies, materials);
      surfaces.push({
        id: opening.id,
        roomId: room.id,
        kind,
        label: kind === 'window' ? 'Window' : 'Door',
        areaM2: area,
        azimuthDeg: az,
        tiltDeg: 90,
        uCool: rated?.uCool ?? null,
        uHeat: rated?.uHeat ?? null,
        shgc: rated?.shgc ?? null,
        layers: kind === 'door' ? [] : (rated?.layers ?? []),
        ...(kind === 'window' && opening.shade ? { shade: opening.shade } : {}),
        summedNonSeries: false,
        selection: { kind: 'opening', roomId: room.id, id: opening.id },
      });
    }
    const rated = rating(project.interfaceWalls?.[target.key], 'wall', assemblies, materials);
    const glazed = rated?.shgc != null;
    surfaces.push({
      id: target.key,
      roomId: room.id,
      kind: glazed ? 'window' : 'wall',
      label: glazed ? 'Glass wall' : 'Wall',
      areaM2: Math.max(0, target.lengthM * room.heightM - openArea),
      azimuthDeg: az,
      tiltDeg: 90,
      uCool: rated?.uCool ?? null,
      uHeat: rated?.uHeat ?? null,
      shgc: rated?.shgc ?? null,
      layers: rated?.layers ?? [],
      summedNonSeries: rated?.summedNonSeries ?? false,
      selection: { kind: 'interface', key: target.key },
    });
  }
  for (const room of project.rooms) {
    if (stacked(room, project.rooms, 'above')) continue;
    const rated = rating(room.surfaces.ceiling, 'roof', assemblies, materials);
    surfaces.push({
      id: `${room.id}:roof`,
      roomId: room.id,
      kind: 'roof',
      label: 'Roof',
      areaM2: roomAreaM2(room),
      azimuthDeg: 0,
      tiltDeg: 0,
      uCool: rated?.uCool ?? null,
      uHeat: rated?.uHeat ?? null,
      shgc: null,
      layers: rated?.layers ?? [],
      summedNonSeries: rated?.summedNonSeries ?? false,
      selection: { kind: 'surface', roomId: room.id, face: 'ceiling' },
    });
  }
  return { surfaces, perimeter };
}

/** A wall between two spaces, its doors apart from it. Doorways without a door are left out. */
export interface InsideSurface {
  key: string;
  roomIds: [string, string];
  areaM2: number;
  /** W/K through the wall and its doors. Null when the wall's construction gives no U-value. */
  ua: number | null;
  /** From the first space to the second. */
  layers: HeatLayer[];
}

function openingsIn(room: Room, side: InterfaceTarget['sides'][number]): Opening[] {
  const wall = anchorWall(side.anchor);
  return wall ? openingsOn(room, wall).filter(item => item.offsetM + item.widthM / 2 >= side.startM - 0.02 && item.offsetM + item.widthM / 2 <= side.endM + 0.02) : [];
}

export function insideSurfaces(project: Project, assemblies: ConstructionAssembly[], materials: ConstructionMaterial[]): InsideSurface[] {
  return interfaceTargets(project.rooms).flatMap((target): InsideSurface[] => {
    if (target.sides.length !== 2) return [];
    const rooms = target.sides.map(side => project.rooms.find(room => room.id === side.roomId));
    const [a, b] = rooms;
    if (!a || !b) return [];
    const heightM = Math.min(a.zM + a.heightM, b.zM + b.heightM) - Math.max(a.zM, b.zM);
    if (heightM <= TOUCH_M) return [];
    const here = openingsIn(a, target.sides[0]);
    const openings = here.length > 0 ? here : openingsIn(b, target.sides[1]);
    const rated = rating(project.interfaceWalls?.[target.key], 'inside', assemblies, materials);
    let areaM2 = target.lengthM * heightM;
    let doors = 0;
    for (const opening of openings) {
      const area = opening.widthM * opening.heightM;
      areaM2 -= area;
      if (opening.kind === 'opening') continue;
      const u = rating(opening, opening.kind === 'window' ? 'window' : 'door', assemblies, materials)?.uCool ?? rated?.uCool ?? 0;
      doors += u * area;
    }
    areaM2 = Math.max(0, areaM2);
    return [{ key: target.key, roomIds: [a.id, b.id], areaM2, ua: rated ? rated.uCool * areaM2 + doors : null, layers: rated?.layers ?? [] }];
  });
}
