/**
 * One catalogue item on its own, as the 3D view draws it: what the small 3D pictures show (`modelPictures.ts`), and
 * the people, furniture and lights the 2D pictures of loads are made of. The models are the 3D view's own, so a picture
 * never shows something the project would not.
 */
import { terminalAirColor } from './airColors';
import { equipmentSizeM, getProduct } from './catalog';
import type { ControlProduct } from './controlCatalog';
import { controlModel } from './controlModels';
import { SERVICE_COLOR, type DuctProduct } from './ductCatalog';
import { modelMeshes, modelParts, type ModelFile } from './itemFiles';
import { getLoadProduct, LOAD_CATEGORY_COLOR, type LoadProduct } from './loadCatalog';
import { layoutLoads, type LoadPlaced } from './loadLayout';
import { addLoads } from './loadScene';
import { getOutdoorProduct, outdoorColor } from './outdoor';
import { outdoorModel } from './outdoorScene';
import { buildDrawnRoom } from './projectOps';
import type { ScenePiece } from './scene3d';
import { fade } from './theme';
import type { LoadItem, OutdoorItem, PlacedEquipment, Project } from './types';
import { range, slab, unitModel, type UnitModel, type UnitPart, type V3 } from './unitModels';
import { MARK_COLOR } from './walls';

export interface LookPart {
  model: UnitModel;
  /** The colour of its 'air' parts. */
  color: string;
  /** Like a fill on the plan: dark in the dark theme (car paint, site blocks). */
  fill?: boolean;
  at: V3;
  yaw: number;
}

export interface ItemLook {
  /** The same key is the same picture. */
  key: string;
  parts: LookPart[];
  /** Seen from below: its face looks down into the room. */
  below?: boolean;
}

const alone = (model: UnitModel, color: string, extra: Partial<LookPart> = {}, below?: boolean): ItemLook => ({ key: `${model.key}|${color}`, parts: [{ model, color, at: [0, 0, 0], yaw: 0, ...extra }], below });

const block = (key: string, L: number, W: number, H: number): UnitModel => ({ key, parts: [slab('air', [-L / 2, -W / 2, 0], [L / 2, W / 2, H], { edge: true })] });

/** A unit, terminal or fitting as it stands in the 3D view. `sections` are a placed unit's own; `plain` leaves out a model the user picked. */
export function equipmentLook(item: Pick<PlacedEquipment, 'catalogId' | 'sections'>, plain = false): ItemLook | null {
  const product = getProduct(item.catalogId);
  if (!product) return null;
  const { lengthM: L, widthM: W, heightM: H, stated } = equipmentSizeM(product);
  const color = terminalAirColor(product.id) ?? (stated ? MARK_COLOR.equipment : MARK_COLOR.unsized);
  const ceiling = product.mount === 'ceiling';
  const model = unitModel(item, plain);
  if (model) return alone(model, color, {}, product.category === 'bathroom-exhaust' || (product.category === 'air-terminal' && ceiling));
  if (product.category === 'air-terminal' && ceiling) {
    // As in `scene3d.ts`: a face plate, a plenum box above it, and a darker core on its face.
    const plate = Math.min(0.04, H * 0.3);
    const body: UnitModel = {
      key: `terminal|${product.id}`,
      parts: [slab('air', [-L / 2, -W / 2, 0], [L / 2, W / 2, plate], { edge: true }), slab('air', [-L * 0.38, -W * 0.38, plate], [L * 0.38, W * 0.38, H], { edge: true })],
    };
    const core: UnitModel = { key: `terminal-core|${product.id}`, parts: [slab('air', [-L * 0.28, -W * 0.28, -0.006], [L * 0.28, W * 0.28, 0])] };
    return { key: `${body.key}|${color}`, below: true, parts: [{ model: body, color, at: [0, 0, 0], yaw: 0 }, { model: core, color: fade(color, 0.45), at: [0, 0, 0], yaw: 0 }] };
  }
  return alone(block(`block|${product.id}`, L, W, H), color);
}

/** A sensor or valve on its own. */
export function controlLook(product: Pick<ControlProduct, 'place' | 'sensor' | 'valve' | 'display'>): ItemLook {
  return alone(controlModel(product), MARK_COLOR.equipment);
}

/** A user's own model on its own, at its own size, or null while it is read. */
export function modelFileLook(file: ModelFile): ItemLook | null {
  const shape = modelMeshes(file.id);
  return shape ? alone({ key: `file|${file.id}`, parts: modelParts(shape, { up: 'z', turn: 0, stretch: false }, file.size) }, MARK_COLOR.equipment) : null;
}

/** A small empty space to lay one load out in. */
const ROOM = { xM: -4, yM: -4, lengthM: 8, widthM: 8 };
const MOST_SHOWN = 4;

/** One load in an empty space: its appliance, or a few of its people, or one of its lights. */
function setting(item: Partial<LoadItem> & { loadId: string }, product: LoadProduct): { project: Project; item: LoadItem } {
  const room = buildDrawnRoom(ROOM, 0, 'IP');
  const light = product.category === 'lighting';
  const usual = item.loadId === 'people-restaurant' ? 2 : 1;
  const load: LoadItem = {
    id: 'shown',
    roomId: room.id,
    xM: 0,
    yM: 0,
    yawDeg: 0,
    lengthM: item.lengthM ?? product.size?.lengthM ?? null,
    widthM: item.widthM ?? product.size?.widthM ?? null,
    heightM: item.heightM ?? product.size?.heightM ?? null,
    quantity: Math.max(1, Math.min(MOST_SHOWN, Math.round(item.quantity ?? usual))),
    override: null,
    notes: '',
    loadId: item.loadId,
    seating: item.seating,
    outfit: item.outfit,
    lights: light ? { ...item.lights, columns: 1, rows: 1, moved: undefined } : undefined,
  };
  return { item: load, project: { rooms: [room], loads: [load], equipment: [], ducts: [], systems: [] } as unknown as Project };
}

const loadLooks = new Map<string, { look: ItemLook | null; placed: LoadPlaced[] }>();

function loadShown(item: Partial<LoadItem> & { loadId: string }): { look: ItemLook | null; placed: LoadPlaced[] } {
  const product = getLoadProduct(item.loadId);
  if (!product) return { look: null, placed: [] };
  const made = setting(item, product);
  const { lengthM, widthM, heightM, quantity, seating, outfit, lights } = made.item;
  const key = ['load', item.loadId, lengthM, widthM, heightM, quantity, seating, outfit, lights?.fixture].join('|');
  const hit = loadLooks.get(key);
  if (hit) return hit;
  let placed = layoutLoads(made.project).get(made.item.id) ?? [];
  // A workstation stands once, whatever the floor area.
  if (product.basis === 'area') placed = placed.slice(0, 1);
  const pieces: ScenePiece[] = [];
  addLoads(pieces, [], made.project, 0, new Map());
  const parts = pieces.flatMap((piece): LookPart[] => {
    // Not the coloured line on the floor round an appliance: that belongs to a placed one.
    if (piece.shape !== 'model' || piece.model.key.startsWith('outline|')) return [];
    const copies = piece.copies ?? [{ at: piece.at, yaw: piece.yaw }];
    return (product.basis === 'area' ? copies.slice(0, 1) : copies).map(copy => ({ model: piece.model, color: piece.color, at: copy.at, yaw: copy.yaw }));
  });
  // What has no model is a plain box in its category's colour, as in the 3D view.
  const box = pieces.find(piece => piece.shape === 'box');
  if (box?.shape === 'box') parts.push({ model: block(`block|${key}`, box.size[0], box.size[1], box.size[2]), color: LOAD_CATEGORY_COLOR[product.category], fill: true, at: [0, 0, 0], yaw: 0 });
  const result = { placed, look: parts.length > 0 ? { key, parts, below: product.category === 'lighting' } : null };
  loadLooks.set(key, result);
  return result;
}

/** A load as the 3D view draws it, or null for one it only marks (an area load with nothing to stand in a room). */
export const loadLook = (item: Partial<LoadItem> & { loadId: string }): ItemLook | null => loadShown(item).look;

/** The people, furniture and lights of a load, round one point. Empty for an appliance. */
export const loadPlacedAlone = (item: Partial<LoadItem> & { loadId: string }): LoadPlaced[] => loadShown(item).placed;

/** Something standing on the site, or null for a ground area. */
export function outdoorLook(item: OutdoorItem): ItemLook | null {
  const product = getOutdoorProduct(item.kind);
  if (!product || product.form === 'area') return null;
  const model = outdoorModel(item);
  return alone(model ?? block(`block|site|${item.kind}|${item.lengthM}|${item.widthM}|${item.heightM}`, item.lengthM, item.widthM, item.heightM), outdoorColor(item), { fill: true });
}

const INCH = 0.0254;

/** A short length of a duct product, open at its ends, with what tells it from the others. */
export function ductLook(product: DuctProduct): ItemLook {
  const w = product.defaultWidthIn * INCH;
  const h = (product.defaultHeightIn ?? product.defaultWidthIn) * INCH;
  const L = w * 2.4;
  const skin = product.group === 'Flexible' ? 'aluminum' : product.group === 'Phenolic' ? 'linen' : product.group === 'Fabric' ? 'white' : product.group === 'Grease' ? 'stainless' : 'galvanized';
  const parts: UnitPart[] = [];
  if (product.shape === 'round') {
    const r = w / 2;
    parts.push({ k: 'cyl', m: skin, axis: 'x', c: [0, 0, r], r, h: L }, ...[-1, 1].map((s): UnitPart => ({ k: 'cyl', m: 'dark', axis: 'x', c: [s * (L / 2), 0, r], r: r * 0.92, h: 0.004 })));
    // Spiral seams, the ribs of a flexible duct, the welded joints of a grease duct.
    const rings = product.group === 'Flexible' ? 13 : product.group === 'Round metal' ? 7 : product.group === 'Grease' ? 2 : 0;
    parts.push(...range(rings).map((index): UnitPart => ({ k: 'cyl', m: product.group === 'Grease' ? 'base' : skin, axis: 'x', c: [(-0.5 + (index + 0.5) / rings) * L, 0, r], r: r * (product.group === 'Flexible' ? 1.07 : 1.025), h: L * (product.group === 'Flexible' ? 0.035 : 0.016) })));
    // The holes a fabric duct lets its air out through, along both sides.
    if (product.group === 'Fabric') parts.push(...range(9).map((index): UnitPart => ({ k: 'ball', m: 'dark', c: [(-0.44 + index * 0.11) * L, -r * 0.98, r * 0.8], r: r * 0.045 })));
  } else {
    parts.push(slab(skin, [-L / 2, -w / 2, 0], [L / 2, w / 2, h], { edge: true }), ...[-1, 1].map((s): UnitPart => slab('dark', [s * (L / 2 + 0.012) - 0.002, -w * 0.46, h * 0.07], [s * (L / 2 + 0.012) + 0.002, w * 0.46, h * 0.93])));
    const flange = product.group === 'Phenolic' ? 'aluminum' : 'base';
    parts.push(...[-0.5, 0, 0.5].map((t): UnitPart => slab(flange, [t * L - 0.012, -w / 2 - 0.02, -0.02], [t * L + 0.012, w / 2 + 0.02, h + 0.02])));
  }
  return alone({ key: `duct|${product.id}`, parts }, SERVICE_COLOR.supply);
}
