/**
 * The site in 3D: ground areas in their materials just above the ground, and trees, cars, fences and neighbouring
 * buildings on it. `outdoor.ts` holds the items; this only says how they look and what stops someone walking.
 */
import type { ShellFace, SurfaceFinish, WalkWall } from './buildingScene';
import { CAR_COLORS, getOutdoorProduct, outdoorCorners, outdoorMarkings, outdoorName, outdoorOrder, outdoorPoint, outdoorRank, outdoorSeed } from './outdoor';
import type { SceneLabel, ScenePiece, Vec3 } from './scene3d';
import type { OutdoorItem, Project } from './types';
import { plantModel } from './plantModels';
import { range, slab, type UnitModel, type UnitPart } from './unitModels';
import { LABEL_PRIORITY } from './viewRules';

const FINISH: Record<string, SurfaceFinish> = { lawn: 'grass', planting: 'soil', gravel: 'gravel', water: 'water', driveway: 'asphalt', road: 'asphalt', parking: 'asphalt', paving: 'paving', pad: 'concrete' };

/**
 * Ground areas sit between the view's grid (-30 mm) and the shade along the walls (8 mm, under the floors at 12 mm): one
 * thin step per kind, finer ones within a kind.
 */
const GROUND_M = -0.018;
const KIND_STEP_M = 0.003;
const MARKING_M = 0.002;

const flat = (finish: SurfaceFinish, outline: Vec3[], yaw: number): ShellFace => ({
  finish,
  outline,
  u: [Math.cos(yaw), Math.sin(yaw), 0],
  v: [-Math.sin(yaw), Math.cos(yaw), 0],
});

function areaFaces(item: OutdoorItem, index: number, realistic: boolean): ShellFace[] {
  const finish: SurfaceFinish = realistic ? FINISH[item.kind] ?? 'plan' : 'plan';
  const yaw = (item.yawDeg * Math.PI) / 180;
  const corners = outdoorCorners(item);
  const base = GROUND_M + outdoorRank(item.kind) * KIND_STEP_M + (index % 8) * 0.0003;
  // A raised area (a pad) stands at its height; the rest keep to their step.
  const z = item.heightM > 0 ? Math.max(base, item.heightM) : base;
  const level = (points: { x: number; y: number }[], at: number): Vec3[] => points.map(point => [point.x, point.y, at]);
  const faces = [flat(finish, level(corners, z), yaw)];
  if (item.heightM > 0.02) {
    corners.forEach((a, side) => {
      const b = corners[(side + 1) % 4];
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      faces.push({ finish, outline: [[a.x, a.y, 0], [b.x, b.y, 0], [b.x, b.y, z], [a.x, a.y, z]], u: [(b.x - a.x) / length, (b.y - a.y) / length, 0], v: [0, 0, 1] });
    });
  }
  // Painted lines only in the materials: the plan colours are plain.
  if (realistic) {
    for (const line of outdoorMarkings(item)) {
      const quad = [outdoorPoint(item, line.x0, line.y0), outdoorPoint(item, line.x1, line.y0), outdoorPoint(item, line.x1, line.y1), outdoorPoint(item, line.x0, line.y1)];
      faces.push(flat('marking', level(quad, z + MARKING_M), yaw));
    }
  }
  return faces;
}

function wheels(x: readonly number[], w: number, r: number, wide: number): UnitPart[] {
  return x.flatMap(at =>
    [-1, 1].flatMap((sign): UnitPart[] => [
      { k: 'cyl', m: 'tyre', axis: 'y', c: [at, sign * (w / 2 - wide / 2), r], r, h: wide },
      { k: 'cyl', m: 'aluminum', axis: 'y', c: [at, sign * (w / 2 - 0.005), r], r: r * 0.58, h: 0.03 },
    ]),
  );
}

/** A plain saloon, nose toward +x. */
function car(l: number, w: number, h: number): UnitPart[] {
  const x = (t: number) => t * l;
  const z = (t: number) => t * h;
  const wheel = h * 0.21;
  const cabin = w * 0.39;
  return [
    { k: 'prism', m: 'air', plane: 'xz', outline: [[x(-0.5), z(0.2)], [x(-0.44), z(0.15)], [x(0.46), z(0.15)], [x(0.5), z(0.24)], [x(0.495), z(0.4)], [x(0.45), z(0.5)], [x(0.2), z(0.62)], [x(-0.44), z(0.63)], [x(-0.495), z(0.56)]], from: -w / 2, to: w / 2 },
    // Windows all round, then the roof and pillars over them.
    { k: 'prism', m: 'carGlass', plane: 'xz', outline: [[x(0.22), z(0.6)], [x(0.07), z(0.94)], [x(-0.22), z(0.95)], [x(-0.38), z(0.62)]], from: -cabin, to: cabin },
    { k: 'prism', m: 'air', plane: 'xz', outline: [[x(0.08), z(0.92)], [x(0.04), z(0.99)], [x(-0.2), z(1)], [x(-0.25), z(0.93)]], from: -cabin - 0.01, to: cabin + 0.01 },
    ...[-1, 1].map((sign): UnitPart => slab('air', [x(-0.075), sign * (cabin - 0.01), z(0.6)], [x(-0.045), sign * (cabin + 0.012), z(0.95)])),
    ...wheels([x(0.31), x(-0.31)], w + 0.01, wheel, 0.22),
    slab('dark', [x(0.485), -w * 0.28, z(0.26)], [x(0.503), w * 0.28, z(0.36)]),
    ...[-1, 1].flatMap((sign): UnitPart[] => [
      slab('lamp', [x(0.47), sign * w * 0.33, z(0.42)], [x(0.492), sign * w * 0.47, z(0.49)]),
      slab('knob', [x(-0.502), sign * w * 0.33, z(0.46)], [x(-0.485), sign * w * 0.48, z(0.55)]),
      slab('air', [x(0.16), sign * (w / 2), z(0.6)], [x(0.12), sign * (w / 2 + 0.12), z(0.68)], { bevel: 0.02 }),
    ]),
  ];
}

/** A box truck, cab toward +x. */
function truck(l: number, w: number, h: number): UnitPart[] {
  const cab = l * 0.27;
  const front = l / 2;
  const nose = front - cab;
  return [
    slab('white', [-l / 2, -w / 2, 0.75], [nose - 0.12, w / 2, h], { bevel: 0.03, edge: true }),
    slab('base', [-l / 2 + 0.05, -w * 0.36, 0.5], [front - 0.2, w * 0.36, 0.78]),
    { k: 'prism', m: 'air', plane: 'xz', outline: [[nose, 0.5], [front, 0.5], [front, 1.25], [front - cab * 0.18, 1.45], [front - cab * 0.42, h * 0.8], [nose, h * 0.82]], from: -w * 0.46, to: w * 0.46 },
    { k: 'prism', m: 'carGlass', plane: 'xz', outline: [[nose + 0.35, 1.5], [front - cab * 0.22, 1.5], [front - cab * 0.4, h * 0.76], [nose + 0.35, h * 0.76]], from: -w * 0.464, to: w * 0.464 },
    slab('base', [front - 0.05, -w * 0.46, 0.45], [front + 0.02, w * 0.46, 0.7]),
    ...[-1, 1].flatMap((sign): UnitPart[] => [slab('lamp', [front - 0.03, sign * w * 0.3, 0.85], [front + 0.01, sign * w * 0.44, 1.02]), slab('knob', [-l / 2 - 0.01, sign * w * 0.36, 0.6], [-l / 2 + 0.03, sign * w * 0.46, 0.72])]),
    ...wheels([front - cab * 0.5, -l * 0.28], w, 0.42, 0.3),
  ];
}

/** A pole with its head reaching toward +x. */
function lamp(h: number): UnitPart[] {
  return [
    { k: 'cyl', m: 'charcoal', c: [0, 0, 0.15], r: 0.13, h: 0.3 },
    { k: 'cyl', m: 'charcoal', c: [0, 0, h / 2], r: 0.07, r2: 0.045, h },
    { k: 'limb', m: 'charcoal', a: [0, 0, h - 0.25], b: [0.9, 0, h], r: 0.035 },
    slab('charcoal', [0.7, -0.13, h - 0.03], [1.3, 0.13, h + 0.07], { bevel: 0.02 }),
    slab('lamp', [0.8, -0.1, h - 0.05], [1.25, 0.1, h - 0.028]),
  ];
}

function bench(l: number, w: number, h: number): UnitPart[] {
  const seat = h * 0.52;
  return [
    ...range(4).map((index): UnitPart => slab('wood', [-l / 2, -w / 2 + index * w * 0.21, seat - 0.04], [l / 2, -w / 2 + index * w * 0.21 + w * 0.17, seat])),
    ...range(3).map((index): UnitPart => slab('wood', [-l / 2, w / 2 - 0.07, seat + 0.1 + index * (h - seat - 0.1) * 0.33], [l / 2, w / 2 - 0.03, seat + 0.1 + index * (h - seat - 0.1) * 0.33 + (h - seat - 0.1) * 0.27])),
    ...[-0.4, 0.4].flatMap((t): UnitPart[] => [slab('iron', [t * l - 0.03, -w / 2 + 0.03, 0], [t * l + 0.03, -w / 2 + 0.09, seat - 0.04]), slab('iron', [t * l - 0.03, w / 2 - 0.1, 0], [t * l + 0.03, w / 2 - 0.02, h - 0.02]), slab('iron', [t * l - 0.03, -w / 2 + 0.05, seat - 0.09], [t * l + 0.03, w / 2 - 0.05, seat - 0.04])]),
  ];
}

function fence(l: number, w: number, h: number): UnitPart[] {
  const bays = Math.max(1, Math.round(l / 2.4));
  const boards = Math.max(1, Math.round(l / 0.15));
  const pitch = l / boards;
  const post = Math.min(0.09, w);
  return [
    ...range(bays + 1).map((index): UnitPart => {
      const x = Math.max(-l / 2 + post / 2, Math.min(l / 2 - post / 2, -l / 2 + (index * l) / bays));
      return slab('wood', [x - post / 2, -post / 2, 0], [x + post / 2, post / 2, h]);
    }),
    ...[0.2, 0.78].map((t): UnitPart => slab('wood', [-l / 2, 0, h * t - 0.04], [l / 2, w * 0.4, h * t + 0.04])),
    ...range(boards).map((index): UnitPart => slab('wood', [-l / 2 + index * pitch + 0.006, -w / 2, 0.06], [-l / 2 + (index + 1) * pitch - 0.006, -w / 2 + 0.022, h - 0.04])),
  ];
}

function model(item: OutdoorItem): UnitModel | null {
  const { lengthM: l, widthM: w, heightM: h } = item;
  const plant = plantModel(item.kind, outdoorSeed(item), l, w, h);
  if (plant) return plant;
  const key = (look: number | string = '') => `site:${item.kind}:${look}:${l.toFixed(2)}x${w.toFixed(2)}x${h.toFixed(2)}`;
  switch (item.kind) {
    case 'car':
      return { key: key(), parts: car(l, w, h) };
    case 'truck':
      return { key: key(), parts: truck(l, w, h) };
    case 'lamp':
      return { key: key(), parts: lamp(h) };
    case 'bench':
      return { key: key(), parts: bench(l, w, h) };
    case 'fence':
      return { key: key(), parts: fence(l, w, h) };
    default:
      return null;
  }
}

/** Everything on the site, as 3D pieces. `realistic` gives the ground its materials instead of flat plan colours. */
export function addOutdoorScene(pieces: ScenePiece[], labels: SceneLabel[], project: Project, realistic: boolean): void {
  outdoorOrder(project.outdoor ?? []).forEach((item, index) => {
    const product = getOutdoorProduct(item.kind);
    if (!product) return;
    const yaw = (item.yawDeg * Math.PI) / 180;
    const base = { key: `out:${item.id}`, category: 'site' as const, pick: { kind: 'outdoor' as const, id: item.id }, color: product.color, lookOnly: true };
    const shape = model(item);
    if (product.form === 'area') {
      const faces = areaFaces(item, index, realistic);
      pieces.push({ ...base, shape: 'shell', faces, fill: true, sig: `${realistic}${JSON.stringify(item)}${index}` });
    } else if (shape) {
      const color = item.kind === 'car' || item.kind === 'truck' ? CAR_COLORS[outdoorSeed(item) % CAR_COLORS.length] : product.color;
      pieces.push({ ...base, color, shape: 'model', at: [item.xM, item.yM, 0], yaw: product.form === 'round' && item.kind !== 'lamp' ? yaw + (outdoorSeed(item) % 360) : yaw, model: shape });
    } else {
      pieces.push({ ...base, shape: 'box', center: [item.xM, item.yM, item.heightM / 2], size: [item.lengthM, item.widthM, item.heightM], yaw, fill: true, edges: true });
    }
    if (item.name) labels.push({ key: `out:${item.id}`, category: 'site', text: outdoorName(item), at: [item.xM, item.yM, Math.max(0.3, item.heightM + 0.3)], priority: LABEL_PRIORITY.load, detailOnly: product.form === 'area', pick: base.pick });
  });
}

/** What on the site stops someone walking: buildings, fences, hedges and vehicles. Trees stop you at the trunk. */
export function outdoorWalls(project: Project): WalkWall[] {
  return (project.outdoor ?? []).flatMap((item): WalkWall[] => {
    const product = getOutdoorProduct(item.kind);
    const trunk = item.kind === 'tree' || item.kind === 'conifer' || item.kind === 'lamp';
    if (!product || (!product.solid && !trunk)) return [];
    const yaw = (item.yawDeg * Math.PI) / 180;
    const l = trunk ? 0.15 : item.lengthM / 2;
    const w = trunk ? 0.15 : item.widthM / 2;
    return [{ ax: item.xM, ay: item.yM, dx: Math.cos(yaw), dy: Math.sin(yaw), u0: -l, u1: l, v0: -w, v1: w, z0: 0, z1: item.heightM }];
  });
}
