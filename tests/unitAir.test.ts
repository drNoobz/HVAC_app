/**
 * The air through a unit: energy and moisture balance, typed conditions winning, and the supply the spaces need.
 * The formulas underneath are checked against ASHRAE's examples in psychrometrics.test.ts.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { isUnit } from '../src/domain/airUnits';
import { getProduct } from '../src/domain/catalog';
import { allAssemblies, allMaterials } from '../src/domain/constructionLibrary';
import { designLoads } from '../src/domain/designLoads';
import { enthalpy, humidHeat, HFG } from '../src/domain/psychrometrics';
import { createFullServiceProject } from '../src/domain/templates';
import type { PlacedEquipment, Project } from '../src/domain/types';
import { unitAir, unitLeaving, type SeasonAir } from '../src/domain/unitAir';
import { FAN_EFFICIENCY } from '../src/domain/ductDesign';
import { STD_AIR_DENSITY } from '../src/domain/ductFriction';
import { unitSections } from '../src/domain/airUnits';

function near(actual: number, expected: number, within: number, what: string) {
  assert.ok(Math.abs(actual - expected) <= within, `${what}: ${actual}, expected ${expected} ± ${within}`);
}

const project = createFullServiceProject();
const report = (of: Project) => designLoads(of, allAssemblies(), allMaterials());
const rtu = (of: Project) => of.equipment.find(item => item.catalogId === 'rtu-12')!;
const point = (season: SeasonAir, key: string) => season.points.find(entry => entry.key === key)!.air;
const withSections = (of: Project, item: PlacedEquipment, change: (sections: ReturnType<typeof unitSections>) => ReturnType<typeof unitSections>): Project => ({
  ...of,
  equipment: of.equipment.map(entry => (entry.id === item.id ? { ...entry, sections: change(unitSections(entry)) } : entry)),
});

test('every unit of the template has air at design', () => {
  for (const item of project.equipment.filter(entry => isUnit(getProduct(entry.catalogId)))) {
    const air = unitAir(project, item, report(project));
    assert.ok(air.cooling || air.heating, item.catalogId);
    assert.deepEqual(air.missing, [], item.catalogId);
  }
});

test('the rooftop: mixed air on the line between outdoor and return, coil load from enthalpy', () => {
  const cooling = unitAir(project, rtu(project), report(project)).cooling!;
  const outdoor = point(cooling, 'outdoor');
  const back = point(cooling, 'return');
  const mixed = point(cooling, 'mixed');
  const share = cooling.outdoorM3s / cooling.supplyM3s;
  near(mixed.w, outdoor.w * share + back.w * (1 - share), 1e-9, 'moisture mixes by mass');
  near(enthalpy(mixed), enthalpy(outdoor) * share + enthalpy(back) * (1 - share), 1e-6, 'energy mixes by mass');
  const coil = cooling.coil!;
  const mass = cooling.supplyM3s * 1.2 * (101.325 / 101.325) * (unitAir(project, rtu(project), report(project)).pKpa / 101.325);
  near(coil.totalW, mass * (enthalpy(coil.entering) - enthalpy(coil.leaving)) * 1000, 1, 'total');
  near(coil.sensibleW + coil.latentW, coil.totalW, 1e-6, 'parts');
});

test('the supply meets the spaces exactly when it is worked out', () => {
  const cooling = unitAir(project, rtu(project), report(project)).cooling!;
  near(cooling.delivered!.sensibleW, cooling.spaces!.sensibleW, 1, 'sensible');
  near(cooling.delivered!.latentW, cooling.spaces!.latentW, 1, 'latent');
  // The template moves more air than its spaces need, so drying it takes a deeper coil and reheat.
  assert.ok(cooling.reheatW > 0);
  const supply = point(cooling, 'supply');
  const offCoil = point(cooling, 'coil');
  const mass = cooling.supplyM3s * 1.2 * (unitAir(project, rtu(project), report(project)).pKpa / 101.325);
  near(cooling.reheatW, humidHeat(supply.w) * (supply.dbC - offCoil.dbC) * mass * 1000, 1, 'reheat');
  near(supply.w, offCoil.w, 1e-12, 'reheat adds no moisture');
});

test('at the airflow the spaces need, the supply leaves at 55 °F with less reheat', () => {
  const first = unitAir(project, rtu(project), report(project)).cooling!;
  const fitted = withSections(project, rtu(project), sections => sections.map(section => (section.kind === 'supply-fan' ? { ...section, flowM3s: first.needed!.supplyM3s } : section)));
  const cooling = unitAir(fitted, rtu(fitted), report(fitted)).cooling!;
  const supply = unitLeaving(cooling)!;
  near(supply.air.dbC, first.needed!.supplyC, 0.05, 'supply at the planning temperature');
  // 1,200 CFM of outdoor air in so little supply is wet: it still takes some reheat, but less.
  assert.ok(cooling.reheatW < first.reheatW);
  assert.ok(cooling.coil!.adp);
});

test('the template rooftop: its coil fits, and its hot-gas reheat coil warms the dried air back to the supply', () => {
  const cooling = unitAir(project, rtu(project), report(project)).cooling!;
  const reheater = unitSections(rtu(project)).find(section => section.kind === 'reheat-coil')!;
  assert.equal(reheater.medium, 'hot-gas');
  assert.equal(cooling.reheat?.sectionId, reheater.id);
  assert.ok(cooling.coil!.totalW <= cooling.coil!.capacityW!, `coil ${cooling.coil!.totalW} of ${cooling.coil!.capacityW}`);
  assert.ok(cooling.reheatW > 0 && cooling.reheatW <= reheater.capacityW!, `reheat ${cooling.reheatW} of ${reheater.capacityW}`);
  const supply = cooling.points.find(entry => entry.key === 'supply')!;
  assert.equal(supply.sectionId, reheater.id);
  // Reheated to what the spaces need, less what the fan after it adds.
  near(supply.air.dbC + cooling.fan!.heatK, cooling.spaces!.supply.dbC, 1e-9, 'reheated to what the spaces need');
  near(unitLeaving(cooling)!.air.dbC, cooling.spaces!.supply.dbC, 1e-9, 'leaving the unit');
  // With a reheat coil, reheat is the design: no warning about it.
  assert.ok(!cooling.warnings.some(line => line.includes('reheat')), cooling.warnings.join(' | '));
  assert.ok(cooling.notes.some(line => line.includes('reheat coil')));
});

test('without a reheat coil the same reheat is a warning', () => {
  const bare = withSections(project, rtu(project), sections => sections.filter(section => section.kind !== 'reheat-coil'));
  const cooling = unitAir(bare, rtu(bare), report(bare)).cooling!;
  const fitted = unitAir(project, rtu(project), report(project)).cooling!;
  assert.equal(cooling.reheat, null);
  // The same, but for the reheat coil's own loss: without it the fan works a little less and warms the air less.
  near(cooling.reheatW / fitted.reheatW, 1, 0.02, 'about the same reheat');
  near(cooling.coil!.totalW / fitted.coil!.totalW, 1, 0.01, 'about the same coil');
  assert.ok(cooling.warnings.some(line => line.includes('add a reheat coil')));
});

test('a reheat coil also warms a typed coil leaving condition, or to what is typed on it', () => {
  const typedCoil = withSections(project, rtu(project), sections =>
    sections.map(section => (section.kind === 'cooling-coil' ? { ...section, states: { cooling: { dbC: 11, wbC: null, rh: 0.95 } } } : section)),
  );
  const first = unitAir(typedCoil, rtu(typedCoil), report(typedCoil)).cooling!;
  near(unitLeaving(first)!.air.dbC, first.spaces!.supply.dbC, 1e-9, 'to the spaces');
  const typedBoth = withSections(typedCoil, rtu(typedCoil), sections =>
    sections.map(section => (section.kind === 'reheat-coil' ? { ...section, states: { cooling: { dbC: 15, wbC: null, rh: null } } } : section)),
  );
  const second = unitAir(typedBoth, rtu(typedBoth), report(typedBoth)).cooling!;
  const supply = second.points.find(entry => entry.key === 'supply')!;
  assert.equal(supply.from, 'typed');
  near(supply.air.dbC, 15, 1e-9, 'typed reheat');
  near(supply.air.w, point(second, 'coil').w, 1e-12, 'reheat adds no moisture');
  const mass = second.supplyM3s * 1.2 * (unitAir(typedBoth, rtu(typedBoth), report(typedBoth)).pKpa / 101.325);
  near(second.reheatW, humidHeat(supply.air.w) * (15 - 11) * mass * 1000, 1, 'reheat load');
});

test('a typed leaving condition wins over the worked one', () => {
  const typed = withSections(project, rtu(project), sections =>
    sections.filter(section => section.kind !== 'reheat-coil').map(section => (section.kind === 'cooling-coil' ? { ...section, states: { cooling: { dbC: 12.8, wbC: 12.2, rh: null } } } : section)),
  );
  const cooling = unitAir(typed, rtu(typed), report(typed)).cooling!;
  const coil = cooling.points.find(entry => entry.key === 'coil')!;
  assert.equal(coil.from, 'typed');
  near(coil.air.dbC, 12.8, 1e-9, 'dry bulb');
  assert.equal(cooling.reheatW, 0);
  // What that air does in the spaces follows from it.
  const room = point(cooling, 'room');
  const mass = cooling.supplyM3s * 1.2 * (unitAir(typed, rtu(typed), report(typed)).pKpa / 101.325);
  near(cooling.delivered!.latentW, (room.w - coil.air.w) * HFG * mass * 1000, 1, 'latent delivered');
});

test('without a supply airflow it is worked out at 55 °F, and heating moves the same air', () => {
  const unset = withSections(project, rtu(project), sections => sections.map(section => (section.kind === 'supply-fan' ? { ...section, flowM3s: null } : section)));
  const unit = { ...rtu(unset) };
  const product = getProduct(unit.catalogId)!;
  const saved = product.airflow;
  (product as { airflow?: unknown }).airflow = undefined;
  try {
    const air = unitAir(unset, unit, report(unset));
    assert.equal(air.cooling!.supplyFrom, 'worked');
    near(air.cooling!.supplyM3s, air.cooling!.needed!.supplyM3s, 1e-9, 'cooling');
    near(air.heating!.supplyM3s, air.cooling!.supplyM3s, 1e-9, 'heating');
  } finally {
    (product as { airflow?: unknown }).airflow = saved;
  }
});

test('make-up air is heated to 10 °F below the space', () => {
  const mau = project.equipment.find(item => item.catalogId === 'mau-40')!;
  const heating = unitAir(project, mau, report(project)).heating!;
  const room = unitAir(project, mau, report(project)).rooms[0];
  assert.ok(room);
  near(point(heating, 'coil').dbC, 70 / 1.8 - 32 / 1.8 - 10 / 1.8, 0.01, 'leaving');
  assert.equal(heating.spaces, null);
});

test('the supply fan warms the air after the coil, by its pressure over its efficiency', () => {
  const cooling = unitAir(project, rtu(project), report(project)).cooling!;
  const fan = cooling.fan!;
  assert.ok(fan.externalPa > 0 && fan.internalPa > 0);
  near(fan.heatK, fan.totalPa / (STD_AIR_DENSITY * 1006 * FAN_EFFICIENCY), 1e-9, 'fan heat');
  // The rooftop draws through its coils: the fan point comes after reheat, just before the space.
  const keys = cooling.points.map(entry => entry.key);
  assert.deepEqual(keys.slice(-3), ['supply', 'fan', 'room']);
  near(point(cooling, 'fan').dbC - point(cooling, 'supply').dbC, fan.heatK, 1e-9, 'temperature rise');
  near(point(cooling, 'fan').w, point(cooling, 'supply').w, 1e-12, 'no moisture');
});

test('make-up air: the fan before the burner warms the air it heats', () => {
  const mau = project.equipment.find(item => item.catalogId === 'mau-40')!;
  const heating = unitAir(project, mau, report(project)).heating!;
  const keys = heating.points.map(entry => entry.key);
  assert.ok(keys.indexOf('fan') < keys.indexOf('coil'));
  near(point(heating, 'fan').dbC - point(heating, 'outdoor').dbC, heating.fan!.heatK, 1e-9, 'blow-through');
});
