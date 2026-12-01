/**
 * What sensors and valves look like in 3D, in metres: generic for what they read or do. A room sensor's back is at y = 0
 * and it faces −y; a duct sensor's probe points down from z = 0; a valve stands on its pipe.
 */
import type { ControlProduct } from './controlCatalog';
import type { ControlPoint, SensorKind, ValveKind } from './types';
import { getControlProduct } from './controlCatalog';
import { slab, type UnitModel, type UnitPart } from './unitModels';

/** Drawn larger than life, so that it can be seen in a building: a planning symbol, not a product. */
const ROOM_W = 0.13;
const ROOM_H = 0.17;
const ROOM_D = 0.045;

function roomParts(sensor: SensorKind, display: boolean): UnitPart[] {
  const body = slab('white', [-ROOM_W / 2, -ROOM_D, 0], [ROOM_W / 2, 0, ROOM_H], { bevel: 0.01, edge: true });
  const front = -ROOM_D - 0.003;
  if (display) return [body, slab('screen', [-ROOM_W * 0.36, front, ROOM_H * 0.42], [ROOM_W * 0.36, -ROOM_D, ROOM_H * 0.88]), slab('panel', [-ROOM_W * 0.3, front, ROOM_H * 0.12], [-ROOM_W * 0.08, -ROOM_D, ROOM_H * 0.28]), slab('panel', [ROOM_W * 0.08, front, ROOM_H * 0.12], [ROOM_W * 0.3, -ROOM_D, ROOM_H * 0.28])];
  if (sensor === 'occupancy') return [body, { k: 'ball', m: 'panel', c: [0, -ROOM_D, ROOM_H * 0.55], r: ROOM_W * 0.3 }];
  if (sensor === 'pressure') return [body, { k: 'cyl', m: 'dark', c: [0, front, ROOM_H * 0.5], r: 0.018, h: 0.006, axis: 'y' }];
  const slots = [0.2, 0.34, 0.48].map(z => slab('dark', [-ROOM_W * 0.3, front, ROOM_H * z], [ROOM_W * 0.3, -ROOM_D, ROOM_H * (z + 0.05)]));
  return sensor === 'temperature' ? [body, ...slots] : [body, ...slots, slab('screen', [-ROOM_W * 0.16, front, ROOM_H * 0.68], [ROOM_W * 0.16, -ROOM_D, ROOM_H * 0.86])];
}

function ductParts(sensor: SensorKind): UnitPart[] {
  if (sensor === 'smoke')
    return [slab('white', [-0.17, -0.07, 0], [0.17, 0.07, 0.07], { bevel: 0.01, edge: true }), { k: 'cyl', m: 'panel', c: [0.07, 0, 0.08], r: 0.045, h: 0.03 }, { k: 'cyl', m: 'galvanized', c: [-0.11, 0, -0.09], r: 0.012, h: 0.18 }, { k: 'cyl', m: 'galvanized', c: [0.11, 0, -0.09], r: 0.012, h: 0.18 }];
  if (sensor === 'airflow')
    return [slab('panel', [-0.07, -0.06, 0], [0.07, 0.06, 0.09], { bevel: 0.008, edge: true }), { k: 'cyl', m: 'aluminum', c: [0, 0, -0.14], r: 0.016, h: 0.28 }, ...[-0.05, -0.12, -0.19].map((z): UnitPart => ({ k: 'ball', m: 'dark', c: [0, 0, z], r: 0.024 }))];
  const probe = sensor === 'static-pressure' || sensor === 'pressure' ? 0.1 : 0.2;
  return [slab('panel', [-0.06, -0.05, 0], [0.06, 0.05, 0.075], { bevel: 0.008, edge: true }), { k: 'cyl', m: 'copper', c: [0, 0, -probe / 2], r: 0.011, h: probe }, ...(sensor === 'humidity' || sensor === 'co2' ? [{ k: 'cyl', m: 'dark', c: [0, 0, -probe], r: 0.018, h: 0.05 } as UnitPart] : [])];
}

function valveParts(valve: ValveKind): UnitPart[] {
  const pipe = (from: number, to: number): UnitPart => ({ k: 'cyl', m: 'copper', c: [(from + to) / 2, 0, 0.06], r: 0.025, h: to - from, axis: 'x' });
  const body: UnitPart[] = [pipe(-0.2, 0.2), { k: 'ball', m: 'galvanized', c: [0, 0, 0.06], r: 0.055 }, { k: 'cyl', m: 'galvanized', c: [-0.07, 0, 0.06], r: 0.038, h: 0.03, axis: 'x' }, { k: 'cyl', m: 'galvanized', c: [0.07, 0, 0.06], r: 0.038, h: 0.03, axis: 'x' }, { k: 'cyl', m: 'galvanized', c: [0, 0, 0.13], r: 0.014, h: 0.08 }];
  if (valve === 'three-way') body.push({ k: 'cyl', m: 'copper', c: [0, -0.1, 0.06], r: 0.025, h: 0.2, axis: 'y' });
  if (valve === 'two-way' || valve === 'three-way') return [...body, slab('charcoal', [-0.06, -0.05, 0.16], [0.06, 0.05, 0.27], { bevel: 0.01, edge: true })];
  if (valve === 'solenoid') return [...body, { k: 'cyl', m: 'motor', c: [0, 0, 0.2], r: 0.04, h: 0.09 }];
  return [...body, { k: 'cyl', m: 'galvanized', c: [0, 0, 0.18], r: 0.065, h: 0.025 }, { k: 'ball', m: 'galvanized', c: [0, 0, 0.19], r: 0.055, scale: [1, 1, 0.5] }];
}

export function controlModel(product: Pick<ControlProduct, 'place' | 'sensor' | 'valve'> & { display?: boolean }): UnitModel {
  const key = `control|${product.place}|${product.sensor ?? product.valve}|${product.display ? 1 : 0}`;
  if (product.valve) return { key, parts: valveParts(product.valve) };
  return { key, parts: product.place === 'room' ? roomParts(product.sensor!, !!product.display) : ductParts(product.sensor!) };
}

/** A placed sensor, as its Catalogue item looks, or as what it reads. */
export function pointModel(point: Pick<ControlPoint, 'sensor' | 'controlId' | 'location'>): UnitModel {
  const product = getControlProduct(point.controlId);
  return controlModel({ place: point.location.kind === 'room' ? 'room' : 'duct', sensor: point.sensor, display: product?.sensor === point.sensor && product.display });
}
