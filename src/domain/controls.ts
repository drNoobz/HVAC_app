import { getProduct } from './catalog';
import { SECTION_LABEL, SECTION_TAG, unitSections } from './airUnits';
import { pointName } from './controlCatalog';
import { DUCT_SERVICE_LABEL } from './ducts';
import { createId } from './ids';
import { equipmentTag } from './tags';
import type { CoilMedium, ControlPoint, LoopFluid, PlantLoop, Project, Selection, SensorKind, UnitSectionKind, ValveKind } from './types';

export const LOOP_FLUID_LABEL: Record<LoopFluid, string> = {
  water: 'Water',
  'propylene-glycol': 'Propylene glycol',
  'ethylene-glycol': 'Ethylene glycol',
  steam: 'Steam',
  co2: 'CO₂ (R-744)',
  refrigerant: 'Refrigerant',
};

export const VALVE_LABEL: Record<ValveKind, string> = {
  'two-way': '2-way control valve',
  'three-way': '3-way control valve',
  solenoid: 'Solenoid valve',
  'back-pressure': 'Back-pressure control valve',
  expansion: 'Expansion valve',
};

export const SENSOR_LABEL: Record<SensorKind, string> = {
  temperature: 'Temperature',
  humidity: 'Humidity',
  co2: 'CO₂',
  pressure: 'Pressure',
  'static-pressure': 'Duct static pressure',
  airflow: 'Airflow station',
  occupancy: 'Occupancy',
  smoke: 'Smoke',
};

/** Letter code drawn in a room-sensor bubble. */
export const SENSOR_SYMBOL: Record<SensorKind, string> = {
  temperature: 'T',
  humidity: '%RH',
  co2: 'CO₂',
  pressure: 'P',
  'static-pressure': 'SP',
  airflow: 'F',
  occupancy: 'OCC',
  smoke: 'SMK',
};

/** Occupancy and smoke are on or off; the rest are measured. */
export const SENSOR_IO: Record<SensorKind, 'AI' | 'DI'> = { temperature: 'AI', humidity: 'AI', co2: 'AI', pressure: 'AI', 'static-pressure': 'AI', airflow: 'AI', occupancy: 'DI', smoke: 'DI' };

/** Kinds that make sense in a room, and in an airstream. */
export const ROOM_SENSORS: SensorKind[] = ['temperature', 'humidity', 'co2', 'occupancy', 'pressure'];
export const DUCT_SENSORS: SensorKind[] = ['temperature', 'humidity', 'co2', 'pressure', 'static-pressure', 'airflow', 'smoke'];

/** Fluids a coil medium can be piped to. */
export function fluidsFor(medium: CoilMedium | undefined): LoopFluid[] {
  switch (medium) {
    case 'co2-dx':
      return ['co2'];
    case 'dx':
      return ['refrigerant'];
    case 'chilled-water':
      return ['water', 'propylene-glycol', 'ethylene-glycol'];
    case 'hot-water':
      return ['water', 'propylene-glycol', 'ethylene-glycol'];
    case 'glycol':
      return ['propylene-glycol', 'ethylene-glycol'];
    case 'steam':
      return ['steam'];
    default:
      return [];
  }
}

/** Does this coil medium connect to a loop at all? Gas and electric heat do not. */
export function isPiped(medium: CoilMedium | undefined): boolean {
  return fluidsFor(medium).length > 0;
}

export function isLiquidLoop(loop: PlantLoop): boolean {
  return loop.fluid === 'water' || loop.fluid === 'propylene-glycol' || loop.fluid === 'ethylene-glycol';
}

export function newPlantLoop(fluid: LoopFluid, name: string): PlantLoop {
  return {
    id: createId('loop'),
    name,
    fluid,
    glycolFraction: fluid === 'propylene-glycol' || fluid === 'ethylene-glycol' ? 0.5 : null,
    supplyC: null,
    returnC: null,
    plantEquipmentId: null,
    notes: '',
  };
}

export function newControlPoint(tag: string, sensor: SensorKind, location: ControlPoint['location']): ControlPoint {
  return { id: createId('pt'), tag, sensor, location };
}

/** Points list row, as on a controls submittal. */
export interface PointRow {
  tag: string;
  /** AI / AO / DI / DO. */
  io: 'AI' | 'AO' | 'DI' | 'DO';
  device: string;
  location: string;
  systemId: string | null;
  /** The unit it is in or tied to. */
  equipmentId: string | null;
  /** What selecting it selects: the sensor, or the section it is part of. */
  selection: Selection;
  sensor?: SensorKind;
  valve?: ValveKind;
  /** Damper actuators and fans, for their picture. */
  section?: UnitSectionKind;
  /** The sensor itself, unlike a point the unit's own sections make. */
  pointId?: string;
}

export const IO_LABEL: Record<PointRow['io'], string> = { AI: 'Analog inputs', AO: 'Analog outputs', DI: 'Digital inputs', DO: 'Digital outputs' };

/**
 * Controls points for a system, generated from the unit sections (damper actuators, fan start and status, coil valves)
 * and the entered sensors. Fans and coils without valves add no valve points.
 */
export function pointsList(project: Project, systemId: string | null = null): PointRow[] {
  const rows: PointRow[] = [];
  const units = project.equipment.filter(item => getProduct(item.catalogId)?.unit && (systemId == null || item.systemId === systemId));
  const unitIds = new Set(units.map(item => item.id));
  for (const item of units) {
    const name = equipmentTag(item);
    for (const section of unitSections(item)) {
      const where = `${name} · ${SECTION_LABEL[section.kind]}`;
      const of = { systemId: item.systemId, equipmentId: item.id, section: section.kind, selection: { kind: 'section' as const, equipmentId: item.id, id: section.id } };
      if ((section.kind === 'oa-damper' || section.kind === 'ra-damper' || section.kind === 'exhaust-damper') && section.ducted !== false) {
        rows.push({ tag: `D-${SECTION_TAG[section.kind]}`, io: 'AO', device: `Damper actuator, ${section.position ?? 'NC'}`, location: where, ...of });
      } else if (section.kind === 'oa-damper' || section.kind === 'exhaust-damper') {
        rows.push({ tag: `D-${SECTION_TAG[section.kind]}`, io: 'AO', device: `Economizer damper actuator, ${section.position ?? 'NC'}`, location: where, ...of });
      }
      if (section.kind === 'supply-fan' || section.kind === 'relief-fan') {
        const tag = SECTION_TAG[section.kind];
        rows.push({ tag: `${tag}-SS`, io: 'DO', device: 'Fan start/stop', location: where, ...of });
        rows.push({ tag: `${tag}-ST`, io: 'DI', device: 'Fan status', location: where, ...of });
      }
      for (const valve of section.valves ?? []) {
        rows.push({ tag: valve.tag || 'V', io: valve.kind === 'solenoid' ? 'DO' : 'AO', device: VALVE_LABEL[valve.kind], location: where, ...of, valve: valve.kind });
      }
    }
  }
  for (const point of project.controlPoints ?? []) {
    const location = point.location;
    const base = { tag: point.tag, io: SENSOR_IO[point.sensor], device: pointName(point), sensor: point.sensor, pointId: point.id, selection: { kind: 'point' as const, id: point.id } };
    if (location.kind === 'station') {
      const item = project.equipment.find(entry => entry.id === location.equipmentId);
      if (!item || (systemId != null && item.systemId !== systemId)) continue;
      const section = unitSections(item).find(entry => entry.id === location.sectionId);
      rows.push({ ...base, location: `${equipmentTag(item)} · after ${section ? SECTION_LABEL[section.kind].toLowerCase() : 'section'}`, systemId: item.systemId, equipmentId: item.id });
    } else if (location.kind === 'duct') {
      if (systemId != null && location.systemId !== systemId) continue;
      const unit = project.equipment.find(item => item.systemId === location.systemId && getProduct(item.catalogId)?.unit);
      rows.push({ ...base, location: `${DUCT_SERVICE_LABEL[location.service]} duct`, systemId: location.systemId, equipmentId: unit?.id ?? null });
    } else {
      const served = location.equipmentId ? project.equipment.find(entry => entry.id === location.equipmentId) : undefined;
      if (systemId != null && (!served || served.systemId !== systemId || !unitIds.has(served.id))) continue;
      const room = project.rooms.find(entry => entry.id === location.roomId);
      rows.push({ ...base, location: room?.name || 'Room', systemId: served?.systemId ?? null, equipmentId: served?.id ?? null });
    }
  }
  return rows;
}
