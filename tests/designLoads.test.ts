/**
 * The load calculation against ASHRAE's worked example (Principles of HVAC supplement: an office in Atlanta, July), and
 * against sums done by hand. What ASHRAE's example gives is repeated only to check ours by.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { blankSite, outdoorDb, sunAt, surfaceIrradiance } from '../src/domain/climate';
import { allAssemblies, allMaterials } from '../src/domain/constructionLibrary';
import { designLoads, loadFrom } from '../src/domain/designLoads';
import { radiantSeries, type RoomSurface } from '../src/domain/heatStorage';
import { createFullServiceProject } from '../src/domain/templates';
import type { LoadItem, Project, Room, SiteClimate } from '../src/domain/types';
import { interfaceTargets } from '../src/domain/walls';

const BTUH_FT2 = 3.154591;
function near(actual: number, expected: number, within: number, what: string) {
  assert.ok(Math.abs(actual - expected) <= within, `${what}: ${actual.toFixed(2)}, expected ${expected} ± ${within}`);
}

const ATLANTA: SiteClimate = { ...blankSite(), latitudeDeg: 33.64, longitudeDeg: -84.43, timeZoneH: -5, taub: 0.515, taud: 2.066, tauEdition: '2009', coolingMonth: 7, coolingDbC: (92 - 32) / 1.8, coolingRangeK: 20 / 1.8 };

test('Atlanta, July, 3 pm: where the sun is and what it gives a wall facing 60° west of south', () => {
  const sun = sunAt(ATLANTA, 15)!;
  near(sun.altitudeDeg, 57.2, 0.3, 'altitude');
  near(sun.beamNormal / BTUH_FT2, 234.4, 3, 'beam');
  const wall = surfaceIrradiance(sun, 240, 90, 0.2);
  near(wall.beam / BTUH_FT2, 122.7, 2, 'beam on the wall');
  near(wall.total / BTUH_FT2, 189.3, 3, 'all on the wall');
  near((Math.acos(wall.cosIncidence) * 180) / Math.PI, 58.45, 0.4, 'angle of incidence');
});

const ASHRAE_RTF = (() => {
  // Medium weight, carpet, half glass: ours, not ASHRAE's.
  const layer = (inches: number, k: number, density: number, cp: number) => ({ r: (inches * 0.0254) / (k * 0.1442279), c: inches * 0.0254 * density * 16.0185 * cp * 4186.8 });
  const onlyR = (rIp: number) => ({ r: rIp / 5.678263, c: 0 });
  const plaster = layer(0.75, 1.11, 50, 0.26);
  const slab = layer(4, 13.5, 140, 0.22);
  const tile = layer(0.75, 0.42, 23, 0.14);
  const surfaces: RoomSurface[] = [
    { face: 'floor', areaM2: 37.2, layers: [onlyR(1.23), slab, onlyR(1), tile] },
    { face: 'ceiling', areaM2: 37.2, layers: [tile, onlyR(1), slab] },
    { face: 'wall', areaM2: 9.3, layers: [plaster, onlyR(0.87), layer(2, 0.2, 2.7, 0.29), layer(4, 6.2, 120, 0.19)] },
    { face: 'window', areaM2: 9.3, layers: [] },
    { face: 'wall', areaM2: 55.7, layers: [plaster, onlyR(0.87), plaster] },
    { face: 'furniture', areaM2: 18.6, layers: [layer(1, 0.8, 37, 0.39)] },
  ];
  return radiantSeries(surfaces, 'other');
})();

test('spandrel wall, 46% radiant: 241 Btu/h at 3 pm and 305 at 5 pm', () => {
  // ASHRAE's heat gain through the wall, hours 1 to 24, from its heat input and an 18 58 20 4 series.
  const input = [-6, -9, -12, -15, -17, -10, 13, 44, 75, 101, 124, 143, 217, 292, 339, 349, 318, 241, 113, 30, 22, 13, 7, 0];
  const gain = input.map((_, i) => [0.18, 0.58, 0.2, 0.04].reduce((sum, share, past) => sum + share * input[(i - past + 24) % 24], 0));
  near(gain[14], 278, 3, 'gain at 3 pm');
  const load = loadFrom(gain, 0.46, ASHRAE_RTF);
  near(load[14], 241, 12, 'load at 3 pm');
  near(load[16], 305, 12, 'load at 5 pm');
});

test('lights, 375 Btu/h from 7 to 18, 57% radiant: 281 at 7, 352 at 15, 358 at 18, 94 at 19', () => {
  const gain = Array.from({ length: 24 }, (_, i) => (i + 1 >= 7 && i + 1 <= 18 ? 375 : 0));
  const load = loadFrom(gain, 0.57, ASHRAE_RTF);
  near(load[6], 281, 15, 'hour 7');
  near(load[14], 352, 12, 'hour 15');
  near(load[17], 358, 12, 'hour 18');
  near(load[18], 94, 15, 'hour 19');
  near(load.reduce((sum, value) => sum + value, 0), 4501, 5, 'the whole day');
});

/** A box of 10 × 10 × 3 m on its own, with a wall of R 2.5 and glass of U 2. */
function box(patch: Partial<Room> = {}, loads: LoadItem[] = [], site: Partial<SiteClimate> = {}): Project {
  const project = createFullServiceProject();
  const blank = { constructionId: null, layers: [], note: '' };
  const room: Room = { ...project.rooms[0], id: 'a', name: 'A', use: 'Office', xM: 0, yM: 0, zM: 0, lengthM: 10, widthM: 10, heightM: 3, outline: undefined, edgeWalls: undefined, openings: [], infiltrationAch: 0, ...patch };
  room.surfaces = { ...room.surfaces, floor: { ...room.surfaces.floor, ...blank }, ceiling: { ...room.surfaces.ceiling, ...blank } };
  return { ...project, rooms: [room], interfaceWalls: {}, equipment: [], ducts: [], loads, site: { ...ATLANTA, infiltrationAch: 0, heatingDbC: -5, indoorCoolC: 24, indoorHeatC: 21, ...site } };
}
const report = (project: Project) => designLoads(project, allAssemblies(), allMaterials());
const light = (quantity: number, hours?: LoadItem['hours']): LoadItem => ({ id: 'l', loadId: 'plug-coffee', roomId: 'a', xM: 1, yM: 1, yawDeg: 0, lengthM: null, widthM: null, heightM: null, quantity, override: { source: 'manual', sensibleW: 1000, latentW: 200, co2Ls: null, coMgS: null, note: '' }, notes: '', ...(hours ? { hours } : {}) });

test('air leakage: 1 ACH of 300 m³ is 83 L/s, 1.23 W per L/s and K', () => {
  const load = report(box({ infiltrationAch: 1 })).rooms[0];
  const warmest = Math.max(...Array.from({ length: 24 }, (_, i) => outdoorDb(ATLANTA, i + 1)!));
  near(load.cooling!.parts.infiltration, 1.23 * 83.33 * (warmest - 24), 2, 'cooling');
  near(load.heating!.parts.infiltration, 1.23 * 83.33 * 26, 2, 'heating');
});

test('a load counts in its hours only, and its heat comes out over the day', () => {
  const always = report(box({ hours: { from: 0, to: 24 } }, [light(2)])).rooms[0].months[0];
  always.sensible.forEach(value => near(value, 2000, 1, 'all day'));
  const day = report(box({}, [light(2, { from: 8, to: 18 })])).rooms[0].months[0];
  near(day.sensible.reduce((sum, value) => sum + value, 0), 20000, 10, 'ten hours of it');
  assert.ok(day.sensible[6] < 20 && day.sensible[7] < 1800 && day.sensible[16] > 1950 && day.sensible[17] > 100, `held back at first, given back after: ${day.sensible.map(Math.round).join(' ')}`);
  near(day.latent[11], 400, 0.1, 'latent at once');
  near(day.latent[22], 0, 0.1, 'none at night');
});

test('usual hours: an office plug load keeps 30% on at night', () => {
  const load = report(box({}, [light(1)])).rooms[0];
  near(load.months[0].latent[2], 60, 0.1, 'at 3 am');
  near(load.months[0].latent[11], 200, 0.1, 'at noon');
});

test('a space with its own temperature', () => {
  const same = report(box({ infiltrationAch: 1 })).rooms[0];
  const warm = report(box({ infiltrationAch: 1, indoor: { coolC: 27, heatC: 18 } })).rooms[0];
  near(same.cooling!.sensibleW - warm.cooling!.sensibleW, 1.23 * 83.33 * 3, 2, 'cooling');
  near(same.heating!.totalW - warm.heating!.totalW, 3 * (1.23 * 83.33 + 1.2634 * 40), 4, 'heating, with the slab edge');
});

function pair(kind: 'unconditioned' | 'cold' | 'conditioned', indoor: Room['indoor']): Project {
  const project = box();
  const b: Room = { ...project.rooms[0], id: 'b', name: 'B', xM: 10, indoor: { kind, ...indoor } };
  const rooms = [project.rooms[0], b];
  return { ...project, rooms };
}
const wall = (project: Project) => ({ ...project.rooms[0].surfaces.walls.px, constructionId: 'asm-wall-partition', layers: [] });

test('an inside wall carries heat only between spaces at different temperatures', () => {
  const between = (project: Project) => {
    const target = interfaceTargets(project.rooms).find(item => item.sides.length === 2)!;
    return report({ ...project, interfaceWalls: { [target.key]: wall(project) } });
  };
  near(between(pair('conditioned', {})).rooms[0].cooling!.parts.inside, 0, 1e-6, 'same');
  const warm = between(pair('conditioned', { coolC: 29, heatC: 21 }));
  const fromWarm = warm.rooms[0].cooling!.parts.inside;
  assert.ok(fromWarm > 150 && fromWarm < 500, `5 K through 30 m² of partition: ${fromWarm}`);
  near(warm.rooms[1].months[0].sensible[2], -fromWarm, 1, 'what one gains the other gives');
  const cold = between(pair('cold', {}));
  assert.ok(cold.rooms[0].cooling!.parts.inside < 0, 'a cold room takes heat');
  assert.ok(cold.rooms[0].heating!.parts.inside > 0);
  near(cold.block!.sensibleW, cold.rooms[0].cooling!.sensibleW, 0.01, 'the building leaves the cold room out');
  const left = between(pair('unconditioned', {}));
  assert.equal(left.rooms[1].cooling, null);
  assert.equal(left.rooms[1].heating, null);
  // No outside surface is rated here, so it settles at the one neighbour it has.
  near(left.rooms[1].drifts!.warmC!, 24, 0.01, 'drifts to its neighbour');
});

test('each space takes its highest month', () => {
  const october = { dbC: 40, wbC: 22, rangeK: 10, taub: null, taud: null };
  const months = Array.from({ length: 12 }, (_, i) => (i === 9 ? october : null));
  const load = report(box({ infiltrationAch: 1 }, [], { months }));
  assert.equal(load.rooms[0].cooling!.month, 10);
  assert.equal(load.block!.month, 10);
  assert.deepEqual(load.rooms[0].months.map(item => item.month), [7, 10]);
});

test('a shade lets less sun in, and sooner', () => {
  const window = { id: 'w', kind: 'window' as const, face: 'nx' as const, offsetM: 2, widthM: 4, heightM: 2, sillM: 0.5, constructionId: allMaterials().find(item => item.category === 'window' && item.shgc != null)!.id } as unknown as Room['openings'][number];
  const bare = report(box({ openings: [window] })).rooms[0].cooling!;
  const shaded = report(box({ openings: [{ ...window, shade: 'roller-light' }] })).rooms[0].cooling!;
  assert.ok(bare.parts.windowSolar > 0);
  assert.ok(shaded.parts.windowSolar < bare.parts.windowSolar * 0.8, `${shaded.parts.windowSolar} of ${bare.parts.windowSolar}`);
});

test('the full-service template is worked out without gaps in its numbers', () => {
  const project = createFullServiceProject();
  const load = report(project);
  for (const room of load.rooms) for (const month of room.months) for (const value of [...month.sensible, ...month.latent]) assert.ok(Number.isFinite(value));
});
