/**
 * What the Controls phase places: room sensors, duct and unit sensors, and valves. An item says what it reads or is
 * (`sensor`, `valve`) and where it goes (`place`); everything else follows from those, never from its id.
 */
import { SENSOR_LABEL } from './controls';
import type { ControlPoint, SensorKind, UnitSectionKind, ValveKind } from './types';

export type ControlPlace = 'room' | 'duct' | 'coil';

export interface ControlProduct {
  id: string;
  name: string;
  group: string;
  place: ControlPlace;
  sensor?: SensorKind;
  valve?: ValveKind;
  /** Letters its tags start with: T-1, CO2-2. */
  prefix: string;
  note: string;
  /** Has a screen: people set it. */
  display?: boolean;
  /** Sensors dropped on a unit: the sections whose leaving air they read, best first. Default: the last one on the supply side. */
  after?: UnitSectionKind[];
}

const ROOM = 'Room sensors';
const DUCT = 'Duct and unit sensors';
const VALVES = 'Valves';

export const CONTROL_GROUPS = [ROOM, DUCT, VALVES] as const;

export const CONTROL_CATALOG: ControlProduct[] = [
  { id: 'room-thermostat', name: 'Thermostat', group: ROOM, place: 'room', sensor: 'temperature', prefix: 'T', note: 'Reads the room temperature and calls for heating or cooling from its unit.', display: true },
  { id: 'room-temperature', name: 'Temperature sensor', group: ROOM, place: 'room', sensor: 'temperature', prefix: 'T', note: 'Reads the room temperature for the unit’s controller.' },
  { id: 'room-humidity', name: 'Humidity sensor', group: ROOM, place: 'room', sensor: 'humidity', prefix: 'RH', note: 'For dehumidification or a humidifier.' },
  { id: 'room-co2', name: 'CO₂ sensor', group: ROOM, place: 'room', sensor: 'co2', prefix: 'CO2', note: 'For demand-controlled ventilation, where the outdoor air follows the people in the space.' },
  { id: 'room-occupancy', name: 'Occupancy sensor', group: ROOM, place: 'room', sensor: 'occupancy', prefix: 'OCC', note: 'Tells the unit that the space is in use.' },
  { id: 'room-pressure', name: 'Pressure sensor', group: ROOM, place: 'room', sensor: 'pressure', prefix: 'DP', note: 'Pressure of the space against the one beside it or outdoors.' },
  { id: 'duct-temperature', name: 'Duct temperature sensor', group: DUCT, place: 'duct', sensor: 'temperature', prefix: 'DT', note: 'Supply, return, mixed or outdoor air, by where it sits.' },
  { id: 'duct-humidity', name: 'Duct humidity sensor', group: DUCT, place: 'duct', sensor: 'humidity', prefix: 'DH', note: 'Usually in the return air.', after: ['ra-damper'] },
  { id: 'duct-co2', name: 'Duct CO₂ sensor', group: DUCT, place: 'duct', sensor: 'co2', prefix: 'DCO2', note: 'In the return air: an average of the spaces it comes from.', after: ['ra-damper'] },
  { id: 'duct-static', name: 'Static pressure sensor', group: DUCT, place: 'duct', sensor: 'static-pressure', prefix: 'SP', note: 'For a fan that changes speed. Often placed well down the supply duct.', after: ['supply-fan'] },
  { id: 'duct-airflow', name: 'Airflow station', group: DUCT, place: 'duct', sensor: 'airflow', prefix: 'AF', note: 'Measures the air that passes, such as the outdoor air.', after: ['oa-damper', 'supply-fan'] },
  { id: 'duct-smoke', name: 'Duct smoke detector', group: DUCT, place: 'duct', sensor: 'smoke', prefix: 'SMK', note: 'Stops the fan when it senses smoke. Where one is required is a code question: confirm it for the project.', after: ['ra-damper', 'supply-fan'] },
  { id: 'valve-two-way', name: '2-way control valve', group: VALVES, place: 'coil', valve: 'two-way', prefix: 'V', note: 'Varies the flow through a water, glycol or steam coil.' },
  { id: 'valve-three-way', name: '3-way control valve', group: VALVES, place: 'coil', valve: 'three-way', prefix: 'V', note: 'Mixes or bypasses, so the loop’s flow stays the same.' },
  { id: 'valve-solenoid', name: 'Solenoid valve', group: VALVES, place: 'coil', valve: 'solenoid', prefix: 'SV', note: 'Open or closed, on a refrigerant line.' },
  { id: 'valve-back-pressure', name: 'Back-pressure control valve', group: VALVES, place: 'coil', valve: 'back-pressure', prefix: 'BPV', note: 'Holds the evaporating pressure of a refrigerant coil.' },
  { id: 'valve-expansion', name: 'Expansion valve', group: VALVES, place: 'coil', valve: 'expansion', prefix: 'XV', note: 'Meters refrigerant into a coil.' },
];

const BY_ID = new Map(CONTROL_CATALOG.map(item => [item.id, item]));

export function getControlProduct(id: string | undefined): ControlProduct | undefined {
  return id ? BY_ID.get(id) : undefined;
}

/** What a placed sensor is called: what it was placed as, or what it reads. */
export function pointName(point: ControlPoint): string {
  const product = getControlProduct(point.controlId);
  return product?.sensor === point.sensor ? product.name : `${SENSOR_LABEL[point.sensor]} sensor`;
}

export function controlSearchText(product: ControlProduct): string {
  return `${product.name} ${product.group} ${product.prefix} ${product.valve ? 'actuator' : 'sensor'} control${product.valve || product.place === 'room' ? '' : ' duct'}`;
}

export const CONTROL_HOW: Record<ControlPlace, string> = {
  room: 'Drag it into a space. It goes on the wall nearby and is tied to the unit that serves the space.',
  duct: 'Drag it onto a duct or a unit.',
  coil: 'Drag it onto a unit with a piped coil.',
};
