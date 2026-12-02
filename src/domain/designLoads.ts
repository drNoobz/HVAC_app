/**
 * Design loads of each space, hour by hour, by ASHRAE's radiant time series method (Fundamentals Ch. 18): heat gains,
 * the part of each that is radiant, and what the building's layers hold back. `heatStorage.ts` works the series out;
 * `envelope.ts` finds the surfaces. Planning values. Rules and tests: docs/agents/load-calculation.md.
 */
import { coolingMonths, humidityRatioRh, humidityRatioWb, outdoorDb, pressureKpa, siteOf, sunAt, surfaceIrradiance } from './climate';
import type { ConstructionAssembly, ConstructionMaterial } from './constructionLibrary';
import { exteriorSurfaces, FILM, insideSurfaces, rating, stacked, TOUCH_M, U_SI_PER_IP, type ExteriorSurface, type InsideSurface } from './envelope';
import { conductionSeries, delayed, radiantSeries, type HeatLayer, type RoomSurface } from './heatStorage';
import { indoorTemps } from './indoor';
import { getLoadProduct, type LoadProduct } from './loadCatalog';
import { loadGains, roomAreaM2, roomLoads } from './loads';
import { clockLabel, hoursOf, shareOn } from './spaceHours';
import type { IndoorKind, Project, Room, SiteClimate, UseHours, WindowShade } from './types';
import { plural } from './units';
import { buildingAir } from './ventilation';

/** ASHRAE 90.1 Appendix A, unheated uninsulated slab-on-grade, Btu/(h·ft·°F) to W/(m·K). */
const SLAB_F_SI = 0.73 * 1.730735;
const SKY_CORRECTION_K = 3.9;
const ALPHA_HO = { dark: 0.052, light: 0.026 };
/** Radiant part of each gain (ASHRAE Fundamentals Ch. 18, and planning values where it gives a range). */
const RADIANT = { walls: 0.46, roof: 0.6, clearGlass: 0.33, otherGlass: 0.46, shadedSun: 0.54, people: 0.6, lights: 0.55, plug: 0.25, cooking: 0.3, refrigeration: 0.2, warewashing: 0 };
/** How much less sun glass lets in at a slant: 1 − b(1/cos θ − 1). Sky and ground light come at about 58°. */
const GLASS_SLANT = 0.15;
const DIFFUSE_SLANT = 0.87;
/** Share of the sun a shade inside lets into the space. Planning values for common double glazing. */
const SHADE_LETS_IN: Record<WindowShade, number> = { 'blinds-light': 0.7, 'blinds-dark': 0.85, 'roller-light': 0.55, 'roller-dark': 0.8, drapes: 0.7 };
/** Ground under a cold room, where the site gives none: 55 °F. */
const GROUND_C = (55 - 32) / 1.8;
/** Furniture in a space: an inch of wood over half the floor area. Layers m²·K/W, J/(m²·K). */
const FURNITURE: HeatLayer[] = [{ r: 0.16, c: 22000 }];
/** A surface without a construction, for what it stores only: a sheet of wallboard. */
const PLAIN: HeatLayer[] = [{ r: 0.08, c: 11000 }];

export const COOL_PARTS = ['walls', 'roof', 'windowConduction', 'windowSolar', 'doors', 'inside', 'floor', 'infiltration', 'people', 'lights', 'equipment'] as const;
export type CoolPart = (typeof COOL_PARTS)[number];
export const HEAT_PARTS = ['walls', 'roof', 'windows', 'doors', 'inside', 'floor', 'infiltration'] as const;
export type HeatPart = (typeof HEAT_PARTS)[number];
export const PART_LABEL: Record<CoolPart | HeatPart, string> = {
  walls: 'Outside walls',
  roof: 'Roof',
  windows: 'Windows',
  windowConduction: 'Windows, heat through glass',
  windowSolar: 'Windows, sun',
  doors: 'Outside doors',
  inside: 'Inside walls',
  floor: 'Floor',
  infiltration: 'Air leakage',
  people: 'People',
  lights: 'Lights',
  equipment: 'Equipment',
};

/** One month's design day: W at clock hours 1 to 24. */
export interface MonthProfile {
  month: number;
  sensible: number[];
  latent: number[];
}

export interface RoomDesignLoad {
  roomId: string;
  kind: IndoorKind;
  coolC: number;
  heatC: number;
  hours: UseHours;
  surfaces: ExteriorSurface[];
  perimeterM: number;
  ach: number | null;
  volumeM3: number;
  /** The cooling month first. Empty without a cooling design temperature, or when the space is not cooled. */
  months: MonthProfile[];
  /** At its highest sensible hour of any month. Null without a design temperature, or when the space is not cooled. */
  cooling: { month: number; hour: number; sensibleW: number; latentW: number; parts: Record<CoolPart, number>; latent: { infiltration: number; internal: number } } | null;
  /** Null without a design temperature, or when the space is not heated. */
  heating: { totalW: number; parts: Record<HeatPart, number> } | null;
  /** What a space that is not heated or cooled comes to on its own. Null for the others. */
  drifts: { warmC: number | null; coldC: number | null } | null;
  missing: string[];
}

export interface VentilationLoad {
  outdoorM3s: number;
  /** Null without the design temperatures it needs. */
  coolingSensibleW: number | null;
  coolingLatentW: number | null;
  heatingW: number | null;
}

export interface DesignLoadReport {
  rooms: RoomDesignLoad[];
  /** The heated and cooled spaces together, at their highest sensible hour. Cold rooms are refrigerated and counted apart. */
  block: { month: number; hour: number; sensibleW: number; latentW: number } | null;
  heatingW: number | null;
  /** The units' outdoor air, brought to the indoor targets. Not part of the spaces' loads. */
  ventilation: VentilationLoad;
  gaps: string[];
}

/** Site inputs that are missing. Each entry says what the gap removes from the result. */
export function siteGaps(site: SiteClimate): string[] {
  const gaps: string[] = [];
  if (site.coolingDbC == null) gaps.push('Cooling design dry bulb is not set, so there is no cooling result.');
  if (site.heatingDbC == null) gaps.push('Heating design dry bulb is not set, so there is no heating result.');
  if (site.latitudeDeg == null || site.taub == null || site.taud == null) gaps.push('Solar gain is left out until latitude, taub, and taud are set.');
  if (site.coolingDbC != null && site.coolingWbC == null) gaps.push('Outdoor-air latent gain is left out until the coincident wet bulb is set.');
  const dry = (site.months ?? []).flatMap((month, index) => (month?.dbC != null && month.wbC == null && index + 1 !== site.coolingMonth ? [MONTH_NAMES[index]] : []));
  if (dry.length > 0) gaps.push(`Outdoor-air latent gain is left out of ${dry.join(', ')}: no coincident wet bulb.`);
  if (site.coolingDbC != null && site.coolingRangeK == null) gaps.push('Daily range is not set, so the outdoor temperature stays at its peak all day.');
  if (site.longitudeDeg == null || site.timeZoneH == null) gaps.push('Solar time equals clock time until longitude and time zone are set.');
  if (site.infiltrationAch == null) gaps.push('Infiltration is left out of spaces without their own air-change rate until a default is set.');
  return gaps;
}

/** Cooling, drying and heating outdoor air from the design day to the indoor targets, before any heat recovery. */
export function ventilationLoad(project: Project, outdoorM3s: number, heatBelowK = 0): VentilationLoad {
  const site = siteOf(project);
  const p = pressureKpa(site.elevationM);
  const pressureRatio = p / 101.325;
  const flowLs = outdoorM3s * 1000;
  const wIn = humidityRatioRh(site.indoorCoolC, site.indoorCoolRh, p);
  const wOut = site.coolingDbC != null && site.coolingWbC != null ? humidityRatioWb(site.coolingDbC, site.coolingWbC, p) : null;
  return {
    outdoorM3s,
    coolingSensibleW: site.coolingDbC == null ? null : 1.23 * flowLs * Math.max(0, site.coolingDbC - site.indoorCoolC) * pressureRatio,
    coolingLatentW: wOut == null ? null : 3010 * flowLs * Math.max(0, wOut - wIn) * pressureRatio,
    heatingW: site.heatingDbC == null ? null : 1.23 * flowLs * Math.max(0, site.indoorHeatC - heatBelowK - site.heatingDbC) * pressureRatio,
  };
}

const HOURS = Array.from({ length: 24 }, (_, index) => index + 1);
const zeroParts = <K extends string>(keys: readonly K[]) => Object.fromEntries(keys.map(key => [key, 0])) as Record<K, number>;
const total = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0);

/** Series are kept by what they are made of: most edits leave every construction and proportion as it was. */
const keptSeries = new Map<string, number[]>();

function kept(key: string, make: () => number[]): number[] {
  const known = keptSeries.get(key);
  if (known) return known;
  if (keptSeries.size > 800) keptSeries.clear();
  const made = make();
  keptSeries.set(key, made);
  return made;
}

const layersKey = (layers: readonly HeatLayer[]) => layers.map(layer => `${layer.r.toPrecision(3)}/${layer.c.toPrecision(3)}`).join(',');

function throughSeries(surface: ExteriorSurface): number[] {
  const roof = surface.kind === 'roof';
  return kept(`c${roof ? 'r' : 'w'}|${layersKey(surface.layers)}`, () =>
    conductionSeries(surface.layers, FILM.outSummer / U_SI_PER_IP, (roof ? FILM.roofInDown : FILM.wallIn) / U_SI_PER_IP),
  );
}

/** The space's own half of a wall or floor it shares with another. */
function nearHalf(layers: readonly HeatLayer[]): HeatLayer[] {
  let left = total(layers.map(layer => layer.c)) / 2;
  const half: HeatLayer[] = [];
  for (const layer of layers) {
    if (left <= 0) break;
    const share = layer.c > left ? left / layer.c : 1;
    half.push({ r: layer.r * share, c: layer.c * share });
    left -= layer.c;
  }
  return half;
}

interface RoomSeries {
  sun: number[];
  other: number[];
}

function seriesOf(room: Room, own: readonly ExteriorSurface[], inside: readonly InsideSurface[], project: Project, assemblies: ConstructionAssembly[], materials: ConstructionMaterial[]): RoomSeries {
  const areaM2 = Math.max(0.5, roomAreaM2(room));
  const inward = (layers: readonly HeatLayer[]) => (layers.length > 0 ? [...layers].reverse() : PLAIN);
  // `rating` gives a floor from the ground up, so its reverse starts at the space, as for the rest.
  const floor = inward(rating(room.surfaces.floor, 'floor', assemblies, materials)?.layers ?? []);
  const ceiling = inward(rating(room.surfaces.ceiling, 'roof', assemblies, materials)?.layers ?? []);
  const faces: RoomSurface[] = [
    { face: 'floor', areaM2, layers: stacked(room, project.rooms, 'below') ? nearHalf(floor) : floor },
    { face: 'ceiling', areaM2, layers: stacked(room, project.rooms, 'above') ? nearHalf(ceiling) : ceiling },
    { face: 'furniture', areaM2: areaM2 / 2, layers: FURNITURE },
  ];
  for (const surface of own) {
    if (surface.kind === 'roof') continue;
    faces.push(surface.kind === 'wall' ? { face: 'wall', areaM2: surface.areaM2, layers: inward(surface.layers) } : { face: surface.kind === 'window' ? 'window' : 'wall', areaM2: surface.areaM2, layers: surface.kind === 'window' ? [] : PLAIN });
  }
  for (const wall of inside) {
    const layers = wall.roomIds[0] === room.id ? wall.layers : [...wall.layers].reverse();
    faces.push({ face: 'wall', areaM2: wall.areaM2, layers: nearHalf(layers.length > 0 ? layers : PLAIN) });
  }
  // Alike faces count as one, and proportions are rounded: the series hardly changes, and most edits reuse it.
  const merged = new Map<string, RoomSurface>();
  for (const face of faces) {
    const key = `${face.face}|${layersKey(face.layers)}`;
    const known = merged.get(key);
    merged.set(key, known ? { ...known, areaM2: known.areaM2 + face.areaM2 } : face);
  }
  const parts = [...merged].map(([key, face]) => ({ key, face: { ...face, areaM2: Math.max(0.05, Math.round((face.areaM2 / areaM2) * 20) / 20) } })).sort((a, b) => a.key.localeCompare(b.key));
  const key = parts.map(part => `${part.key}×${part.face.areaM2}`).join(';');
  const surfaces = parts.map(part => part.face);
  return { sun: kept(`s${key}`, () => radiantSeries(surfaces, 'sun')), other: kept(`o${key}`, () => radiantSeries(surfaces, 'other')) };
}

/** What a gain adds to the air: its convective part at once, its radiant part as the space's surfaces give it back. */
export function loadFrom(gain: readonly number[], radiant: number, series: readonly number[]): number[] {
  if (radiant <= 0) return [...gain];
  const late = delayed(gain, series);
  return gain.map((value, index) => value * (1 - radiant) + late[index] * radiant);
}

function radiantShare(product: LoadProduct): number {
  if (product.radiantW != null && product.sensibleW > 0) return Math.min(1, Math.max(0, product.radiantW / product.sensibleW));
  if (product.category === 'people') return RADIANT.people;
  if (product.category === 'lighting') return RADIANT.lights;
  if (product.category === 'fixtures') return 0;
  return RADIANT[product.category];
}

type Hourly = Record<CoolPart, number[]>;

/** Hourly loads of a space held at `roomC`, inside walls apart. */
function hourlyParts(project: Project, site: SiteClimate, room: Room, own: readonly ExteriorSurface[], series: RoomSeries, roomC: number, flowLs: number, hours: UseHours): { parts: Hourly; latentInternal: number[] } {
  const parts = Object.fromEntries(COOL_PARTS.map(key => [key, new Array<number>(24).fill(0)])) as Hourly;
  const add = (part: CoolPart, gain: readonly number[], radiant: number, through: readonly number[]) => {
    loadFrom(gain, radiant, through).forEach((value, index) => {
      parts[part][index] += value;
    });
  };
  const outdoor = HOURS.map(hour => outdoorDb(site, hour) ?? site.coolingDbC!);
  const sun = HOURS.map(hour => sunAt(site, hour));
  const alphaHo = ALPHA_HO[site.surfaceColor];
  for (const surface of own) {
    if (surface.uCool == null) continue;
    const ua = surface.uCool * surface.areaM2;
    const light = sun.map(state => surfaceIrradiance(state, surface.azimuthDeg, surface.tiltDeg, site.groundReflectance));
    if (surface.kind === 'window') {
      const shgc = surface.shgc;
      add('windowConduction', outdoor.map(to => ua * (to - roomC)), shgc != null && shgc > 0.5 ? RADIANT.clearGlass : RADIANT.otherGlass, series.other);
      if (shgc == null) continue;
      const beam = light.map(item => shgc * surface.areaM2 * item.beam * Math.max(0, 1 - GLASS_SLANT * (1 / Math.max(0.02, item.cosIncidence) - 1)));
      const diffuse = light.map(item => shgc * surface.areaM2 * (item.total - item.beam) * DIFFUSE_SLANT);
      if (surface.shade) {
        const share = SHADE_LETS_IN[surface.shade];
        add('windowSolar', beam.map((value, index) => (value + diffuse[index]) * share), RADIANT.shadedSun, series.other);
      } else {
        add('windowSolar', beam, 1, series.sun);
        add('windowSolar', diffuse, 1, series.other);
      }
      continue;
    }
    const roof = surface.kind === 'roof';
    const driven = outdoor.map((to, index) => ua * (to + alphaHo * light[index].total - (roof ? SKY_CORRECTION_K : 0) - roomC));
    const gain = surface.layers.length > 0 ? delayed(driven, throughSeries(surface)) : driven;
    add(roof ? 'roof' : surface.kind === 'door' ? 'doors' : 'walls', gain, roof ? RADIANT.roof : RADIANT.walls, series.other);
  }
  const pressureRatio = pressureKpa(site.elevationM) / 101.325;
  add('infiltration', outdoor.map(to => 1.23 * flowLs * (to - roomC) * pressureRatio), 0, series.other);
  const latentInternal = new Array<number>(24).fill(0);
  for (const item of roomLoads(project, room.id)) {
    const product = getLoadProduct(item.loadId);
    const gains = loadGains(project, item);
    if (!product || !gains) continue;
    const share = HOURS.map(hour => shareOn(product.category, item.hours, hours, hour));
    add(product.category === 'people' ? 'people' : product.category === 'lighting' ? 'lights' : 'equipment', share.map(on => on * gains.sensibleW), radiantShare(product), series.other);
    share.forEach((on, index) => {
      latentInternal[index] += on * gains.latentW;
    });
  }
  return { parts, latentInternal };
}

const sameTemps = (a: RoomDesignLoad, b: RoomDesignLoad) => a.kind === b.kind && a.kind !== 'unconditioned' && Math.abs(a.coolC - b.coolC) < 0.05 && Math.abs(a.heatC - b.heatC) < 0.05;

function workOut(project: Project, assemblies: ConstructionAssembly[], materials: ConstructionMaterial[]): Omit<DesignLoadReport, 'ventilation'> {
  const site = siteOf(project);
  const { surfaces, perimeter } = exteriorSurfaces(project, assemblies, materials);
  const inside = insideSurfaces(project, assemblies, materials);
  const p = pressureKpa(site.elevationM);
  const pressureRatio = p / 101.325;

  const states = project.rooms.map(room => {
    const own = surfaces.filter(surface => surface.roomId === room.id);
    const walls = inside.filter(surface => surface.roomIds.includes(room.id));
    const { kind, coolC, heatC } = indoorTemps(project, room);
    const missing: string[] = [];
    const unrated = own.filter(surface => surface.uCool == null);
    if (unrated.length) missing.push(`${plural(unrated.length, 'exterior surface')} ${unrated.length === 1 ? 'has' : 'have'} no U-value and ${unrated.length === 1 ? 'is' : 'are'} left out.`);
    const noShgc = own.filter(surface => surface.kind === 'window' && surface.uCool != null && surface.shgc == null);
    if (noShgc.length) missing.push(`${plural(noShgc.length, 'window')} ${noShgc.length === 1 ? 'has' : 'have'} no SHGC, so solar gain through ${noShgc.length === 1 ? 'it' : 'them'} is left out.`);
    if (own.some(surface => surface.summedNonSeries)) missing.push('A roof or wall component is not marked as series layers. Its layer R-values were added and the air space was not counted.');
    const ach = kind === 'cold' ? null : (room.infiltrationAch ?? site.infiltrationAch);
    const volumeM3 = roomAreaM2(room) * room.heightM;
    const flowLs = ach != null ? (ach * volumeM3 * 1000) / 3600 : 0;
    const onGround = room.zM < TOUCH_M && !stacked(room, project.rooms, 'below');
    const perimeterM = onGround ? (perimeter.get(room.id) ?? 0) : 0;
    const floorUa = kind === 'cold' && onGround ? (rating(room.surfaces.floor, 'floor', assemblies, materials)?.uCool ?? null) : null;
    if (kind === 'cold' && onGround && floorUa == null) missing.push('The floor has no U-value, so heat from the ground is left out.');
    const load: RoomDesignLoad = { roomId: room.id, kind, coolC, heatC, hours: hoursOf(project, room), surfaces: own, perimeterM, ach, volumeM3, months: [], cooling: null, heating: null, drifts: kind === 'unconditioned' ? { warmC: null, coldC: null } : null, missing };
    return { room, load, own, walls, flowLs, floorUa: (floorUa ?? 0) * roomAreaM2(room), series: seriesOf(room, own, walls, project, assemblies, materials) };
  });
  const byId = new Map(states.map(state => [state.room.id, state]));
  type State = (typeof states)[number];
  /** Inside walls that carry heat, with what is on their other side. */
  const links = new Map(
    states.map(state => [
      state,
      state.walls.flatMap(wall => {
        const other = byId.get(wall.roomIds[0] === state.room.id ? wall.roomIds[1] : wall.roomIds[0]);
        return !other || sameTemps(state.load, other.load) ? [] : [{ ua: wall.ua, other }];
      }),
    ]),
  );
  for (const state of states) {
    const unrated = links.get(state)!.filter(link => link.ua == null).length;
    if (unrated) state.load.missing.push(`${plural(unrated, 'inside wall')} next to a space at another temperature ${unrated === 1 ? 'has' : 'have'} no U-value and ${unrated === 1 ? 'is' : 'are'} left out.`);
  }
  const linked = (state: State) => links.get(state)!.map(link => ({ ua: link.ua ?? 0, other: link.other }));
  /** Every space's temperature where those that are not heated or cooled settle: `at` gives the gain held at a temperature, and what takes it away. */
  const settle = (start: (state: State) => number, at: (state: State) => { gainW: number; ua: number }): Map<State, number> => {
    const temps = new Map(states.map(state => [state, start(state)]));
    const free = states.filter(state => state.load.kind === 'unconditioned').map(state => ({ state, ...at(state), from: start(state) }));
    for (let pass = 0; pass < 60; pass += 1) {
      let moved = 0;
      for (const { state, gainW, ua, from } of free) {
        const near = linked(state);
        const all = ua + total(near.map(link => link.ua));
        if (all < 1e-6) continue;
        const next = from + (gainW + total(near.map(link => link.ua * (temps.get(link.other)! - from)))) / all;
        moved = Math.max(moved, Math.abs(next - temps.get(state)!));
        temps.set(state, next);
      }
      if (moved < 0.005) break;
    }
    return temps;
  };

  const months = coolingMonths(site);
  for (const month of months) {
    const wOut = month.coolingWbC != null ? humidityRatioWb(month.coolingDbC!, month.coolingWbC, p) : null;
    const hourly = new Map(states.map(state => [state, hourlyParts(project, month, state.room, state.own, state.series, state.load.coolC, state.flowLs, state.load.hours)]));
    const temps = HOURS.map((_, index) =>
      settle(
        state => state.load.coolC,
        state => ({
          gainW: total(COOL_PARTS.map(part => hourly.get(state)!.parts[part][index])),
          ua: total(state.own.map(surface => (surface.uCool ?? 0) * surface.areaM2)) + 1.23 * state.flowLs * pressureRatio,
        }),
      ),
    );
    for (const state of states) {
      const { load } = state;
      if (load.drifts) {
        const warmest = Math.max(...temps.map(hour => hour.get(state)!));
        load.drifts.warmC = Math.max(load.drifts.warmC ?? -Infinity, warmest);
        continue;
      }
      const { parts, latentInternal } = hourly.get(state)!;
      const through = HOURS.map((_, index) => total(linked(state).map(link => link.ua * (temps[index].get(link.other)! - load.coolC))));
      parts.inside = loadFrom(through, RADIANT.walls, state.series.other);
      if (state.floorUa > 0) parts.floor = parts.floor.map(() => state.floorUa * ((site.groundC ?? GROUND_C) - load.coolC));
      const wIn = humidityRatioRh(load.coolC, site.indoorCoolRh, p);
      const latentAir = wOut != null ? 3010 * state.flowLs * Math.max(0, wOut - wIn) * pressureRatio : 0;
      const sensible = HOURS.map((_, index) => total(COOL_PARTS.map(part => parts[part][index])));
      load.months.push({ month: month.coolingMonth, sensible, latent: latentInternal.map(value => value + latentAir) });
      const at = sensible.indexOf(Math.max(...sensible));
      if (load.cooling && load.cooling.sensibleW >= sensible[at]) continue;
      load.cooling = {
        month: month.coolingMonth,
        hour: at + 1,
        sensibleW: sensible[at],
        latentW: latentInternal[at] + latentAir,
        parts: Object.fromEntries(COOL_PARTS.map(part => [part, parts[part][at]])) as Record<CoolPart, number>,
        latent: { infiltration: latentAir, internal: latentInternal[at] },
      };
    }
  }

  const outC = site.heatingDbC;
  if (outC != null) {
    const temps = settle(
      state => (state.load.kind === 'unconditioned' ? outC : state.load.heatC),
      state => ({
        gainW: 0,
        ua: total(state.own.map(surface => (surface.uHeat ?? 0) * surface.areaM2)) + 1.23 * state.flowLs * pressureRatio + SLAB_F_SI * state.load.perimeterM,
      }),
    );
    for (const state of states) {
      const { load } = state;
      if (load.drifts) load.drifts.coldC = temps.get(state)!;
      if (load.kind !== 'conditioned') continue;
      const dt = load.heatC - outC;
      const parts = zeroParts(HEAT_PARTS);
      for (const surface of state.own) {
        if (surface.uHeat == null) continue;
        parts[surface.kind === 'roof' ? 'roof' : surface.kind === 'window' ? 'windows' : surface.kind === 'door' ? 'doors' : 'walls'] += surface.uHeat * surface.areaM2 * dt;
      }
      parts.inside = total(linked(state).map(link => link.ua * (load.heatC - temps.get(link.other)!)));
      parts.floor = SLAB_F_SI * load.perimeterM * dt;
      parts.infiltration = 1.23 * state.flowLs * dt * pressureRatio;
      load.heating = { totalW: Math.max(0, total(HEAT_PARTS.map(part => parts[part]))), parts };
    }
  }

  const rooms = states.map(state => state.load);
  const held = rooms.filter(room => room.kind === 'conditioned');
  return {
    rooms,
    block: peakTogether(held, false),
    heatingW: outC == null ? null : total(held.map(room => room.heating?.totalW ?? 0)),
    gaps: siteGaps(site),
  };
}

/** Spaces on one system at their highest hour together, of any month. `withLatent` finds the hour by sensible and latent heat. */
export function peakTogether(rooms: readonly RoomDesignLoad[], withLatent: boolean): DesignLoadReport['block'] {
  const cooled = rooms.filter(room => room.months.length > 0);
  if (cooled.length === 0) return null;
  let best: DesignLoadReport['block'] = null;
  cooled[0].months.forEach(({ month }, at) => {
    HOURS.forEach((hour, index) => {
      const sensibleW = total(cooled.map(room => room.months[at]?.sensible[index] ?? 0));
      const latentW = total(cooled.map(room => room.months[at]?.latent[index] ?? 0));
      if (!best || sensibleW + (withLatent ? latentW : 0) > best.sensibleW + (withLatent ? best.latentW : 0)) best = { month, hour, sensibleW, latentW };
    });
  });
  return best;
}

/** The spaces' part is kept per project: the inspector, the Schedule and Check ask for the same one. The units' air also follows the Library. */
const reports = new WeakMap<Project, { assemblies: ConstructionAssembly[]; materials: ConstructionMaterial[]; report: Omit<DesignLoadReport, 'ventilation'> }>();

export function designLoads(project: Project, assemblies: ConstructionAssembly[], materials: ConstructionMaterial[]): DesignLoadReport {
  let known = reports.get(project);
  if (!known || known.assemblies !== assemblies || known.materials !== materials) {
    known = { assemblies, materials, report: workOut(project, assemblies, materials) };
    reports.set(project, known);
  }
  return { ...known.report, ventilation: ventilationLoad(project, buildingAir(project).outdoorM3s) };
}

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "July, 3 pm". */
export function whenLabel(at: { month: number; hour: number }): string {
  return `${MONTH_NAMES[at.month - 1]}, ${clockLabel(at.hour)}`;
}
