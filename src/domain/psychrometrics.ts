/**
 * Moist air, by the equations of ASHRAE Fundamentals Ch. 1 (2017): Hyland–Wexler saturation, humidity ratio from wet bulb
 * (Eqs. 33 and 35), enthalpy (Eq. 32), specific volume (Eq. 26) and adiabatic mixing. Temperatures in °C, humidity
 * ratio W in kg of water per kg of dry air, enthalpy in kJ/kg of dry air, pressure in kPa. The enhancement factor is left
 * out, as the Handbook's own equations do: saturation humidity ratios come out up to 0.5% below its Table 2.
 */
import { humidityRatioRh, humidityRatioWb, pressureKpa, saturationKpa } from './climate';
import type { AirState } from './types';

export { pressureKpa, saturationKpa };

/** Molar mass ratio of water vapour to dry air (Eq. 20). */
const EPS = 0.621945;
/** Dry air: specific heat, kJ/(kg·K); water vapour: specific heat and heat of vaporization at 0 °C. */
export const CP_AIR = 1.006;
export const CP_VAPOUR = 1.86;
export const HFG = 2501;

/** A state of moist air: dry bulb and humidity ratio. Everything else follows. */
export interface MoistAir {
  dbC: number;
  w: number;
}

export function vapourKpa(w: number, pKpa: number): number {
  return (pKpa * w) / (EPS + w);
}

export function saturationW(tC: number, pKpa: number): number {
  const ps = saturationKpa(tC);
  return (EPS * ps) / Math.max(1e-6, pKpa - ps);
}

/** Relative humidity 0–1 at a dry bulb. */
export function wFromRh(tC: number, rh: number, pKpa: number): number {
  return humidityRatioRh(tC, rh * 100, pKpa);
}

export function rhOf(air: MoistAir, pKpa: number): number {
  return vapourKpa(air.w, pKpa) / saturationKpa(air.dbC);
}

/** Eq. 33 above freezing, Eq. 35 (over ice) at or below it. */
export function wFromWetBulb(dbC: number, wbC: number, pKpa: number): number {
  if (wbC > 0) return humidityRatioWb(dbC, wbC, pKpa);
  const ws = saturationW(wbC, pKpa);
  return ((2830 - 0.24 * wbC) * ws - CP_AIR * (dbC - wbC)) / (2830 + CP_VAPOUR * dbC - 2.1 * wbC);
}

/** Eq. 32, kJ per kg of dry air. */
export function enthalpy(air: MoistAir): number {
  return CP_AIR * air.dbC + air.w * (HFG + CP_VAPOUR * air.dbC);
}

export function dbFromEnthalpy(h: number, w: number): number {
  return (h - HFG * w) / (CP_AIR + CP_VAPOUR * w);
}

/** Eq. 26, m³ per kg of dry air. */
export function specificVolume(air: MoistAir, pKpa: number): number {
  return (0.287042 * (air.dbC + 273.15) * (1 + 1.607858 * air.w)) / pKpa;
}

/** Humid specific heat, kJ/(kg dry air·K): what a degree of sensible change takes. */
export function humidHeat(w: number): number {
  return CP_AIR + CP_VAPOUR * w;
}

/** Root of an increasing function by halving, between lo and hi. */
function solve(f: (x: number) => number, lo: number, hi: number): number {
  let a = lo;
  let b = hi;
  for (let i = 0; i < 60; i += 1) {
    const m = (a + b) / 2;
    if (f(m) > 0) b = m;
    else a = m;
  }
  return (a + b) / 2;
}

export function dewPoint(w: number, pKpa: number): number {
  const pw = vapourKpa(Math.max(w, 1e-7), pKpa);
  return solve(t => saturationKpa(t) - pw, -100, 100);
}

export function wetBulb(air: MoistAir, pKpa: number): number {
  return solve(t => wFromWetBulb(air.dbC, t, pKpa) - air.w, dewPoint(air.w, pKpa) - 1, air.dbC + 0.001);
}

/** The dry bulb at which air of this moisture has the given relative humidity (0–1). */
export function dbAtRh(w: number, rh: number, pKpa: number): number {
  const pw = vapourKpa(Math.max(w, 1e-7), pKpa) / rh;
  return solve(t => saturationKpa(t) - pw, -100, 100);
}

/** Saturated air of a given enthalpy. */
export function saturatedAtEnthalpy(h: number, pKpa: number): number {
  return solve(t => enthalpy({ dbC: t, w: saturationW(t, pKpa) }) - h, -60, 90);
}

/**
 * A typed design condition as moist air: dry bulb with wet bulb, else with RH. Null without a dry bulb.
 * With a dry bulb alone the moisture is `fallbackW`, kept under saturation; null when there is none.
 */
export function stateOf(state: Partial<AirState> | undefined, pKpa: number, fallbackW?: number | null): MoistAir | null {
  if (state?.dbC == null) return null;
  const dbC = state.dbC;
  let w: number | null = null;
  if (state.wbC != null && state.wbC <= dbC) w = wFromWetBulb(dbC, state.wbC, pKpa);
  else if (state.rh != null) w = wFromRh(dbC, state.rh, pKpa);
  else if (fallbackW != null) w = Math.min(fallbackW, saturationW(dbC, pKpa));
  return w == null ? null : { dbC, w: Math.max(0, w) };
}

/** Adiabatic mixing of two streams by mass of dry air (Eqs. 42–44): enthalpy and moisture mix linearly. */
export function mix(a: MoistAir, massA: number, b: MoistAir, massB: number): MoistAir {
  const total = massA + massB;
  if (total <= 0) return a;
  const w = (a.w * massA + b.w * massB) / total;
  const h = (enthalpy(a) * massA + enthalpy(b) * massB) / total;
  return { dbC: dbFromEnthalpy(h, w), w };
}

/**
 * Apparatus dew point: where the coil's line from entering through leaving air meets the saturation curve.
 * Null when the line never meets it, so a coil alone cannot make that leaving air.
 */
export function apparatusDewPoint(entering: MoistAir, leaving: MoistAir, pKpa: number): { dbC: number; bypass: number } | null {
  const dt = entering.dbC - leaving.dbC;
  if (dt <= 0.01) return null;
  const slope = (entering.w - leaving.w) / dt;
  const gap = (t: number) => saturationW(t, pKpa) - (leaving.w + slope * (t - leaving.dbC));
  // Below the leaving air, the line runs down at `slope` while saturation falls; find where saturation crosses it.
  let hi = leaving.dbC;
  if (gap(hi) < 0) return null;
  let lo = hi;
  while (gap(lo) > 0) {
    lo -= 1;
    if (lo < -40) return null;
  }
  const adp = solve(t => gap(t), lo, hi);
  return { dbC: adp, bypass: (leaving.dbC - adp) / (entering.dbC - adp) };
}

/** Lines to draw a chart with: each a list of [dry bulb, W]. */
export function rhLine(rh: number, fromC: number, toC: number, pKpa: number, stepC = 0.5): [number, number][] {
  const out: [number, number][] = [];
  for (let t = fromC; t <= toC + 1e-9; t += stepC) out.push([t, wFromRh(t, rh, pKpa)]);
  return out;
}

/** A wet-bulb line from saturation to dry air, as far as `toC`. */
export function wetBulbLine(wbC: number, toC: number, pKpa: number): [number, number][] {
  const start: [number, number] = [wbC, saturationW(wbC, pKpa)];
  // Zero moisture: Eq. 33 with W = 0, solved for dry bulb.
  const ws = start[1];
  const dry = wbC > 0 ? wbC + ((HFG - 2.326 * wbC) * ws) / CP_AIR : wbC + ((2830 - 0.24 * wbC) * ws) / CP_AIR;
  const end = Math.min(toC, dry);
  return [start, [end, Math.max(0, wFromWetBulb(end, wbC, pKpa))]];
}

/** A line of constant enthalpy from saturation to dry air, as far as `toC`. */
export function enthalpyLine(h: number, toC: number, pKpa: number): [number, number][] {
  const t0 = saturatedAtEnthalpy(h, pKpa);
  const dry = h / CP_AIR;
  const end = Math.min(toC, dry);
  return [
    [t0, saturationW(t0, pKpa)],
    [end, Math.max(0, (h - CP_AIR * end) / (HFG + CP_VAPOUR * end))],
  ];
}

/** A line of constant specific volume from saturation to dry air. */
export function volumeLine(v: number, pKpa: number): [number, number][] {
  const tAt = (w: number) => (v * pKpa) / (0.287042 * (1 + 1.607858 * w)) - 273.15;
  const t0 = solve(t => tAt(saturationW(t, pKpa)) < t ? 1 : -1, -60, 90);
  return [
    [t0, saturationW(t0, pKpa)],
    [tAt(0), 0],
  ];
}
