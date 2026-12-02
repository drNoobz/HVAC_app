/**
 * Stage 3 of the solver: the ducts. For every plan run, the air in it, its friction and fittings, and the size that
 * equal friction gives; for every unit or fan port, the path to its farthest terminal (the one that loses the most);
 * for every fan, the static pressure it works against and the heat it puts into the air.
 * Every coefficient and loss here is a planning value, said so in `DUCT_DESIGN_LEAVES_OUT` and beside the results.
 */
import { getProduct } from './catalog';
import { designFlow, isUnit, unitFlows, unitSections } from './airUnits';
import { getDuctProduct } from './ductCatalog';
import { DEFAULT_ROUGHNESS_M, ductFlow, PAM_PER_INWG_100FT, PA_PER_INWG, smallestHolding, STD_AIR_DENSITY, type DuctFlowResult, type DuctSection } from './ductFriction';
import { ductFlows, ductGraph, endRise, polylineLength, terminalSide } from './ducts';
import type { DuctRun, DuctService, PlacedEquipment, Project, UnitSection, UnitSectionKind } from './types';

const FPM = 0.00508;
const IN = 0.0254;

/** Equal friction: 0.08 in. of water per 100 ft, a usual rate for low-pressure supply and return. */
export const DESIGN_FRICTION_PAM = 0.08 * PAM_PER_INWG_100FT;
/** Velocity limits for quiet low-pressure duct: mains, and the last run to a terminal in a room. */
export const MAIN_VELOCITY_MS = 1500 * FPM;
export const BRANCH_VELOCITY_MS = 900 * FPM;

/** Loss coefficients (total pressure over velocity pressure), planning values of the order fitting tables give. */
export const FITTING_C = {
  /** A bend in the plan route, or a riser to a port: smooth radius in round duct. */
  bendRound: 0.25,
  /** The same in rectangular duct, with turning vanes. */
  bendRect: 0.35,
  /** Through a junction, on the run that carries the most air on. */
  straight: 0.1,
  /** Into or out of a branch at a junction. */
  branch: 0.6,
};

/** What a terminal loses at design, Pa: planning values to replace with the terminal's selection. */
export const TERMINAL_PA = {
  supply: 0.1 * PA_PER_INWG,
  grille: 0.06 * PA_PER_INWG,
  outdoor: 0.12 * PA_PER_INWG,
  hood: 0.5 * PA_PER_INWG,
};

/** What each unit section loses at design air, Pa: planning values (a filter halfway to dirty, a wet coil). */
export const SECTION_PA: Partial<Record<UnitSectionKind, number>> = {
  filter: 0.5 * PA_PER_INWG,
  'cooling-coil': 0.5 * PA_PER_INWG,
  'heating-coil': 0.2 * PA_PER_INWG,
  'reheat-coil': 0.2 * PA_PER_INWG,
  'heat-recovery': 0.6 * PA_PER_INWG,
  'mixing-box': 0.1 * PA_PER_INWG,
  humidifier: 0.1 * PA_PER_INWG,
};

/** Fan, motor and drive together; the motor sits in the air, so all of the fan's power ends up as heat in it. */
export const FAN_EFFICIENCY = 0.55;
const CP_AIR = 1006;

export const DUCT_DESIGN_LEAVES_OUT = [
  'Fittings are counted from the drawing (bends, risers, junctions) with planning loss coefficients, not selected from fitting tables.',
  'Terminals, unit sections and dampers lose planning amounts; take them from the selections.',
  'System effect at the fan, duct leakage, and heat gained or lost through duct walls.',
  'Standard air: losses are not corrected for altitude or temperature.',
];

export interface RunDesign {
  runId: string;
  flowM3s: number;
  /** Plan length plus the risers at its ends, m. */
  lengthM: number;
  air: DuctFlowResult;
  frictionPa: number;
  bends: number;
  /** Fitting losses: bends and the junction the air enters it by, Pa. */
  fittingsPa: number;
  /** The terminal at its far end, Pa, if it has one. */
  terminalPa: number;
  /** Friction, fittings and terminal. */
  totalPa: number;
  /** The size equal friction gives, with what it does at this flow; null when the run is not sized this way. */
  sized: { section: DuctSection; air: DuctFlowResult; holds: boolean; limitMs: number } | null;
  /** Why it is not sized, when it is not. */
  unsized?: string;
}

export interface PortPath {
  equipmentId: string;
  portId: string;
  service: DuctService;
  /** The loss on the way to the terminal that loses most, Pa. */
  worstPa: number;
  /** Runs from the port to that terminal, in order. */
  runIds: string[];
  terminalId: string | null;
  /** Every run of the network, in the order walked. */
  allRunIds: string[];
  /** An open end or a terminal without airflow sits in the network. */
  partial: boolean;
}

export interface DuctDesign {
  runs: Map<string, RunDesign>;
  ports: PortPath[];
}

const bendCount = (points: readonly { x: number; y: number }[]): number => {
  let count = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const a = { x: points[i].x - points[i - 1].x, y: points[i].y - points[i - 1].y };
    const b = { x: points[i + 1].x - points[i].x, y: points[i + 1].y - points[i].y };
    const la = Math.hypot(a.x, a.y);
    const lb = Math.hypot(b.x, b.y);
    if (la < 1e-6 || lb < 1e-6) continue;
    const cos = (a.x * b.x + a.y * b.y) / (la * lb);
    if (cos < Math.cos((20 * Math.PI) / 180)) count += 1;
  }
  return count;
};

/** Sizes to choose from: the product's list, else round steps in the project's units, keeping a rectangle's height. */
function sizesFor(run: DuctRun, units: Project['units']): DuctSection[] {
  const product = getDuctProduct(run.catalogId);
  if (product?.sizes) return product.sizes.map(size => ({ shape: product.shape === 'rect' ? 'rect' : 'round', widthM: size.widthM, heightM: size.heightM }));
  const step = units === 'IP' ? (run.shape === 'rect' ? 2 * IN : IN) : run.shape === 'rect' ? 0.05 : 0.025;
  const smallest = units === 'IP' ? 4 * IN : 0.1;
  const out: DuctSection[] = [];
  for (let width = smallest; width <= 3.05; width += step) {
    out.push(run.shape === 'rect' ? { shape: 'rect', widthM: width, heightM: run.heightM ?? run.widthM } : { shape: 'round', widthM: width, heightM: null });
  }
  return out;
}

export function roughnessOf(run: DuctRun): number {
  const feet = getDuctProduct(run.catalogId)?.roughnessFt;
  return feet != null ? feet * 0.3048 : DEFAULT_ROUGHNESS_M;
}

function terminalLoss(item: PlacedEquipment, service: DuctService): number {
  const product = getProduct(item.catalogId);
  if (product?.category === 'kitchen-hood') return TERMINAL_PA.hood;
  const side = terminalSide(item);
  if (side === 'outdoor') return TERMINAL_PA.outdoor;
  if (side === 'room') return service === 'supply' ? TERMINAL_PA.supply : TERMINAL_PA.grille;
  return 0;
}

const designs = new WeakMap<Project, DuctDesign>();

/** The ducts of a project worked out: every traced run and every unit or fan port. Kept per project object. */
export function ductDesign(project: Project): DuctDesign {
  const kept = designs.get(project);
  if (kept) return kept;
  const design = workOut(project);
  designs.set(project, design);
  return design;
}

function workOut(project: Project): DuctDesign {
  const flows = ductFlows(project);
  const { adjacency, byId } = ductGraph(project);
  const runs = new Map<string, RunDesign>();
  const ports: PortPath[] = [];

  for (const source of flows.sources) {
    const root = `e:${source.equipmentId}:${source.portId}`;
    const visited = new Set<string>([root]);
    let worst: { pa: number; runIds: string[]; terminalId: string | null } = { pa: 0, runIds: [], terminalId: null };
    let service: DuctService | null = null;
    const allRunIds: string[] = [];

    const walk = (vertex: string, upstream: number, path: string[]) => {
      const downstream = (adjacency.get(vertex) ?? []).filter(edge => !visited.has(edge.other));
      // At a junction the run that carries the most air on goes straight; the others branch.
      const main = downstream.reduce<{ run: DuctRun; flow: number } | null>((best, edge) => {
        const flow = flows.runs.get(edge.run.id)?.flowM3s ?? 0;
        return !best || flow > best.flow ? { run: edge.run, flow } : best;
      }, null);
      for (const edge of downstream) {
        visited.add(edge.other);
        const run = edge.run;
        allRunIds.push(run.id);
        service ??= run.service;
        const flow = flows.runs.get(run.id)?.flowM3s ?? 0;
        if (flow <= 0) {
          walk(edge.other, upstream, [...path, run.id]);
          continue;
        }
        const section: DuctSection = { shape: run.shape === 'rect' ? 'rect' : 'round', widthM: run.widthM, heightM: run.heightM };
        const roughness = roughnessOf(run);
        const air = ductFlow(section, flow, roughness);
        const rises = [endRise(project, run, 'start'), endRise(project, run, 'end')];
        const lengthM = polylineLength(run.points) + rises.reduce((sum, rise) => sum + Math.abs(rise), 0);
        const bends = bendCount(run.points) + rises.filter(rise => Math.abs(rise) > 0.05).length;
        const bendC = run.shape === 'rect' ? FITTING_C.bendRect : FITTING_C.bendRound;
        const junction = vertex.startsWith('n:') && downstream.length > 1 ? (main?.run.id === run.id ? FITTING_C.straight : FITTING_C.branch) : 0;
        const fittingsPa = (bends * bendC + junction) * air.pvPa;
        const far = edge.other.startsWith('e:') ? byId.get(edge.other.split(':')[1]) : undefined;
        const terminalPa = far ? terminalLoss(far, run.service) : 0;
        const toTerminal = !!far && terminalSide(far) === 'room';
        const frictionPa = air.frictionPaM * lengthM;
        const grease = getDuctProduct(run.catalogId)?.group === 'Grease';
        const limitMs = toTerminal ? BRANCH_VELOCITY_MS : MAIN_VELOCITY_MS;
        const pick = grease ? null : smallestHolding(sizesFor(run, project.units), flow, DESIGN_FRICTION_PAM, limitMs, roughness);
        runs.set(run.id, {
          runId: run.id,
          flowM3s: flow,
          lengthM,
          air,
          frictionPa,
          bends,
          fittingsPa,
          terminalPa,
          totalPa: frictionPa + fittingsPa + terminalPa,
          sized: pick ? { section: pick.size, air: pick.result, holds: pick.holds, limitMs } : null,
          ...(grease ? { unsized: 'Grease duct is sized by velocity (NFPA 96), not by friction.' } : {}),
        });
        const reached = upstream + frictionPa + fittingsPa + terminalPa;
        if (far && terminalSide(far) && reached > worst.pa) worst = { pa: reached, runIds: [...path, run.id], terminalId: far.id };
        walk(edge.other, reached, [...path, run.id]);
      }
    };
    walk(root, 0, []);
    const first = (adjacency.get(root) ?? [])[0]?.run;
    ports.push({
      equipmentId: source.equipmentId,
      portId: source.portId,
      service: service ?? first?.service ?? 'supply',
      worstPa: worst.pa,
      runIds: worst.runIds,
      terminalId: worst.terminalId,
      allRunIds,
      partial: source.partial,
    });
  }
  return { runs, ports };
}

export interface FanPressure {
  equipmentId: string;
  /** The worst path of each duct network the fan moves air through, Pa. */
  paths: PortPath[];
  /** Static pressure outside the unit: supply path plus the worst inlet path, Pa. */
  externalPa: number;
  /** Planning losses of the unit's own sections, Pa. */
  internal: { section: UnitSection; pa: number }[];
  internalPa: number;
  totalPa: number;
  flowM3s: number | null;
  /** Electrical power at the planning efficiency, W. */
  powerW: number | null;
  /** How much warmer the air leaves the fan, K. */
  heatK: number;
  partial: boolean;
}

/**
 * The pressure a unit's supply fan, or a fan's own wheel, works against. A unit that mixes return air draws through the
 * return or the outdoor-air path, whichever loses more; one that does not, through the outdoor-air path.
 */
export function fanPressure(project: Project, item: PlacedEquipment, design: DuctDesign, flowM3s: number | null): FanPressure | null {
  const own = design.ports.filter(port => port.equipmentId === item.id);
  const product = getProduct(item.catalogId);
  if (!product) return null;
  let paths: PortPath[];
  let internal: { section: UnitSection; pa: number }[] = [];
  if (product.unit) {
    const sections = unitSections(item);
    if (!sections.some(section => section.kind === 'supply-fan')) return null;
    const recirculates = sections.some(section => section.kind === 'mixing-box') || (sections.some(section => section.kind === 'ra-damper') && !sections.some(section => section.kind === 'heat-recovery'));
    const byService = (service: DuctService) => own.filter(port => port.service === service).sort((a, b) => b.worstPa - a.worstPa)[0];
    const supply = byService('supply');
    const inlets = [byService('outdoor'), ...(recirculates ? [byService('return')] : [])].filter((port): port is PortPath => !!port);
    const inlet = inlets.sort((a, b) => b.worstPa - a.worstPa)[0];
    paths = [supply, inlet].filter((port): port is PortPath => !!port);
    internal = sections.flatMap(section => (SECTION_PA[section.kind] ? [{ section, pa: SECTION_PA[section.kind]! }] : []));
  } else {
    paths = own;
  }
  if (paths.length === 0 && internal.length === 0) return null;
  const externalPa = paths.reduce((sum, port) => sum + port.worstPa, 0);
  const internalPa = internal.reduce((sum, entry) => sum + entry.pa, 0);
  const totalPa = externalPa + internalPa;
  return {
    equipmentId: item.id,
    paths,
    externalPa,
    internal,
    internalPa,
    totalPa,
    flowM3s,
    powerW: flowM3s != null ? (flowM3s * totalPa) / FAN_EFFICIENCY : null,
    heatK: totalPa / (STD_AIR_DENSITY * CP_AIR * FAN_EFFICIENCY),
    partial: paths.some(port => port.partial),
  };
}

/** The fan of a unit (its supply fan) or of a fan placement, at its design airflow. */
export function fanOf(project: Project, item: PlacedEquipment): FanPressure | null {
  const product = getProduct(item.catalogId);
  if (!product) return null;
  const flow = isUnit(product) ? unitFlows(item).supply : designFlow(item);
  return fanPressure(project, item, ductDesign(project), flow);
}
