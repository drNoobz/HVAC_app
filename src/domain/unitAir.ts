/**
 * The air through a unit at design: outdoor, return and mixed air, what its coils must do, and the supply the spaces
 * need. A planning result. The user's typed design conditions on the sections always win; everything else is worked
 * out from the site and the spaces' design loads, and the result says which is which.
 */
import { isUnit, unitFlows, unitSections } from './airUnits';
import { coolingMonths, outdoorDb, siteOf } from './climate';
import { ductDesign, fanPressure, FAN_EFFICIENCY, type FanPressure } from './ductDesign';
import { getProduct } from './catalog';
import { roomsServed } from './controlDrops';
import { peakTogether, type DesignLoadReport, type RoomDesignLoad } from './designLoads';
import { indoorTemps } from './indoor';
import {
  apparatusDewPoint,
  dbAtRh,
  enthalpy,
  HFG,
  humidHeat,
  mix,
  pressureKpa,
  saturationW,
  stateOf,
  wFromRh,
  wFromWetBulb,
  type MoistAir,
} from './psychrometrics';
import type { DesignSeason, PlacedEquipment, Project, Room, UnitSection, UnitSectionKind } from './types';

export type AirPointKey = 'outdoor' | 'return' | 'recovered' | 'mixed' | 'fan' | 'coil' | 'supply' | 'room';

/** Typed on the unit, from the site's design day, worked out here, or a planning assumption. */
export type AirSource = 'typed' | 'site' | 'worked' | 'assumed';

export interface AirPoint {
  key: AirPointKey;
  air: MoistAir;
  from: AirSource;
  /** The section the condition belongs to, when it has one. */
  sectionId?: string;
}

export interface CoilLoad {
  sectionId: string;
  entering: MoistAir;
  leaving: MoistAir;
  /** Heat taken out (cooling) or put in (heating), W, for one unit. */
  totalW: number;
  sensibleW: number;
  latentW: number;
  /** Water condensed, kg/s. */
  waterKgS: number;
  /** Where the coil line meets saturation; cooling only. */
  adp: { dbC: number; bypass: number } | null;
  /** The coil's selected capacity, else the catalogue's; null when neither is known. */
  capacityW: number | null;
  capacityFrom: 'section' | 'product' | null;
}

export interface SeasonAir {
  season: DesignSeason;
  /** The design hour: the served spaces' highest, or the outdoor peak. Cooling only. */
  at: { month: number; hour: number } | null;
  supplyM3s: number;
  supplyFrom: 'set' | 'worked';
  outdoorM3s: number;
  /** Along the air, in order. */
  points: AirPoint[];
  coil: CoilLoad | null;
  /** The spaces' load this one unit carries, and the supply condition that meets it. Null for a unit that only treats outdoor air. */
  spaces: { sensibleW: number; latentW: number; supply: MoistAir; share: number } | null;
  /** What the supply as it leaves the unit does in the spaces, W. */
  delivered: { sensibleW: number; latentW: number } | null;
  /** Heat put back after a coil that had to cool deeper to dry the air, W. */
  reheatW: number;
  /** The unit's reheat coil, when it has one: it does that reheat. Cooling only. */
  reheat: { sectionId: string; capacityW: number | null } | null;
  /** The supply fan's pressure and heat, from the ducts it moves air through. */
  fan: FanPressure | null;
  /** Supply airflow for the planning supply temperature, and that temperature. */
  needed: { supplyM3s: number; supplyC: number } | null;
  /** Planning assumptions this result rests on. */
  notes: string[];
  /** What the design should look at. */
  warnings: string[];
}

export interface UnitAir {
  pKpa: number;
  rooms: Room[];
  cooling: SeasonAir | null;
  heating: SeasonAir | null;
  /** Why a season has no result. */
  missing: string[];
}

/** Planning assumptions. Every one is shown with the result. */
export const SUPPLY_COOL_C = (55 - 32) / 1.8;
export const SUPPLY_HEAT_C = (95 - 32) / 1.8;
/** A cold space is supplied this much below its temperature. */
const COLD_SUPPLY_K = 10 / 1.8;
/** Make-up air may enter 10 °F below the space (IMC 508.1.1). */
const MAKEUP_BELOW_K = 10 / 1.8;
const LEAVING_RH = 0.95;
/** Energy recovery: sensible and latent effectiveness, about what AHRI 1060 ratings show at full flow. */
export const RECOVERY = { sensible: 0.7, latent: 0.6 };
/** Standard air, kg/m³ at sea level: airflows are read as standard air at the site's pressure. */
const AIR_DENSITY = 1.2;
const FREEZE_C = 40 / 1.8 - 32 / 1.8;

export const UNIT_AIR_LEAVES_OUT = [
  'Heat gained or lost through duct walls.',
  'Return plenum and return fan heat.',
  'Humidifiers and preheat coils.',
  'Coil derating at the site: the capacity compared is the one typed or in the catalogue.',
  'Part load: this is one design hour.',
];

const first = (sections: UnitSection[], kind: UnitSectionKind) => sections.find(section => section.kind === kind);

/** The air as it leaves the unit: the last point before the space. */
export function unitLeaving(season: SeasonAir): AirPoint | undefined {
  return [...season.points].reverse().find(point => point.key !== 'room' && point.key !== 'return' && point.key !== 'outdoor') ?? season.points.find(point => point.key === 'outdoor');
}

/** It returns air from the spaces into its own supply. An energy-recovery unit's return only passes its core. */
function recirculates(sections: UnitSection[]): boolean {
  return !!first(sections, 'mixing-box') || (!!first(sections, 'ra-damper') && !first(sections, 'heat-recovery'));
}

function coilCapacity(item: PlacedEquipment, coil: UnitSection, mode: DesignSeason): Pick<CoilLoad, 'capacityW' | 'capacityFrom'> {
  if (coil.capacityW != null) return { capacityW: coil.capacityW, capacityFrom: 'section' };
  const coils = unitSections(item).filter(section => section.kind === coil.kind);
  const rated = coils.length === 1 ? getProduct(item.catalogId)?.[mode]?.valueW ?? null : null;
  return rated == null ? { capacityW: null, capacityFrom: null } : { capacityW: rated, capacityFrom: 'product' };
}

/** The spaces the unit is asked to keep in a season, as capacity.ts counts them. */
function heldRooms(report: DesignLoadReport, rooms: Room[], season: DesignSeason): RoomDesignLoad[] {
  const load = new Map(report.rooms.map(room => [room.roomId, room]));
  const held = rooms.flatMap(room => load.get(room.id) ?? []).filter(room => room.kind !== 'unconditioned');
  const conditioned = held.filter(room => room.kind === 'conditioned');
  const own = conditioned.length > 0 || season === 'heating' ? conditioned : held;
  return own.filter(room => room[season] != null);
}

/** This unit's part of its system's load: by supply airflow among the units on the same spaces, else by count. */
function shareOf(project: Project, item: PlacedEquipment, season: DesignSeason): number {
  if (!item.systemId) return 1 / item.quantity;
  const coil = season === 'cooling' ? 'cooling-coil' : 'heating-coil';
  const peers = project.equipment.filter(other => {
    if (other.systemId !== item.systemId || !isUnit(getProduct(other.catalogId))) return false;
    const sections = unitSections(other);
    return recirculates(sections) && !!first(sections, coil);
  });
  if (!peers.some(peer => peer.id === item.id)) return 1 / item.quantity;
  const flows = peers.map(peer => unitFlows(peer).supply);
  if (flows.every(flow => flow != null && flow > 0)) {
    const total = peers.reduce((sum, peer, index) => sum + (flows[index] ?? 0) * peer.quantity, 0);
    return (unitFlows(item).supply ?? 0) / total;
  }
  return 1 / peers.reduce((sum, peer) => sum + peer.quantity, 0);
}

const weighted = (rooms: RoomDesignLoad[], value: (room: RoomDesignLoad) => number) => {
  const volume = rooms.reduce((sum, room) => sum + Math.max(room.volumeM3, 1), 0);
  return rooms.reduce((sum, room) => sum + value(room) * Math.max(room.volumeM3, 1), 0) / volume;
};

/** Mass of dry air, kg/s, in a flow of standard air at the site. */
function massOf(m3s: number, pKpa: number): number {
  return m3s * AIR_DENSITY * (pKpa / 101.325);
}

function recover(outdoor: MoistAir, inside: MoistAir): MoistAir {
  return {
    dbC: outdoor.dbC + RECOVERY.sensible * (inside.dbC - outdoor.dbC),
    w: outdoor.w + RECOVERY.latent * (inside.w - outdoor.w),
  };
}

function coilLoad(item: PlacedEquipment, coil: UnitSection, season: DesignSeason, entering: MoistAir, leaving: MoistAir, mass: number, pKpa: number): CoilLoad {
  const sign = season === 'cooling' ? 1 : -1;
  const totalW = Math.max(0, sign * (enthalpy(entering) - enthalpy(leaving)) * mass * 1000);
  const sensibleW = Math.max(0, sign * humidHeat(entering.w) * (entering.dbC - leaving.dbC) * mass * 1000);
  return {
    sectionId: coil.id,
    entering,
    leaving,
    totalW,
    sensibleW: Math.min(sensibleW, totalW),
    latentW: Math.max(0, totalW - sensibleW),
    waterKgS: Math.max(0, (entering.w - leaving.w) * mass),
    adp: season === 'cooling' && entering.w - leaving.w > 1e-6 ? apparatusDewPoint(entering, leaving, pKpa) : null,
    ...coilCapacity(item, coil, season),
  };
}

export function unitAir(project: Project, item: PlacedEquipment, report: DesignLoadReport): UnitAir {
  const site = siteOf(project);
  const pKpa = pressureKpa(site.elevationM);
  const rooms = roomsServed(project, item);
  const missing: string[] = [];
  const cooling = seasonAir(project, item, report, rooms, 'cooling', pKpa, missing, null);
  // Without a supply airflow set, heating moves the air cooling was worked out for.
  const heating = seasonAir(project, item, report, rooms, 'heating', pKpa, missing, cooling?.supplyFrom === 'worked' ? cooling.supplyM3s : null);
  return { pKpa, rooms, cooling, heating, missing };
}

function seasonAir(project: Project, item: PlacedEquipment, report: DesignLoadReport, rooms: Room[], season: DesignSeason, pKpa: number, missing: string[], coolingSupplyM3s: number | null): SeasonAir | null {
  const site = siteOf(project);
  const sections = unitSections(item);
  const flows = unitFlows(item);
  const coil = first(sections, season === 'cooling' ? 'cooling-coil' : 'heating-coil');
  // Hot-gas reheat and the like work in summer, after the cooling coil.
  const reheater = season === 'cooling' ? first(sections, 'reheat-coil') : undefined;
  const recovery = first(sections, 'heat-recovery');
  const oaDamper = first(sections, 'oa-damper');
  const raDamper = first(sections, 'ra-damper');
  const mixing = first(sections, 'mixing-box');
  const recirc = recirculates(sections);
  const typed = (section: UnitSection | undefined, fallbackW?: number | null) => (section ? stateOf(section.states?.[season], pKpa, fallbackW) : null);
  const notes: string[] = [];
  const warnings: string[] = [];
  const name = season === 'cooling' ? 'Cooling' : 'Heating';
  if (!coil && !recovery) return null;

  // The spaces it keeps, and the condition they are kept at.
  const held = recirc ? heldRooms(report, rooms, season) : [];
  const kept = rooms.map(room => indoorTemps(project, room)).filter(temps => temps.kind !== 'unconditioned');
  const roomC = held.length > 0
    ? weighted(held, room => (season === 'cooling' ? room.coolC : room.heatC))
    : kept.length > 0
      ? kept.reduce((sum, temps) => sum + (season === 'cooling' ? temps.coolC : temps.heatC), 0) / kept.length
      : season === 'cooling' ? site.indoorCoolC : site.indoorHeatC;

  // The design hour: the spaces' highest together, else the outdoor peak.
  const peak = season === 'cooling' && held.length > 0 ? peakTogether(held, true) : null;
  const at = season === 'cooling' ? (peak ? { month: peak.month, hour: peak.hour } : site.coolingDbC != null ? { month: site.coolingMonth, hour: 15 } : null) : null;

  // Outdoor air: typed on the damper, else the site's design day at that hour.
  let outdoor: AirPoint | null = null;
  const typedOutdoor = typed(oaDamper);
  if (typedOutdoor) outdoor = { key: 'outdoor', air: typedOutdoor, from: 'typed', sectionId: oaDamper?.id };
  else if (season === 'cooling' && at) {
    const month = coolingMonths(site).find(entry => entry.coolingMonth === at.month) ?? site;
    const dbC = outdoorDb(month, at.hour);
    if (dbC != null && month.coolingDbC != null) {
      const w = month.coolingWbC != null ? wFromWetBulb(month.coolingDbC, month.coolingWbC, pKpa) : null;
      if (w == null) notes.push('No coincident wet bulb for that month: outdoor air is taken as dry as the space.');
      outdoor = { key: 'outdoor', air: { dbC, w: Math.min(w ?? wFromRh(roomC, site.indoorCoolRh / 100, pKpa), saturationW(dbC, pKpa)) }, from: 'site', sectionId: oaDamper?.id };
    }
  } else if (season === 'heating' && site.heatingDbC != null) {
    outdoor = { key: 'outdoor', air: { dbC: site.heatingDbC, w: saturationW(site.heatingDbC, pKpa) }, from: 'site', sectionId: oaDamper?.id };
    notes.push('Outdoor air in winter is taken as saturated at the heating design temperature: the site has no winter wet bulb.');
  }
  if (!outdoor) {
    missing.push(`${name}: set the site's ${season} design temperature, or type the outdoor-air condition on the unit.`);
    return null;
  }

  // Air from the spaces: typed on the return damper, else the spaces at their targets. With no moisture gains in winter
  // the spaces hold the outdoor air's moisture.
  const roomAir: MoistAir = season === 'cooling' ? { dbC: roomC, w: wFromRh(roomC, site.indoorCoolRh / 100, pKpa) } : { dbC: roomC, w: outdoor.air.w };
  const room: AirPoint = { key: 'room', air: roomAir, from: held.length > 0 || kept.length > 0 ? 'worked' : 'site' };
  const typedReturn = typed(raDamper);
  const back: AirPoint = typedReturn ? { key: 'return', air: typedReturn, from: 'typed', sectionId: raDamper?.id } : { key: 'return', air: roomAir, from: room.from, sectionId: raDamper?.id };

  // Airflows: as set, else what the spaces need at the planning supply temperature.
  const loadShare = held.length > 0 ? shareOf(project, item, season) : 0;
  const peakHeat = held.reduce((sum, room) => sum + (room.heating?.totalW ?? 0), 0);
  const sensibleW = held.length === 0 ? 0 : (season === 'cooling' ? (peak?.sensibleW ?? 0) : peakHeat) * loadShare;
  const latentW = held.length === 0 || season === 'heating' ? 0 : (peak?.latentW ?? 0) * loadShare;
  const cold = held.length > 0 && held.every(entry => entry.kind === 'cold');
  const supplyC = season === 'cooling' ? (cold ? roomC - COLD_SUPPLY_K : SUPPLY_COOL_C) : SUPPLY_HEAT_C;
  const rho = AIR_DENSITY * (pKpa / 101.325);
  const needed = held.length > 0 && Math.abs(roomC - supplyC) > 1 && sensibleW > 0
    ? { supplyM3s: sensibleW / 1000 / (rho * humidHeat(roomAir.w) * Math.abs(roomC - supplyC)), supplyC }
    : null;
  let supplyM3s = flows.supply ?? (recirc ? null : flows.outdoor);
  const supplyFrom: SeasonAir['supplyFrom'] = supplyM3s != null && supplyM3s > 0 ? 'set' : 'worked';
  if (supplyFrom === 'worked') supplyM3s = coolingSupplyM3s ?? needed?.supplyM3s ?? null;
  if (supplyM3s == null || supplyM3s <= 0) {
    missing.push(`${name}: set the unit's supply airflow.`);
    return null;
  }
  const outdoorM3s = recirc ? Math.min(supplyM3s, Math.max(0, flows.outdoor ?? 0)) : supplyM3s;
  if (recirc && flows.outdoor == null) notes.push('Minimum outdoor air is not set: all the air is return air.');
  const mass = massOf(supplyM3s, pKpa);
  const massOutdoor = massOf(outdoorM3s, pKpa);

  const points: AirPoint[] = [outdoor];
  let fresh = outdoor.air;
  if (recovery) {
    const typedRecovered = typed(recovery);
    fresh = typedRecovered ?? recover(outdoor.air, back.air);
    if (!typedRecovered) notes.push(`Energy recovery at ${Math.round(RECOVERY.sensible * 100)}% sensible and ${Math.round(RECOVERY.latent * 100)}% latent effectiveness, a planning value.`);
    points.push(back, { key: 'recovered', air: fresh, from: typedRecovered ? 'typed' : 'assumed', sectionId: recovery.id });
  } else if (recirc) points.push(back);

  let entering = fresh;
  if (recirc) {
    const typedMixed = typed(mixing);
    entering = typedMixed ?? mix(fresh, massOutdoor, back.air, mass - massOutdoor);
    points.push({ key: 'mixed', air: entering, from: typedMixed ? 'typed' : 'worked', sectionId: mixing?.id });
    if (season === 'heating' && entering.dbC < FREEZE_C) warnings.push('Mixed air is below 40 °F: a coil in it can freeze. Plan preheat or less outdoor air.');
  }

  // The supply fan's heat: its power ends up in the air, before the coil (blow-through) or after it (draw-through).
  const fanSection = first(sections, 'supply-fan');
  const fan = fanSection ? fanPressure(project, item, ductDesign(project), supplyM3s) : null;
  const fanK = fan?.heatK ?? 0;
  const drawThrough = !!coil && !!fanSection && sections.indexOf(fanSection) > sections.indexOf(coil);
  const afterFan = drawThrough ? fanK : 0;
  if (fanK > 0 && fanSection) {
    notes.push(`The supply fan warms the air ${drawThrough ? 'after' : 'before'} the coil: the static pressure worked out from its ducts and sections, at ${Math.round(FAN_EFFICIENCY * 100)}% fan, motor and drive efficiency with the motor in the air, a planning value.`);
    if (!drawThrough) {
      entering = { dbC: entering.dbC + fanK, w: entering.w };
      points.push({ key: 'fan', air: entering, from: 'worked', sectionId: fanSection.id });
    }
  }

  // The supply the spaces need from this unit.
  const spaces = held.length > 0
    ? {
      sensibleW,
      latentW,
      share: loadShare * item.quantity,
      supply: {
        dbC: roomC + (season === 'cooling' ? -1 : 1) * (sensibleW / 1000) / (mass * humidHeat(roomAir.w)),
        w: season === 'cooling' ? roomAir.w - latentW / 1000 / (mass * HFG) : roomAir.w,
      },
    }
    : null;

  // What leaves the coil: typed, else the spaces' supply, else the planning temperature.
  let coilResult: CoilLoad | null = null;
  let reheatW = 0;
  let leaving = entering;
  if (coil) {
    const wet = (dbC: number) => Math.min(entering.w, wFromRh(dbC, LEAVING_RH, pKpa));
    const typedLeaving = typed(coil, season === 'cooling' ? wet(coil.states?.cooling?.dbC ?? entering.dbC) : entering.w);
    let target: MoistAir;
    let from: AirSource = 'worked';
    if (typedLeaving) {
      target = typedLeaving;
      from = 'typed';
    } else if (spaces) {
      target = season === 'cooling'
        ? { dbC: Math.min(entering.dbC, spaces.supply.dbC - afterFan), w: Math.min(entering.w, Math.max(0, spaces.supply.w), saturationW(Math.min(entering.dbC, spaces.supply.dbC - afterFan), pKpa)) }
        : { dbC: Math.max(entering.dbC, spaces.supply.dbC - afterFan), w: entering.w };
    } else {
      from = 'assumed';
      const makeup = season === 'heating' && !first(sections, 'cooling-coil') && !recirc;
      const dbC = season === 'cooling' ? Math.min(entering.dbC, SUPPLY_COOL_C) : Math.max(entering.dbC, roomC - (makeup ? MAKEUP_BELOW_K : 0) - afterFan);
      target = { dbC, w: season === 'cooling' ? wet(dbC) : entering.w };
      notes.push(season === 'cooling'
        ? 'The coil cools outdoor air to 55 °F at 95% RH, a planning value.'
        : makeup ? 'The coil heats make-up air to 10 °F below the space (IMC 508.1.1).' : 'The coil heats outdoor air to the space temperature.');
    }
    let offCoil = target;
    // Too dry for a coil alone at this temperature: it cools until the air is dry enough, then the air is reheated.
    if (from === 'worked' && season === 'cooling' && entering.w - target.w > 1e-6 && !apparatusDewPoint(entering, target, pKpa)) {
      offCoil = { dbC: dbAtRh(target.w, LEAVING_RH, pKpa), w: target.w };
    }
    // A reheat coil warms the air off the coil to the supply the spaces need, or to what is typed on it.
    let supplyAir = target;
    let reheatFrom: AirSource = 'worked';
    if (reheater) {
      const typedReheat = typed(reheater, offCoil.w);
      const wanted = typedReheat?.dbC ?? (spaces ? spaces.supply.dbC - afterFan : offCoil.dbC);
      supplyAir = { dbC: Math.max(offCoil.dbC, wanted), w: offCoil.w };
      if (typedReheat) reheatFrom = 'typed';
    }
    reheatW = Math.max(0, humidHeat(offCoil.w) * (supplyAir.dbC - offCoil.dbC) * mass * 1000);
    leaving = reheatW > 0 ? supplyAir : offCoil;
    coilResult = coilLoad(item, coil, season, entering, offCoil, mass, pKpa);
    points.push({ key: 'coil', air: offCoil, from, sectionId: coil.id });
    if (reheatW > 0) {
      points.push({ key: 'supply', air: supplyAir, from: reheatFrom, sectionId: reheater?.id });
      if (reheater) {
        notes.push('The coil cools deeper than the supply to dry the spaces; the reheat coil warms the air back to the supply.');
        if (reheater.capacityW != null && reheatW > reheater.capacityW * 1.02) warnings.push('Reheat coil load is above its capacity.');
      } else {
        warnings.push('To dry the spaces at this airflow the coil cools deeper and the air is reheated. Without reheat the spaces run cooler than set: add a reheat coil, or move less air so the coil does both at once.');
      }
    }
    if (afterFan > 0 && fanSection) {
      leaving = { dbC: leaving.dbC + afterFan, w: leaving.w };
      points.push({ key: 'fan', air: leaving, from: 'worked', sectionId: fanSection.id });
    }
    if (season === 'cooling' && entering.w - leaving.w > 1e-6 && !coilResult.adp) warnings.push('The coil line never meets saturation: a coil alone cannot make air this dry at this temperature. Plan more air or reheat.');
    if (spaces && season === 'cooling' && !cold && supplyFrom === 'set' && spaces.supply.dbC < 7) warnings.push('At this airflow the spaces need supply colder than 45 °F: plan more air.');
    if (coilResult.capacityW != null && coilResult.totalW > coilResult.capacityW * 1.02) warnings.push(`${name} coil load is above its capacity.`);
  }
  if (spaces) points.push(room);

  const delivered = spaces
    ? {
      sensibleW: Math.max(0, (season === 'cooling' ? 1 : -1) * (roomAir.dbC - leaving.dbC) * humidHeat(roomAir.w) * mass * 1000),
      latentW: season === 'cooling' ? Math.max(0, (roomAir.w - leaving.w) * HFG * mass * 1000) : 0,
    }
    : null;
  if (spaces && delivered && delivered.sensibleW < spaces.sensibleW * 0.95) warnings.push(`This air ${season === 'cooling' ? 'cools' : 'heats'} the spaces less than their design load needs.`);
  if (spaces && delivered && season === 'cooling' && spaces.latentW > 0 && delivered.latentW < spaces.latentW * 0.9) warnings.push('This air dries the spaces less than their latent load needs: they run above the indoor RH.');

  const reheat = reheater ? { sectionId: reheater.id, capacityW: reheater.capacityW ?? null } : null;
  return { season, at, supplyM3s, supplyFrom, outdoorM3s, points, coil: coilResult, spaces, delivered, reheatW, reheat, fan, needed, notes, warnings };
}
