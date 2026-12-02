/**
 * Duct friction against ASHRAE Fundamentals 2017, Ch. 21: Example 6 (a 10 in. duct, 6 ft installed, 1000 cfm of
 * standard air), the velocity pressure of standard air (Eq. 9: 4005 fpm gives 1 in. of water), and circular
 * equivalents of rectangular ducts (Eq. 25, as in its Table 3).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { circularEquivalentM, ductFlow, frictionFactor, PA_PER_INWG, smallestHolding, velocityPressurePa, type DuctSection } from '../src/domain/ductFriction';

const IN = 0.0254;
const FT = 0.3048;
const CFM = 0.0004719474432;
const FPM = 0.00508;

function near(actual: number, expected: number, within: number, what: string) {
  assert.ok(Math.abs(actual - expected) <= within, `${what}: ${actual}, expected ${expected} ± ${within}`);
}

test('Example 6: 1000 cfm in a 10 in. duct runs at 1833 fpm', () => {
  const result = ductFlow({ shape: 'round', widthM: 10 * IN, heightM: null }, 1000 * CFM);
  near(result.velocityMs / FPM, 1833, 1, 'velocity');
});

test('Example 6: 6 ft of spiral duct (ε 0.0004 ft) loses 0.029 in. of water', () => {
  const result = ductFlow({ shape: 'round', widthM: 10 * IN, heightM: null }, 1000 * CFM, 0.0004 * FT);
  near((result.frictionPaM * 6 * FT) / PA_PER_INWG, 0.029, 0.0005, 'pressure loss');
});

test('Example 6: 6 ft of flexible duct fully stretched (ε 0.003 ft) loses 0.043 in. of water', () => {
  const result = ductFlow({ shape: 'round', widthM: 10 * IN, heightM: null }, 1000 * CFM, 0.003 * FT);
  near((result.frictionPaM * 6 * FT) / PA_PER_INWG, 0.043, 0.0005, 'pressure loss');
});

test('Eq. 9: standard air at 4005 fpm has a velocity pressure of 1 in. of water', () => {
  // 4005 and the 1097 it comes from are rounded constants.
  near(velocityPressurePa(4005 * FPM) / PA_PER_INWG, 1, 0.003, 'velocity pressure');
});

test('Colebrook: smooth and laminar limits', () => {
  near(frictionFactor(1000, 0, 0.3), 0.064, 1e-12, 'laminar 64/Re');
  // Smooth pipe at Re 1e5: about 0.018 (Moody).
  near(frictionFactor(1e5, 0, 0.3), 0.018, 0.0005, 'smooth');
});

test('Eq. 25: circular equivalents of 12 × 12 and 24 × 12 in. are 13.1 and 18.3 in.', () => {
  near(circularEquivalentM(12 * IN, 12 * IN) / IN, 13.1, 0.05, '12 × 12');
  near(circularEquivalentM(24 * IN, 12 * IN) / IN, 18.3, 0.05, '24 × 12');
});

test('a rectangular duct and its circular equivalent lose about the same per foot', () => {
  const rect = ductFlow({ shape: 'rect', widthM: 24 * IN, heightM: 12 * IN }, 2000 * CFM);
  const round = ductFlow({ shape: 'round', widthM: circularEquivalentM(24 * IN, 12 * IN), heightM: null }, 2000 * CFM);
  near(rect.frictionPaM / round.frictionPaM, 1, 0.03, 'ratio');
});

test('the smallest size that holds a friction rate', () => {
  const sizes: DuctSection[] = [8, 9, 10, 12, 13, 14, 16].map(d => ({ shape: 'round', widthM: d * IN, heightM: null }));
  const rate = (0.1 * PA_PER_INWG) / (100 * FT);
  const pick = smallestHolding(sizes, 1000 * CFM, rate, 1500 * FPM)!;
  assert.ok(pick.holds);
  assert.ok(pick.result.frictionPaM <= rate);
  // One size smaller would not hold it.
  const index = sizes.findIndex(size => size.widthM === pick.size.widthM);
  assert.ok(index > 0 && ductFlow(sizes[index - 1], 1000 * CFM).frictionPaM > rate);
  // 1000 cfm: 13 in. runs at about 0.13 in./100 ft, 14 in. at about 0.09, as on ASHRAE's friction chart.
  near(pick.size.widthM / IN, 14, 0.01, 'size');
});
