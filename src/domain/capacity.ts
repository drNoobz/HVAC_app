/**
 * What units can heat and cool, against the design loads of the spaces they supply and the outdoor air they bring in.
 * A planning comparison of numbers the app already has: coils are not derated and nothing is solved.
 */
import { isUnit, unitFlows, unitSections } from './airUnits';
import { getProduct } from './catalog';
import { roomsServed } from './controlDrops';
import { peakTogether, ventilationLoad, type DesignLoadReport } from './designLoads';
import type { PlacedEquipment, Project, Room } from './types';
import { isAllOutdoor } from './ventilation';

const MAKEUP_BELOW_K = 10 / 1.8;

export interface CapacityGroup {
  mode: 'cooling' | 'heating';
  units: PlacedEquipment[];
  rooms: Room[];
  capacityW: number;
  /** The spaces' load, and the part that is the units' outdoor air. */
  needW: number;
  ventilationW: number;
}

/** Null: it has such a coil, but no capacity is given. Undefined: it has none. */
function unitCapacity(item: PlacedEquipment, mode: CapacityGroup['mode']): number | null | undefined {
  const product = getProduct(item.catalogId);
  const coils = unitSections(item).filter(section => section.kind === (mode === 'cooling' ? 'cooling-coil' : 'heating-coil'));
  if (coils.length === 0) return undefined;
  if (coils.some(coil => coil.capacityW == null)) {
    const rated = product?.[mode]?.valueW;
    return rated == null ? null : rated * item.quantity;
  }
  return coils.reduce((sum, coil) => sum + (coil.capacityW ?? 0), 0) * item.quantity;
}

/** Units that share spaces count together. Groups with a capacity or a load missing are left out. */
export function capacityGroups(project: Project, report: DesignLoadReport): CapacityGroup[] {
  const load = new Map(report.rooms.map(room => [room.roomId, room]));
  return (['cooling', 'heating'] as const).flatMap(mode => {
    const entries = project.equipment.flatMap(unit => {
      if (!isUnit(getProduct(unit.catalogId))) return [];
      const capacity = unitCapacity(unit, mode);
      const rooms = roomsServed(project, unit);
      return capacity === undefined || rooms.length === 0 ? [] : [{ unit, capacity, rooms }];
    });
    const groups: (typeof entries)[] = [];
    for (const entry of entries) {
      const ids = new Set(entry.rooms.map(room => room.id));
      const touching = groups.filter(group => group.some(other => other.rooms.some(room => ids.has(room.id))));
      for (const group of touching) groups.splice(groups.indexOf(group), 1);
      groups.push([...touching.flat(), entry]);
    }
    return groups.flatMap((group): CapacityGroup[] => {
      const rooms = [...new Map(group.flatMap(entry => entry.rooms.map(room => [room.id, room] as const))).values()];
      const held = rooms.flatMap(room => load.get(room.id) ?? []).filter(room => room.kind !== 'unconditioned');
      // Air-conditioning units are not asked to keep a cold room; a unit that serves nothing else is.
      const conditioned = held.filter(room => room.kind === 'conditioned');
      const own = conditioned.length > 0 || mode === 'heating' ? conditioned : held;
      if (own.length === 0 || group.some(entry => entry.capacity == null) || own.some(room => room[mode] == null)) return [];
      const outdoor = (units: typeof group) => units.reduce((sum, { unit }) => sum + (unitFlows(unit).outdoor ?? 0) * unit.quantity, 0);
      // Make-up air may enter 10 °F below the space (IMC 508.1.1).
      const makeup = group.filter(({ unit }) => isAllOutdoor(unit) && unitCapacity(unit, 'cooling') === undefined);
      const air = ventilationLoad(project, outdoor(group.filter(entry => !makeup.includes(entry))));
      const tempered = ventilationLoad(project, outdoor(makeup), MAKEUP_BELOW_K);
      const peak = peakTogether(own, true);
      const spacesW = mode === 'cooling' ? (peak?.sensibleW ?? 0) + (peak?.latentW ?? 0) : own.reduce((sum, room) => sum + (room.heating?.totalW ?? 0), 0);
      const ventilationW = mode === 'cooling' ? (air.coolingSensibleW ?? 0) + (air.coolingLatentW ?? 0) : (air.heatingW ?? 0) + (tempered.heatingW ?? 0);
      return [{ mode, units: group.map(entry => entry.unit), rooms, capacityW: group.reduce((sum, entry) => sum + (entry.capacity ?? 0), 0), needW: spacesW + ventilationW, ventilationW }];
    });
  });
}
