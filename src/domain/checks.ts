import { getProduct } from './catalog';
import { outdatedItems, type ItemSet } from './itemStore';
import { designFlow, placedPorts, portRole, unitFlows, unitSections } from './airUnits';
import { pointName } from './controlCatalog';
import { ductPointAt, pointUnit, roomsServed } from './controlDrops';
import { isLiquidLoop, isPiped } from './controls';
import { siteMissing, siteOf } from './climate';
import { getDuctProduct, streamFor } from './ductCatalog';
import { DUCT_SERVICE_LABEL, ductAreaM2, ductFlows, ductSizeLabel, ductViewOf, equipmentPortHits, isOpenEnd, openPorts } from './ducts';
import { formatFlow, formatLength, formatPower, formatTemp } from './units';
import { planningIssues } from './issues';
import { getLoadProduct, isFixtureLoad } from './loadCatalog';
import { hoodOver } from './loads';
import type { DuctService, PlacedEquipment, Project, Selection } from './types';
import { isOccupiedUse } from './spaceUses';
import { capacityGroups } from './capacity';
import { unitAir } from './unitAir';
import { whenLabel } from './designLoads';
import { clashHopper, HEADROOM_M, sceneChecks, type DuctClash, type LowDuct, type SceneChecks } from './clashes';
import { allAssemblies, allMaterials } from './constructionLibrary';
import { designLoads } from './designLoads';
import { roomAtPoint } from './projectOps';
import { equipmentTag, terminalService } from './tags';
import { outdoorOpening, isTransferGrille } from './airColors';
import { buildingAir, spaceAirState, ventilation } from './ventilation';

export type BuildStep = 'spaces' | 'fixtures' | 'loads' | 'systems' | 'controls' | 'check';

export type CheckFix =
  | { kind: 'select' }
  | { kind: 'duct'; catalogId: string; systemId: string; service: DuctService }
  /** Lower `runId` under `otherId` where they cross, at plan point x, y. */
  | { kind: 'hop'; runId: string; otherId: string; x: number; y: number }
  /** Take the databases' newer data for these items. */
  | { kind: 'items'; items: ItemSet }
  /** This item belongs to the space it stands in. */
  | { kind: 'room'; equipmentId: string; roomId: string }
  /** A thermostat for this unit, in a space it serves. */
  | { kind: 'thermostat'; equipmentId: string };

export interface CheckIssue {
  id: string;
  step: Exclude<BuildStep, 'check'>;
  severity: 'error' | 'warning' | 'planning';
  message: string;
  selection: Selection | null;
  fix: CheckFix;
  fixLabel: string;
}


/** The phase that owns a placed item: fixtures have one of their own when it is on. */
export function phaseOfLoad(project: Project, loadId: string): 'fixtures' | 'loads' {
  return project.fixturesPhase && isFixtureLoad(loadId) ? 'fixtures' : 'loads';
}

export function stepForSelection(project: Project, selection: Selection): Exclude<BuildStep, 'check'> | null {
  switch (selection.kind) {
    case 'room':
    case 'surface':
    case 'interface':
    case 'opening':
    case 'wallRun':
    case 'wallOpening':
    case 'outdoor':
      return 'spaces';
    case 'load':
      return phaseOfLoad(project, (project.loads ?? []).find(item => item.id === selection.id)?.loadId ?? '');
    case 'site':
      return 'loads';
    case 'equipment':
    case 'system':
    case 'loop':
    case 'section':
    case 'unit-duct':
    case 'duct':
      return 'systems';
    case 'point':
      return 'controls';
    default:
      return null;
  }
}

function equipmentName(project: Project, id: string): string {
  const item = project.equipment.find(entry => entry.id === id);
  const product = item ? getProduct(item.catalogId) : undefined;
  return product?.model ?? 'Equipment';
}

/** Planning checks grouped by build step. Geometry rows come from the ThermoNode validator. */
export function buildChecks(
  project: Project,
  geometry: { id: string; severity: 'error' | 'warning'; message: string; selection: Selection | null }[],
  /** What its 3D scene shows, when it is already known (the views draw clashes too). */
  scene: SceneChecks = sceneChecks(project),
): CheckIssue[] {
  const issues: CheckIssue[] = [];
  for (const row of geometry) {
    issues.push({ ...row, step: 'spaces', fix: { kind: 'select' }, fixLabel: 'Show' });
  }
  for (const row of planningIssues(project)) {
    issues.push({
      id: row.id,
      step: row.id.startsWith('hood-') ? 'systems' : 'spaces',
      severity: row.severity ?? 'planning',
      message: row.message,
      selection: row.selection,
      fix: { kind: 'select' },
      fixLabel: 'Show',
    });
  }
  const missingSite = siteMissing(siteOf(project));
  if (project.rooms.length > 0 && missingSite.length > 0) {
    issues.push({
      id: 'site-climate',
      step: 'loads',
      severity: 'planning',
      message: `Site and climate is missing ${missingSite.join(', ')}.`,
      selection: { kind: 'site' },
      fix: { kind: 'select' },
      fixLabel: 'Show',
    });
  }
  const { heatingDbC, coolingDbC } = siteOf(project);
  if (heatingDbC != null && coolingDbC != null && heatingDbC >= coolingDbC) {
    issues.push({
      id: 'site-temperatures',
      step: 'loads',
      severity: 'warning',
      message: 'The heating design temperature is not below the cooling one. Check Site and climate.',
      selection: { kind: 'site' },
      fix: { kind: 'select' },
      fixLabel: 'Show',
    });
  }
  const loads = project.loads ?? [];
  for (const room of project.rooms) {
    if (!isOccupiedUse(room.use)) continue;
    const hasPeople = loads.some(item => item.roomId === room.id && getLoadProduct(item.loadId)?.category === 'people');
    if (!hasPeople) {
      issues.push({
        id: `people-${room.id}`,
        step: 'loads',
        severity: 'planning',
        message: `${room.name} has no occupants.`,
        selection: { kind: 'room', id: room.id },
        fix: { kind: 'select' },
        fixLabel: 'Show',
      });
    }
  }
  for (const item of loads) {
    const product = getLoadProduct(item.loadId);
    if (!product) {
      issues.push({ id: `load-missing-${item.id}`, step: 'loads', severity: 'warning', message: 'A load refers to a Catalogue item that no longer exists.', selection: { kind: 'load', id: item.id }, fix: { kind: 'select' }, fixLabel: 'Show' });
      continue;
    }
    if (product.basis !== 'area' && item.quantity <= 0) {
      issues.push({ id: `load-count-${item.id}`, step: phaseOfLoad(project, item.loadId), severity: 'warning', message: `${product.name} has a quantity of ${item.quantity}, so it adds nothing.`, selection: { kind: 'load', id: item.id }, fix: { kind: 'select' }, fixLabel: 'Show' });
    }
    if (!item.roomId) {
      issues.push({ id: `load-room-${item.id}`, step: phaseOfLoad(project, item.loadId), severity: 'warning', message: `${product.name} is outside every space.`, selection: { kind: 'load', id: item.id }, fix: { kind: 'select' }, fixLabel: 'Show' });
    }
    if (product.hooded === true && product.category === 'cooking' && !hoodOver(project, item)) {
      issues.push({
        id: `load-hood-${item.id}`,
        step: 'loads',
        severity: 'warning',
        message: `${product.name} uses hooded values but is not under a hood. Convective heat, latent heat${product.fuel === 'gas' ? ', and combustion products' : ''} would enter the space.`,
        selection: { kind: 'load', id: item.id },
        fix: { kind: 'select' },
        fixLabel: 'Show',
      });
    }
  }
  // Items and ducts with no system, or one that was deleted, are listed under "Not in a system" in the tree.
  const systemIds = new Set(project.systems.map(system => system.id));
  for (const item of project.equipment) {
    const product = getProduct(item.catalogId);
    if (!product || (item.systemId && systemIds.has(item.systemId)) || placedPorts(item).length === 0) continue;
    issues.push({
      id: `eq-system-${item.id}`,
      step: 'systems',
      severity: 'planning',
      message: `${equipmentTag(item)} (${product.model}) is not in a system.`,
      selection: { kind: 'equipment', id: item.id },
      fix: { kind: 'select' },
      fixLabel: 'Assign',
    });
  }
  // Roof and ground units may stand outside. What hangs from a ceiling needs a space: its was deleted, or it was moved out.
  const roomIds = new Set(project.rooms.map(room => room.id));
  for (const item of project.equipment) {
    const product = getProduct(item.catalogId);
    if (product?.mount !== 'ceiling' || (item.roomId && roomIds.has(item.roomId))) continue;
    const room = roomAtPoint(project.rooms, item.xM, item.yM);
    issues.push({
      id: `eq-room-${item.id}`,
      step: 'systems',
      severity: 'planning',
      message: room ? `${equipmentTag(item)} stands in ${room.name} but belongs to no space.` : `${equipmentTag(item)} is in no space. Move it into one.`,
      selection: { kind: 'equipment', id: item.id },
      fix: room ? { kind: 'room', equipmentId: item.id, roomId: room.id } : { kind: 'select' },
      fixLabel: room ? `Put in ${room.name}` : 'Show',
    });
  }
  for (const run of project.ducts ?? []) {
    if (systemIds.has(run.systemId)) continue;
    issues.push({
      id: `duct-system-${run.id}`,
      step: 'systems',
      severity: 'planning',
      message: `${DUCT_SERVICE_LABEL[run.service]} duct (${ductSizeLabel(run, project.units)}) is not in a system.`,
      selection: { kind: 'duct', id: run.id },
      fix: { kind: 'select' },
      fixLabel: 'Assign',
    });
  }
  for (const hit of openPorts(project)) {
    const item = project.equipment.find(entry => entry.id === hit.equipmentId);
    const system = item?.systemId ? project.systems.find(entry => entry.id === item.systemId) : undefined;
    if (!item || !system || !streamFor(system.kind, hit.service)) continue;
    issues.push({
      id: `port-${hit.equipmentId}-${hit.portId}`,
      step: 'systems',
      severity: 'planning',
      message: `${equipmentName(project, hit.equipmentId)} ${hit.portId} port has no ${DUCT_SERVICE_LABEL[hit.service].toLowerCase()} duct.`,
      selection: { kind: 'equipment', id: item.id },
      fix: { kind: 'select' },
      fixLabel: 'Show',
    });
  }
  issues.push(...airIssues(project), ...ventilationIssues(project), ...intakeIssues(project));
  issues.push(...clashIssues(project, scene.clashes), ...lowDuctIssues(project, scene.low), ...capacityIssues(project), ...unitAirIssues(project), ...tagIssues(project));
  issues.push(...controlIssues(project));
  return issues;
}

/** Coil piping and controls: loops, valves, and tags. Coil performance is left to the solver. */
function controlIssues(project: Project): CheckIssue[] {
  const issues: CheckIssue[] = [];
  const loops = project.plantLoops ?? [];
  const tags = new Map<string, number>();
  const sameTag = new Map<string, Selection>();
  const count = (tag: string, show: Selection) => {
    const key = tag.trim().toUpperCase();
    if (key) sameTag.set(key, show);
    if (key) tags.set(key, (tags.get(key) ?? 0) + 1);
  };
  for (const item of project.equipment) {
    const product = getProduct(item.catalogId);
    if (!product?.unit) continue;
    const sections = unitSections(item);
    for (const section of sections) {
      for (const valve of section.valves ?? []) count(valve.tag, { kind: 'section', equipmentId: item.id, id: section.id });
      if (section.kind !== 'cooling-coil' && section.kind !== 'heating-coil' && section.kind !== 'reheat-coil') continue;
      const name = `${section.kind === 'cooling-coil' ? 'Cooling' : section.kind === 'reheat-coil' ? 'Reheat' : 'Heating'} coil on ${product.model}`;
      const show = { kind: 'equipment' as const, id: item.id };
      // A DX coil without a loop is the unit's own refrigerant circuit, as on a packaged rooftop.
      if (isPiped(section.medium) && section.medium !== 'dx' && !section.loopId) {
        issues.push({ id: `coil-loop-${item.id}-${section.id}`, step: 'systems', severity: 'planning', message: `${name} is not piped to a plant loop.`, selection: show, fix: { kind: 'select' }, fixLabel: 'Show' });
        continue;
      }
      const loop = loops.find(entry => entry.id === section.loopId);
      if (loop && isLiquidLoop(loop) && !(section.valves ?? []).some(valve => valve.kind === 'two-way' || valve.kind === 'three-way')) {
        issues.push({ id: `coil-valve-${item.id}-${section.id}`, step: 'controls', severity: 'planning', message: `${name} has no 2-way or 3-way control valve.`, selection: { kind: 'section', equipmentId: item.id, id: section.id }, fix: { kind: 'select' }, fixLabel: 'Show' });
      }
    }
  }
  for (const point of project.controlPoints ?? []) {
    count(point.tag, { kind: 'point', id: point.id });
    const show = { kind: 'point' as const, id: point.id };
    if (point.location.kind === 'room' && !point.location.equipmentId)
      issues.push({ id: `point-unit-${point.id}`, step: 'controls', severity: 'planning', message: `${pointName(point)} ${point.tag} is not tied to a unit.`, selection: show, fix: { kind: 'select' }, fixLabel: 'Show' });
    if (point.location.kind === 'duct' && !ductPointAt(project, point)?.run)
      issues.push({ id: `point-duct-${point.id}`, step: 'controls', severity: 'warning', message: `${pointName(point)} ${point.tag} is not on a duct any more.`, selection: show, fix: { kind: 'select' }, fixLabel: 'Show' });
  }
  // A unit that heats or cools needs something to read: in a space it serves, in its ducts, or in its own airstream.
  for (const item of project.equipment) {
    if (!getProduct(item.catalogId)?.unit || !unitSections(item).some(section => section.kind === 'cooling-coil' || section.kind === 'heating-coil')) continue;
    if ((project.controlPoints ?? []).some(point => point.sensor === 'temperature' && pointUnit(project, point)?.id === item.id)) continue;
    const canAdd = roomsServed(project, item).length > 0;
    issues.push({
      id: `unit-sensor-${item.id}`,
      step: 'controls',
      severity: 'planning',
      message: `${equipmentTag(item)} has no thermostat or temperature sensor.`,
      selection: { kind: 'equipment', id: item.id },
      fix: canAdd ? { kind: 'thermostat', equipmentId: item.id } : { kind: 'select' },
      fixLabel: canAdd ? 'Add thermostat' : 'Show',
    });
  }
  for (const [tag, uses] of tags) {
    if (uses < 2) continue;
    issues.push({ id: `tag-${tag}`, step: 'controls', severity: 'warning', message: `Control tag ${tag} is used ${uses} times.`, selection: sameTag.get(tag) ?? null, fix: { kind: 'select' }, fixLabel: 'Show' });
  }
  return issues;
}

/**
 * Clashes in the 3D model: two ducts that overlap, or a duct through equipment it does not serve. Ducts are drawn
 * top-aligned under the ceiling, so two runs that cross in plan usually meet at the same height. A duct clash offers
 * Hop under, which lowers the smaller duct under the other at the crossing.
 */
function clashIssues(project: Project, clashes: readonly DuctClash[]): CheckIssue[] {
  const ducts = project.ducts ?? [];
  if (ducts.length === 0) return [];
  const runs = new Map(ducts.map(run => [run.id, run]));
  const ductName = (id: string) => {
    const run = runs.get(id)!;
    const system = project.systems.find(item => item.id === run.systemId);
    const label = system ? streamFor(system.kind, run.service)?.label ?? DUCT_SERVICE_LABEL[run.service] : DUCT_SERVICE_LABEL[run.service];
    return `${label} duct ${ductSizeLabel(run, project.units)}`;
  };
  return clashes.map(clash => {
    const [x, y, z] = clash.at;
    const room = roomAtPoint(project.rooms.filter(item => z >= item.zM - 0.05 && z <= item.zM + item.heightM + 0.6), x, y);
    const where = room ? `${room.name}: ` : '';
    if (clash.kind === 'duct') {
      const hop = clashHopper(project, clash);
      return {
        id: `clash-${clash.runId}-${clash.otherId}`,
        step: 'systems' as const,
        severity: 'warning' as const,
        message: `${where}${ductName(hop.runId)} clashes with ${ductName(hop.otherId)}. Hop under lowers the first where they cross, or reroute one.`,
        selection: { kind: 'duct' as const, id: hop.runId },
        fix: { kind: 'hop' as const, runId: hop.runId, otherId: hop.otherId, x, y },
        fixLabel: 'Hop under',
      };
    }
    return {
      id: `clash-${clash.runId}-${clash.otherId}`,
      step: 'systems' as const,
      severity: 'warning' as const,
      message: `${where}${ductName(clash.runId)} passes through ${equipmentName(project, clash.otherId)}. Reroute the duct or move the equipment.`,
      selection: { kind: 'duct' as const, id: clash.runId },
      fix: { kind: 'select' as const },
      fixLabel: 'Show',
    };
  });
}

const FPM = 0.00508;

/** Network checks: open ends, unit airflow against its terminals, duct velocity, and building air balance. */
function airIssues(project: Project): CheckIssue[] {
  const issues: CheckIssue[] = [];
  const units = project.units;
  const flows = ductFlows(project);
  for (const run of project.ducts ?? []) {
    if (ductViewOf(run) !== 'plan') continue;
    const system = project.systems.find(item => item.id === run.systemId);
    const label = system ? streamFor(system.kind, run.service)?.label ?? DUCT_SERVICE_LABEL[run.service] : DUCT_SERVICE_LABEL[run.service];
    const open = [run.start, run.end].filter(isOpenEnd).length;
    if (open > 0) {
      issues.push({
        id: `duct-open-${run.id}`,
        step: 'systems',
        severity: 'planning',
        message: `${label} duct has ${open === 2 ? 'two open ends' : 'an open end'}. End it at a terminal, a unit port, or another run.`,
        selection: { kind: 'duct', id: run.id },
        fix: { kind: 'select' },
        fixLabel: 'Show',
      });
    }
    const flow = flows.runs.get(run.id)?.flowM3s;
    const product = getDuctProduct(run.catalogId);
    if (flow != null && flow > 0) {
      const velocity = flow / ductAreaM2(run);
      if (product?.group === 'Grease' && velocity < 500 * FPM) {
        issues.push({
          id: `duct-grease-${run.id}`,
          step: 'systems',
          severity: 'warning',
          message: `Grease duct velocity is ${Math.round(velocity / FPM)} fpm. NFPA 96 asks for at least 500 fpm; use a smaller duct.`,
          selection: { kind: 'duct', id: run.id },
          fix: { kind: 'select' },
          fixLabel: 'Show',
        });
      } else if (product?.group !== 'Grease' && velocity > 2000 * FPM) {
        issues.push({
          id: `duct-fast-${run.id}`,
          step: 'systems',
          severity: 'planning',
          message: `${label} duct runs at ${Math.round(velocity / FPM)} fpm for ${formatFlow(flow, units)}. Low-pressure duct is usually kept under about 1,500–2,000 fpm.`,
          selection: { kind: 'duct', id: run.id },
          fix: { kind: 'select' },
          fixLabel: 'Show',
        });
      }
    }
  }
  for (const source of flows.sources) {
    if (source.portM3s == null || source.terminals === 0 || source.partial) continue;
    const gap = Math.abs(source.terminalsM3s - source.portM3s);
    if (gap <= source.portM3s * 0.1) continue;
    const item = project.equipment.find(entry => entry.id === source.equipmentId);
    const product = item ? getProduct(item.catalogId) : undefined;
    issues.push({
      id: `air-balance-${source.equipmentId}-${source.portId}`,
      step: 'systems',
      severity: 'warning',
      message: `${product?.model ?? 'Unit'} ${source.portId} is set to ${formatFlow(source.portM3s, units)}, but ${source.terminals === 1 ? 'its terminal takes' : `its ${source.terminals} terminals add up to`} ${formatFlow(source.terminalsM3s, units)}.`,
      selection: { kind: 'equipment', id: source.equipmentId },
      fix: { kind: 'select' },
      fixLabel: 'Show',
    });
  }
  // Imported products keep the data they had when they were placed until the user takes the database's newer data.
  const newer = outdatedItems(project);
  const owner = (item: { database?: { id: string; name: string } }) => item.database?.name ?? 'a database';
  for (const name of new Set([...newer.products, ...newer.materials, ...newer.assemblies].map(owner))) {
    const from = <T extends { database?: { id: string; name: string } }>(list: T[]) => list.filter(item => owner(item) === name);
    const items: ItemSet = { products: from(newer.products), materials: from(newer.materials), assemblies: from(newer.assemblies) };
    const all = [...items.products, ...items.materials, ...items.assemblies];
    const placed = project.equipment.find(item => items.products.some(product => product.id === item.catalogId));
    const changed = new Set(items.assemblies.map(item => item.id));
    const materials = new Set(items.materials.map(item => item.id));
    const uses = (surface: { constructionId?: string | null; layers?: { materialId: string }[] }) => (surface.constructionId != null && changed.has(surface.constructionId)) || !!surface.layers?.some(layer => materials.has(layer.materialId));
    const room = project.rooms.find(entry => [entry.surfaces.floor, entry.surfaces.ceiling, ...Object.values(entry.surfaces.walls), ...(entry.edgeWalls ?? []), ...entry.openings].some(uses));
    issues.push({
      id: `newer-${all[0].database?.id ?? name}`,
      step: items.products.length > 0 ? 'systems' : 'spaces',
      severity: 'planning',
      message: all.length === 1 ? `${all[0].name} has newer data in ${name}. This project keeps the data it has until you update it.` : `${all.length} items have newer data in ${name}. This project keeps the data it has until you update them.`,
      selection: placed ? { kind: 'equipment', id: placed.id } : room ? { kind: 'room', id: room.id } : null,
      fix: { kind: 'items', items },
      fixLabel: 'Update',
    });
  }
  // An exhausted restroom with no supply needs a path for its make-up air: a transfer grille in or beside the door.
  for (const room of project.rooms) {
    const inRoom = project.equipment.filter(item => item.roomId === room.id);
    const exhaust = inRoom
      .filter(item => getProduct(item.catalogId)?.category === 'bathroom-exhaust')
      .reduce((sum, item) => sum + (designFlow(item) ?? 0) * item.quantity, 0);
    if (exhaust <= 0) continue;
    const inflow = inRoom
      .filter(item => isTransferGrille(item.catalogId) || (getProduct(item.catalogId)?.terminal !== 'outdoor' && terminalService(getProduct(item.catalogId)) === 'supply'))
      .reduce((sum, item) => sum + (designFlow(item) ?? 0) * item.quantity, 0);
    if (inflow >= exhaust * 0.8) continue;
    issues.push({
      id: `transfer-${room.id}`,
      step: 'systems',
      severity: 'warning',
      message: inflow > 0
        ? `${room.name} exhausts ${formatFlow(exhaust, units)} but its transfer grilles and supply pass only ${formatFlow(inflow, units)}. Add free area so the make-up air can get in with the door closed.`
        : `${room.name} exhausts ${formatFlow(exhaust, units)} with no supply and no transfer grille. A door undercut passes only about 30–50 CFM quietly; add a transfer grille in or beside the door.`,
      selection: { kind: 'room', id: room.id },
      fix: { kind: 'select' },
      fixLabel: 'Show',
    });
  }
  const { outdoorM3s: outdoor, exhaustM3s: exhaust } = buildingAir(project);
  if (exhaust > 0 && exhaust > outdoor * 1.02) {
    issues.push({
      id: 'air-building-balance',
      step: 'systems',
      severity: 'warning',
      message: outdoor > 0
        ? `Exhaust fans remove ${formatFlow(exhaust, units)} but units bring in only ${formatFlow(outdoor, units)} of outdoor air. The building runs negative; raise make-up or outdoor air.`
        : `Exhaust fans remove ${formatFlow(exhaust, units)} but no unit brings in outdoor air. The building runs negative; add make-up air or set the units' outdoor air.`,
      selection: null,
      fix: { kind: 'select' },
      fixLabel: 'Show',
    });
  }
  return issues;
}

const names = (items: readonly { name: string }[]) => (items.length > 2 ? `${items.slice(0, 2).map(item => item.name).join(', ')} and ${items.length - 2} more` : items.map(item => item.name).join(' and '));
const tagsOf = (items: readonly PlacedEquipment[]) => [...new Set(items.map(equipmentTag))].join(', ');

/** Outdoor air and exhaust for each space (ASHRAE 62.1 and IMC rates, planning values). */
function ventilationIssues(project: Project): CheckIssue[] {
  const report = ventilation(project);
  const units = project.units;
  const issue = (id: string, severity: CheckIssue['severity'], message: string, selection: Selection): CheckIssue => ({ id, step: 'systems', severity, message, selection, fix: { kind: 'select' }, fixLabel: 'Show' });
  const issues: CheckIssue[] = [];
  for (const system of report.systems) {
    if (system.outdoorM3s >= system.needM3s * 0.98) continue;
    const spaces = system.rooms.length === 1 ? system.rooms[0].name : names(system.rooms);
    const bring = system.units.length > 1 ? 'bring' : 'brings';
    const critical = system.critical ? ` ${system.critical.name} needs the most for the supply it gets.` : '';
    issues.push(issue(
      `vent-system-${system.units[0].id}`,
      'warning',
      system.outdoorM3s <= 0
        ? `${tagsOf(system.units)} ${bring} in no outdoor air. ${spaces} ${system.rooms.length === 1 ? 'needs' : 'need'} about ${formatFlow(system.needM3s, units)} (ASHRAE 62.1 rates, planning check).`
        : `${tagsOf(system.units)} ${bring} in ${formatFlow(system.outdoorM3s, units)} of outdoor air, but ${spaces} ${system.rooms.length === 1 ? 'needs' : 'need'} about ${formatFlow(system.needM3s, units)} (ASHRAE 62.1 rates, planning check).${critical}`,
      { kind: 'equipment', id: system.units[0].id },
    ));
  }
  const bare = report.spaces.filter(space => spaceAirState(space, report) === 'none' && isOccupiedUse(space.room.use));
  // With nothing placed yet, one line says it for all of them.
  if (bare.length > 0 && report.spaces.every(space => space.supplyM3s === 0 && space.exhaustM3s === 0)) return [...issues, issue('vent-none', 'planning', 'No space has supply air or exhaust yet.', { kind: 'room', id: bare[0].room.id })];
  for (const space of bare) issues.push(issue(`vent-none-${space.room.id}`, 'planning', `${space.room.name} has no supply air and no exhaust. It needs about ${formatFlow(space.needM3s, units)} of outdoor air (ASHRAE 62.1 rates, planning check).`, { kind: 'room', id: space.room.id }));
  const mixed = new Set(report.systems.flatMap(system => system.rooms.map(room => room.id)));
  for (const space of report.spaces) {
    const state = spaceAirState(space, report);
    if (state === 'exhaust-short')
      issues.push(issue(
        `vent-exhaust-${space.room.id}`,
        'planning',
        space.exhaustM3s > 0
          ? `${space.room.name} exhausts ${formatFlow(space.exhaustM3s, units)}. Its use needs about ${formatFlow(space.exhaustNeedM3s, units)} (IMC 403 and ASHRAE 62.1 rates, planning check).`
          : `${space.room.name} has no exhaust. Its use needs about ${formatFlow(space.exhaustNeedM3s, units)} (IMC 403 and ASHRAE 62.1 rates, planning check).`,
        { kind: 'room', id: space.room.id },
      ));
    else if (state === 'short' && !mixed.has(space.room.id))
      issues.push(issue(
        `vent-short-${space.room.id}`,
        'warning',
        `${space.room.name} gets ${formatFlow(Math.max(space.outdoorM3s, space.supplyM3s ? 0 : space.exhaustM3s), units)} of outdoor air. It needs about ${formatFlow(space.needM3s, units)} (ASHRAE 62.1 rates, planning check).`,
        { kind: 'room', id: space.room.id },
      ));
  }
  return issues;
}

/** 10 ft, IMC 401.4 and 501.3.1. */
const INTAKE_CLEAR_M = 3.05;

/** Exhaust that comes out beside an intake. A unit's own two openings are its maker's business. */
function intakeIssues(project: Project): CheckIssue[] {
  const ducted = new Set((project.ducts ?? []).filter(run => ductViewOf(run) === 'plan').flatMap(run => [run.start, run.end]).flatMap(end => (end.equipmentId ? [`${end.equipmentId}:${end.portId}`] : [])));
  const hits = equipmentPortHits(project.equipment);
  const spots = project.equipment.flatMap(item => {
    const product = getProduct(item.catalogId);
    if (!product) return [];
    const opening = outdoorOpening(item.catalogId);
    if (opening) return [{ item, air: opening, x: item.xM, y: item.yM, z: item.zM }];
    // A unit's own hoods, on its casing. One with a duct on it opens where the duct ends.
    if (!product.unit || product.mount !== 'roof') return [];
    const flows = unitFlows(item);
    return (['oa', 'ea'] as const).flatMap(role => {
      if (!(role === 'oa' ? flows.outdoor : flows.exhaust)) return [];
      const port = placedPorts(item).find(entry => portRole(item, entry.id) === role);
      if (port && ducted.has(`${item.id}:${port.id}`)) return [];
      const hit = port && hits.find(entry => entry.equipmentId === item.id && entry.portId === port.id);
      return [{ item, air: role, x: hit?.x ?? item.xM, y: hit?.y ?? item.yM, z: item.zM }];
    });
  });
  const found = new Map<string, CheckIssue>();
  for (const intake of spots) {
    if (intake.air !== 'oa') continue;
    for (const outlet of spots) {
      if (outlet.air !== 'ea' || outlet.item.id === intake.item.id) continue;
      const away = Math.hypot(intake.x - outlet.x, intake.y - outlet.y);
      const id = `intake-${intake.item.id}-${outlet.item.id}`;
      if (away >= INTAKE_CLEAR_M || found.has(id)) continue;
      found.set(id, {
        id,
        step: 'systems',
        severity: 'warning',
        message: `${equipmentTag(outlet.item)} exhausts ${formatLength(away, project.units, 1)} from the outdoor-air intake of ${equipmentTag(intake.item)}. IMC 401.4 asks for ${formatLength(INTAKE_CLEAR_M, project.units, 0)} (planning check).`,
        selection: { kind: 'equipment', id: outlet.item.id },
        fix: { kind: 'select' },
        fixLabel: 'Show',
      });
    }
  }
  return [...found.values()];
}

/** Units short of the load of what they serve by more than a tenth: less than that is inside planning error. */
function capacityIssues(project: Project): CheckIssue[] {
  const { heatingDbC, coolingDbC } = siteOf(project);
  if ((heatingDbC == null && coolingDbC == null) || !project.equipment.some(item => getProduct(item.catalogId)?.unit)) return [];
  return capacityGroups(project, designLoads(project, allAssemblies(), allMaterials())).flatMap(group => {
    if (group.capacityW >= group.needW * 0.9) return [];
    const many = group.units.length > 1;
    return [{
      id: `capacity-${group.mode}-${group.units[0].id}`,
      step: 'systems' as const,
      severity: 'planning' as const,
      message: `${tagsOf(group.units)} ${many ? 'have' : 'has'} ${formatPower(group.capacityW, project.units)} of ${group.mode}. The design load of ${names(group.rooms)} is about ${formatPower(group.needW, project.units)}${group.ventilationW > 0 ? `, ${formatPower(group.ventilationW, project.units)} of it outdoor air` : ''}. Planning estimate: check it with a load calculation.`,
      selection: { kind: 'equipment' as const, id: group.units[0].id },
      fix: { kind: 'select' as const },
      fixLabel: 'Show',
    }];
  });
}

/** From the air through each unit at design: a coil short of its load, and supply air that has to be reheated to dry the spaces. */
function unitAirIssues(project: Project): CheckIssue[] {
  const { heatingDbC, coolingDbC } = siteOf(project);
  if (heatingDbC == null && coolingDbC == null) return [];
  const report = designLoads(project, allAssemblies(), allMaterials());
  return project.equipment.flatMap(item => {
    if (!getProduct(item.catalogId)?.unit) return [];
    const air = unitAir(project, item, report);
    const tag = equipmentTag(item);
    const issues: CheckIssue[] = [];
    for (const season of [air.cooling, air.heating]) {
      const coil = season?.coil;
      if (!season || !coil || coil.capacityW == null || coil.totalW <= coil.capacityW * 1.05) continue;
      issues.push({
        id: `air-coil-${season.season}-${item.id}`,
        step: 'systems',
        severity: 'planning',
        message: `${tag}'s ${season.season} coil must ${season.season === 'cooling' ? 'take out' : 'put in'} about ${formatPower(coil.totalW, project.units)}${season.at ? ` (${whenLabel(season.at)})` : ''}; it has ${formatPower(coil.capacityW, project.units)}. Planning estimate from the air through the unit.`,
        selection: { kind: 'section', equipmentId: item.id, id: coil.sectionId },
        fix: { kind: 'select' },
        fixLabel: 'Show',
      });
    }
    const cooling = air.cooling;
    const reheat = cooling?.reheat;
    if (cooling && reheat && reheat.capacityW != null && cooling.reheatW > reheat.capacityW * 1.05) {
      issues.push({
        id: `air-reheat-coil-${item.id}`,
        step: 'systems',
        severity: 'planning',
        message: `${tag}'s reheat coil must put back about ${formatPower(cooling.reheatW, project.units)}; it has ${formatPower(reheat.capacityW, project.units)}. Planning estimate from the air through the unit.`,
        selection: { kind: 'section', equipmentId: item.id, id: reheat.sectionId },
        fix: { kind: 'select' },
        fixLabel: 'Show',
      });
    }
    // With a reheat coil, reheat is the design; without one it is something to plan.
    if (cooling && !reheat && cooling.reheatW > 0 && cooling.needed) {
      issues.push({
        id: `air-reheat-${item.id}`,
        step: 'systems',
        severity: 'planning',
        message: `${tag} moves ${formatFlow(cooling.supplyM3s, project.units)}; its spaces need about ${formatFlow(cooling.needed.supplyM3s, project.units)} at ${formatTemp(cooling.needed.supplyC, project.units)} supply. To dry them at this airflow the coil cools deeper and the air needs about ${formatPower(cooling.reheatW, project.units)} of reheat: add a reheat coil, or move less air.`,
        selection: { kind: 'equipment', id: item.id },
        fix: { kind: 'select' },
        fixLabel: 'Show',
      });
    }
    return issues;
  });
}

function lowDuctIssues(project: Project, low: readonly LowDuct[]): CheckIssue[] {
  return low.flatMap(({ runId, room, clearM }) => {
    const run = (project.ducts ?? []).find(item => item.id === runId);
    if (!run) return [];
    return [{
      id: `duct-low-${runId}`,
      step: 'systems' as const,
      severity: 'warning' as const,
      message: `${DUCT_SERVICE_LABEL[run.service]} duct ${ductSizeLabel(run, project.units)} crosses ${room.name} ${formatLength(Math.max(0, clearM), project.units, 1)} above the floor. People need ${formatLength(HEADROOM_M, project.units, 1)} of headroom; raise it.`,
      selection: { kind: 'duct' as const, id: runId },
      fix: { kind: 'select' as const },
      fixLabel: 'Show',
    }];
  });
}

function tagIssues(project: Project): CheckIssue[] {
  const used = new Map<string, PlacedEquipment[]>();
  for (const item of project.equipment) {
    const tag = item.tag?.trim().toUpperCase();
    if (tag) used.set(tag, [...(used.get(tag) ?? []), item]);
  }
  return [...used.values()].flatMap(items =>
    items.length < 2
      ? []
      : [{ id: `eq-tag-${items[0].id}`, step: 'systems' as const, severity: 'warning' as const, message: `${items.length} pieces of equipment are tagged ${equipmentTag(items[0])}.`, selection: { kind: 'equipment' as const, id: items[1].id }, fix: { kind: 'select' as const }, fixLabel: 'Show' }],
  );
}
