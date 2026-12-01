/** Where a control dropped on the plan or in 3D goes, what it is tied to, and how it moves afterwards. */
import { isBranch, isUnit, OFF_AIRSTREAM_KINDS, SECTION_LABEL, unitSections } from './airUnits';
import { equipmentSizeM, getProduct, type CatalogProduct } from './catalog';
import { getControlProduct, type ControlProduct } from './controlCatalog';
import { fluidsFor, isPiped, VALVE_LABEL } from './controls';
import { projectOnPolyline, ductViewOf } from './ducts';
import { createId } from './ids';
import { roomAtPoint, updateEquipment } from './projectOps';
import { runUnder } from './smartDrop';
import { equipmentTag, terminalService } from './tags';
import type { ControlPoint, DuctRun, PlacedEquipment, Project, Room, Selection, UnitSection, ValveKind } from './types';
import { roomLoop } from './wallDraw';

/** Mounting height of room sensors in 3D, metres: a planning assumption (about 48 in). */
export const SENSOR_HEIGHT_M = 1.22;
/** Dropped this near a wall, a room sensor goes on it. */
const ON_WALL_M = 1.2;
/** How far it stands off the wall line. */
export const SENSOR_OFF_WALL_M = 0.16;
const ON_DUCT_M = 0.4;

const tidy = (value: number) => Number(value.toFixed(4));

/** Every control tag in the project, in capitals. */
export function controlTags(project: Project): Set<string> {
  const tags = new Set<string>();
  for (const point of project.controlPoints ?? []) tags.add(point.tag.trim().toUpperCase());
  for (const item of project.equipment) for (const section of item.sections ?? []) for (const valve of section.valves ?? []) tags.add(valve.tag.trim().toUpperCase());
  return tags;
}

/** The next free tag with these letters: T-1, T-2. */
export function nextControlTag(project: Project, prefix: string): string {
  const tags = controlTags(project);
  let n = 1;
  while (tags.has(`${prefix}-${n}`.toUpperCase())) n += 1;
  return `${prefix}-${n}`;
}

/** An outlet that supplies a space. */
const isRoomSupply = (product: CatalogProduct | undefined) => product?.terminal !== 'outdoor' && terminalService(product) === 'supply';

const roomOf = (project: Project, item: PlacedEquipment): string | null => item.roomId ?? roomAtPoint(project.rooms, item.xM, item.yM)?.id ?? null;

/** The unit that supplies a space: of the systems with an outlet in it, or one standing in it. */
export function unitServing(project: Project, roomId: string): PlacedEquipment | null {
  const units = project.equipment.filter(item => isUnit(getProduct(item.catalogId)));
  const supplied = new Map<string, number>();
  for (const item of project.equipment) {
    if (!item.systemId || !isRoomSupply(getProduct(item.catalogId)) || roomOf(project, item) !== roomId) continue;
    supplied.set(item.systemId, (supplied.get(item.systemId) ?? 0) + item.quantity);
  }
  const systems = [...supplied].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  for (const id of systems) {
    const unit = units.find(item => item.systemId === id);
    if (unit) return unit;
  }
  return units.find(item => item.roomId === roomId) ?? null;
}

/** The spaces a unit's system supplies, the one with most outlets first; else the one it stands in. */
export function roomsServed(project: Project, unit: PlacedEquipment): Room[] {
  const count = new Map<string, number>();
  for (const item of project.equipment) {
    if (!unit.systemId || item.systemId !== unit.systemId || !isRoomSupply(getProduct(item.catalogId))) continue;
    const id = roomOf(project, item);
    if (id) count.set(id, (count.get(id) ?? 0) + item.quantity);
  }
  const ids = count.size > 0 ? [...count].sort((a, b) => b[1] - a[1]).map(([id]) => id) : [unit.roomId].filter(id => id != null);
  return ids.flatMap(id => project.rooms.find(room => room.id === id) ?? []);
}

/** On the wall, when it is dropped beside one. `yawDeg` turns its back to the wall. */
export function onRoomWall(room: Room, at: { xM: number; yM: number }, reachM = ON_WALL_M): { xM: number; yM: number; yawDeg: number | null } {
  const loop = roomLoop(room);
  let best = null as { d: number; x: number; y: number; nx: number; ny: number } | null;
  const cx = loop.reduce((sum, point) => sum + point.x, 0) / Math.max(1, loop.length);
  const cy = loop.reduce((sum, point) => sum + point.y, 0) / Math.max(1, loop.length);
  for (let i = 0; i < loop.length; i += 1) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length < 0.05) continue;
    const hit = projectOnPolyline([a, b], at.xM, at.yM);
    if (!hit || (best && hit.distance >= best.d)) continue;
    // Into the room: the side the drop is on, or the middle when it is dropped on the line itself.
    const side = hit.distance > 0.01 ? { x: at.xM, y: at.yM } : { x: cx, y: cy };
    let nx = -(b.y - a.y) / length;
    let ny = (b.x - a.x) / length;
    if ((side.x - hit.x) * nx + (side.y - hit.y) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    best = { d: hit.distance, x: hit.x, y: hit.y, nx, ny };
  }
  if (!best || best.d > reachM) return { xM: tidy(at.xM), yM: tidy(at.yM), yawDeg: null };
  return { xM: tidy(best.x + best.nx * SENSOR_OFF_WALL_M), yM: tidy(best.y + best.ny * SENSOR_OFF_WALL_M), yawDeg: (Math.round((Math.atan2(-best.nx, best.ny) * 180) / Math.PI) + 360) % 360 };
}

/** Where a room sensor is drawn. One with no place of its own is in a row along the top of its space. */
export function roomPointAt(project: Project, point: ControlPoint): { xM: number; yM: number } | null {
  const location = point.location;
  if (location.kind !== 'room') return null;
  const room = project.rooms.find(item => item.id === location.roomId);
  if (!room) return null;
  if (location.xM != null && location.yM != null) return { xM: location.xM, yM: location.yM };
  const loop = roomLoop(room);
  const index = (project.controlPoints ?? []).filter(item => item.location.kind === 'room' && item.location.roomId === room.id && item.location.xM == null).findIndex(item => item.id === point.id);
  return { xM: Math.min(...loop.map(corner => corner.x)) + 0.5 + index * 0.75, yM: Math.max(...loop.map(corner => corner.y)) - 0.45 };
}

/** The duct a duct sensor sits on: the nearest run of its system, however the runs are split or joined since. */
export function ductPointAt(project: Project, point: ControlPoint): { xM: number; yM: number; run: DuctRun | null } | null {
  const location = point.location;
  if (location.kind !== 'duct') return null;
  let best: { run: DuctRun; x: number; y: number; distance: number } | null = null;
  for (const run of project.ducts ?? []) {
    if (run.systemId !== location.systemId || ductViewOf(run) !== 'plan') continue;
    const hit = projectOnPolyline(run.points, location.xM, location.yM);
    // Of two runs that cross, the one with the air it was put in.
    const distance = hit ? hit.distance + (run.service === location.service ? 0 : 5) : Infinity;
    if (hit && (!best || distance < best.distance)) best = { run, x: hit.x, y: hit.y, distance };
  }
  return best ? { xM: best.x, yM: best.y, run: best.run } : { xM: location.xM, yM: location.yM, run: null };
}

/** The unit a point belongs to: the one it is in, is tied to, or that heads its duct's system. */
export function pointUnit(project: Project, point: ControlPoint): PlacedEquipment | null {
  const location = point.location;
  if (location.kind === 'duct') return project.equipment.find(item => item.systemId === location.systemId && isUnit(getProduct(item.catalogId))) ?? null;
  return project.equipment.find(item => item.id === location.equipmentId) ?? null;
}

/** The unit under a plan point: the one whose footprint it is in. */
export function unitUnder(project: Project, x: number, y: number): PlacedEquipment | null {
  for (const item of [...project.equipment].reverse()) {
    const product = getProduct(item.catalogId);
    if (!isUnit(product)) continue;
    const size = equipmentSizeM(product);
    const turn = (-item.yawDeg * Math.PI) / 180;
    const dx = x - item.xM;
    const dy = y - item.yM;
    if (Math.abs(dx * Math.cos(turn) - dy * Math.sin(turn)) <= size.lengthM / 2 + 0.1 && Math.abs(dx * Math.sin(turn) + dy * Math.cos(turn)) <= size.widthM / 2 + 0.1) return item;
  }
  return null;
}

/** The section of a unit whose leaving air a sensor reads. */
function sensorSection(item: PlacedEquipment, product: ControlProduct): UnitSection | null {
  const sections = unitSections(item);
  for (const kind of product.after ?? []) {
    const found = sections.find(section => section.kind === kind);
    if (found) return found;
  }
  const inStream = sections.filter(section => !OFF_AIRSTREAM_KINDS.includes(section.kind));
  return inStream.filter(section => !isBranch(section)).pop() ?? inStream.pop() ?? null;
}

const REFRIGERANT_VALVES: ValveKind[] = ['solenoid', 'back-pressure', 'expansion'];

/** The coil a valve goes on: one whose fluid it suits, one without a valve of its kind first. */
function valveSection(item: PlacedEquipment, valve: ValveKind): UnitSection | null {
  const coils = unitSections(item).filter(section => isPiped(section.medium) && fluidsFor(section.medium).some(fluid => (fluid === 'co2' || fluid === 'refrigerant') === REFRIGERANT_VALVES.includes(valve)));
  return coils.find(section => (section.valves ?? []).length === 0) ?? coils.find(section => !(section.valves ?? []).some(entry => entry.kind === valve)) ?? coils[0] ?? null;
}

export type ControlDrop = { ok: true; text: string; project: () => { project: Project; selection: Selection } } | { ok: false; text: string };

/** What dropping a control here does. `on` is what is under the pointer, where that is known better than from the plan (3D). */
export function controlDrop(project: Project, controlId: string, at: { xM: number; yM: number }, on?: Selection): ControlDrop {
  const product = getControlProduct(controlId);
  if (!product) return { ok: false, text: 'That control is no longer in the Catalogue.' };
  const unit = on ? (on.kind === 'equipment' ? project.equipment.find(item => item.id === on.id && isUnit(getProduct(item.catalogId))) : undefined) ?? null : unitUnder(project, at.xM, at.yM);
  const add = (point: ControlPoint, base: Project = project) => ({ project: { ...base, controlPoints: [...(base.controlPoints ?? []), point] }, selection: { kind: 'point', id: point.id } as Selection });
  const made = (location: ControlPoint['location']): ControlPoint => ({ id: createId('pt'), tag: nextControlTag(project, product.prefix), sensor: product.sensor!, controlId: product.id, location });
  if (product.place === 'room') {
    const room = roomAtPoint(project.rooms, at.xM, at.yM);
    if (!room) return { ok: false, text: 'Drop it in a space' };
    const serving = unitServing(project, room.id);
    const { xM, yM } = onRoomWall(room, at);
    return {
      ok: true,
      text: serving ? `In ${room.name || 'the space'} · for ${equipmentTag(serving)}` : `In ${room.name || 'the space'} · no unit serves it yet`,
      project: () => add(made({ kind: 'room', roomId: room.id, equipmentId: serving?.id ?? null, xM, yM })),
    };
  }
  if (product.place === 'duct') {
    if (unit) {
      const section = sensorSection(unit, product);
      if (!section) return { ok: false, text: `${equipmentTag(unit)} has no sections to put it in` };
      return {
        ok: true,
        text: `In ${equipmentTag(unit)} · after the ${SECTION_LABEL[section.kind].toLowerCase()}`,
        project: () => add(made({ kind: 'station', equipmentId: unit.id, sectionId: section.id }), unit.sections ? project : updateEquipment(project, unit.id, { sections: unitSections(unit) })),
      };
    }
    const picked = on?.kind === 'duct' ? (project.ducts ?? []).find(run => run.id === on.id) : undefined;
    const spot = picked ? projectOnPolyline(picked.points, at.xM, at.yM) : null;
    const hit = picked && spot ? { run: picked, x: spot.x, y: spot.y } : on ? null : runUnder(project, at.xM, at.yM, ON_DUCT_M);
    if (!hit) return { ok: false, text: 'Drop it on a duct or a unit' };
    const system = project.systems.find(item => item.id === hit.run.systemId);
    return {
      ok: true,
      text: `In the ${hit.run.service} duct${system ? ` of ${system.name}` : ''}`,
      project: () => add(made({ kind: 'duct', systemId: hit.run.systemId, service: hit.run.service, xM: tidy(hit.x), yM: tidy(hit.y) })),
    };
  }
  if (!unit) return { ok: false, text: 'Drop it on a unit with a piped coil' };
  const section = valveSection(unit, product.valve!);
  if (!section) return { ok: false, text: `${equipmentTag(unit)} has no coil this valve suits` };
  const sections = unitSections(unit);
  const valve = { id: createId('valve'), kind: product.valve!, tag: nextControlTag(project, product.prefix) };
  return {
    ok: true,
    text: `${VALVE_LABEL[product.valve!]} on the ${SECTION_LABEL[section.kind].toLowerCase()} of ${equipmentTag(unit)}`,
    project: () => ({
      project: updateEquipment(project, unit.id, { sections: sections.map(entry => (entry.id === section.id ? { ...entry, valves: [...(entry.valves ?? []), valve] } : entry)) }),
      selection: { kind: 'section', equipmentId: unit.id, id: section.id },
    }),
  };
}

/** A sensor moved on the plan: along its ducts, or to another place or space. */
export function moveControlPoint(project: Project, id: string, to: { xM: number; yM: number }): Project {
  const set = (location: ControlPoint['location']) => ({ ...project, controlPoints: (project.controlPoints ?? []).map(point => (point.id === id ? { ...point, location } : point)) });
  const point = (project.controlPoints ?? []).find(item => item.id === id);
  const location = point?.location;
  if (!point || !location || location.kind === 'station') return project;
  if (location.kind === 'duct') {
    const hit = runUnder(project, to.xM, to.yM, 1);
    if (!hit) return project;
    return set({ kind: 'duct', systemId: hit.run.systemId, service: hit.run.service, xM: tidy(hit.x), yM: tidy(hit.y) });
  }
  const room = roomAtPoint(project.rooms, to.xM, to.yM);
  if (!room) return project;
  const { xM, yM } = onRoomWall(room, to);
  // In another space it answers to the unit that serves that one.
  const equipmentId = room.id === location.roomId ? location.equipmentId : (unitServing(project, room.id)?.id ?? location.equipmentId);
  return set({ kind: 'room', roomId: room.id, equipmentId, xM, yM });
}

export function removeControlPoint(project: Project, id: string): Project {
  return { ...project, controlPoints: (project.controlPoints ?? []).filter(point => point.id !== id) };
}

/** A thermostat for a unit, on a wall of the space it serves most. */
export function addThermostat(project: Project, unitId: string): { project: Project; selection: Selection } | null {
  const unit = project.equipment.find(item => item.id === unitId);
  const room = unit ? roomsServed(project, unit)[0] : undefined;
  const product = getControlProduct('room-thermostat');
  if (!unit || !room || !product) return null;
  const loop = roomLoop(room);
  // On a wall to another space, where there is one: not on an outside wall.
  const middles = loop.map((a, i) => {
    const b = loop[(i + 1) % loop.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const at = { xM: (a.x + b.x) / 2, yM: (a.y + b.y) / 2 };
    const inside = [1, -1].every(side => roomAtPoint(project.rooms, at.xM - (side * (b.y - a.y) * 0.4) / length, at.yM + (side * (b.x - a.x) * 0.4) / length));
    return { at, length, inside };
  });
  const middle = [...middles].sort((a, b) => Number(b.inside) - Number(a.inside) || b.length - a.length)[0].at;
  const { xM, yM } = onRoomWall(room, middle);
  const point: ControlPoint = { id: createId('pt'), tag: nextControlTag(project, product.prefix), sensor: 'temperature', controlId: product.id, location: { kind: 'room', roomId: room.id, equipmentId: unit.id, xM, yM } };
  return { project: { ...project, controlPoints: [...(project.controlPoints ?? []), point] }, selection: { kind: 'point', id: point.id } };
}
