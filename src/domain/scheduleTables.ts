/**
 * The Schedule's tables: what the project holds, one row per thing, each row linked to the thing it lists. The screen,
 * the print and the CSV and Excel downloads all read these, so they always agree. Numbers are in the project's units,
 * with the unit in the column's heading. They are planning assumptions added up, nothing here sizes anything.
 */
import { isTransferGrille } from './airColors';
import { capacityOf, COIL_MEDIUM_LABEL, designFlow, unitFlows, unitSections } from './airUnits';
import { CATEGORY_LABEL, getProduct, shelfOf, type CatalogProduct } from './catalog';
import type { BuildStep, CheckIssue } from './checks';
import { findAssembly, findConstruction, resolveStack, stackResistance, type ConstructionAssembly, type ConstructionMaterial } from './constructionLibrary';
import { IO_LABEL, pointsList } from './controls';
import { designLoads, whenLabel } from './designLoads';
import { getDuctProduct } from './ductCatalog';
import { DESIGN_FRICTION_PAM, ductDesign, fanOf } from './ductDesign';
import { PA_PER_INWG, PAM_PER_INWG_100FT } from './ductFriction';
import { DUCT_SERVICE_LABEL, ductAreaM2, ductFlows, ductSizeLabel, ductViewOf, polylineLength } from './ducts';
import { INDOOR_KIND_LABEL } from './indoor';
import { basisLabel, getLoadProduct, isFixtureLoad, LOAD_CATEGORY_LABEL, type LoadProduct } from './loadCatalog';
import { loadGains, roomAreaM2 } from './loads';
import { footprintOutsideRoom } from './projectOps';
import { connections, itemFlow, systemOutline, terminalFlow, type OutlineNode } from './systemTree';
import { compactTags, equipmentTag, tagKind, terminalService } from './tags';
import { openingWall, uniqueOpenings } from './openingWalls';
import { hoursLabel } from './spaceHours';
import { wetBulb } from './psychrometrics';
import { unitAir, unitLeaving } from './unitAir';
import { spaceAirState, ventilation, type SpaceAirState, type SpaceVentilation } from './ventilation';
import { SYSTEM_KINDS, type DuctRun, type DuctService, type LoadItem, type PlacedEquipment, type Project, type Selection, type StackLayer, type UnitSystem } from './types';
import { cToTemp, flowUnit, formatFriction, lengthUnit, M3S_PER_CFM, METERS_PER_FOOT, mToLength, powerUnit, tempUnit, WATTS_PER_BTU_H } from './units';
import { interfaceTargets, wallName } from './walls';

export type ScheduleTableId = 'spaces' | 'walls' | 'surfaces' | 'openings' | 'fixtures' | 'loads' | 'design' | 'air' | 'ventilation' | 'systems' | 'equipment' | 'terminals' | 'ducts' | 'points' | 'materials';

export interface ScheduleColumn {
  key: string;
  label: string;
  /** Shown after the heading, and the unit of the numbers under it. */
  unit?: string;
  /** Numbers are right-aligned and sort by size. */
  num?: boolean;
  digits?: number;
  /** Added up in group headings and at the foot; 'group' only in the headings, where a sum of it all means nothing. */
  total?: boolean | 'group';
  /** Off until the user turns it on under Columns. */
  off?: boolean;
  /** Rows can be grouped by it. */
  group?: boolean;
  /** Long text: wraps, up to three lines. */
  long?: boolean;
  /** What the column means, on hover. */
  help?: string;
}

export interface ScheduleCell {
  value: string | number | null;
  /** Second line, in grey. */
  sub?: string;
  href?: string;
}

/** Which picture a row shows. */
export type SchedulePicture =
  | { kind: 'room'; id: string }
  | { kind: 'equipment'; id: string }
  | { kind: 'duct'; id: string }
  | { kind: 'load'; id: string }
  | { kind: 'wall'; assemblyId: string | null }
  | { kind: 'face'; face: 'floor' | 'ceiling' }
  | { kind: 'opening'; opening: 'door' | 'window' | 'opening' }
  | { kind: 'point'; index: number };

export interface ScheduleRow {
  id: string;
  /** What a click selects. Rows of the bill of materials stand for several things and list them instead. */
  selection: Selection | null;
  picture?: SchedulePicture;
  cells: Record<string, ScheduleCell>;
  /** What is missing or wrong, in words. */
  fix: string[];
  /** The things a total counts. */
  parts?: { label: string; selection: Selection }[];
}

export interface ScheduleTable {
  id: ScheduleTableId;
  label: string;
  /** One of the things it lists, and several, as in "3 fans". */
  noun: [string, string];
  phase: Exclude<BuildStep, 'check'> | 'materials';
  columns: ScheduleColumn[];
  rows: ScheduleRow[];
  /** How it is grouped at first. */
  groupBy: string | null;
  /** When it has no rows: what to do. */
  empty: string;
}

const SQFT_PER_M2 = 10.7639104167;
const CUFT_PER_M3 = 35.3146667;

const t = (value: string | number | null | undefined, more: Partial<ScheduleCell> = {}): ScheduleCell => ({ value: value == null || value === '' ? null : value, ...more });

/** Numbers in the project's units. */
function measures(units: UnitSystem) {
  const ip = units === 'IP';
  const maybe = (value: number | null | undefined, factor: number) => (value == null || !Number.isFinite(value) ? null : value * factor);
  return {
    length: (m: number | null | undefined) => (m == null ? null : mToLength(m, units)),
    area: (m2: number | null | undefined) => maybe(m2, ip ? SQFT_PER_M2 : 1),
    volume: (m3: number | null | undefined) => maybe(m3, ip ? CUFT_PER_M3 : 1),
    flow: (m3s: number | null | undefined) => maybe(m3s, ip ? 1 / M3S_PER_CFM : 1000),
    power: (w: number | null | undefined) => maybe(w, ip ? 1 / WATTS_PER_BTU_H : 1 / 1000),
    speed: (ms: number | null | undefined) => maybe(ms, ip ? 60 / METERS_PER_FOOT : 1),
    pressure: (pa: number | null | undefined) => maybe(pa, ip ? 1 / PA_PER_INWG : 1),
    friction: (paM: number | null | undefined) => maybe(paM, ip ? 1 / PAM_PER_INWG_100FT : 1),
    thickness: (mm: number | null | undefined) => maybe(mm, ip ? 1 / 25.4 : 1),
    /** From h·ft²·°F/Btu. */
    resistance: (rIp: number | null | undefined) => maybe(rIp, ip ? 1 : 1 / 5.678263337),
    lengthUnit: lengthUnit(units),
    areaUnit: ip ? 'ft²' : 'm²',
    volumeUnit: ip ? 'ft³' : 'm³',
    flowUnit: flowUnit(units),
    powerUnit: powerUnit(units),
    powerDigits: ip ? 0 : 2,
    flowDigits: ip ? 0 : 1,
    areaDigits: ip ? 0 : 1,
    speedUnit: ip ? 'ft/min' : 'm/s',
    speedDigits: ip ? 0 : 1,
    pressureUnit: ip ? 'in. w.c.' : 'Pa',
    pressureDigits: ip ? 2 : 0,
    frictionUnit: ip ? 'in./100 ft' : 'Pa/m',
    frictionDigits: ip ? 3 : 2,
    thicknessUnit: ip ? 'in' : 'mm',
    rUnit: ip ? 'h·ft²·°F/Btu' : 'm²·K/W',
    rDigits: ip ? 1 : 2,
  };
}

/** `fixed`: always that many decimals, so a column of numbers lines up. */
export function scheduleNumber(value: number, digits: number, fixed = false): string {
  return value.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: fixed ? digits : 0 });
}

/** A cell as text. Null when it has nothing to say. */
export function cellText(cell: ScheduleCell | undefined, column: ScheduleColumn): string | null {
  if (!cell || cell.value == null) return null;
  return typeof cell.value === 'number' ? scheduleNumber(cell.value, column.digits ?? 0, true) : cell.value;
}

const selectionKey = (selection: Selection): string => {
  switch (selection.kind) {
    case 'surface':
      return `surface:${selection.roomId}:${selection.face}:${selection.wallFace ?? ''}:${selection.edge ?? ''}`;
    case 'interface':
      return `interface:${selection.key}`;
    case 'section':
      return `section:${selection.equipmentId}:${selection.id}`;
    default:
      return 'id' in selection ? `${selection.kind}:${selection.id}` : selection.kind;
  }
};

export const sameSelection = (a: Selection | null, b: Selection | null): boolean => !!a && !!b && selectionKey(a) === selectionKey(b);

interface Stack {
  name: string | null;
  layers: string | null;
  thicknessMm: number | null;
  rIp: number | null;
}

function stackOf(assignment: { constructionId?: string | null; layers?: StackLayer[] } | undefined, assemblies: ConstructionAssembly[], materials: ConstructionMaterial[]): Stack {
  const layers = assignment ? resolveStack(assignment, assemblies, materials) : [];
  const assembly = findAssembly(assemblies, assignment?.constructionId);
  if (layers.length === 0) return { name: assembly?.name ?? null, layers: null, thicknessMm: null, rIp: null };
  let thicknessMm: number | null = 0;
  for (const layer of layers) {
    const own = layer.thicknessMm ?? findConstruction(materials, layer.materialId)?.thicknessMm ?? null;
    thicknessMm = own == null || thicknessMm == null ? null : thicknessMm + own;
  }
  return {
    name: assembly?.name ?? findConstruction(materials, assignment?.constructionId)?.name ?? 'Own layers',
    layers: layers.map(layer => findConstruction(materials, layer.materialId)?.name ?? layer.materialId).join(' + '),
    thicknessMm,
    rIp: stackResistance(layers, materials, assembly?.series ?? true),
  };
}

/** Air the terminals, hoods and ceiling fans of a space move, m³/s. Transfer grilles pass air on and are not counted. */
function roomAir(project: Project): Map<string, { supply: number; return: number; exhaust: number }> {
  const result = new Map<string, { supply: number; return: number; exhaust: number }>();
  for (const item of project.equipment) {
    const product = getProduct(item.catalogId);
    if (!item.roomId || !product || isTransferGrille(item.catalogId) || (product.category === 'air-terminal' && product.terminal !== 'room')) continue;
    const service = product.category === 'kitchen-hood' || product.category === 'bathroom-exhaust' ? 'exhaust' : terminalService(product);
    const flow = designFlow(item);
    if (!service || !flow) continue;
    const entry = result.get(item.roomId) ?? { supply: 0, return: 0, exhaust: 0 };
    const total = flow * Math.max(1, item.quantity);
    if (service === 'supply' || service === 'outdoor') entry.supply += total;
    else if (service === 'return') entry.return += total;
    else if (service === 'exhaust') entry.exhaust += total;
    result.set(item.roomId, entry);
  }
  return result;
}

const byTag = (a: PlacedEquipment, b: PlacedEquipment) => equipmentTag(a).localeCompare(equipmentTag(b), undefined, { numeric: true });

/** Units first, then what they work with, as equipment schedules go. */
const EQUIPMENT_ORDER = ['AHU', 'RTU', 'AC', 'HP', 'CU', 'MAU', 'ERV', 'B', 'CH', 'CR', 'H', 'EF'];
const AIR_ORDER: DuctService[] = ['supply', 'return', 'exhaust', 'outdoor', 'relief', 'mixed'];
const rank = <T>(order: readonly T[], item: T | null | undefined) => (item != null && order.includes(item) ? order.indexOf(item) : order.length);

const AIR_STATE: Record<SpaceAirState, string | null> = {
  ok: 'Enough',
  transfer: 'Air from the spaces around it',
  short: 'Too little outdoor air',
  'exhaust-short': 'Too little exhaust',
  none: 'No supply or exhaust',
  'not-needed': null,
};
const PEOPLE_FROM: Record<SpaceVentilation['peopleFrom'], string | null> = { set: 'Set on the space', placed: 'People placed', density: 'Usual for its use', none: null };

const isAppliance = (product: LoadProduct) => product.basis === 'unit' && product.category !== 'fixtures' && product.category !== 'lighting';

export interface ScheduleInput {
  project: Project;
  assemblies: ConstructionAssembly[];
  materials: ConstructionMaterial[];
  /** The Check phase's issues: a row shows those about its item. */
  checks: readonly CheckIssue[];
}

/** Every table, in the order of the phases, with the bill of materials last. */
export function scheduleTables({ project, assemblies, materials, checks }: ScheduleInput): ScheduleTable[] {
  const m = measures(project.units);
  const issues = new Map<string, string[]>();
  for (const issue of checks) {
    if (!issue.selection) continue;
    const key = `${issue.selection.kind === 'room' && issue.id.startsWith('vent-') ? 'vent:' : ''}${selectionKey(issue.selection)}`;
    issues.set(key, [...(issues.get(key) ?? []), issue.message]);
  }
  const fixes = (selection: Selection, ...own: (string | false | null | undefined)[]) => [...new Set([...(issues.get(selectionKey(selection)) ?? []), ...own.filter((text): text is string => !!text)])];
  const rooms = new Map(project.rooms.map(room => [room.id, room]));
  const roomName = (id: string | null | undefined) => (id ? rooms.get(id)?.name || (rooms.has(id) ? 'Space' : null) : null);
  const systems = new Map(project.systems.map(system => [system.id, system]));
  const systemName = (id: string | null | undefined) => (id ? (systems.get(id)?.name ?? null) : null);
  const stack = (assignment: Parameters<typeof stackOf>[0]) => stackOf(assignment, assemblies, materials);

  /* ---- Spaces ---- */
  const air = roomAir(project);
  const loads = project.loads ?? [];
  const spaces: ScheduleTable = {
    id: 'spaces',
    label: 'Spaces',
    noun: ['space', 'spaces'],
    phase: 'spaces',
    groupBy: null,
    empty: 'No spaces yet. Add or draw them in Spaces.',
    columns: [
      { key: 'name', label: 'Space' },
      { key: 'use', label: 'Use', group: true },
      { key: 'area', label: 'Area', unit: m.areaUnit, num: true, digits: m.areaDigits, total: true },
      { key: 'height', label: 'Height', unit: m.lengthUnit, num: true, digits: 2 },
      { key: 'volume', label: 'Volume', unit: m.volumeUnit, num: true, total: true, off: true },
      { key: 'people', label: 'People', num: true, total: true },
      { key: 'heat', label: 'Heat from loads', unit: m.powerUnit, num: true, digits: m.powerDigits, total: true, help: 'Sensible and latent heat of the people, lights and appliances in it.' },
      { key: 'supply', label: 'Supply', unit: m.flowUnit, num: true, digits: m.flowDigits, total: true, help: 'Design airflow of the diffusers in the space.' },
      { key: 'return', label: 'Return', unit: m.flowUnit, num: true, digits: m.flowDigits, total: true, help: 'Design airflow of the return grilles in the space.' },
      { key: 'exhaust', label: 'Exhaust', unit: m.flowUnit, num: true, digits: m.flowDigits, total: true, help: 'Design airflow of the exhaust grilles, hoods and ceiling fans in the space.' },
      { key: 'changes', label: 'Supply air changes', unit: '/h', num: true, digits: 1, off: true },
      { key: 'floor', label: 'Floor', off: true, group: true },
      { key: 'ceiling', label: 'Ceiling or roof', off: true, group: true },
      { key: 'size', label: 'Size', off: true },
    ],
    rows: project.rooms.map(room => {
      const selection: Selection = { kind: 'room', id: room.id };
      const area = roomAreaM2(room);
      const here = loads.filter(item => item.roomId === room.id);
      const flows = air.get(room.id);
      const heat = here.reduce((sum, item) => {
        const gains = loadGains(project, item);
        return gains ? sum + gains.sensibleW + gains.latentW : sum;
      }, 0);
      const people = here.reduce((sum, item) => (getLoadProduct(item.loadId)?.category === 'people' ? sum + item.quantity : sum), 0);
      return {
        id: room.id,
        selection,
        picture: { kind: 'room', id: room.id },
        fix: fixes(selection),
        cells: {
          name: t(room.name || 'Space'),
          use: t(room.use),
          area: t(m.area(area)),
          height: t(m.length(room.heightM)),
          volume: t(m.volume(area * room.heightM)),
          people: t(people || null),
          heat: t(heat > 0 ? m.power(heat) : null),
          supply: t(flows?.supply ? m.flow(flows.supply) : null),
          return: t(flows?.return ? m.flow(flows.return) : null),
          exhaust: t(flows?.exhaust ? m.flow(flows.exhaust) : null),
          changes: t(flows?.supply && area * room.heightM > 0 ? (flows.supply * 3600) / (area * room.heightM) : null),
          floor: t(stack(room.surfaces.floor).name),
          ceiling: t(stack(room.surfaces.ceiling).name),
          size: t(room.outline && room.outline.length >= 3 ? null : `${scheduleNumber(m.length(room.lengthM)!, 2)} × ${scheduleNumber(m.length(room.widthM)!, 2)} ${m.lengthUnit}`),
        },
      };
    }),
  };

  const buildColumns: ScheduleColumn[] = [
    { key: 'construction', label: 'Construction', group: true },
    { key: 'thickness', label: 'Thickness', unit: m.thicknessUnit, num: true, digits: project.units === 'IP' ? 2 : 0, help: 'The layers added up. A stud cavity is not a layer.' },
    { key: 'r', label: 'R of layers', unit: m.rUnit, num: true, digits: m.rDigits, help: 'The layers’ R added up, without the air films. A planning value. Framing is not taken off.' },
  ];
  const buildCells = (of: Stack) => ({ construction: t(of.name), thickness: t(m.thickness(of.thicknessMm)), r: t(m.resistance(of.rIp)), layers: t(of.layers) });
  const layersColumn: ScheduleColumn = { key: 'layers', label: 'Layers', long: true, off: true };

  /* ---- Walls ---- */
  const walls: ScheduleTable = {
    id: 'walls',
    label: 'Walls',
    noun: ['wall', 'walls'],
    phase: 'spaces',
    groupBy: 'construction',
    empty: 'No walls yet. Spaces and drawn walls bring theirs.',
    columns: [
      { key: 'name', label: 'Between' },
      { key: 'kind', label: 'Kind', group: true },
      ...buildColumns,
      { key: 'length', label: 'Length', unit: m.lengthUnit, num: true, digits: 1, total: true },
      { key: 'height', label: 'Height', unit: m.lengthUnit, num: true, digits: 2 },
      { key: 'area', label: 'Area', unit: m.areaUnit, num: true, digits: m.areaDigits, total: true, help: 'Length × height, doors and windows included.' },
      layersColumn,
    ],
    rows: [
      ...interfaceTargets(project.rooms).map((target): ScheduleRow => {
        const selection: Selection = { kind: 'interface', key: target.key };
        const other = target.sides[1];
        const height = Math.min(...target.sides.map(side => rooms.get(side.roomId)?.heightM ?? Infinity));
        const of = stack(project.interfaceWalls?.[target.key]);
        return {
          id: target.key,
          selection,
          picture: { kind: 'wall', assemblyId: project.interfaceWalls?.[target.key]?.constructionId ?? null },
          fix: fixes(selection, !of.name && 'No construction is set.'),
          cells: {
            name: t(`${target.sides[0]?.name ?? 'Space'} and ${other ? other.name : 'outdoors'}`),
            kind: t(other ? 'Inside wall' : 'Outside wall'),
            ...buildCells(of),
            length: t(m.length(target.lengthM)),
            height: t(Number.isFinite(height) ? m.length(height) : null),
            area: t(Number.isFinite(height) ? m.area(target.lengthM * height) : null),
          },
        };
      }),
      ...(project.wallRuns ?? []).map((run, index): ScheduleRow => {
        const selection: Selection = { kind: 'wallRun', id: run.id };
        return {
          id: run.id,
          selection,
          picture: { kind: 'wall', assemblyId: null },
          fix: fixes(selection),
          cells: { name: t(`Drawn wall ${index + 1}`), kind: t('Drawn wall'), length: t(m.length(Math.hypot(run.x1 - run.x0, run.y1 - run.y0))) },
        };
      }),
    ],
  };

  /* ---- Floors and ceilings ---- */
  const surfaces: ScheduleTable = {
    id: 'surfaces',
    label: 'Floors and ceilings',
    noun: ['surface', 'surfaces'],
    phase: 'spaces',
    groupBy: 'kind',
    empty: 'No floors or ceilings yet. Each space has both.',
    columns: [{ key: 'name', label: 'Space' }, { key: 'kind', label: 'Surface', group: true }, ...buildColumns, { key: 'area', label: 'Area', unit: m.areaUnit, num: true, digits: m.areaDigits, total: 'group' }, layersColumn],
    rows: (['floor', 'ceiling'] as const).flatMap(face =>
      project.rooms.map((room): ScheduleRow => {
        const selection: Selection = { kind: 'surface', roomId: room.id, face };
        const of = stack(room.surfaces[face]);
        return {
          id: `${room.id}:${face}`,
          selection,
          picture: { kind: 'face', face },
          fix: fixes(selection, !of.name && 'No construction is set.'),
          cells: { name: t(room.name || 'Space'), kind: t(face === 'floor' ? 'Floor' : 'Ceiling or roof'), ...buildCells(of), area: t(m.area(roomAreaM2(room))) },
        };
      }),
    ),
  };

  /* ---- Doors and windows ---- */
  const openings: ScheduleTable = {
    id: 'openings',
    label: 'Doors and windows',
    noun: ['opening', 'openings'],
    phase: 'spaces',
    groupBy: 'kind',
    empty: 'No doors or windows yet. Drag them onto walls in Spaces.',
    columns: [
      { key: 'kind', label: 'Kind', group: true },
      { key: 'space', label: 'Space', group: true },
      { key: 'wall', label: 'Wall' },
      { key: 'construction', label: 'Construction', group: true },
      { key: 'width', label: 'Width', unit: m.lengthUnit, num: true, digits: 2 },
      { key: 'height', label: 'Height', unit: m.lengthUnit, num: true, digits: 2 },
      { key: 'sill', label: 'Sill', unit: m.lengthUnit, num: true, digits: 2, off: true },
      { key: 'area', label: 'Area', unit: m.areaUnit, num: true, digits: 1, total: true },
      { key: 'r', label: 'R of layers', unit: m.rUnit, num: true, digits: m.rDigits, off: true },
      layersColumn,
    ],
    rows: [],
  };
  for (const { room, opening, copies } of uniqueOpenings(project.rooms)) {
    const names = [...new Set(copies.map(copy => copy.room.name || 'Space'))];
    const built = copies.find(copy => copy.opening.constructionId || (copy.opening.layers?.length ?? 0) > 0);
    const source = built?.opening ?? opening;
    const host = built?.room ?? room;
    const selection: Selection = { kind: 'opening', roomId: host.id, id: source.id };
    const of = stack(source);
    openings.rows.push({
      id: source.id,
      selection,
      picture: { kind: 'opening', opening: source.kind },
      // A plain opening has nothing in it to build.
      fix: fixes(selection, source.kind !== 'opening' && !of.name && 'No construction is set.'),
      cells: {
        kind: t(source.kind === 'door' ? 'Door' : source.kind === 'window' ? 'Window' : 'Open doorway'),
        space: t(names.join(' and ')),
        wall: t(wallName(host, openingWall(source), project.rooms, project.northDeg)),
        construction: t(of.name),
        width: t(m.length(source.widthM)),
        height: t(m.length(source.heightM)),
        sill: t(m.length(source.sillM)),
        area: t(m.area(source.widthM * source.heightM)),
        r: t(m.resistance(of.rIp)),
        layers: t(of.layers),
      },
    });
  }
  for (const run of project.wallRuns ?? [])
    for (const opening of run.openings) {
      const selection: Selection = { kind: 'wallOpening', wallId: run.id, id: opening.id };
      openings.rows.push({
        id: opening.id,
        selection,
        picture: { kind: 'opening', opening: opening.kind },
        fix: fixes(selection),
        cells: {
          kind: t(opening.kind === 'door' ? 'Door' : 'Window'),
          wall: t('Drawn wall'),
          width: t(m.length(opening.widthM)),
          height: t(m.length(opening.heightM)),
          sill: t(m.length(opening.sillM)),
          area: t(m.area(opening.widthM * opening.heightM)),
        },
      });
    }

  /* ---- Fixtures ---- */
  const sizeOf = (item: Pick<LoadItem, 'lengthM' | 'widthM' | 'heightM'>) => {
    const sides = [item.lengthM, item.widthM, item.heightM].filter((side): side is number => side != null);
    return sides.length < 2 ? null : `${sides.map(side => scheduleNumber(m.length(side)!, 2)).join(' × ')} ${m.lengthUnit}`;
  };
  const fixtureItems = loads.filter(item => isFixtureLoad(item.loadId));
  const fixtures: ScheduleTable = {
    id: 'fixtures',
    label: 'Fixtures and furniture',
    noun: ['item', 'items'],
    phase: project.fixturesPhase ? 'fixtures' : 'spaces',
    groupBy: 'space',
    empty: 'No fixtures yet. Drag toilets, sinks, tables and decor from the Catalogue.',
    columns: [
      { key: 'name', label: 'Item', group: true },
      { key: 'kind', label: 'Kind', group: true },
      { key: 'space', label: 'Space', group: true },
      { key: 'qty', label: 'Qty', num: true, total: true },
      { key: 'size', label: 'Size' },
      { key: 'notes', label: 'Notes', long: true, off: true },
    ],
    rows: fixtureItems.map(item => {
      const selection: Selection = { kind: 'load', id: item.id };
      const product = getLoadProduct(item.loadId);
      return {
        id: item.id,
        selection,
        picture: { kind: 'load', id: item.id },
        fix: fixes(selection),
        cells: { name: t(product?.name ?? 'Item'), kind: t(product?.group), space: t(roomName(item.roomId)), qty: t(item.quantity), size: t(sizeOf(item)), notes: t(item.notes.trim()) },
      };
    }),
  };

  /* ---- Loads ---- */
  const heatItems = loads.filter(item => !isFixtureLoad(item.loadId));
  const loadsTable: ScheduleTable = {
    id: 'loads',
    label: 'Loads',
    noun: ['load', 'loads'],
    phase: 'loads',
    groupBy: 'space',
    empty: 'No loads yet. Drag people, lights and appliances from the Catalogue in Loads.',
    columns: [
      { key: 'name', label: 'Load' },
      { key: 'kind', label: 'Kind', group: true },
      { key: 'space', label: 'Space', group: true },
      { key: 'qty', label: 'Qty', num: true, help: 'People or appliances. Lights and plug loads are per area.' },
      { key: 'sensible', label: 'Sensible', unit: m.powerUnit, num: true, digits: m.powerDigits, total: true },
      { key: 'latent', label: 'Latent', unit: m.powerUnit, num: true, digits: m.powerDigits, total: true },
      { key: 'heat', label: 'Total heat', unit: m.powerUnit, num: true, digits: m.powerDigits, total: true },
      { key: 'fuel', label: 'Fuel', group: true, off: true },
      { key: 'values', label: 'Values from', off: true, group: true },
      { key: 'source', label: 'Source', off: true, long: true },
      { key: 'notes', label: 'Notes', long: true, off: true },
    ],
    rows: heatItems.map(item => {
      const selection: Selection = { kind: 'load', id: item.id };
      const product = getLoadProduct(item.loadId);
      const gains = loadGains(project, item);
      return {
        id: item.id,
        selection,
        picture: { kind: 'load', id: item.id },
        fix: fixes(selection),
        cells: {
          name: t(product?.name ?? 'Load'),
          kind: t(product ? LOAD_CATEGORY_LABEL[product.category] : null),
          space: t(roomName(item.roomId)),
          qty: t(product?.basis === 'area' ? null : item.quantity),
          sensible: t(gains ? m.power(gains.sensibleW) : null),
          latent: t(gains && gains.latentW > 0 ? m.power(gains.latentW) : null),
          heat: t(gains ? m.power(gains.sensibleW + gains.latentW) : null),
          fuel: t(product?.fuel === 'gas' ? 'Gas' : product?.fuel === 'electric' ? 'Electric' : product?.fuel === 'solid' ? 'Solid fuel' : null),
          values: t(gains ? (gains.source === 'ashrae' ? 'Catalogue' : gains.source === 'manufacturer' ? 'Manufacturer' : 'Entered') : null),
          source: t(product ? `${product.source}${product.basis === 'area' ? ` (${basisLabel(product.basis, project.units)})` : ''}` : null),
          notes: t(item.notes.trim()),
        },
      };
    }),
  };

  /* ---- Design loads ---- */
  const design = designLoads(project, assemblies, materials);
  const worked = design.rooms.some(room => room.cooling || room.heating || (room.drifts && (room.drifts.warmC != null || room.drifts.coldC != null)));
  const degrees = (celsius: number | null | undefined) => (celsius == null ? null : cToTemp(celsius, project.units));
  const designTable: ScheduleTable = {
    id: 'design',
    label: 'Design loads',
    noun: ['space', 'spaces'],
    phase: 'loads',
    groupBy: null,
    empty: 'No design loads yet. Draw spaces, then set the design day under Climate in Loads.',
    columns: [
      { key: 'name', label: 'Space' },
      { key: 'use', label: 'Use', group: true, off: true },
      { key: 'kept', label: 'Kept', group: true, off: true },
      { key: 'cooledTo', label: 'Cooled to', unit: tempUnit(project.units), num: true, off: true },
      { key: 'heatedTo', label: 'Heated to', unit: tempUnit(project.units), num: true, off: true },
      { key: 'hours', label: 'Hours of use', group: true },
      { key: 'sensible', label: 'Sensible cooling', unit: m.powerUnit, num: true, digits: m.powerDigits, total: 'group', help: 'At the space’s own highest hour. The spaces do not all have it at once, so the building needs less than the sum; Climate shows it.' },
      { key: 'latent', label: 'Latent cooling', unit: m.powerUnit, num: true, digits: m.powerDigits, total: 'group', help: 'At the same hour.' },
      { key: 'cooling', label: 'Total cooling', unit: m.powerUnit, num: true, digits: m.powerDigits, total: true, help: 'Sensible and latent at the space’s own highest hour. Added up, these are more than the building needs at once; Climate shows that.' },
      { key: 'per', label: 'Cooling per area', unit: `${m.powerUnit === 'kW' ? 'W' : m.powerUnit}/${m.areaUnit}`, num: true, digits: 0, off: true },
      { key: 'when', label: 'Highest in', group: true },
      { key: 'heating', label: 'Heating', unit: m.powerUnit, num: true, digits: m.powerDigits, total: true },
      { key: 'out', label: 'Left out', long: true, off: true },
    ],
    rows: (worked ? design.rooms : []).map((load): ScheduleRow => {
      const room = rooms.get(load.roomId)!;
      const selection: Selection = { kind: 'room', id: room.id };
      const total = load.cooling ? load.cooling.sensibleW + load.cooling.latentW : null;
      return {
        id: room.id,
        selection,
        picture: { kind: 'room', id: room.id },
        fix: load.missing,
        cells: {
          name: t(room.name || 'Space', load.kind === 'conditioned' ? {} : { sub: INDOOR_KIND_LABEL[load.kind] }),
          use: t(room.use),
          kept: t(INDOOR_KIND_LABEL[load.kind]),
          cooledTo: t(load.drifts ? null : degrees(load.coolC)),
          heatedTo: t(load.kind === 'conditioned' ? degrees(load.heatC) : null),
          hours: t(hoursLabel(load.hours)),
          sensible: t(m.power(load.cooling?.sensibleW)),
          latent: t(m.power(load.cooling?.latentW)),
          cooling: t(m.power(total)),
          per: t(total == null ? null : project.units === 'IP' ? m.power(total)! / m.area(roomAreaM2(room))! : total / roomAreaM2(room)),
          when: t(load.cooling ? whenLabel(load.cooling) : null),
          heating: t(m.power(load.heating?.totalW)),
          out: t(load.missing.join(' ')),
        },
      };
    }),
  };

  /* ---- Systems, equipment, terminals ---- */
  const linked = connections(project);
  const planRuns = (project.ducts ?? []).filter(run => ductViewOf(run) === 'plan');
  const isTerminal = (item: PlacedEquipment) => getProduct(item.catalogId)?.category === 'air-terminal';
  const heads = project.equipment.filter(item => !isTerminal(item)).sort((a, b) => rank(EQUIPMENT_ORDER, tagKind(getProduct(a.catalogId)).prefix) - rank(EQUIPMENT_ORDER, tagKind(getProduct(b.catalogId)).prefix) || byTag(a, b));
  const airOf = (item: PlacedEquipment) => (isTransferGrille(item.catalogId) ? null : (linked.get(item.id)?.service ?? terminalService(getProduct(item.catalogId))));
  const ends = project.equipment.filter(isTerminal).sort((a, b) => rank(AIR_ORDER, airOf(a)) - rank(AIR_ORDER, airOf(b)) || byTag(a, b));
  /* ---- Air at design ---- */
  const deg = (celsius: number | null | undefined) => (celsius == null ? null : cToTemp(celsius, project.units));
  const airRows = heads.flatMap((item): ScheduleRow[] => {
    if (!getProduct(item.catalogId)?.unit) return [];
    const air = unitAir(project, item, design);
    return [air.cooling, air.heating].flatMap((season): ScheduleRow[] => {
      if (!season) return [];
      const coil = season.coil;
      const entering = coil?.entering ?? season.points.find(point => point.key === 'mixed' || point.key === 'recovered')?.air ?? season.points[0].air;
      const leaving = unitLeaving(season);
      const selection: Selection = coil ? { kind: 'section', equipmentId: item.id, id: coil.sectionId } : { kind: 'equipment', id: item.id };
      return [{
        id: `${item.id}-${season.season}`,
        selection,
        picture: { kind: 'equipment', id: item.id },
        fix: season.warnings,
        cells: {
          tag: t(equipmentTag(item), { sub: getProduct(item.catalogId)?.model }),
          season: t(season.season === 'cooling' ? 'Cooling' : 'Heating'),
          when: t(season.at ? whenLabel(season.at) : 'Heating design day'),
          supply: t(m.flow(season.supplyM3s), season.supplyFrom === 'worked' ? { sub: 'worked out' } : {}),
          outdoor: t(m.flow(season.outdoorM3s)),
          inDb: t(deg(entering.dbC)),
          inWb: t(deg(wetBulb(entering, air.pKpa))),
          outDb: t(deg(leaving?.air.dbC)),
          outWb: t(leaving ? deg(wetBulb(leaving.air, air.pKpa)) : null),
          total: t(m.power(coil?.totalW)),
          sensible: t(m.power(coil?.sensibleW)),
          latent: t(m.power(season.season === 'cooling' ? coil?.latentW : null)),
          capacity: t(m.power(coil?.capacityW)),
          used: t(coil?.capacityW ? Math.round((coil.totalW / coil.capacityW) * 100) : null),
          reheat: t(season.reheatW > 0 ? m.power(season.reheatW) : null),
          leavingFrom: t(leaving ? { typed: 'Typed', site: 'Design day', worked: 'Worked out', assumed: 'Planning value' }[leaving.from] : null),
        },
      }];
    });
  });
  const temp = tempUnit(project.units);
  const airTable: ScheduleTable = {
    id: 'air',
    label: 'Air at design',
    noun: ['row', 'rows'],
    phase: 'systems',
    groupBy: null,
    empty: 'No unit with a coil or energy recovery yet, or the design day is not set. Place a unit in Systems and set the design day under Climate in Loads.',
    columns: [
      { key: 'tag', label: 'Unit' },
      { key: 'season', label: 'Season', group: true },
      { key: 'when', label: 'Design hour', group: true, off: true },
      { key: 'supply', label: 'Supply', unit: m.flowUnit, num: true, digits: m.flowDigits },
      { key: 'outdoor', label: 'Outdoor air', unit: m.flowUnit, num: true, digits: m.flowDigits },
      { key: 'inDb', label: 'Entering DB', unit: temp, num: true, digits: 1, help: 'Air entering the coil: mixed, or outdoor air after any energy recovery.' },
      { key: 'inWb', label: 'Entering WB', unit: temp, num: true, digits: 1 },
      { key: 'outDb', label: 'Leaving DB', unit: temp, num: true, digits: 1, help: 'The supply as it leaves the unit, after any reheat. Fan heat is left out.' },
      { key: 'outWb', label: 'Leaving WB', unit: temp, num: true, digits: 1 },
      { key: 'total', label: 'Coil load', unit: m.powerUnit, num: true, digits: m.powerDigits, help: 'What one unit’s coil takes out or puts in at the design hour: sensible and latent.' },
      { key: 'sensible', label: 'Sensible', unit: m.powerUnit, num: true, digits: m.powerDigits, off: true },
      { key: 'latent', label: 'Latent', unit: m.powerUnit, num: true, digits: m.powerDigits, off: true },
      { key: 'capacity', label: 'Capacity', unit: m.powerUnit, num: true, digits: m.powerDigits, help: 'Selected on the coil, else the catalogue’s.' },
      { key: 'used', label: 'Used', unit: '%', num: true },
      { key: 'reheat', label: 'Reheat', unit: m.powerUnit, num: true, digits: m.powerDigits, help: 'Heat to put back when the coil cools deeper than the supply to dry the spaces.' },
      { key: 'leavingFrom', label: 'Leaving from', group: true, off: true },
    ],
    rows: airRows,
  };

  /* ---- Ventilation ---- */
  const vent = ventilation(project);
  const ventilationTable: ScheduleTable = {
    id: 'ventilation',
    label: 'Ventilation',
    noun: ['space', 'spaces'],
    phase: 'systems',
    groupBy: null,
    empty: 'No spaces yet. Add or draw them in Spaces.',
    columns: [
      { key: 'name', label: 'Space' },
      { key: 'use', label: 'Use', group: true },
      { key: 'area', label: 'Area', unit: m.areaUnit, num: true, digits: m.areaDigits, total: true, off: true },
      { key: 'people', label: 'People', num: true, total: true, help: 'The number set on the space, else the people placed in it, else the usual number for its use.' },
      { key: 'peopleFrom', label: 'People from', group: true, off: true },
      { key: 'need', label: 'Outdoor air needed', unit: m.flowUnit, num: true, digits: m.flowDigits, total: true, help: 'ASHRAE 62.1 rates for its use: so much for each person and so much for its area. Result also allows for air that mixes poorly (÷ 0.8). A planning value.' },
      { key: 'outdoor', label: 'Outdoor air', unit: m.flowUnit, num: true, digits: m.flowDigits, total: true, help: 'The outdoor part of its supply air. A unit that mixes in room air needs more than the sum of its spaces.' },
      { key: 'supply', label: 'Supply', unit: m.flowUnit, num: true, digits: m.flowDigits, total: true },
      { key: 'exhaustNeed', label: 'Exhaust needed', unit: m.flowUnit, num: true, digits: m.flowDigits, total: true, help: 'IMC 403 and ASHRAE 62.1 rates for its use and its toilets. A planning value.' },
      { key: 'exhaust', label: 'Exhaust', unit: m.flowUnit, num: true, digits: m.flowDigits, total: true },
      { key: 'from', label: 'Supplied by', group: true },
      { key: 'state', label: 'Result', group: true },
    ],
    rows: vent.spaces.map((space): ScheduleRow => {
      const selection: Selection = { kind: 'room', id: space.room.id };
      const flow = (value: number | null) => t(value ? m.flow(value) : null);
      return {
        id: space.room.id,
        selection,
        picture: { kind: 'room', id: space.room.id },
        fix: [...new Set(issues.get(`vent:${selectionKey(selection)}`) ?? [])],
        cells: {
          name: t(space.room.name || 'Space'),
          use: t(space.room.use),
          area: t(m.area(space.areaM2)),
          people: t(space.people || null),
          peopleFrom: t(PEOPLE_FROM[space.peopleFrom]),
          need: flow(space.needM3s),
          outdoor: flow(space.outdoorM3s),
          supply: flow(space.supplyM3s),
          exhaustNeed: flow(space.exhaustNeedM3s),
          exhaust: flow(space.exhaustM3s),
          from: t(space.from.join(', ')),
          state: t(AIR_STATE[spaceAirState(space, vent)]),
        },
      };
    }),
  };

  const systemsTable: ScheduleTable = {
    id: 'systems',
    label: 'Systems',
    noun: ['system', 'systems'],
    phase: 'systems',
    groupBy: null,
    empty: 'No systems yet. Drag a unit or a system template from the Catalogue in Systems.',
    columns: [
      { key: 'name', label: 'System' },
      { key: 'kind', label: 'Kind', group: true },
      { key: 'equipment', label: 'Equipment' },
      { key: 'spaces', label: 'Spaces served', long: true },
      { key: 'supply', label: 'Supply', unit: m.flowUnit, num: true, digits: m.flowDigits, total: true, help: 'Supply fans of its units, plus supply and outdoor-air grilles where it has no unit.' },
      { key: 'outdoor', label: 'Outdoor air', unit: m.flowUnit, num: true, digits: m.flowDigits, total: true, help: 'Minimum outdoor air of its units.' },
      { key: 'return', label: 'Return', unit: m.flowUnit, num: true, digits: m.flowDigits, total: true },
      { key: 'exhaust', label: 'Exhaust', unit: m.flowUnit, num: true, digits: m.flowDigits, total: true, help: 'Exhaust of its units; else of its exhaust grilles, hoods and ceiling fans.' },
      { key: 'terminals', label: 'Terminals', num: true, total: true, help: 'Diffusers, grilles, louvers and roof hoods.' },
      { key: 'ducts', label: 'Duct', unit: m.lengthUnit, num: true, total: true, help: 'Length on plan. Risers are not measured.' },
      { key: 'notes', label: 'Notes', long: true, off: true },
    ],
    rows: project.systems.map(system => {
      const selection: Selection = { kind: 'system', id: system.id };
      const members = project.equipment.filter(item => item.systemId === system.id);
      const units = members.filter(item => getProduct(item.catalogId)?.unit);
      const flows = units.map(item => unitFlows(item));
      const add = (key: 'supply' | 'outdoor' | 'return' | 'exhaust') => flows.reduce((sum, flow, index) => sum + (flow[key] ?? 0) * Math.max(1, units[index].quantity), 0);
      const own = members.filter(item => item.roomId).reduce(
        (sum, item) => {
          const product = getProduct(item.catalogId);
          if (!product || isTransferGrille(item.catalogId)) return sum;
          const service = product.category === 'kitchen-hood' || product.category === 'bathroom-exhaust' ? 'exhaust' : product.terminal === 'room' ? terminalService(product) : null;
          const flow = (designFlow(item) ?? 0) * Math.max(1, item.quantity);
          if (service === 'exhaust') sum.exhaust += flow;
          if (service === 'supply') sum.supply += flow;
          return sum;
        },
        { supply: 0, exhaust: 0 },
      );
      const runs = planRuns.filter(run => run.systemId === system.id);
      const served = new Set(members.filter(item => getProduct(item.catalogId)?.terminal === 'room' || ['kitchen-hood', 'bathroom-exhaust'].includes(getProduct(item.catalogId)?.category ?? '')).map(item => item.roomId));
      const main = members.filter(item => !isTerminal(item)).sort(byTag);
      return {
        id: system.id,
        selection,
        picture: main[0] ? { kind: 'equipment', id: (units[0] ?? main[0]).id } : undefined,
        fix: fixes(selection, members.length === 0 && 'It has no equipment.'),
        cells: {
          name: t(system.name),
          kind: t(SYSTEM_KINDS.find(kind => kind.id === system.kind)?.label),
          equipment: t(compactTags(main.map(item => equipmentTag(item)), 4)),
          spaces: t(project.rooms.filter(room => served.has(room.id)).map(room => room.name || 'Space').join(', ')),
          supply: t(m.flow((units.length > 0 ? add('supply') : own.supply) || null)),
          outdoor: t(m.flow(add('outdoor') || null)),
          return: t(m.flow(add('return') || null)),
          exhaust: t(m.flow((units.length > 0 ? add('exhaust') : 0) || own.exhaust || null)),
          terminals: t(members.filter(isTerminal).reduce((sum, item) => sum + item.quantity, 0) || null),
          ducts: t(m.length(runs.reduce((sum, run) => sum + polylineLength(run.points), 0) || null)),
          notes: t(system.notes.trim()),
        },
      };
    }),
  };

  const productColumns: ScheduleColumn[] = [
    { key: 'maker', label: 'Manufacturer', off: true, group: true },
    { key: 'model', label: 'Model', off: true, group: true },
    { key: 'supplier', label: 'Supplier', off: true, group: true },
    { key: 'document', label: 'Data sheet', off: true },
    { key: 'confirm', label: 'Not in the catalogue entry', off: true, long: true, help: 'What the product’s public data does not state.' },
    { key: 'notes', label: 'Notes', off: true, long: true },
  ];
  const productCells = (item: PlacedEquipment, product: CatalogProduct | undefined) => ({
    maker: t(product?.manufacturer),
    model: t(product?.model),
    supplier: t(product?.supplier),
    document: product?.documentUrl ? t('Open', { href: product.documentUrl }) : t(null),
    confirm: t(product?.gaps.join('; ')),
    notes: t(item.notes.trim()),
  });
  const productCell = (item: PlacedEquipment, product: CatalogProduct | undefined) => t(product?.name ?? item.catalogId, product ? { sub: [product.manufacturer, product.model].filter(Boolean).join(' · ') } : {});
  const productSize = (product: CatalogProduct | undefined) => (product?.dimensions ? sizeOf(product.dimensions) : null);
  const placeFix = (item: PlacedEquipment, product: CatalogProduct | undefined) => [
    !product && 'Its catalogue item is missing.',
    product?.mount === 'ceiling' && product.terminal !== 'outdoor' && !item.roomId && 'It is not in a space.',
    product?.mount === 'ceiling' && !rooms.get(item.roomId ?? '')?.outline && footprintOutsideRoom(item, rooms.get(item.roomId ?? '')) && 'Part of it is outside its space.',
    product && !product.dimensions && 'The catalogue states no size: it is drawn at a placeholder size.',
  ];

  const equipment: ScheduleTable = {
    id: 'equipment',
    label: 'Equipment',
    noun: ['item', 'items'],
    phase: 'systems',
    groupBy: null,
    empty: 'No equipment yet. Drag units, fans and hoods from the Catalogue in Systems.',
    columns: [
      { key: 'tag', label: 'Tag' },
      { key: 'product', label: 'Product' },
      { key: 'type', label: 'Type', group: true, off: true },
      { key: 'system', label: 'System', group: true },
      { key: 'space', label: 'Space', group: true },
      { key: 'qty', label: 'Qty', num: true, total: true },
      { key: 'airflow', label: 'Airflow', unit: m.flowUnit, num: true, digits: m.flowDigits, help: 'Supply fan of a unit; else the airflow set on the item or stated by the catalogue.' },
      { key: 'outdoor', label: 'Outdoor air', unit: m.flowUnit, num: true, digits: m.flowDigits },
      { key: 'cooling', label: 'Cooling', unit: m.powerUnit, num: true, digits: m.powerDigits, total: true, help: 'The unit’s coils where set, else the catalogue’s capacity.' },
      { key: 'heating', label: 'Heating', unit: m.powerUnit, num: true, digits: m.powerDigits, total: true, help: 'The unit’s coils where set, else the catalogue’s capacity.' },
      { key: 'static', label: 'Fan static', unit: m.pressureUnit, num: true, digits: m.pressureDigits, help: 'Worked out from its ducts and, for a unit, its sections: planning values.' },
      { key: 'size', label: 'Size' },
      { key: 'coils', label: 'Coils', off: true, group: true },
      { key: 'electrical', label: 'Electrical', off: true },
      { key: 'connections', label: 'Connections', off: true },
      { key: 'elevation', label: 'Bottom at', unit: m.lengthUnit, num: true, digits: 2, off: true },
      ...productColumns,
    ],
    rows: heads.map(item => {
      const selection: Selection = { kind: 'equipment', id: item.id };
      const product = getProduct(item.catalogId);
      const flow = itemFlow(item);
      const qty = Math.max(1, item.quantity);
      const cooling = product ? capacityOf(item, 'cooling') : null;
      const heating = product ? capacityOf(item, 'heating') : null;
      const fan = product ? fanOf(project, item) : null;
      const coils = product?.unit ? [...new Set(unitSections(item).flatMap(section => (section.medium ? [COIL_MEDIUM_LABEL[section.medium]] : [])))].join(', ') : '';
      return {
        id: item.id,
        selection,
        picture: { kind: 'equipment', id: item.id },
        fix: fixes(selection, ...placeFix(item, product), !systemName(item.systemId) && !(product?.ports?.length || product?.unit) && 'It is in no system.', product && flow == null && (product.ports?.length || product.unit) && product.category !== 'plant' ? 'No airflow is set or stated.' : null),
        cells: {
          tag: t(equipmentTag(item)),
          product: productCell(item, product),
          type: t(tagKind(product).kind),
          system: t(systemName(item.systemId)),
          space: t(roomName(item.roomId) ?? (product?.mount === 'roof' ? 'Roof' : null)),
          qty: t(item.quantity),
          airflow: t(m.flow(flow)),
          outdoor: t(product?.unit ? m.flow(unitFlows(item).outdoor) : null),
          cooling: t(m.power(cooling == null ? null : cooling * qty)),
          heating: t(m.power(heating == null ? null : heating * qty)),
          static: t(fan && fan.totalPa > 0 ? m.pressure(fan.totalPa) : null),
          size: t(productSize(product)),
          coils: t(coils),
          electrical: t(product?.electrical),
          connections: t(product?.connections),
          elevation: t(m.length(item.zM)),
          ...productCells(item, product),
        },
      };
    }),
  };
  const terminals: ScheduleTable = {
    id: 'terminals',
    label: 'Diffusers and grilles',
    noun: ['terminal', 'terminals'],
    phase: 'systems',
    groupBy: 'system',
    empty: 'No diffusers, grilles, louvers or roof hoods yet. Drag them from the Catalogue in Systems.',
    columns: [
      { key: 'tag', label: 'Tag' },
      { key: 'product', label: 'Product' },
      { key: 'type', label: 'Type', group: true },
      { key: 'air', label: 'Air', group: true },
      { key: 'system', label: 'System', group: true },
      { key: 'space', label: 'Space', group: true },
      { key: 'qty', label: 'Qty', num: true, total: true },
      { key: 'airflow', label: 'Airflow', unit: m.flowUnit, num: true, digits: m.flowDigits, help: 'Set on the item, else what its duct carries, else the catalogue’s.' },
      { key: 'size', label: 'Size' },
      ...productColumns,
    ],
    rows: ends.map(item => {
      const selection: Selection = { kind: 'equipment', id: item.id };
      const product = getProduct(item.catalogId);
      const service = airOf(item);
      const flow = terminalFlow(item, linked);
      return {
        id: item.id,
        selection,
        picture: { kind: 'equipment', id: item.id },
        fix: fixes(selection, ...placeFix(item, product), product && flow == null && 'No airflow is set or stated.'),
        cells: {
          tag: t(equipmentTag(item)),
          product: productCell(item, product),
          type: t(tagKind(product).kind),
          air: t(service ? DUCT_SERVICE_LABEL[service] : isTransferGrille(item.catalogId) ? 'Transfer' : null),
          system: t(systemName(item.systemId)),
          space: t(roomName(item.roomId) ?? (product?.terminal === 'outdoor' ? 'Outside' : null)),
          qty: t(item.quantity),
          airflow: t(m.flow(flow)),
          size: t(productSize(product)),
          ...productCells(item, product),
        },
      };
    }),
  };

  /* ---- Ducts ---- */
  const ductNames = new Map<string, string>();
  const walk = (node: OutlineNode) => {
    if (node.selection?.kind === 'duct') ductNames.set(node.selection.id, node.label);
    node.children?.forEach(walk);
  };
  systemOutline(project).forEach(walk);
  const flows = ductFlows(project);
  const ductWork = ductDesign(project);
  const ductName = (run: DuctRun) => getDuctProduct(run.catalogId)?.name ?? (run.shape === 'round' ? 'Round duct' : 'Rectangular duct');
  const ducts: ScheduleTable = {
    id: 'ducts',
    label: 'Ducts',
    noun: ['run', 'runs'],
    phase: 'systems',
    groupBy: 'system',
    empty: 'No ducts yet. Draw them in Systems.',
    columns: [
      { key: 'name', label: 'Duct', help: 'What it serves, or its two ends.' },
      { key: 'air', label: 'Air', group: true },
      { key: 'system', label: 'System', group: true },
      { key: 'product', label: 'Product', group: true },
      { key: 'size', label: 'Size', group: true },
      { key: 'length', label: 'Length', unit: m.lengthUnit, num: true, digits: 1, total: true, help: 'Length on plan. Risers are not measured.' },
      { key: 'airflow', label: 'Airflow', unit: m.flowUnit, num: true, digits: m.flowDigits, help: 'The terminals it serves, added up.' },
      { key: 'speed', label: 'Air speed', unit: m.speedUnit, num: true, digits: m.speedDigits },
      { key: 'friction', label: 'Friction', unit: m.frictionUnit, num: true, digits: m.frictionDigits, help: 'Darcy and Colebrook, standard air.' },
      { key: 'loss', label: 'Loss', unit: m.pressureUnit, num: true, digits: m.pressureDigits, off: true, help: 'Friction, fittings and its terminal: planning values.' },
      { key: 'sized', label: 'Equal friction', group: true, help: `The size for ${formatFriction(DESIGN_FRICTION_PAM, project.units)} and quiet air speed. Apply it on the duct.` },
      { key: 'elevation', label: 'Centre at', unit: m.lengthUnit, num: true, digits: 2, off: true },
      { key: 'material', label: 'Material', off: true, group: true },
    ],
    rows: planRuns.map(run => {
      const selection: Selection = { kind: 'duct', id: run.id };
      const flow = flows.runs.get(run.id)?.flowM3s ?? null;
      const worked = ductWork.runs.get(run.id);
      const sized = worked?.sized ? ductSizeLabel(worked.sized.section, project.units) : null;
      return {
        id: run.id,
        selection,
        picture: { kind: 'duct', id: run.id },
        fix: fixes(selection),
        cells: {
          name: t(ductNames.get(run.id) ?? 'Duct'),
          air: t(DUCT_SERVICE_LABEL[run.service]),
          system: t(systemName(run.systemId)),
          product: t(ductName(run)),
          size: t(ductSizeLabel(run, project.units)),
          length: t(m.length(polylineLength(run.points))),
          airflow: t(m.flow(flow || null)),
          speed: t(flow ? m.speed(flow / ductAreaM2(run)) : null),
          friction: t(worked ? m.friction(worked.air.frictionPaM) : null),
          loss: t(worked ? m.pressure(worked.totalPa) : null),
          sized: t(sized && sized !== ductSizeLabel(run, project.units) ? sized : sized ? 'As drawn' : null),
          elevation: t(m.length(run.zM)),
          material: t(getDuctProduct(run.catalogId)?.material),
        },
      };
    }),
  };

  /* ---- Controls points ---- */
  const pointRows = pointsList(project);
  const points: ScheduleTable = {
    id: 'points',
    label: 'Controls points',
    noun: ['point', 'points'],
    phase: 'controls',
    groupBy: 'system',
    empty: 'No controls points yet. Units bring theirs; drag sensors and valves from the Catalogue in Controls.',
    columns: [
      { key: 'tag', label: 'Tag' },
      { key: 'device', label: 'Device', group: true },
      { key: 'io', label: 'Signal', group: true },
      { key: 'location', label: 'Where' },
      { key: 'unit', label: 'Unit', group: true },
      { key: 'system', label: 'System', group: true },
    ],
    rows: pointRows.map((row, index) => {
      const unit = project.equipment.find(item => item.id === row.equipmentId);
      return {
        id: row.pointId ?? `${row.equipmentId}:${row.selection.kind === 'section' ? row.selection.id : ''}:${row.tag}:${index}`,
        selection: row.selection,
        picture: { kind: 'point', index },
        fix: row.pointId ? fixes(row.selection) : [],
        cells: {
          tag: t(row.tag),
          device: t(row.device),
          io: t(`${row.io}, ${IO_LABEL[row.io].replace(/s$/, '').toLowerCase()}`),
          location: t(row.location),
          unit: t(unit ? equipmentTag(unit) : null),
          system: t(systemName(row.systemId)),
        },
      };
    }),
  };

  /* ---- Bill of materials ---- */
  const bill: ScheduleTable = {
    id: 'materials',
    label: 'Bill of materials',
    noun: ['line', 'lines'],
    phase: 'materials',
    groupBy: 'section',
    empty: 'Nothing to list yet. It counts what the other tables hold.',
    columns: [
      { key: 'item', label: 'Item' },
      { key: 'section', label: 'Section', group: true },
      { key: 'maker', label: 'Manufacturer', group: true },
      { key: 'model', label: 'Model' },
      { key: 'qty', label: 'Quantity', num: true, digits: 0 },
      { key: 'unit', label: 'Unit' },
      { key: 'where', label: 'Where', long: true },
      { key: 'supplier', label: 'Supplier', group: true, off: true },
      { key: 'document', label: 'Data sheet', off: true },
    ],
    rows: [],
  };
  const lines = new Map<string, ScheduleRow & { tags: string[] }>();
  const count = (key: string, qty: number, label: string, selection: Selection, picture: SchedulePicture | undefined, cells: Record<string, ScheduleCell>) => {
    let line = lines.get(key);
    if (!line) {
      line = { id: key, selection: null, picture, fix: [], cells: { ...cells, qty: t(0) }, parts: [], tags: [] };
      lines.set(key, line);
      bill.rows.push(line);
    }
    line.cells.qty = t((line.cells.qty.value as number) + qty);
    line.parts!.push({ label, selection });
    line.tags.push(label);
  };
  const each = t('each');
  for (const [section, list] of [['Equipment', heads], ['Diffusers and grilles', ends]] as const)
    for (const item of list) {
      const product = getProduct(item.catalogId);
      count(`equipment:${item.catalogId}`, item.quantity, equipmentTag(item), { kind: 'equipment', id: item.id }, { kind: 'equipment', id: item.id }, {
        item: t(product?.name ?? item.catalogId, product ? { sub: CATEGORY_LABEL[shelfOf(product)] } : {}),
        section: t(section),
        maker: t(product?.manufacturer),
        model: t(product?.model),
        unit: each,
        supplier: t(product?.supplier),
        document: product?.documentUrl ? t('Open', { href: product.documentUrl }) : t(null),
      });
    }
  for (const run of planRuns) {
    const product = getDuctProduct(run.catalogId);
    const size = ductSizeLabel(run, project.units);
    count(`duct:${run.catalogId}:${size}`, m.length(polylineLength(run.points)) ?? 0, ductNames.get(run.id) ?? 'Duct', { kind: 'duct', id: run.id }, { kind: 'duct', id: run.id }, {
      item: t(`${ductName(run)}, ${size}`),
      section: t('Ducts'),
      maker: t(product?.manufacturer),
      model: t(product?.model),
      unit: t(m.lengthUnit),
      supplier: t(product?.supplier),
    });
  }
  pointRows.forEach((row, index) => {
    // Damper actuators and fan starters come with their unit.
    if (!row.pointId && !row.valve) return;
    count(`point:${row.device}`, 1, row.tag, row.selection, { kind: 'point', index }, { item: t(row.device), section: t('Controls'), unit: each });
  });
  for (const item of heatItems) {
    const product = getLoadProduct(item.loadId);
    if (!product || !isAppliance(product)) continue;
    count(`load:${item.loadId}`, item.quantity, roomName(item.roomId) ?? 'No space', { kind: 'load', id: item.id }, { kind: 'load', id: item.id }, { item: t(product.name, { sub: LOAD_CATEGORY_LABEL[product.category] }), section: t('Appliances'), unit: each });
  }
  for (const item of fixtureItems) {
    const product = getLoadProduct(item.loadId);
    count(`load:${item.loadId}`, item.quantity, roomName(item.roomId) ?? 'No space', { kind: 'load', id: item.id }, { kind: 'load', id: item.id }, { item: t(product?.name ?? 'Item', { sub: product?.group }), section: t('Fixtures and furniture'), unit: each });
  }
  const built = (section: string, table: ScheduleTable, unit: string, quantity: (row: ScheduleRow) => number, label: (row: ScheduleRow) => string, more: (row: ScheduleRow) => string = () => '') => {
    for (const row of table.rows) {
      const name = row.cells.construction?.value;
      if (!row.selection || name == null) continue;
      const key = `${section}:${row.cells.kind?.value}:${name}:${more(row)}`;
      count(key, quantity(row), label(row), row.selection, row.picture, { item: t(`${name}${more(row)}`, { sub: String(row.cells.kind?.value ?? '') }), section: t(section), unit: t(unit) });
    }
  };
  const size = (row: ScheduleRow) => `, ${scheduleNumber(row.cells.width.value as number, 2)} × ${scheduleNumber(row.cells.height.value as number, 2)} ${m.lengthUnit}`;
  const named = (row: ScheduleRow) => String(row.cells.name?.value ?? row.cells.space?.value ?? '');
  built('Doors and windows', openings, 'each', () => 1, row => String(row.cells.space?.value ?? 'Drawn wall'), size);
  built('Walls', walls, m.areaUnit, row => (row.cells.area.value as number | null) ?? 0, named);
  built('Floors and ceilings', surfaces, m.areaUnit, row => (row.cells.area.value as number | null) ?? 0, named);
  for (const line of lines.values()) {
    const tagged = line.id.startsWith('equipment:') || line.id.startsWith('point:');
    line.cells.where = t(tagged ? compactTags([...line.tags].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), 6) : whereText(line.tags));
  }

  return [spaces, walls, surfaces, openings, fixtures, loadsTable, designTable, systemsTable, equipment, airTable, terminals, ducts, ventilationTable, points, bill];
}

/** "Dining, Bar × 2 and 3 more": each place once, the busiest first. */
function whereText(places: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const place of places) counts.set(place, (counts.get(place) ?? 0) + 1);
  const sorted = [...counts].sort((a, b) => b[1] - a[1]);
  const shown = sorted.slice(0, 3).map(([place, n]) => (n > 1 ? `${place} × ${n}` : place)).join(', ');
  return sorted.length > 3 ? `${shown} and ${sorted.length - 3} more` : shown;
}

/* ---- Looking at a table ------------------------------------------------------------------------------------------ */

export interface ScheduleView {
  groupBy: string | null;
  sort: { key: string; down: boolean } | null;
  /** Columns shown or hidden against their default. */
  columns: Record<string, boolean>;
}

export const defaultView = (table: ScheduleTable): ScheduleView => ({ groupBy: table.groupBy, sort: null, columns: {} });

export const FIX_COLUMN: ScheduleColumn = { key: 'fix', label: 'To fix', long: true };

/** Shown columns. The column rows are grouped by is in the group's heading, so it is left out. */
export function shownColumns(table: ScheduleTable, view: ScheduleView): ScheduleColumn[] {
  return table.columns.filter((column, index) => index === 0 || (column.key !== view.groupBy && (view.columns[column.key] ?? !column.off)));
}

export interface ScheduleGroup {
  key: string;
  label: string | null;
  rows: ScheduleRow[];
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

function compare(a: ScheduleCell | undefined, b: ScheduleCell | undefined, down: boolean): number {
  const x = a?.value ?? null;
  const y = b?.value ?? null;
  // Nothing to say goes last, either way.
  if (x == null || y == null) return x == null && y == null ? 0 : x == null ? 1 : -1;
  const by = typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y));
  return down ? -by : by;
}

/** Text a search looks in: every cell, shown or not. */
export function rowText(row: ScheduleRow): string {
  return Object.values(row.cells).map(cell => [cell.value, cell.sub].filter(part => part != null).join(' ')).join(' ') + ` ${(row.parts ?? []).map(part => part.label).join(' ')}`;
}

/** The rows as they are shown: sorted, in groups. Groups keep the order their first row has in the project. */
export function groupedRows(table: ScheduleTable, rows: readonly ScheduleRow[], view: ScheduleView): ScheduleGroup[] {
  const { sort } = view;
  const sorted = sort ? [...rows].sort((a, b) => compare(a.cells[sort.key], b.cells[sort.key], sort.down)) : [...rows];
  const column = table.columns.find(item => item.key === view.groupBy && item.group);
  if (!column) return [{ key: '', label: null, rows: sorted }];
  const groups = new Map<string, ScheduleGroup>();
  const labelOf = (row: ScheduleRow) => cellText(row.cells[column.key], column) ?? `No ${column.label.toLowerCase()}`;
  for (const row of rows) if (!groups.has(labelOf(row))) groups.set(labelOf(row), { key: labelOf(row), label: labelOf(row), rows: [] });
  for (const row of sorted) groups.get(labelOf(row))!.rows.push(row);
  const missing = `No ${column.label.toLowerCase()}`;
  return [...groups.values()].sort((a, b) => Number(a.key === missing) - Number(b.key === missing));
}

export function totalOf(rows: readonly ScheduleRow[], column: ScheduleColumn): number | null {
  if (!column.total) return null;
  let sum: number | null = null;
  for (const row of rows) {
    const value = row.cells[column.key]?.value;
    if (typeof value === 'number') sum = (sum ?? 0) + value;
  }
  return sum;
}

export const countText = (n: number, [one, many]: [string, string]) => `${n} ${n === 1 ? one : many}`;

export const columnTitle = (column: ScheduleColumn) => (column.unit ? `${column.label} (${column.unit})` : column.label);

/** What the preview, the print and the downloads all say about the figures. */
export const SCHEDULE_NOTE = 'Preliminary planning data. Every number is a planning assumption, not a sized or code-checked design, and every product needs confirming against a current submittal.';

/** A table as rows of plain values, headings first, as shown. */
export function tableSheet(table: ScheduleTable, view: ScheduleView, rows: readonly ScheduleRow[] = table.rows): (string | number | null)[][] {
  // Every column, so nothing is lost; the grouped one too.
  const columns = table.columns.filter(column => column.key === view.groupBy || shownColumns(table, view).includes(column));
  const withSub = columns.filter(column => rows.some(row => row.cells[column.key]?.sub));
  const fixed = rows.some(row => row.fix.length > 0);
  const head = [...columns.flatMap(column => (withSub.includes(column) ? [columnTitle(column), `${column.label}: detail`] : [columnTitle(column)])), ...(fixed ? ['To fix'] : [])];
  const body = groupedRows(table, rows, view).flatMap(group =>
    group.rows.map(row => [
      ...columns.flatMap(column => {
        const cell = row.cells[column.key];
        const value = cell?.href ?? (typeof cell?.value === 'number' ? Number(cell.value.toFixed(column.digits ?? 0)) : (cell?.value ?? null));
        return withSub.includes(column) ? [value, cell?.sub ?? null] : [value];
      }),
      ...(fixed ? [row.fix.join(' ') || null] : []),
    ]),
  );
  return [head, ...body];
}

const csvCell = (value: string | number | null): string => {
  const text = value == null ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const toCsv = (rows: readonly (readonly (string | number | null)[])[]): string => rows.map(row => row.map(csvCell).join(',')).join('\r\n');

/** What heads every download. */
export function scheduleHeading(project: Project): string[] {
  return [project.name, ...(project.location ? [project.location] : []), SCHEDULE_NOTE];
}

/** Every table in one CSV, one after another. */
export function allTablesCsv(project: Project, tables: readonly ScheduleTable[], viewOf: (table: ScheduleTable) => ScheduleView = defaultView): string {
  const rows: (string | number | null)[][] = scheduleHeading(project).map(text => [text]);
  for (const table of tables) if (table.rows.length > 0) rows.push([], [table.label], ...tableSheet(table, viewOf(table)));
  return toCsv(rows);
}
