/**
 * Moist air against ASHRAE Fundamentals 2017, Ch. 1: Table 1 (standard atmosphere), Table 3 (saturation pressure) and
 * Examples 1 (40 °C dry bulb, 20 °C wet bulb), the heating coil and the adiabatic mixing examples. The tolerances are the Handbook's own: its formulas agree with its tables
 * to about 300 ppm, and its example is read to two figures. The PsychroLib test suite checks the same values.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  apparatusDewPoint,
  dewPoint,
  enthalpy,
  enthalpyLine,
  mix,
  pressureKpa,
  rhOf,
  saturationKpa,
  saturationW,
  specificVolume,
  stateOf,
  wetBulb,
  wetBulbLine,
  wFromRh,
  wFromWetBulb,
} from '../src/domain/psychrometrics';

function near(actual: number, expected: number, within: number, what: string) {
  assert.ok(Math.abs(actual - expected) <= within, `${what}: ${actual}, expected ${expected} ± ${within}`);
}

test('standard atmosphere: Table 1', () => {
  near(pressureKpa(0), 101.325, 0.001, 'sea level');
  near(pressureKpa(500), 95.461, 0.001, '500 m');
  near(pressureKpa(1000), 89.875, 0.001, '1000 m');
  near(pressureKpa(4000), 61.64, 0.002, '4000 m');
});

test('saturation pressure: Table 3, within 300 ppm', () => {
  for (const [t, pa] of [[-20, 103.24], [-5, 401.74], [5, 872.6], [25, 3169.7], [50, 12351.3]]) near(saturationKpa(t) * 1000, pa, pa * 3e-4, `${t} °C`);
});

test('saturation humidity ratio: Table 2, within its enhancement factor', () => {
  for (const [t, ws] of [[-20, 0.0006373], [5, 0.005425], [25, 0.020173]]) near(saturationW(t, 101.325), ws, ws * 0.006, `${t} °C`);
});

test('Example 1: 40 °C dry bulb, 20 °C wet bulb at 101.325 kPa', () => {
  const p = 101.325;
  const w = wFromWetBulb(40, 20, p);
  const air = { dbC: 40, w };
  near(w, 0.0065, 0.0001, 'humidity ratio');
  near(enthalpy(air), 56.7, 0.2, 'enthalpy');
  near(dewPoint(w, p), 7, 0.6, 'dew point');
  near(rhOf(air, p), 0.14, 0.01, 'relative humidity');
  near(specificVolume(air, p), 0.896, 0.009, 'specific volume');
  near(wetBulb(air, p), 20, 0.01, 'wet bulb back');
});

test('wet bulb above and below freezing at 500 m', () => {
  const p = 95.461;
  near(wFromWetBulb(30, 25, p), 0.0192281274241096, 0.0192281274241096 * 3e-4, '30/25 °C');
  near(wFromWetBulb(-1, -5, p), 0.00120399819933844, 0.00120399819933844 * 3e-4, '-1/-5 °C');
  near(wetBulb({ dbC: -1, w: wFromWetBulb(-1, -5, p) }, p), -5, 0.001, 'back from W');
  near(wetBulb({ dbC: 7, w: wFromRh(7, 0.61, 100) }, 100), 3.92667433781955, 0.004, '7 °C at 61%');
});

test('moist air at 30 °C, W 0.02, 500 m', () => {
  near(enthalpy({ dbC: 30, w: 0.02 }), 81.316, 0.025, 'enthalpy');
  near(specificVolume({ dbC: 30, w: 0.02 }, 95.461), 0.940855374352943, 0.0003, 'volume');
});

test('a typed condition: wet bulb before RH, a dry bulb alone keeps the moisture it is given', () => {
  const p = 101.325;
  near(stateOf({ dbC: 40, wbC: 20, rh: 0.5 }, p)!.w, wFromWetBulb(40, 20, p), 1e-12, 'wet bulb wins');
  near(stateOf({ dbC: 25, rh: 0.5 }, p)!.w, wFromRh(25, 0.5, p), 1e-12, 'RH');
  near(stateOf({ dbC: 10 }, p, 0.02)!.w, saturationW(10, p), 1e-12, 'kept under saturation');
  assert.equal(stateOf({ dbC: 10 }, p), null);
});

test('heating coil example: saturated 2 °C air, 10 m³/s, heated to 40 °C takes 490 kW', () => {
  const p = 101.325;
  const inlet = { dbC: 2, w: saturationW(2, p) };
  const mass = 10 / specificVolume(inlet, p);
  near(mass * (enthalpy({ dbC: 40, w: inlet.w }) - enthalpy(inlet)), 490, 5, 'kW');
});

test('mixing example: 2 m³/s at 4 °C / 2 °C wb with 6.25 m³/s at 25 °C, 50% gives 19.5 °C / 14.6 °C wb', () => {
  const p = 101.325;
  const outdoor = { dbC: 4, w: wFromWetBulb(4, 2, p) };
  const back = { dbC: 25, w: wFromRh(25, 0.5, p) };
  const mixed = mix(outdoor, 2 / specificVolume(outdoor, p), back, 6.25 / specificVolume(back, p));
  near(mixed.dbC, 19.5, 0.15, 'dry bulb');
  near(wetBulb(mixed, p), 14.6, 0.15, 'wet bulb');
});

test('mixing keeps dry air, water and energy', () => {
  const a = { dbC: 35, w: 0.015 };
  const b = { dbC: 24, w: 0.0093 };
  const m = mix(a, 1, b, 3);
  near(m.w, (0.015 + 3 * 0.0093) / 4, 1e-12, 'water');
  near(enthalpy(m), (enthalpy(a) + 3 * enthalpy(b)) / 4, 1e-9, 'energy');
});

test('apparatus dew point lies on saturation and on the coil line', () => {
  const p = 101.325;
  const entering = { dbC: 27, w: 0.0115 };
  const leaving = { dbC: 13, w: 0.0085 };
  const adp = apparatusDewPoint(entering, leaving, p)!;
  const onLine = leaving.w + ((entering.w - leaving.w) / (entering.dbC - leaving.dbC)) * (adp.dbC - leaving.dbC);
  near(saturationW(adp.dbC, p), onLine, 1e-7, 'meets saturation');
  assert.ok(adp.bypass > 0 && adp.bypass < 1);
  // Drier than any coil can make it at that temperature: the line never reaches saturation.
  assert.equal(apparatusDewPoint({ dbC: 27, w: 0.012 }, { dbC: 20, w: 0.002 }, p), null);
});

test('chart lines start on saturation', () => {
  const p = 101.325;
  const wb = wetBulbLine(20, 45, p);
  near(wb[0][1], saturationW(20, p), 1e-12, 'wet bulb');
  near(wFromWetBulb(wb[1][0], 20, p), wb[1][1], 1e-9, 'wet bulb end');
  const h = enthalpyLine(50, 45, p);
  near(enthalpy({ dbC: h[0][0], w: h[0][1] }), 50, 0.01, 'enthalpy start');
  near(enthalpy({ dbC: h[1][0], w: h[1][1] }), 50, 0.01, 'enthalpy end');
});
