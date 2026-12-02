/**
 * Air through a duct: velocity pressure, friction (Darcy and Colebrook), circular equivalents, and the size that holds
 * a friction rate. The forms of ASHRAE Fundamentals 2017 Ch. 21, Eqs. 8–10, 18–20, 24–25, in SI. Checked against its
 * Example 6 in tests/ductFriction.test.ts.
 */

/** Standard air, 0.075 lbm/ft³: the density ASHRAE's friction chart and examples use. */
export const STD_AIR_DENSITY = 0.075 * 16.018463;
/** Kinematic viscosity of standard air, m²/s (ASHRAE Eq. 21 gives Re = 8.56 D V for 40–100 °F air in IP units). */
export const STD_AIR_NU = 1.51e-5;
/** Absolute roughness, m, when the duct product states none: ASHRAE's medium-smooth class, 0.0003 ft. */
export const DEFAULT_ROUGHNESS_M = 0.0003 * 0.3048;

export const PA_PER_INWG = 249.0889;
export const M_PER_FT = 0.3048;
/** in. of water per 100 ft, in Pa/m. */
export const PAM_PER_INWG_100FT = PA_PER_INWG / (100 * M_PER_FT);

export interface DuctSection {
  shape: 'round' | 'rect';
  /** Diameter, or width, m. */
  widthM: number;
  /** Rectangular height, m. */
  heightM: number | null;
}

export function areaM2(duct: DuctSection): number {
  return duct.shape === 'rect' ? duct.widthM * (duct.heightM ?? duct.widthM) : (Math.PI * duct.widthM ** 2) / 4;
}

/** Hydraulic diameter, 4A/P (Eq. 24). */
export function hydraulicDiameterM(duct: DuctSection): number {
  if (duct.shape !== 'rect') return duct.widthM;
  const a = duct.widthM;
  const b = duct.heightM ?? duct.widthM;
  return (2 * a * b) / (a + b);
}

/** Circular equivalent of a rectangular duct: same flow, same friction (Huebscher, Eq. 25). */
export function circularEquivalentM(widthM: number, heightM: number): number {
  return (1.3 * (widthM * heightM) ** 0.625) / (widthM + heightM) ** 0.25;
}

/** Velocity pressure, Pa (Eq. 8). */
export function velocityPressurePa(velocityMs: number, density = STD_AIR_DENSITY): number {
  return (density * velocityMs * velocityMs) / 2;
}

/** Darcy friction factor from Colebrook (Eq. 19), solved by iteration; 64/Re when the flow is laminar (Re < 2300). */
export function frictionFactor(reynolds: number, roughnessM: number, diameterM: number): number {
  if (reynolds <= 0) return 0;
  if (reynolds < 2300) return 64 / reynolds;
  const relative = roughnessM / (3.7 * diameterM);
  let f = 0.02;
  for (let i = 0; i < 50; i += 1) {
    const next = (-2 * Math.log10(relative + 2.51 / (reynolds * Math.sqrt(f)))) ** -2;
    if (Math.abs(next - f) < 1e-12) return next;
    f = next;
  }
  return f;
}

export interface DuctFlowResult {
  velocityMs: number;
  /** Velocity pressure, Pa. */
  pvPa: number;
  reynolds: number;
  frictionFactor: number;
  /** Friction loss per length, Pa/m (Eq. 18). */
  frictionPaM: number;
}

/** Air of a flow through a duct section: velocity, velocity pressure, and friction per meter. */
export function ductFlow(duct: DuctSection, flowM3s: number, roughnessM = DEFAULT_ROUGHNESS_M, density = STD_AIR_DENSITY, nu = STD_AIR_NU): DuctFlowResult {
  const velocityMs = flowM3s / areaM2(duct);
  const dh = hydraulicDiameterM(duct);
  const reynolds = (velocityMs * dh) / nu;
  const f = frictionFactor(reynolds, roughnessM, dh);
  const pvPa = velocityPressurePa(velocityMs, density);
  return { velocityMs, pvPa, reynolds, frictionFactor: f, frictionPaM: (f / dh) * pvPa };
}

/**
 * The smallest size, of those offered, that keeps friction at or under the rate and velocity at or under the limit.
 * Sizes are tried from small to large; the largest is returned when none holds both.
 */
export function smallestHolding(
  sizes: readonly DuctSection[],
  flowM3s: number,
  maxFrictionPaM: number,
  maxVelocityMs: number,
  roughnessM = DEFAULT_ROUGHNESS_M,
): { size: DuctSection; result: DuctFlowResult; holds: boolean } | null {
  const sorted = [...sizes].sort((a, b) => areaM2(a) - areaM2(b));
  for (const size of sorted) {
    const result = ductFlow(size, flowM3s, roughnessM);
    if (result.frictionPaM <= maxFrictionPaM * 1.0001 && result.velocityMs <= maxVelocityMs * 1.0001) return { size, result, holds: true };
  }
  const last = sorted[sorted.length - 1];
  return last ? { size: last, result: ductFlow(last, flowM3s, roughnessM), holds: false } : null;
}
