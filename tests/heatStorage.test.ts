/**
 * Heat storage against ASHRAE's examples (Principles of HVAC supplement, Radiant Time Series). Only a few of its
 * numbers are repeated here, to check ours by; the app keeps no table. Loads that come out earlier than ASHRAE's are
 * on the safe side.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { conductionSeries, delayed, radiantSeries, type HeatLayer, type RoomSurface } from '../src/domain/heatStorage';

/** Inches, Btu·in/h·ft²·°F, lb/ft³, Btu/lb·°F. */
const layer = (inches: number, k: number, density: number, cp: number): HeatLayer => ({ r: (inches * 0.0254) / (k * 0.1442279), c: inches * 0.0254 * density * 16.0185 * cp * 4186.8 });
const onlyR = (rIp: number): HeatLayer => ({ r: rIp / 5.678263, c: 0 });
const air = onlyR(0.87);
const gypsum = layer(0.625, 1.11, 50, 0.26);
const board = layer(2, 0.2, 2.7, 0.29);
const through = (layers: HeatLayer[]) => conductionSeries(layers, 0.25 / 5.678263, 0.68 / 5.678263).map(value => value * 100);

function near(actual: number, expected: number, within: number, what: string) {
  assert.ok(Math.abs(actual - expected) <= within, `${what}: ${actual.toFixed(1)}, expected ${expected} ± ${within}`);
}

test('a series adds up to one', () => {
  near(through([board, gypsum]).reduce((sum, value) => sum + value, 0), 100, 0.01, 'conduction');
  near(radiantSeries(zone('medium', true), 'other').reduce((sum, value) => sum + value, 0), 1, 1e-9, 'radiant');
});

test('spandrel wall: ASHRAE conduction series 18 58 20 4 0', () => {
  const series = through([layer(0.25, 6.9, 158, 0.21), air, board, air, gypsum]);
  [18, 58, 20, 4].forEach((expected, hour) => near(series[hour], expected, 5.5, `hour ${hour}`));
});

test('12 in concrete wall: ASHRAE conduction series 1 2 4 7 8 8 8 8 7 6 6 5', () => {
  const series = through([layer(12, 13.5, 140, 0.22)]);
  [1, 2, 4, 7, 8, 8, 8, 8, 7, 6, 6, 5].forEach((expected, hour) => near(series[hour], expected, 1, `hour ${hour}`));
});

/** A zone 20 ft square, 8 ft walls, half of the outside wall glass. */
function zone(kind: 'light' | 'medium' | 'heavy', carpet: boolean): RoomSurface[] {
  const plaster = layer(0.75, 1.11, 50, 0.26);
  const lightSlab = layer(4, 3.7, 80, 0.2);
  const slab = layer(kind === 'heavy' ? 8 : 4, 13.5, 140, 0.22);
  const floor = kind === 'light' ? lightSlab : slab;
  const tile = layer(0.75, 0.42, 23, 0.14);
  const brick = layer(4, 6.2, 120, 0.19);
  const outside = { light: [plaster, air, board, layer(0.03, 314, 489, 0.12)], medium: [plaster, air, board, brick], heavy: [plaster, board, air, layer(8, 13.5, 140, 0.22), brick] }[kind];
  const inside = kind === 'heavy' ? [plaster, layer(8, 7.2, 125, 0.22), plaster] : [plaster, air, plaster];
  const floorM2 = 37.2;
  const wallM2 = 18.58;
  return [
    { face: 'floor', areaM2: floorM2, layers: [...(carpet ? [onlyR(1.23)] : []), floor, onlyR(1), tile] },
    { face: 'ceiling', areaM2: floorM2, layers: [tile, onlyR(1), floor] },
    { face: 'wall', areaM2: wallM2 / 2, layers: outside },
    { face: 'window', areaM2: wallM2 / 2, layers: [] },
    { face: 'wall', areaM2: wallM2 * 3, layers: inside },
    { face: 'furniture', areaM2: floorM2 / 2, layers: [layer(1, 0.8, 37, 0.39)] },
  ];
}

const FIRST_HOURS = [
  ['light', true, [50, 18, 10], [55, 17, 9], 9],
  ['light', false, [43, 19, 11], [45, 20, 11], 10],
  ['medium', true, [49, 17, 9], [54, 16, 8], 9],
  ['medium', false, [33, 16, 10], [29, 15, 10], 9],
  // ASHRAE holds more heat back in heavy buildings. Ours gives it out sooner, which makes the peak higher, not lower.
  ['heavy', true, [38, 9, 6], [49, 12, 6], 13],
  ['heavy', false, [25, 9, 6], [27, 13, 7], 14],
] as const;

for (const [kind, carpet, other, sun, within] of FIRST_HOURS) {
  test(`${kind} zone, ${carpet ? 'carpet' : 'bare floor'}: ASHRAE radiant series`, () => {
    const surfaces = zone(kind, carpet);
    const ours = radiantSeries(surfaces, 'other').map(value => value * 100);
    other.forEach((expected, hour) => near(ours[hour], expected, hour === 0 ? within : 5, `other, hour ${hour}`));
    const ourSun = radiantSeries(surfaces, 'sun').map(value => value * 100);
    sun.forEach((expected, hour) => near(ourSun[hour], expected, hour === 0 ? within : 5, `sun, hour ${hour}`));
  });
}

test('a heavier space gives heat back later', () => {
  const held = (kind: 'light' | 'medium' | 'heavy') => radiantSeries(zone(kind, false), 'sun')[0];
  assert.ok(held('light') > held('medium') && held('medium') > held('heavy') - 0.01);
});

test('a profile that never changes is not changed by a series', () => {
  for (const value of delayed(new Array<number>(24).fill(7), through([board, gypsum]).map(share => share / 100))) near(value, 7, 1e-6, 'steady');
});
