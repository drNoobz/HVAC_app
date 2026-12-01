import { equipmentSizeM, getProduct, type CatalogProduct } from './catalog';
import { builtinAssembly, cloneLayers, findAssembly, getAssembly, type ConstructionAssembly } from './constructionLibrary';
import { ductPairAllowed, getDuctProduct } from './ductCatalog';
import { defaultSections } from './airUnits';
import { ductElevation, linkedPort, nearestNode, nearestRun, polylineLength, sealDuct } from './ducts';
import { createId, nowIso } from './ids';
import { isFixtureLoad } from './loadCatalog';
import { offsetOnWall, openingCopies, openingLine, openingsOn, wallFields, wallLineOf, wallsBehind } from './openingWalls';
import { placeBeside, type SpanItem } from './spanFit';
import type {
  ControlPoint,
  DuctEnd,
  DuctNode,
  DuctRun,
  DuctService,
  DuctShape,
  HvacSystem,
  Opening,
  OpeningKind,
  PlacedEquipment,
  Project,
  Room,
  SurfaceAssignment,
  SystemKind,
  UnitSection,
  WallFace,
  WallRun,
} from './types';
import { openingSize, openingWidth, outlineRoomOk, pointInOutline, polygonArea } from './wallDraw';
import { blankWallAssignment, cloneWallAssignment, remapInterfaceWallKey, type WallRef } from './walls';

export const UNASSIGNED_SURFACE = 'No construction material assigned. Choose one from the material library, or add a row there.';

export function blankSurfaces(): Room['surfaces'] {
  const surface = (): SurfaceAssignment => blankWallAssignment(UNASSIGNED_SURFACE);
  return {
    floor: surface(),
    ceiling: surface(),
    walls: {
      px: surface(),
      nx: surface(),
      py: surface(),
      ny: surface(),
    },
  };
}

function cloneSurface(surface: SurfaceAssignment): SurfaceAssignment {
  return cloneWallAssignment(surface);
}

export function setWallAssembly(
  project: Project,
  roomId: string,
  face: WallFace,
  constructionId: string | null,
  assemblies: ConstructionAssembly[]
): Project {
  const room = project.rooms.find(item => item.id === roomId);
  if (!room) return project;
  const assembly = findAssembly(assemblies, constructionId);
  const next: SurfaceAssignment = assembly
    ? { materialKey: null, constructionId: assembly.id, layers: cloneLayers(assembly.layers), note: `${assembly.name}. ${assembly.notes}` }
    : blankWallAssignment(UNASSIGNED_SURFACE);
  return updateRoom(project, roomId, {
    assumption: false,
    surfaces: { ...room.surfaces, walls: { ...room.surfaces.walls, [face]: next } },
  });
}

export function setEdgeAssembly(
  project: Project,
  roomId: string,
  edge: number,
  constructionId: string | null,
  assemblies: ConstructionAssembly[],
): Project {
  const room = project.rooms.find(item => item.id === roomId);
  if (!room?.outline || edge < 0 || edge >= room.outline.length) return project;
  const assembly = findAssembly(assemblies, constructionId);
  const next: SurfaceAssignment = assembly
    ? { materialKey: null, constructionId: assembly.id, layers: cloneLayers(assembly.layers), note: `${assembly.name}. ${assembly.notes}` }
    : blankWallAssignment(UNASSIGNED_SURFACE);
  const edgeWalls = room.outline.map((_, index) => (index === edge ? next : room.edgeWalls?.[index] ?? blankWallAssignment(UNASSIGNED_SURFACE)));
  return updateRoom(project, roomId, { assumption: false, edgeWalls });
}

export function updateInterfaceAssignment(project: Project, key: string, assignment: SurfaceAssignment): Project {
  return { ...project, interfaceWalls: { ...project.interfaceWalls, [key]: assignment } };
}

export function setInterfaceAssembly(
  project: Project,
  key: string,
  constructionId: string | null,
  assemblies: ConstructionAssembly[],
): Project {
  const assembly = findAssembly(assemblies, constructionId);
  const next: SurfaceAssignment = assembly
    ? { materialKey: null, constructionId: assembly.id, layers: cloneLayers(assembly.layers), note: `${assembly.name}. ${assembly.notes}` }
    : blankWallAssignment(UNASSIGNED_SURFACE);
  return updateInterfaceAssignment(project, key, next);
}

export function createBlankProject(): Project {
  const timestamp = nowIso();
  return {
    schemaVersion: 1,
    id: createId('prj'),
    name: 'Untitled project',
    location: '',
    buildingType: 'commercial',
    subtype: '',
    units: 'IP',
    details: '',
    createdFrom: { kind: 'blank', label: 'Blank project' },
    rooms: [],
    systems: [],
    equipment: [],
    wallRuns: [],
    ducts: [],
    loads: [],
    preliminary: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

/** A name no other project has: "Untitled project", then "Untitled project 2". */
export function freeProjectName(name: string, projects: readonly { name: string }[]): string {
  const taken = new Set(projects.map(item => item.name.trim().toLowerCase()));
  if (!taken.has(name.trim().toLowerCase())) return name;
  const base = name.trim().replace(/ \d+$/, '');
  let next = 2;
  while (taken.has(`${base} ${next}`.toLowerCase())) next += 1;
  return `${base} ${next}`;
}

export function cloneProject(source: Project, overrides?: Partial<Project>): Project {
  const roomIds = new Map<string, string>();
  const systemIds = new Map<string, string>();
  const rooms = source.rooms.map(room => {
    const id = createId('room');
    roomIds.set(room.id, id);
    return {
      ...room,
      id,
      surfaces: {
        floor: cloneSurface(room.surfaces.floor),
        walls: {
          px: cloneSurface(room.surfaces.walls.px),
          nx: cloneSurface(room.surfaces.walls.nx),
          py: cloneSurface(room.surfaces.walls.py),
          ny: cloneSurface(room.surfaces.walls.ny),
        },
        ceiling: cloneSurface(room.surfaces.ceiling),
      },
      openings: room.openings.map(opening => ({ ...opening, id: createId('open') })),
    };
  });
  const systems = source.systems.map(system => {
    const id = createId('sys');
    systemIds.set(system.id, id);
    return { ...system, id };
  });
  const equipmentIds = new Map<string, string>();
  const equipment = source.equipment.map(item => {
    const id = createId('eq');
    equipmentIds.set(item.id, id);
    return {
      ...item,
      id,
      roomId: item.roomId ? (roomIds.get(item.roomId) ?? null) : null,
      systemId: item.systemId ? (systemIds.get(item.systemId) ?? null) : null,
    };
  });
  const nodeIds = new Map<string, string>();
  const ductNodes = (source.ductNodes ?? []).flatMap(node => {
    const systemId = systemIds.get(node.systemId);
    if (!systemId) return [];
    const id = createId('node');
    nodeIds.set(node.id, id);
    return [{ ...node, id, systemId }];
  });
  const remapEnd = (end: DuctEnd): DuctEnd => ({
    equipmentId: end.equipmentId ? (equipmentIds.get(end.equipmentId) ?? null) : null,
    portId: end.equipmentId && equipmentIds.has(end.equipmentId) ? end.portId : null,
    ...(end.nodeId && nodeIds.has(end.nodeId) ? { nodeId: nodeIds.get(end.nodeId) } : {}),
  });
  const wallIds = new Map<string, string>();
  const wallRuns = (source.wallRuns ?? []).map(run => {
    const id = createId('wall');
    wallIds.set(run.id, id);
    return {
      ...run,
      id,
      openings: run.openings.map(opening => ({ ...opening, id: createId('open') })),
    };
  });
  const ducts = (source.ducts ?? []).flatMap(run => {
    const systemId = systemIds.get(run.systemId);
    if (!systemId) return [];
    return [{
      ...run,
      id: createId('duct'),
      systemId,
      start: remapEnd(run.start),
      end: remapEnd(run.end),
      penetrations: (run.penetrations ?? []).flatMap(item => {
        const wallRunId = item.wallRunId ? wallIds.get(item.wallRunId) : undefined;
        const roomId = item.roomId ? roomIds.get(item.roomId) : undefined;
        if (item.wallRunId && !wallRunId) return [];
        if (item.roomId && !roomId) return [];
        return [{ ...item, wallRunId, roomId }];
      }),
    }];
  });
  const timestamp = nowIso();
  return {
    ...source,
    ...overrides,
    id: createId('prj'),
    rooms,
    systems,
    equipment,
    wallRuns,
    ducts,
    ductNodes,
    plantLoops: (source.plantLoops ?? []).map(loop => ({
      ...loop,
      plantEquipmentId: loop.plantEquipmentId ? (equipmentIds.get(loop.plantEquipmentId) ?? null) : null,
    })),
    controlPoints: (source.controlPoints ?? []).flatMap((point): ControlPoint[] => {
      const location = point.location;
      if (location.kind === 'station') {
        const equipmentId = equipmentIds.get(location.equipmentId);
        return equipmentId ? [{ ...point, id: createId('pt'), location: { ...location, equipmentId } }] : [];
      }
      if (location.kind === 'duct') {
        const systemId = systemIds.get(location.systemId);
        return systemId ? [{ ...point, id: createId('pt'), location: { ...location, systemId } }] : [];
      }
      const roomId = roomIds.get(location.roomId);
      if (!roomId) return [];
      return [{ ...point, id: createId('pt'), location: { ...location, roomId, equipmentId: location.equipmentId ? (equipmentIds.get(location.equipmentId) ?? null) : null } }];
    }),
    loads: (source.loads ?? []).flatMap(item => {
      const roomId = item.roomId ? roomIds.get(item.roomId) : undefined;
      if (!roomId) return [];
      return [{ ...item, id: createId('load'), roomId, override: item.override ? { ...item.override } : null }];
    }),
    outdoor: (source.outdoor ?? []).map(item => ({ ...item, id: createId('out') })),
    interfaceWalls: source.interfaceWalls
      ? Object.fromEntries(
          Object.entries(source.interfaceWalls).flatMap(([key, assignment]) => {
            const next = remapInterfaceWallKey(key, roomIds);
            return next ? [[next, cloneWallAssignment(assignment)]] : [];
          }),
        )
      : undefined,
    preliminary: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

/** How high a new space is: 10 ft, or 3 m. */
export function newSpaceHeightM(units: Project['units']): number {
  return units === 'IP' ? 3.048 : 3;
}

export function buildDrawnRoom(origin: { xM: number; yM: number; lengthM: number; widthM: number }, index: number, units: Project['units']): Room {
  return {
    id: createId('room'),
    name: `Space ${index + 1}`,
    use: 'Unassigned',
    xM: origin.xM,
    yM: origin.yM,
    zM: 0,
    lengthM: origin.lengthM,
    widthM: origin.widthM,
    heightM: newSpaceHeightM(units),
    surfaces: blankSurfaces(),
    openings: [],
    assumption: false,
  };
}

export function buildOutlineRoom(points: { x: number; y: number }[], index: number, units: Project['units']): Room | null {
  const outline = points.map(point => ({ x: Number(point.x.toFixed(4)), y: Number(point.y.toFixed(4)) }));
  if (!outlineRoomOk(outline)) return null;
  const xs = outline.map(point => point.x);
  const ys = outline.map(point => point.y);
  const xM = Math.min(...xs);
  const yM = Math.min(...ys);
  return {
    ...buildDrawnRoom(
      { xM, yM, lengthM: Number((Math.max(...xs) - xM).toFixed(4)), widthM: Number((Math.max(...ys) - yM).toFixed(4)) },
      index,
      units,
    ),
    outline,
  };
}

export function buildDimensionedRoom(count: number, units: Project['units']): Room {
  const column = count;
  return buildDrawnRoom({ xM: column * 4.5, yM: 0, lengthM: 4, widthM: 3 }, count, units);
}

/** The construction the app gives a door or window when none is picked. */
function openingAssembly(kind: OpeningKind, assemblyId?: string): ConstructionAssembly | undefined {
  const picked = assemblyId ? getAssembly(assemblyId) : undefined;
  if (picked) return picked;
  return kind === 'window' ? builtinAssembly('asm-window-dining') : kind === 'door' ? builtinAssembly('asm-door-restaurant') : undefined;
}

function addOpening(room: Room, kind: OpeningKind, wall: WallRef, offsetM: number, units: Project['units'], assemblyId?: string, hinge?: Opening['hinge'], swing?: Opening['swing']): Room {
  const assembly = openingAssembly(kind, assemblyId);
  const size = openingSize(kind, units);
  const opening: Opening = {
    id: createId('open'),
    kind,
    ...wallFields(room, wall),
    offsetM,
    ...size,
    ...(hinge ? { hinge } : {}),
    ...(swing ? { swing } : {}),
    constructionId: assembly?.id ?? null,
    layers: assembly ? cloneLayers(assembly.layers) : [],
  };
  return { ...room, openings: [...room.openings, opening] };
}

function openingOverlaps(start: number, width: number, openings: readonly { offsetM: number; widthM: number }[]): boolean {
  return openings.some(opening => start < opening.offsetM + opening.widthM - 0.02 && start + width > opening.offsetM + 0.02);
}

/**
 * A door or window on a wall of a space, and on the other side of it where another space shares the wall. It goes to
 * the free place nearest `preferredM`, or the middle; with none left, the project comes back as it was.
 */
export function placeOpeningOnRoom(project: Project, roomId: string, kind: 'door' | 'window', wall: WallRef, preferredM?: number, assemblyId?: string): Project {
  const room = project.rooms.find(item => item.id === roomId);
  const line = room && wallLineOf(room, wall);
  const offsetM = freeSpotOnWall(project, roomId, kind, wall, preferredM);
  if (!room || !line || offsetM == null) return project;
  const width = openingWidth(kind, project.units);
  let rooms = project.rooms.map(item => (item.id === roomId ? addOpening(item, kind, wall, offsetM, project.units, assemblyId) : item));
  for (const behind of wallsBehind(project.rooms, room, wall, offsetM, width)) {
    if (openingOverlaps(behind.offsetM, width, openingsOn(behind.room, behind.wall))) continue;
    const there = wallLineOf(behind.room, behind.wall)!;
    const same = there.dx * line.dx + there.dy * line.dy >= 0;
    // One door: hung on the same post, and opening the same way.
    const [hinge, swing] = kind === 'door' ? [same ? undefined : ('end' as const), 'out' as const] : [undefined, undefined];
    rooms = rooms.map(item => (item.id === behind.room.id ? addOpening(item, kind, behind.wall, behind.offsetM, project.units, assemblyId, hinge, swing) : item));
  }
  return { ...project, rooms };
}

/** Where a door or window fits on a wall, as near as can be to a place along it: clear of the others, on both sides. */
export function freeSpotOnWall(project: Project, roomId: string, kind: 'door' | 'window', wall: WallRef, preferredM?: number): number | null {
  const room = project.rooms.find(item => item.id === roomId);
  const line = room && wallLineOf(room, wall);
  if (!room || !line) return null;
  const width = openingWidth(kind, project.units);
  const taken: SpanItem[] = [...openingsOn(room, wall)];
  for (const other of project.rooms)
    if (other.id !== room.id)
      for (const opening of other.openings) {
        const there = offsetOnWall(openingLine(other, opening), opening.offsetM, opening.widthM, line);
        if (there != null && other.zM < room.zM + room.heightM && room.zM < other.zM + other.heightM) taken.push({ id: opening.id, offsetM: there, widthM: opening.widthM });
      }
  return placeBeside(preferredM ?? (line.length - width) / 2, width, line.length, taken);
}

/** Change an opening, and its other side when two spaces share the wall, so they stay one opening. */
export function updateOpening(project: Project, roomId: string, openingId: string, patch: Partial<Opening>): Project {
  const room = project.rooms.find(item => item.id === roomId);
  const opening = room?.openings.find(item => item.id === openingId);
  if (!room || !opening) return project;
  const next = { ...opening, ...patch };
  const own = openingLine(room, next);
  const changes = new Map<string, Partial<Opening> | null>();
  for (const copy of openingCopies(project.rooms, room, opening)) {
    if (copy.opening.id === openingId) continue;
    const there = patch.offsetM != null || patch.widthM != null ? offsetOnWall(own, next.offsetM, next.widthM, openingLine(copy.room, copy.opening)) : copy.opening.offsetM;
    const { id: _id, face: _face, edge: _edge, hinge: _hinge, swing: _swing, ...shared } = patch;
    changes.set(copy.opening.id, there == null ? null : { ...shared, offsetM: there });
  }
  return {
    ...project,
    rooms: project.rooms.map(item => ({
      ...item,
      // Its other side no longer meets it: it goes, as it would be a door to nowhere.
      openings: item.openings.flatMap(candidate => {
        if (candidate.id === openingId) return [next];
        if (!changes.has(candidate.id)) return [candidate];
        const change = changes.get(candidate.id);
        return change ? [{ ...candidate, ...change }] : [];
      }),
    })),
  };
}

/** Move an opening to another wall of its space. Null when it does not fit there. */
export function moveOpeningToWall(project: Project, roomId: string, openingId: string, wall: WallRef): Project | null {
  const room = project.rooms.find(item => item.id === roomId);
  const opening = room?.openings.find(item => item.id === openingId);
  const line = room && wallLineOf(room, wall);
  if (!room || !opening || !line) return null;
  const offsetM = placeBeside(opening.offsetM, opening.widthM, line.length, openingsOn(room, wall).filter(item => item.id !== openingId));
  if (offsetM == null) return null;
  const others = new Set(openingCopies(project.rooms, room, opening).map(copy => copy.opening.id).filter(id => id !== openingId));
  const moved = { ...opening, ...wallFields(room, wall), offsetM };
  const cleared = project.rooms.map(item => ({ ...item, openings: item.openings.flatMap(candidate => (candidate.id === openingId ? [moved] : others.has(candidate.id) ? [] : [candidate])) }));
  const rooms = cleared.map(item => {
    const behind = wallsBehind(cleared, room, wall, offsetM, opening.widthM).find(entry => entry.room.id === item.id);
    if (!behind || openingOverlaps(behind.offsetM, opening.widthM, openingsOn(item, behind.wall))) return item;
    const there = wallLineOf(item, behind.wall)!;
    const same = there.dx * line.dx + there.dy * line.dy >= 0;
    const hinge = (opening.hinge === 'end') === same ? ('end' as const) : undefined;
    const copy: Opening = { ...moved, id: createId('open'), ...wallFields(item, behind.wall), offsetM: behind.offsetM, hinge, swing: opening.swing === 'out' ? undefined : 'out', layers: moved.layers ? cloneLayers(moved.layers) : undefined };
    return { ...item, openings: [...item.openings, copy] };
  });
  return { ...project, rooms };
}

/** Remove an opening from both sides of its wall. */
export function removeOpening(project: Project, roomId: string, openingId: string): Project {
  const room = project.rooms.find(item => item.id === roomId);
  const opening = room?.openings.find(item => item.id === openingId);
  if (!room || !opening) return project;
  const gone = new Set([openingId, ...openingCopies(project.rooms, room, opening).map(copy => copy.opening.id)]);
  return { ...project, rooms: project.rooms.map(item => (item.openings.some(candidate => gone.has(candidate.id)) ? { ...item, openings: item.openings.filter(candidate => !gone.has(candidate.id)) } : item)) };
}

/** Another construction for a door or window, on both sides of a shared wall. Its size stays. */
export function setOpeningAssembly(project: Project, roomId: string, openingId: string, assembly: ConstructionAssembly): Project {
  const opening = project.rooms.find(item => item.id === roomId)?.openings.find(item => item.id === openingId);
  if (!opening || opening.kind !== assembly.category) return project;
  return updateOpening(project, roomId, openingId, { constructionId: assembly.id, layers: cloneLayers(assembly.layers) });
}

/** A floor, ceiling or roof construction on a space: a roof goes where the ceiling is. */
export function setFaceAssembly(project: Project, roomId: string, assembly: ConstructionAssembly): Project {
  const room = project.rooms.find(item => item.id === roomId);
  const face = assembly.category === 'floor' ? 'floor' : assembly.category === 'ceiling' || assembly.category === 'roof' ? 'ceiling' : null;
  if (!room || !face) return project;
  const next: SurfaceAssignment = { materialKey: null, constructionId: assembly.id, layers: cloneLayers(assembly.layers), note: `${assembly.name}. ${assembly.notes}` };
  return updateRoom(project, roomId, { assumption: false, surfaces: { ...room.surfaces, [face]: next } });
}

export function addWallRun(project: Project, line: { x0: number; y0: number; x1: number; y1: number }): Project {
  const x0 = Number(line.x0.toFixed(4));
  const y0 = Number(line.y0.toFixed(4));
  const x1 = Number(line.x1.toFixed(4));
  const y1 = Number(line.y1.toFixed(4));
  if (Math.hypot(x1 - x0, y1 - y0) < 0.4) return project;
  const run: WallRun = { id: createId('wall'), x0, y0, x1, y1, openings: [] };
  return { ...project, wallRuns: [...(project.wallRuns ?? []), run] };
}

export function addWallRunOpening(project: Project, wallId: string, kind: 'door' | 'window', offsetM: number): Project {
  const run = (project.wallRuns ?? []).find(item => item.id === wallId);
  if (!run) return project;
  const width = openingWidth(kind, project.units);
  const length = Math.hypot(run.x1 - run.x0, run.y1 - run.y0);
  if (offsetM < -0.02 || offsetM + width > length + 0.02) return project;
  if (openingOverlaps(offsetM, width, run.openings)) return project;
  return {
    ...project,
    wallRuns: (project.wallRuns ?? []).map(item =>
      item.id === wallId
        ? {
            ...item,
            openings: [
              ...item.openings,
              {
                id: createId('open'),
                kind,
                offsetM,
                ...openingSize(kind, project.units),
              },
            ],
          }
        : item,
    ),
  };
}

export function removeWallRun(project: Project, id: string): Project {
  return { ...project, wallRuns: (project.wallRuns ?? []).filter(run => run.id !== id) };
}

export function removeWallRunOpening(project: Project, wallId: string, id: string): Project {
  return {
    ...project,
    wallRuns: (project.wallRuns ?? []).map(run => (run.id === wallId ? { ...run, openings: run.openings.filter(opening => opening.id !== id) } : run)),
  };
}

export function translateRoom(room: Room, dx: number, dy: number): Room {
  const outline = room.outline?.map(point => ({ x: Number((point.x + dx).toFixed(4)), y: Number((point.y + dy).toFixed(4)) }));
  return {
    ...room,
    xM: Number((room.xM + dx).toFixed(4)),
    yM: Number((room.yM + dy).toFixed(4)),
    ...(outline ? { outline } : {}),
    assumption: false,
  };
}

export function updateRoom(project: Project, roomId: string, patch: Partial<Room>): Project {
  return {
    ...project,
    rooms: project.rooms.map(room => (room.id === roomId ? { ...room, ...patch } : room)),
  };
}

export function removeRoom(project: Project, roomId: string): Project {
  return {
    ...project,
    rooms: project.rooms.filter(room => room.id !== roomId),
    equipment: project.equipment.map(item => (item.roomId === roomId ? { ...item, roomId: null } : item)),
    loads: (project.loads ?? []).filter(item => item.roomId !== roomId),
    controlPoints: (project.controlPoints ?? []).filter(point => !(point.location.kind === 'room' && point.location.roomId === roomId)),
  };
}

/** What went with the spaces an edit removed, for the note that offers Undo. Null when nothing did. */
export function removedSpacesNote(before: Project, after: Project): string | null {
  const here = new Set(after.rooms.map(room => room.id));
  const gone = before.rooms.filter(room => !here.has(room.id));
  if (gone.length === 0) return null;
  const ids = new Set(gone.map(room => room.id));
  const count = (n: number, one: string, many = `${one}s`) => (n === 0 ? [] : [`${n} ${n === 1 ? one : many}`]);
  const loads = (before.loads ?? []).filter(item => item.roomId && ids.has(item.roomId));
  const fixtures = loads.filter(item => isFixtureLoad(item.loadId)).length;
  const points = (before.controlPoints ?? []).length - (after.controlPoints ?? []).length;
  const lost = [...count(loads.length - fixtures, 'load'), ...count(fixtures, 'fixture'), ...count(Math.max(0, points), 'control point')];
  const homeless = after.equipment.filter(item => item.roomId === null && before.equipment.some(was => was.id === item.id && was.roomId && ids.has(was.roomId))).length;
  if (lost.length === 0 && homeless === 0) return null;
  const with_ = lost.length === 0 ? '' : `, with ${lost.length === 1 ? lost[0] : `${lost.slice(0, -1).join(', ')} and ${lost[lost.length - 1]}`}`;
  const left = homeless === 0 ? '' : homeless === 1 ? ' 1 piece of equipment stays, in no space.' : ` ${homeless} pieces of equipment stay, in no space.`;
  return `${gone.length === 1 ? gone[0].name : `${gone.length} spaces`} deleted${with_}.${left}`;
}

export function duplicateRoom(project: Project, roomId: string): Project {
  const room = project.rooms.find(item => item.id === roomId);
  if (!room) return project;
  const copy: Room = {
    ...room,
    id: createId('room'),
    name: `${room.name} copy`,
    xM: room.xM + 0.5,
    yM: room.yM + 0.5,
    surfaces: {
      floor: cloneSurface(room.surfaces.floor),
      walls: {
        px: cloneSurface(room.surfaces.walls.px),
        nx: cloneSurface(room.surfaces.walls.nx),
        py: cloneSurface(room.surfaces.walls.py),
        ny: cloneSurface(room.surfaces.walls.ny),
      },
      ceiling: cloneSurface(room.surfaces.ceiling),
    },
    openings: room.openings.map(opening => ({ ...opening, id: createId('open'), layers: opening.layers ? cloneLayers(opening.layers) : undefined })),
    outline: room.outline?.map(point => ({ x: Number((point.x + 0.5).toFixed(4)), y: Number((point.y + 0.5).toFixed(4)) })),
    edgeWalls: room.edgeWalls?.map(item => cloneWallAssignment(item)),
  };
  return { ...project, rooms: [...project.rooms, copy] };
}

export function placementZ(room: Room | null, product: CatalogProduct): number {
  const height = equipmentSizeM(product).heightM;
  if (!room || product.mount === 'grade') return room?.zM ?? 0;
  if (product.mount === 'ceiling') return room.zM + Math.max(0, room.heightM - height);
  return room.zM + room.heightM;
}

export function roomAtPoint(rooms: readonly Room[], xM: number, yM: number): Room | null {
  const hits = rooms.filter(room => {
    if (room.outline && room.outline.length >= 3) return pointInOutline(room.outline, xM, yM);
    return xM >= room.xM && xM <= room.xM + room.lengthM && yM >= room.yM && yM <= room.yM + room.widthM;
  });
  hits.sort((a, b) => (a.outline ? polygonArea(a.outline) : a.lengthM * a.widthM) - (b.outline ? polygonArea(b.outline) : b.lengthM * b.widthM));
  return hits[0] ?? null;
}

export function buildPlacement(
  product: CatalogProduct,
  room: Room | null,
  point: { xM: number; yM: number },
  schematic: { x: number; y: number } | null = null,
): PlacedEquipment {
  return {
    id: createId('eq'),
    catalogId: product.id,
    roomId: room?.id ?? null,
    systemId: null,
    xM: point.xM,
    yM: point.yM,
    zM: placementZ(room, product),
    yawDeg: 0,
    quantity: 1,
    notes: '',
    assumption: true,
    schematic,
    ...(product.unit ? { sections: defaultSections(product) } : {}),
  };
}

export function updateEquipment(project: Project, id: string, patch: Partial<PlacedEquipment>): Project {
  return {
    ...project,
    equipment: project.equipment.map(item => (item.id === id ? { ...item, ...patch } : item)),
  };
}

export function assignEquipmentRoom(project: Project, id: string, roomId: string | null): Project {
  const item = project.equipment.find(entry => entry.id === id);
  const product = item ? getProduct(item.catalogId) : undefined;
  const room = roomId ? (project.rooms.find(entry => entry.id === roomId) ?? null) : null;
  const patch: Partial<PlacedEquipment> = { roomId };
  if (item && product) patch.zM = placementZ(room, product);
  return updateEquipment(project, id, patch);
}

export function duplicateEquipment(project: Project, id: string): Project {
  const item = project.equipment.find(entry => entry.id === id);
  if (!item) return project;
  const copyId = createId('eq');
  const sectionIds = new Map<string, string>();
  const sections = item.sections?.map(section => {
    const next = createId('sec');
    sectionIds.set(section.id, next);
    return { ...section, id: next, valves: section.valves?.map(valve => ({ ...valve, id: createId('valve') })) };
  });
  const points = (project.controlPoints ?? []).flatMap(point => {
    const location = point.location;
    if (location.kind !== 'station' || location.equipmentId !== id || !sectionIds.has(location.sectionId)) return [];
    return [{ ...point, id: createId('pt'), location: { kind: 'station' as const, equipmentId: copyId, sectionId: sectionIds.get(location.sectionId)! } }];
  });
  return {
    ...project,
    equipment: [...project.equipment, { ...item, id: copyId, xM: item.xM + 0.5, sections }],
    controlPoints: [...(project.controlPoints ?? []), ...points],
  };
}

/** Replace a unit's sections and drop sensors that sat after a removed section. */
export function setUnitSections(project: Project, id: string, sections: UnitSection[]): Project {
  const kept = new Set(sections.map(section => section.id));
  return syncDuctPorts({
    ...updateEquipment(project, id, { sections }),
    controlPoints: (project.controlPoints ?? []).filter(
      point => !(point.location.kind === 'station' && point.location.equipmentId === id && !kept.has(point.location.sectionId)),
    ),
  });
}

export function removeEquipment(project: Project, id: string): Project {
  const open = (end: DuctEnd): DuctEnd => (end.equipmentId === id ? { equipmentId: null, portId: null } : end);
  return {
    ...project,
    equipment: project.equipment.filter(item => item.id !== id),
    ducts: (project.ducts ?? []).map(run => sealDuct({ ...run, start: open(run.start), end: open(run.end) }, project)),
    plantLoops: (project.plantLoops ?? []).map(loop => (loop.plantEquipmentId === id ? { ...loop, plantEquipmentId: null } : loop)),
    controlPoints: (project.controlPoints ?? []).flatMap(point => {
      if (point.location.kind === 'station') return point.location.equipmentId === id ? [] : [point];
      if (point.location.kind === 'duct') return [point];
      return [point.location.equipmentId === id ? { ...point, location: { ...point.location, equipmentId: null } } : point];
    }),
  };
}

type DraftPoint = { x: number; y: number; equipmentId?: string; portId?: string; nodeId?: string; splitDuctId?: string };

const BRANCH_SNAP_M = 0.35;

/** Split a run at a point and put a junction there. The first part keeps the run id. */
function splitRun(project: Project, run: DuctRun, at: { x: number; y: number; segment: number }, nodeId: string): Project {
  const head = [...run.points.slice(0, at.segment + 1), { x: at.x, y: at.y }];
  const tail = [{ x: at.x, y: at.y }, ...run.points.slice(at.segment + 1)];
  const first: DuctRun = { ...run, points: head, end: { equipmentId: null, portId: null, nodeId } };
  const second: DuctRun = { ...run, id: createId('duct'), points: tail, start: { equipmentId: null, portId: null, nodeId }, streamDesign: undefined };
  const ducts = (project.ducts ?? []).flatMap(item => (item.id === run.id ? [first, second] : [item]));
  const next = { ...project, ducts };
  return { ...next, ducts: ducts.map(item => (item.id === first.id || item.id === second.id ? sealDuct(item, next) : item)) };
}

/** Clear gap between a duct that hops under another and the duct above it, metres. */
export const HOP_GAP_M = 0.05;

function ductDepthM(run: DuctRun): number {
  return run.shape === 'round' ? run.widthM : run.heightM ?? run.widthM * 0.67;
}

/** The point at a distance along a polyline, with the index of the segment it falls on. */
function pointAlong(points: readonly { x: number; y: number }[], distance: number): { x: number; y: number; segment: number } {
  let left = distance;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= length || i === points.length - 1) {
      const t = length > 0 ? Math.min(1, Math.max(0, left / length)) : 0;
      return { x: Number((a.x + (b.x - a.x) * t).toFixed(4)), y: Number((a.y + (b.y - a.y) * t).toFixed(4)), segment: i - 1 };
    }
    left -= length;
  }
  return { x: points[0].x, y: points[0].y, segment: 0 };
}

/** How far along a polyline its closest point to `at` is. */
function distanceAlong(points: readonly { x: number; y: number }[], at: { x: number; y: number }): number {
  let best = Infinity;
  let bestAlong = 0;
  let walked = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length2 = dx * dx + dy * dy;
    const t = length2 > 0 ? Math.min(1, Math.max(0, ((at.x - a.x) * dx + (at.y - a.y) * dy) / length2)) : 0;
    const gap = Math.hypot(a.x + dx * t - at.x, a.y + dy * t - at.y);
    if (gap < best) {
      best = gap;
      bestAlong = walked + t * Math.sqrt(length2);
    }
    walked += Math.sqrt(length2);
  }
  return bestAlong;
}

/**
 * Hop a run under a duct it crosses: split it on both sides of the crossing and lower the piece between, so it
 * passes under the other duct with a small gap. The 3D view draws the drops at the two new junctions. Returns the
 * lowered piece, or null when the run cannot hop (not a plan run, or too short).
 */
export function hopUnder(project: Project, runId: string, otherId: string, at: { x: number; y: number }): { project: Project; runId: string } | null {
  const run = (project.ducts ?? []).find(item => item.id === runId);
  const other = (project.ducts ?? []).find(item => item.id === otherId);
  if (!run || !other || run.view === 'schematic' || run.points.length < 2) return null;
  const total = polylineLength(run.points);
  const crossing = distanceAlong(run.points, at);
  // Clear of the other duct in plan, plus room for the drop on each side.
  const half = other.widthM / 2 + run.widthM + 0.15;
  // Keep a piece at the old height only if it clears what sits at that end: a drop inside a diffuser's footprint
  // would clash with it, so near equipment the low piece runs on to the end instead.
  const clearance = (end: DuctEnd) => {
    const item = end.equipmentId ? project.equipment.find(entry => entry.id === end.equipmentId) : undefined;
    const product = item ? getProduct(item.catalogId) : undefined;
    if (!product) return 0.1;
    const size = equipmentSizeM(product);
    return Math.max(size.lengthM, size.widthM) / 2 + run.widthM + 0.15;
  };
  const startEdge = clearance(run.start);
  const endEdge = clearance(run.end);
  let next = project;
  let pieceId = run.id;
  const split = (pieceRun: DuctRun, distance: number): { project: Project; head: string; tail: string } => {
    const point = pointAlong(pieceRun.points, distance);
    const node: DuctNode = { id: createId('node'), systemId: pieceRun.systemId, service: pieceRun.service, x: point.x, y: point.y };
    const before = new Set((next.ducts ?? []).map(item => item.id));
    const result = splitRun({ ...next, ductNodes: [...(next.ductNodes ?? []), node] }, pieceRun, point, node.id);
    const tail = (result.ducts ?? []).find(item => !before.has(item.id))!;
    return { project: result, head: pieceRun.id, tail: tail.id };
  };
  if (crossing + half < total - endEdge) {
    const made = split(run, crossing + half);
    next = made.project;
    pieceId = made.head;
  }
  if (crossing - half > startEdge) {
    const head = (next.ducts ?? []).find(item => item.id === pieceId)!;
    const made = split(head, crossing - half);
    next = made.project;
    pieceId = made.tail;
  }
  const zM = Number((other.zM - ductDepthM(other) / 2 - HOP_GAP_M - ductDepthM(run) / 2).toFixed(4));
  return { project: { ...next, ducts: (next.ducts ?? []).map(item => (item.id === pieceId ? { ...item, zM } : item)) }, runId: pieceId };
}

/** Resolve a drawn end: a port, an existing junction, a new tee on a run of the same stream, or an open end. */
function attachEnd(
  project: Project,
  point: DraftPoint,
  systemId: string,
  service: DuctService,
): { project: Project; end: DuctEnd; x: number; y: number } {
  if (point.equipmentId && point.portId) return { project, end: { equipmentId: point.equipmentId, portId: point.portId }, x: point.x, y: point.y };
  const node = point.nodeId
    ? (project.ductNodes ?? []).find(item => item.id === point.nodeId)
    : nearestNode(project, point.x, point.y, 0.05, systemId, service);
  if (node) return { project, end: { equipmentId: null, portId: null, nodeId: node.id }, x: node.x, y: node.y };
  if (point.splitDuctId) {
    const hit = nearestRun(project, point.x, point.y, BRANCH_SNAP_M, systemId, service);
    if (hit) {
      const near = (p: { x: number; y: number }) => Math.hypot(p.x - hit.x, p.y - hit.y) < 0.05;
      const first = hit.run.points[0];
      const last = hit.run.points[hit.run.points.length - 1];
      for (const which of ['start', 'end'] as const) {
        const tip = which === 'start' ? first : last;
        const end = which === 'start' ? hit.run.start : hit.run.end;
        if (!near(tip)) continue;
        if (end.nodeId) return { project, end: { equipmentId: null, portId: null, nodeId: end.nodeId }, x: tip.x, y: tip.y };
        if (end.equipmentId) return { project, end: { equipmentId: null, portId: null }, x: point.x, y: point.y };
        const created: DuctNode = { id: createId('node'), systemId, service, x: tip.x, y: tip.y };
        const ducts = (project.ducts ?? []).map(item => (item.id === hit.run.id ? { ...item, [which]: { equipmentId: null, portId: null, nodeId: created.id } } : item));
        return { project: { ...project, ducts, ductNodes: [...(project.ductNodes ?? []), created] }, end: { equipmentId: null, portId: null, nodeId: created.id }, x: tip.x, y: tip.y };
      }
      const created: DuctNode = { id: createId('node'), systemId, service, x: Number(hit.x.toFixed(4)), y: Number(hit.y.toFixed(4)) };
      const withNode = { ...project, ductNodes: [...(project.ductNodes ?? []), created] };
      return { project: splitRun(withNode, hit.run, { ...hit, x: created.x, y: created.y }, created.id), end: { equipmentId: null, portId: null, nodeId: created.id }, x: created.x, y: created.y };
    }
  }
  return { project, end: { equipmentId: null, portId: null }, x: point.x, y: point.y };
}

export function addDuct(
  project: Project,
  input: {
    catalogId: string;
    systemId: string;
    service: DuctService;
    shape: DuctShape;
    widthM: number;
    heightM: number | null;
    points: DraftPoint[];
    view?: DuctRun['view'];
    streamDesign?: DuctRun['streamDesign'];
  },
): Project {
  const system = project.systems.find(item => item.id === input.systemId);
  const product = getDuctProduct(input.catalogId);
  if (!system || !product || !ductPairAllowed(product, system.kind, input.service)) return project;
  if (product.sizes && !product.sizes.some(size => Math.abs(size.widthM - input.widthM) < 0.002)) return project;
  const view = input.view === 'schematic' ? 'schematic' : 'plan';
  const minLen = view === 'schematic' ? 0.05 : 0.2;
  if (input.points.length < 2 || polylineLength(input.points) < minLen) return project;
  if (!(input.widthM > 0.05)) return project;
  let next = project;
  let ends: { start: DuctEnd; end: DuctEnd } = { start: { equipmentId: null, portId: null }, end: { equipmentId: null, portId: null } };
  const points = input.points.map(point => ({ x: point.x, y: point.y }));
  if (view === 'plan') {
    const head = attachEnd(next, input.points[0], input.systemId, input.service);
    next = head.project;
    const tail = attachEnd(next, input.points[input.points.length - 1], input.systemId, input.service);
    next = tail.project;
    if (head.end.nodeId && head.end.nodeId === tail.end.nodeId) return project;
    ends = { start: head.end, end: tail.end };
    points[0] = { x: head.x, y: head.y };
    points[points.length - 1] = { x: tail.x, y: tail.y };
  } else {
    const start = input.points[0];
    const end = input.points[input.points.length - 1];
    ends = {
      start: start.equipmentId && start.portId ? { equipmentId: start.equipmentId, portId: start.portId } : { equipmentId: null, portId: null },
      end: end.equipmentId && end.portId ? { equipmentId: end.equipmentId, portId: end.portId } : { equipmentId: null, portId: null },
    };
  }
  const run: DuctRun = sealDuct(
    {
      id: createId('duct'),
      catalogId: product.id,
      systemId: input.systemId,
      service: input.service,
      shape: input.shape,
      widthM: input.widthM,
      heightM: input.shape === 'round' ? null : input.heightM && input.heightM > 0.05 ? input.heightM : input.widthM * 0.67,
      zM: ductElevation(next, ends.start, ends.end, points, input.shape === 'round' ? input.widthM : input.heightM && input.heightM > 0.05 ? input.heightM : input.widthM * 0.67),
      points: points.map(point => ({ x: Number(point.x.toFixed(4)), y: Number(point.y.toFixed(4)) })),
      ...ends,
      penetrations: [],
      view,
      ...(input.streamDesign ? { streamDesign: input.streamDesign } : {}),
    },
    next,
  );
  const claimed = new Set([ends.start.equipmentId, ends.end.equipmentId].filter((id): id is string => !!id));
  return {
    ...next,
    ducts: [...(next.ducts ?? []), run],
    equipment: next.equipment.map(item => (claimed.has(item.id) && !item.systemId ? { ...item, systemId: input.systemId } : item)),
  };
}

export function updateDuct(
  project: Project,
  id: string,
  patch: Partial<Pick<DuctRun, 'systemId' | 'service' | 'shape' | 'widthM' | 'heightM' | 'zM' | 'streamDesign' | 'view'>>,
): Project {
  return {
    ...project,
    ducts: (project.ducts ?? []).map(run => {
      if (run.id !== id) return run;
      const next = { ...run, ...patch };
      const product = getDuctProduct(next.catalogId);
      const system = project.systems.find(item => item.id === next.systemId);
      if (product && system && !ductPairAllowed(product, system.kind, next.service)) return run;
      if (next.shape === 'round') next.heightM = null;
      else if (!(next.heightM && next.heightM > 0.05)) next.heightM = next.widthM * 0.67;
      return sealDuct(next, project);
    }),
  };
}

export function removeDuct(project: Project, id: string): Project {
  return pruneNodes({ ...project, ducts: (project.ducts ?? []).filter(run => run.id !== id) });
}

function sameDuct(a: DuctRun, b: DuctRun): boolean {
  // Runs at different heights stay apart: the drop between them is a hop or a level change the user made.
  return Math.abs(a.zM - b.zM) < 0.01 && a.catalogId === b.catalogId && a.shape === b.shape && Math.abs(a.widthM - b.widthM) < 0.002 && Math.abs((a.heightM ?? 0) - (b.heightM ?? 0)) < 0.002 && a.systemId === b.systemId && a.service === b.service;
}

/** Drop junctions left with one run, and join two matching runs through a junction back into one. */
export function pruneNodes(project: Project): Project {
  let next = project;
  for (const node of project.ductNodes ?? []) {
    const ducts = next.ducts ?? [];
    const touching = ducts.filter(run => run.start.nodeId === node.id || run.end.nodeId === node.id);
    const dropNode = () => (next.ductNodes ?? []).filter(item => item.id !== node.id);
    if (touching.length === 0) {
      next = { ...next, ductNodes: dropNode() };
      continue;
    }
    if (touching.length === 1) {
      const run = touching[0];
      const open = (end: DuctEnd): DuctEnd => (end.nodeId === node.id ? { equipmentId: null, portId: null } : end);
      next = { ...next, ductNodes: dropNode(), ducts: ducts.map(item => (item.id === run.id ? { ...item, start: open(item.start), end: open(item.end) } : item)) };
      continue;
    }
    if (touching.length === 2 && sameDuct(touching[0], touching[1])) {
      const [a, b] = touching;
      const aPoints = a.end.nodeId === node.id ? a.points : [...a.points].reverse();
      const aStart = a.end.nodeId === node.id ? a.start : a.end;
      const bPoints = b.start.nodeId === node.id ? b.points : [...b.points].reverse();
      const bEnd = b.start.nodeId === node.id ? b.end : b.start;
      const merged: DuctRun = { ...a, points: [...aPoints, ...bPoints.slice(1)], start: aStart, end: bEnd };
      const withMerged = { ...next, ductNodes: dropNode(), ducts: ducts.filter(item => item.id !== b.id).map(item => (item.id === a.id ? merged : item)) };
      next = { ...withMerged, ducts: (withMerged.ducts ?? []).map(item => (item.id === a.id ? sealDuct(item, withMerged) : item)) };
    }
  }
  return next;
}

/** Pull port ends onto the equipment they are connected to. */
export function syncDuctPorts(project: Project): Project {
  const ducts = (project.ducts ?? []).map(run => {
    if (run.points.length < 2) return run;
    const view = run.view === 'schematic' ? 'schematic' : 'plan';
    const points = run.points.map(point => ({ ...point }));
    const node = (end: DuctEnd) => (end.nodeId ? (project.ductNodes ?? []).find(item => item.id === end.nodeId) : undefined);
    const start = linkedPort(project, run.start, view) ?? node(run.start);
    const end = linkedPort(project, run.end, view) ?? node(run.end);
    if (start) points[0] = { x: Number(start.x.toFixed(4)), y: Number(start.y.toFixed(4)) };
    if (end) points[points.length - 1] = { x: Number(end.x.toFixed(4)), y: Number(end.y.toFixed(4)) };
    return sealDuct({ ...run, points }, project);
  });
  return { ...project, ducts };
}

export function addSystem(project: Project, kind: SystemKind = 'other'): Project {
  const system: HvacSystem = { id: createId('sys'), name: 'New system', kind, notes: '' };
  return { ...project, systems: [...project.systems, system] };
}

export function updateSystem(project: Project, id: string, patch: Partial<HvacSystem>): Project {
  return {
    ...project,
    systems: project.systems.map(system => (system.id === id ? { ...system, ...patch } : system)),
  };
}

export function removeSystem(project: Project, id: string): Project {
  return {
    ...project,
    systems: project.systems.filter(system => system.id !== id),
    equipment: project.equipment.map(item => (item.systemId === id ? { ...item, systemId: null } : item)),
    ducts: (project.ducts ?? []).filter(run => run.systemId !== id),
    ductNodes: (project.ductNodes ?? []).filter(node => node.systemId !== id),
    controlPoints: (project.controlPoints ?? []).filter(point => !(point.location.kind === 'duct' && point.location.systemId === id)),
  };
}

export function footprintOutsideRoom(item: PlacedEquipment, room: Room | undefined): boolean {
  if (!room) return false;
  const size = equipmentSizeM(getProduct(item.catalogId));
  const { hx, hy } = footprintHalfExtents(size.lengthM, size.widthM, item.yawDeg);
  return (
    item.xM - hx < room.xM ||
    item.xM + hx > room.xM + room.lengthM ||
    item.yM - hy < room.yM ||
    item.yM + hy > room.yM + room.widthM
  );
}

/** Axis-aligned half-extents of a length×width footprint after yaw. */
export function footprintHalfExtents(lengthM: number, widthM: number, yawDeg = 0): { hx: number; hy: number } {
  const rad = (yawDeg * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  const hl = Math.max(lengthM, 0.05) / 2;
  const hw = Math.max(widthM, 0.05) / 2;
  return { hx: hl * c + hw * s, hy: hl * s + hw * c };
}

function clampPointInRoom(room: Room, xM: number, yM: number, hx: number, hy: number): { xM: number; yM: number } {
  const minX = room.xM + hx;
  const maxX = room.xM + room.lengthM - hx;
  const minY = room.yM + hy;
  const maxY = room.yM + room.widthM - hy;
  if (minX > maxX || minY > maxY) {
    return { xM: Number((room.xM + room.lengthM / 2).toFixed(4)), yM: Number((room.yM + room.widthM / 2).toFixed(4)) };
  }
  return {
    xM: Number(Math.min(Math.max(xM, minX), maxX).toFixed(4)),
    yM: Number(Math.min(Math.max(yM, minY), maxY).toFixed(4)),
  };
}

function footprintFitsInRoom(room: Room, xM: number, yM: number, hx: number, hy: number): boolean {
  return (
    xM - hx >= room.xM - 1e-9 &&
    xM + hx <= room.xM + room.lengthM + 1e-9 &&
    yM - hy >= room.yM - 1e-9 &&
    yM + hy <= room.yM + room.widthM + 1e-9
  );
}

function aabbHitsRoom(room: Room, xM: number, yM: number, hx: number, hy: number): boolean {
  return !(xM + hx <= room.xM || xM - hx >= room.xM + room.lengthM || yM + hy <= room.yM || yM - hy >= room.yM + room.widthM);
}

/**
 * Keep a component footprint out of walls: fully inside one space, or fully outdoors.
 * Reusable for equipment and future movable components.
 */
export function constrainComponentPosition(
  rooms: readonly Room[],
  xM: number,
  yM: number,
  lengthM: number,
  widthM: number,
  yawDeg = 0,
  preferRoomId?: string | null
): { xM: number; yM: number; room: Room | null } {
  const { hx, hy } = footprintHalfExtents(lengthM, widthM, yawDeg);
  const fits = rooms.filter(room => footprintFitsInRoom(room, xM, yM, hx, hy));
  if (fits.length > 0) {
    const preferred = preferRoomId ? fits.find(room => room.id === preferRoomId) : undefined;
    const room = preferred ?? roomAtPoint(fits, xM, yM) ?? fits[0];
    return { xM: Number(xM.toFixed(4)), yM: Number(yM.toFixed(4)), room };
  }
  const host =
    (preferRoomId ? rooms.find(room => room.id === preferRoomId) : undefined) ??
    roomAtPoint(rooms, xM, yM) ??
    rooms.find(room => aabbHitsRoom(room, xM, yM, hx, hy)) ??
    null;
  if (host) {
    const clamped = clampPointInRoom(host, xM, yM, hx, hy);
    return { ...clamped, room: host };
  }
  if (!rooms.some(room => aabbHitsRoom(room, xM, yM, hx, hy))) {
    return { xM: Number(xM.toFixed(4)), yM: Number(yM.toFixed(4)), room: null };
  }
  const hit = rooms.find(room => aabbHitsRoom(room, xM, yM, hx, hy))!;
  return { ...clampPointInRoom(hit, xM, yM, hx, hy), room: hit };
}

export function constrainEquipmentPosition(
  rooms: readonly Room[],
  item: Pick<PlacedEquipment, 'catalogId' | 'yawDeg' | 'roomId'>,
  xM: number,
  yM: number
): { xM: number; yM: number; room: Room | null } {
  const size = equipmentSizeM(getProduct(item.catalogId));
  return constrainComponentPosition(rooms, xM, yM, size.lengthM, size.widthM, item.yawDeg, item.roomId);
}
