import type { UnitSystem } from './types';

export const METERS_PER_FOOT = 0.3048;
/** 1 ft³/min in m³/s. */
export const M3S_PER_CFM = 0.028316846592 / 60;
/** 1 Btu/h in watts. */
export const WATTS_PER_BTU_H = 0.29307107;

export function lengthUnit(system: UnitSystem): string {
  return system === 'IP' ? 'ft' : 'm';
}

export function flowUnit(system: UnitSystem): string {
  return system === 'IP' ? 'CFM' : 'L/s';
}

export function powerUnit(system: UnitSystem): string {
  return system === 'IP' ? 'Btu/h' : 'kW';
}

export function mToLength(meters: number, system: UnitSystem): number {
  return system === 'IP' ? meters / METERS_PER_FOOT : meters;
}

export function lengthToM(value: number, system: UnitSystem): number {
  return system === 'IP' ? value * METERS_PER_FOOT : value;
}

export function formatNumber(value: number, digits = 3): string {
  if (!Number.isFinite(value)) return '';
  const factor = 10 ** digits;
  return String(Math.round(value * factor) / factor);
}

// One formatter per pattern: `toLocaleString` with options builds a new one on every call, which is slow on a busy plan.
const formatters = new Map<string, Intl.NumberFormat>();
/** An en-US number formatter for these decimals, kept. */
export function numberFormat(maximumFractionDigits: number, minimumFractionDigits = 0): Intl.NumberFormat {
  const key = `${maximumFractionDigits}:${minimumFractionDigits}`;
  let format = formatters.get(key);
  if (!format) {
    format = new Intl.NumberFormat('en-US', { maximumFractionDigits, minimumFractionDigits });
    formatters.set(key, format);
  }
  return format;
}

/** To read, not to edit: 58,168. A field shows `formatNumber`, so that what is in it can be typed over. */
export function showNumber(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return '';
  return numberFormat(digits).format(Math.round(value * 10 ** digits) / 10 ** digits || 0);
}

/** What was typed in a field, with or without thousands commas. NaN when it is no number. */
export function readNumber(text: string): number {
  const bare = text.trim().replace(/,(?=\d{3}(\D|$))/g, '');
  return bare === '' ? Number.NaN : Number(bare);
}

/** "1 space", "3 spaces". */
export function plural(count: number, one: string, many = `${one}s`): string {
  return `${showNumber(count)} ${count === 1 ? one : many}`;
}

/** Decimals that mean something: a hundredth of a foot, a millimetre. */
export function lengthDigits(system: UnitSystem): number {
  return system === 'IP' ? 2 : 3;
}

export function formatLength(meters: number, system: UnitSystem, digits = lengthDigits(system)): string {
  return `${showNumber(mToLength(meters, system), digits)} ${lengthUnit(system)}`;
}

export function formatArea(squareMeters: number, system: UnitSystem): string {
  if (system === 'IP') return `${showNumber(squareMeters * 10.7639104167)} ft²`;
  return `${showNumber(squareMeters, 1)} m²`;
}

export function formatFlow(m3s: number, system: UnitSystem): string {
  if (system === 'IP') return `${showNumber(m3s / M3S_PER_CFM)} CFM`;
  return `${showNumber(m3s * 1000, 1)} L/s`;
}

export function formatPower(watts: number, system: UnitSystem): string {
  if (system === 'IP') return `${showNumber(watts / WATTS_PER_BTU_H)} Btu/h`;
  return `${showNumber(watts / 1000, 2)} kW`;
}

/** Water vapour. */
export function formatMoisture(gramsPerHour: number, system: UnitSystem): string {
  return system === 'IP' ? `${showNumber(gramsPerHour / 453.59237, 2)} lb/h` : `${showNumber(gramsPerHour / 1000, 2)} kg/h`;
}

/** A small flow of a gas, such as the CO₂ of people. */
export function formatGas(litresPerSecond: number, system: UnitSystem): string {
  return system === 'IP' ? `${showNumber(litresPerSecond * CFM_PER_LS, 2)} CFM` : `${showNumber(litresPerSecond, 3)} L/s`;
}

/** 1 L/s in CFM. */
export const CFM_PER_LS = 0.001 / M3S_PER_CFM;

export function tempUnit(system: UnitSystem): string {
  return system === 'IP' ? '°F' : '°C';
}

export function cToTemp(celsius: number, system: UnitSystem): number {
  return system === 'IP' ? celsius * 1.8 + 32 : celsius;
}

export function tempToC(value: number, system: UnitSystem): number {
  return system === 'IP' ? (value - 32) / 1.8 : value;
}

/** To read: 75 °F, 23.9 °C. */
export function formatTemp(celsius: number, system: UnitSystem, digits = system === 'IP' ? 0 : 1): string {
  return `${showNumber(cToTemp(celsius, system), digits)} ${tempUnit(system)}`;
}

/** Moisture in air, from kg of water per kg of dry air: grains per pound, or grams per kilogram. */
export function formatHumidityRatio(w: number, system: UnitSystem): string {
  return system === 'IP' ? `${showNumber(w * 7000)} gr/lb` : `${showNumber(w * 1000, 1)} g/kg`;
}

/** Air pressure: inches of water (0.37 in. w.c.), or pascals. */
export function formatPressure(pascals: number, system: UnitSystem): string {
  // Small losses (a short run) keep one more digit, so they do not read as nothing.
  const small = Math.abs(pascals) < 0.1 * 249.0889;
  return system === 'IP' ? `${showNumber(pascals / 249.0889, small ? 3 : 2)} in. w.c.` : `${showNumber(pascals, Math.abs(pascals) < 10 ? 1 : 0)} Pa`;
}

/** Friction per length: inches of water per 100 ft, or pascals per meter. */
export function formatFriction(pascalsPerMeter: number, system: UnitSystem): string {
  return system === 'IP' ? `${showNumber(pascalsPerMeter / (249.0889 / 30.48), 3)} in./100 ft` : `${showNumber(pascalsPerMeter, 2)} Pa/m`;
}

/** Air speed: feet a minute, or meters a second. */
export function formatSpeed(metersPerSecond: number, system: UnitSystem): string {
  return system === 'IP' ? `${showNumber(metersPerSecond / 0.00508)} fpm` : `${showNumber(metersPerSecond, 1)} m/s`;
}

/** What the mouse snaps to: 3 in, or 5 cm. */
export function snapStepM(system: UnitSystem): number {
  return system === 'IP' ? METERS_PER_FOOT / 4 : 0.05;
}

/** To the nearest step, counted from `from`: what is drawn or moved from a place off the grid still gets a round length. */
export function snapTo(value: number, stepM: number, from = 0): number {
  return from + Math.round((value - from) / stepM) * stepM;
}
