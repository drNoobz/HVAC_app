/**
 * Outdoor air and exhaust for every space: what ASHRAE 62.1 (and IMC Table 403.3.1.1, which is close) asks for its use,
 * against what the project's units, terminals and fans give it. Airflow bookkeeping for planning: no loads, no solver.
 * The method, with the rates, is docs/agents/ventilation-review-guide.md.
 */
import { isTransferGrille } from './airColors';
import { designFlow, isUnit, unitFlows, unitSections } from './airUnits';
import { getProduct } from './catalog';
import { getLoadProduct } from './loadCatalog';
import { roomAreaM2, roomLoads } from './loads';
import { openingMid, openingLine } from './openingWalls';
import { roomAtPoint } from './projectOps';
import { findSpaceUse, type SpaceUse } from './spaceUses';
import { equipmentTag, terminalService } from './tags';
import type { PlacedEquipment, Project, Room } from './types';

export const CFM_M3S = 0.000471947;
const FT2_M2 = 0.09290304;
/** Ceiling supply of warm air with a ceiling return: the worst of the usual arrangements (Table 6-4). */
const ZONE_EFFECTIVENESS = 0.8;
/** Below this much of what is needed, a check says so. Planning numbers are rounded. */
const ENOUGH = 0.98;

export interface SpaceVentilation {
  room: Room;
  use: SpaceUse | undefined;
  areaM2: number;
  people: number;
  /** Where the number of people comes from. */
  peopleFrom: 'set' | 'placed' | 'density' | 'none';
  /** Breathing-zone outdoor air, m³/s: Rp × people + Ra × area. */
  needM3s: number;
  /** Supply air from its outlets. Null when one has no airflow set. */
  supplyM3s: number | null;
  /** Outdoor air in that supply. */
  outdoorM3s: number;
  /** Tags of the units that bring it. */
  from: string[];
  exhaustNeedM3s: number;
  exhaustM3s: number;
  /** Transfer grilles it has, and doorways with no door to a space that is supplied. */
  transfer: boolean;
}

export interface SystemVentilation {
  units: PlacedEquipment[];
  rooms: Room[];
  /** What the units must bring in (Vot), and what they are set to. */
  needM3s: number;
  outdoorM3s: number;
  /** The space that sets it, in a system of several. */
  critical: Room | null;
}

export interface VentilationReport {
  spaces: SpaceVentilation[];
  /** Units that mix outdoor air into room air: they need enough of it for all their spaces together. */
  systems: SystemVentilation[];
}

const hostOf = (project: Project, item: PlacedEquipment): string | null => item.roomId ?? roomAtPoint(project.rooms, item.xM, item.yM)?.id ?? null;

/** Outlet, grille or fan airflow over all its placements. Null when it has none set. */
function flowOf(item: PlacedEquipment): number | null {
  const each = designFlow(item);
  return each == null ? null : each * item.quantity;
}

/** A unit all of whose air comes from outdoors: make-up air, a dedicated outdoor-air unit, an ERV. */
export function isAllOutdoor(item: PlacedEquipment): boolean {
  const { supply, outdoor } = unitFlows(item);
  if (unitSections(item).some(section => section.kind === 'ra-damper' || section.kind === 'mixing-box')) return false;
  return outdoor != null && outdoor > 0 && (supply == null || outdoor >= supply * ENOUGH);
}

/** People a space is ventilated for: the number given, else the people placed in it, else its use's usual number. */
export function ventilationPeople(project: Project, room: Room): { people: number; from: SpaceVentilation['peopleFrom'] } {
  if (room.occupants != null) return { people: room.occupants, from: 'set' };
  const placed = roomLoads(project, room.id).reduce((sum, item) => sum + (getLoadProduct(item.loadId)?.category === 'people' ? Math.max(0, item.quantity) : 0), 0);
  if (placed > 0) return { people: placed, from: 'placed' };
  const density = findSpaceUse(room.use)?.air?.per1000 ?? 0;
  return density > 0 ? { people: Math.ceil((density * roomAreaM2(room)) / FT2_M2 / 1000), from: 'density' } : { people: 0, from: 'none' };
}

/** Spaces that open to each other with no door. */
function openTo(project: Project, room: Room): Room[] {
  return project.rooms.flatMap(host =>
    host.openings.flatMap(opening => {
      if (opening.kind !== 'opening') return [];
      const at = openingMid(host, opening);
      const { ox, oy } = openingLine(host, opening);
      const a = roomAtPoint(project.rooms, at.x - ox * 0.3, at.y - oy * 0.3);
      const b = roomAtPoint(project.rooms, at.x + ox * 0.3, at.y + oy * 0.3);
      if (!a || !b || a.id === b.id) return [];
      return a.id === room.id ? [b] : b.id === room.id ? [a] : [];
    }),
  );
}

interface Outlet {
  roomId: string;
  systemId: string | null;
  flow: number | null;
}

function outlets(project: Project): Outlet[] {
  const found: Outlet[] = [];
  const supplied = new Set<string>();
  for (const item of project.equipment) {
    const product = getProduct(item.catalogId);
    if (product?.terminal === 'outdoor' || terminalService(product) !== 'supply' || isTransferGrille(item.catalogId)) continue;
    const roomId = hostOf(project, item);
    if (!roomId) continue;
    found.push({ roomId, systemId: item.systemId ?? null, flow: flowOf(item) });
    if (item.systemId) supplied.add(item.systemId);
  }
  // A unit with no outlets blows into the space it stands in: a wall-hung split, a unit heater.
  for (const item of project.equipment) {
    if (!isUnit(getProduct(item.catalogId)) || !item.roomId || (item.systemId && supplied.has(item.systemId))) continue;
    const { supply } = unitFlows(item);
    found.push({ roomId: item.roomId, systemId: item.systemId ?? `unit:${item.id}`, flow: supply == null ? null : supply * item.quantity });
  }
  return found;
}

function exhaustFrom(project: Project, room: Room, hosts: ReadonlyMap<string, string | null>): number {
  let fans = 0;
  let grilles = 0;
  let hoods = 0;
  for (const item of project.equipment) {
    const product = getProduct(item.catalogId);
    if (!product || hosts.get(item.id) !== room.id) continue;
    const flow = flowOf(item) ?? 0;
    if (product.category === 'kitchen-hood') hoods += flow;
    else if (product.category === 'bathroom-exhaust' || (product.category === 'exhaust-fan' && product.mount !== 'roof' && !item.systemId)) fans += flow;
    else if (product.terminal !== 'outdoor' && !isTransferGrille(item.catalogId)) {
      const service = terminalService(product);
      const through = project.equipment.some(unit => unit.systemId != null && unit.systemId === item.systemId && isUnit(getProduct(unit.catalogId)) && isAllOutdoor(unit));
      // What an ERV takes back is exhausted.
      if (service === 'exhaust' || (service === 'return' && through)) grilles += flow;
    }
  }
  // A fan and the grille it draws through are one path.
  return hoods + Math.max(fans, grilles);
}

function exhaustNeed(project: Project, room: Room, use: SpaceUse | undefined): number {
  const area = roomAreaM2(room) / FT2_M2;
  const perArea = (use?.air?.exhaustPerFt2 ?? 0) * area * CFM_M3S;
  if (!use?.air?.exhaustPerToilet) return perArea;
  const toilets = roomLoads(project, room.id).reduce((sum, item) => sum + (getLoadProduct(item.loadId)?.toilet ? Math.max(1, item.quantity) : 0), 0);
  return Math.max(perArea, use.air.exhaustPerToilet * Math.max(1, toilets) * CFM_M3S);
}

export function ventilation(project: Project): VentilationReport {
  const outs = outlets(project);
  const unitsIn = (systemId: string) => project.equipment.filter(item => isUnit(getProduct(item.catalogId)) && (item.systemId === systemId || `unit:${item.id}` === systemId));
  const rooms = new Map(project.rooms.map(room => [room.id, room]));
  const systemIds = [...new Set(outs.flatMap(out => (out.systemId ? [out.systemId] : [])))];
  const systems = systemIds.map(id => {
    const units = unitsIn(id);
    const total = (pick: 'supply' | 'outdoor') => units.reduce((sum, item) => sum + (unitFlows(item)[pick] ?? 0) * item.quantity, 0);
    return { id, units, supply: total('supply'), outdoor: total('outdoor'), allOutdoor: units.length > 0 && units.every(isAllOutdoor) };
  });
  const byId = new Map(systems.map(system => [system.id, system]));

  const hosts = new Map(project.equipment.map(item => [item.id, hostOf(project, item)]));
  const need = new Map<string, SpaceVentilation>();
  for (const room of project.rooms) {
    const use = findSpaceUse(room.use);
    const areaM2 = roomAreaM2(room);
    const { people, from } = ventilationPeople(project, room);
    const own = outs.filter(out => out.roomId === room.id);
    let outdoorM3s = 0;
    for (const out of own) {
      const system = out.systemId ? byId.get(out.systemId) : undefined;
      if (!system || out.flow == null || system.supply <= 0) continue;
      outdoorM3s += system.allOutdoor ? out.flow : out.flow * Math.min(1, system.outdoor / system.supply);
    }
    const neighbours = openTo(project, room);
    need.set(room.id, {
      room,
      use,
      areaM2,
      people,
      peopleFrom: from,
      needM3s: use?.air ? ((use.air.perPerson ?? 0) * people + ((use.air.perFt2 ?? 0) * areaM2) / FT2_M2) * CFM_M3S : 0,
      supplyM3s: own.some(out => out.flow == null) ? null : own.reduce((sum, out) => sum + (out.flow ?? 0), 0),
      outdoorM3s,
      from: [...new Set(own.flatMap(out => (out.systemId ? (byId.get(out.systemId)?.units ?? []) : []).map(equipmentTag)))],
      exhaustNeedM3s: exhaustNeed(project, room, use),
      exhaustM3s: exhaustFrom(project, room, hosts),
      transfer:
        project.equipment.some(item => isTransferGrille(item.catalogId) && hosts.get(item.id) === room.id) ||
        neighbours.some(other => outs.some(out => out.roomId === other.id)),
    });
  }

  const mixed = systems.flatMap((system): SystemVentilation[] => {
    if (system.units.length === 0 || system.allOutdoor) return [];
    const zoneIds = [...new Set(outs.filter(out => out.systemId === system.id).map(out => out.roomId))];
    let people = 0;
    const zones = zoneIds.flatMap(id => {
      const space = need.get(id);
      const room = rooms.get(id);
      if (!space || !room || space.needM3s <= 0) return [];
      const mine = outs.filter(out => out.roomId === id && out.systemId === system.id);
      const supply = mine.some(out => out.flow == null) ? null : mine.reduce((sum, out) => sum + (out.flow ?? 0), 0);
      // What outdoor-air units bring it themselves.
      const direct = outs.reduce((sum, out) => (out.roomId === id && out.systemId && byId.get(out.systemId)?.allOutdoor ? sum + (out.flow ?? 0) : sum), 0);
      const vbz = Math.max(0, space.needM3s - direct * ZONE_EFFECTIVENESS);
      people += vbz;
      return vbz > 1e-9 ? [{ room, vbz, voz: vbz / ZONE_EFFECTIVENESS, supply }] : [];
    });
    if (zones.length === 0) return [];
    const named = { units: system.units, rooms: zones.map(zone => zone.room), outdoorM3s: system.outdoor };
    if (zones.length === 1) return [{ ...named, needM3s: zones[0].voz, critical: null }];
    // Several spaces: the one that needs the largest part of its supply as outdoor air sets the system's efficiency (62.1 Appendix A).
    const supply = system.supply > 0 ? system.supply : zones.reduce((sum, zone) => sum + (zone.supply ?? 0), 0);
    const xs = supply > 0 ? people / supply : 0;
    let efficiency = 1;
    let critical: Room | null = null;
    for (const zone of zones) {
      if (!zone.supply) continue;
      const here = 1 + xs - zone.voz / zone.supply;
      if (here >= efficiency) continue;
      efficiency = here;
      critical = zone.room;
    }
    // Far too little supply for what it needs: no amount of outdoor air at the unit makes up for it.
    return [{ ...named, needM3s: people / Math.max(0.3, efficiency), critical }];
  });
  return { spaces: project.rooms.map(room => need.get(room.id)!), systems: mixed };
}

/** Every unit's outdoor air, and every exhaust fan's air, for the building's balance. */
export function buildingAir(project: Project): { outdoorM3s: number; exhaustM3s: number } {
  let outdoorM3s = 0;
  let exhaustM3s = 0;
  for (const item of project.equipment) {
    const product = getProduct(item.catalogId);
    if (!product) continue;
    if (product.unit) {
      const flows = unitFlows(item);
      outdoorM3s += (flows.outdoor ?? 0) * item.quantity;
      if (unitSections(item).some(section => section.kind === 'heat-recovery')) exhaustM3s += (flows.exhaust ?? 0) * item.quantity;
    } else if (product.category === 'exhaust-fan' || product.category === 'bathroom-exhaust') {
      exhaustM3s += flowOf(item) ?? 0;
    }
  }
  return { outdoorM3s, exhaustM3s };
}

export type SpaceAirState = 'ok' | 'short' | 'none' | 'exhaust-short' | 'transfer' | 'not-needed';

/**
 * How a space does. Air that passes through a room exhausted more than it needs, from the spaces around it, ventilates
 * it too: a dish room, a toilet.
 */
export function spaceAirState(space: SpaceVentilation, report: VentilationReport): SpaceAirState {
  if (space.exhaustM3s < space.exhaustNeedM3s * ENOUGH) return 'exhaust-short';
  if (space.needM3s <= 0) return space.exhaustNeedM3s > 0 ? 'ok' : 'not-needed';
  const supplied = space.supplyM3s == null || space.supplyM3s > 0;
  if (!supplied) {
    if (space.exhaustM3s >= space.needM3s * ENOUGH) return 'transfer';
    if (space.exhaustM3s > 0) return 'short';
    return space.transfer ? 'transfer' : 'none';
  }
  const system = report.systems.find(entry => entry.rooms.some(room => room.id === space.room.id));
  if (system) return system.outdoorM3s < system.needM3s * ENOUGH ? 'short' : 'ok';
  if (space.supplyM3s == null) return 'ok';
  return Math.max(space.outdoorM3s * ZONE_EFFECTIVENESS, space.exhaustM3s >= space.needM3s ? space.needM3s : 0) < space.needM3s * ENOUGH ? 'short' : 'ok';
}
