/**
 * The ducts of the template worked out: each run's loss adds up, the worst path is the one that loses most, equal
 * friction picks the smallest size that holds the rate, and a unit's fan works against its supply and inlet paths.
 * The friction underneath is checked against ASHRAE's Example 6 in ductFriction.test.ts.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { unitFlows } from '../src/domain/airUnits';
import { DESIGN_FRICTION_PAM, ductDesign, fanPressure, roughnessOf } from '../src/domain/ductDesign';
import { ductFlow } from '../src/domain/ductFriction';
import { ductFlows } from '../src/domain/ducts';
import { getDuctProduct } from '../src/domain/ductCatalog';
import { createFullServiceProject } from '../src/domain/templates';
import type { Project } from '../src/domain/types';

function near(actual: number, expected: number, within: number, what: string) {
  assert.ok(Math.abs(actual - expected) <= within, `${what}: ${actual}, expected ${expected} ± ${within}`);
}

const project = createFullServiceProject();
const design = ductDesign(project);
const rtu = project.equipment.find(item => item.catalogId === 'rtu-12')!;

test('every run with air in it is worked out, and its parts add up', () => {
  const flows = ductFlows(project);
  for (const [id, flow] of flows.runs) {
    if (!flow.flowM3s) continue;
    const run = design.runs.get(id);
    assert.ok(run, id);
    near(run.totalPa, run.frictionPa + run.fittingsPa + run.terminalPa, 1e-9, 'parts');
    near(run.flowM3s, flow.flowM3s, 1e-12, 'flow');
    assert.ok(run.lengthM > 0 && run.frictionPa > 0);
  }
});

test('the worst path runs from the port to a terminal, and adds up its runs', () => {
  for (const port of design.ports.filter(entry => entry.equipmentId === rtu.id)) {
    assert.ok(port.terminalId, port.portId);
    const sum = port.runIds.reduce((total, id) => total + design.runs.get(id)!.totalPa, 0);
    near(port.worstPa, sum, 1e-9, 'path');
    for (const id of port.runIds) assert.ok(design.runs.get(id)!.totalPa <= port.worstPa);
  }
  const supply = design.ports.find(entry => entry.equipmentId === rtu.id && entry.service === 'supply')!;
  const terminal = project.equipment.find(item => item.id === supply.terminalId)!;
  assert.equal(terminal.catalogId.startsWith('diff'), true);
});

test('equal friction: the smallest catalogue size that holds the rate', () => {
  let checked = 0;
  for (const [id, entry] of design.runs) {
    const run = project.ducts!.find(item => item.id === id)!;
    const sizes = getDuctProduct(run.catalogId)?.sizes;
    if (!entry.sized || !sizes || !entry.sized.holds) continue;
    assert.ok(entry.sized.air.frictionPaM <= DESIGN_FRICTION_PAM * 1.0001);
    assert.ok(entry.sized.air.velocityMs <= entry.sized.limitMs * 1.0001);
    const smaller = sizes.filter(size => size.widthM < entry.sized!.section.widthM - 1e-6).sort((a, b) => b.widthM - a.widthM)[0];
    if (smaller) {
      const air = ductFlow({ shape: 'round', widthM: smaller.widthM, heightM: null }, entry.flowM3s, roughnessOf(run));
      assert.ok(air.frictionPaM > DESIGN_FRICTION_PAM || air.velocityMs > entry.sized.limitMs, `${id}: a smaller size holds too`);
    }
    checked += 1;
  }
  assert.ok(checked > 10);
});

test('the rooftop fan works against its supply path, its worse inlet path and its sections', () => {
  const fan = fanPressure(project, rtu, design, unitFlows(rtu).supply)!;
  const supply = design.ports.find(entry => entry.equipmentId === rtu.id && entry.service === 'supply')!;
  const inlet = Math.max(...design.ports.filter(entry => entry.equipmentId === rtu.id && (entry.service === 'return' || entry.service === 'outdoor')).map(entry => entry.worstPa));
  near(fan.externalPa, supply.worstPa + inlet, 1e-9, 'external');
  near(fan.totalPa, fan.externalPa + fan.internalPa, 1e-9, 'total');
  // A filter, a cooling coil, a reheat coil, a heating coil and a mixing box.
  assert.equal(fan.internal.length, 5);
});

test('sizes applied: every run then holds the rate or its velocity limit', () => {
  const applied: Project = {
    ...project,
    ducts: project.ducts!.map(run => {
      const sized = design.runs.get(run.id)?.sized;
      return sized && sized.holds ? { ...run, widthM: sized.section.widthM, heightM: sized.section.heightM } : run;
    }),
  };
  const again = ductDesign(applied);
  for (const [id, entry] of again.runs) {
    if (!design.runs.get(id)?.sized?.holds) continue;
    assert.ok(entry.air.frictionPaM <= DESIGN_FRICTION_PAM * 1.0001, id);
    // Sizing again changes nothing.
    near(entry.sized!.section.widthM, design.runs.get(id)!.sized!.section.widthM, 1e-9, 'stable');
  }
});
