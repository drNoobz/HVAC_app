/**
 * Internal loads in the 3D view. An appliance is drawn as what it is (`loadModels.ts`), in its own size and place, with
 * a thin line round it on the floor in its category colour. People, furniture and lights stand where `loadLayout.ts`
 * puts them, the same as on the plan.
 */
import { getLoadProduct, isPassable, LOAD_CATEGORY_COLOR } from './loadCatalog';
import { facing, layoutLoads, reach } from './loadLayout';
import { loadLabel, loadPlanSize } from './loads';
import { applianceModel, fixtureModel, furnitureModel, outlineModel, personModel, standHeight, standModel, topHeight } from './loadModels';
import type { SceneLabel, ScenePiece, Vec3 } from './scene3d';
import type { Project, Room, Selection } from './types';
import type { UnitModel } from './unitModels';
import { LABEL_PRIORITY } from './viewRules';
import { roomLoop } from './wallDraw';

type Copy = { at: Vec3; yaw: number };

/** A pendant's length, and how high its lower edge hangs over the floor at least. */
const PENDANT_DROP_M = 0.83;
const PENDANT_CLEAR_M = 2;

export function addLoads(pieces: ScenePiece[], labels: SceneLabel[], project: Project, slabM: number, hung: ReadonlyMap<string, number>): void {
  const loads = project.loads ?? [];
  if (loads.length === 0) return;
  const rooms = new Map(project.rooms.map(room => [room.id, room]));
  const layout = layoutLoads(project);
  const loops = new Map<string, { x: number; y: number }[]>();
  const loopOf = (room: Room | undefined) => {
    if (!room) return null;
    if (!loops.has(room.id)) loops.set(room.id, roomLoop(room));
    return loops.get(room.id)!;
  };

  for (const item of loads) {
    const product = getLoadProduct(item.loadId);
    const color = product ? LOAD_CATEGORY_COLOR[product.category] : '#7a7f85';
    const room = item.roomId ? rooms.get(item.roomId) : undefined;
    const base = (room?.zM ?? 0) + slabM;
    const loop = loopOf(room);
    const pick: Selection = { kind: 'load', id: item.id };
    const common = { category: product?.category === 'fixtures' ? ('fixtures' as const) : ('loads' as const), color, pick };
    let labelAt: Vec3 = [item.xM, item.yM, base + 0.35];
    let count = 0;
    /** Copies of one model, drawn together. */
    const draw = (model: UnitModel, copies: Copy[], extra: { noShadow?: boolean } = {}) => {
      if (copies.length === 0) return;
      count += 1;
      pieces.push({ ...common, ...extra, key: `load:${item.id}:${count}`, shape: 'model', at: copies[0].at, yaw: copies[0].yaw, model, ...(copies.length > 1 ? { copies } : {}) });
    };
    const planSize = loadPlanSize(item);
    const heightM = planSize?.heightM ?? product?.size?.heightM ?? 0.9;
    const appliance = product ? applianceModel(product, planSize ? { lengthM: planSize.lengthM, widthM: planSize.widthM, heightM } : null) : null;
    const placed = layout.get(item.id) ?? [];

    if (product && appliance) {
      const { L, W, H } = appliance.size;
      const yaw = facing(item, W, loop);
      let lift = standHeight(product, H);
      if (lift > 0) {
        // On whatever it was dropped on, else on a plain table.
        const under = loads.find(other => {
          const size = other.id === item.id || isPassable(other.loadId) ? null : loadPlanSize(other);
          const otherProduct = size ? getLoadProduct(other.loadId) : undefined;
          if (!size || !otherProduct || standHeight(otherProduct, size.heightM ?? 0.9) > 0) return false;
          const half = reach(size.lengthM, size.widthM, other.yawDeg);
          return Math.abs(other.xM - item.xM) < half.hx && Math.abs(other.yM - item.yM) < half.hy;
        });
        if (under) lift = topHeight(under.loadId, under.heightM ?? 0.9);
        else draw(standModel(product.category === 'plug' && lift < 0.8 ? 'desk' : 'kitchen', Math.max(L + 0.04, 0.5), Math.max(W + 0.04, 0.5), lift), [{ at: [item.xM, item.yM, base], yaw }]);
      }
      if (planSize) draw(outlineModel(L, W), [{ at: [item.xM, item.yM, base], yaw }]);
      draw(appliance.model, [{ at: [item.xM, item.yM, base + lift], yaw }]);
      labelAt = [item.xM, item.yM, base + lift + H + 0.3];
    } else if (placed.length > 0) {
      const byModel = new Map<UnitModel, Copy[]>();
      const add = (model: UnitModel, at: Vec3, yaw: number) => {
        if (!byModel.has(model)) byModel.set(model, []);
        byModel.get(model)!.push({ at, yaw });
      };
      let top = 1.05;
      for (const part of placed) {
        if (part.k === 'furniture') add(furnitureModel(part.kind, part.length), [part.x, part.y, base], part.yaw);
        else if (part.k === 'person') {
          add(personModel(part.variant, part.pose, part.outfit), [part.x, part.y, base + (part.lift ?? 0)], part.yaw);
          top = Math.max(top, (part.pose === 'sit' || part.pose === 'watch' ? 1.45 : 1.85) + (part.lift ?? 0));
        } else if (room) {
          const ceilingZ = hung.get(room.id);
          // In a hung ceiling troffers are recessed, and pendants keep clear of people's heads.
          top =
            ceilingZ == null ? room.zM + room.heightM - slabM - 0.02 : part.fixture === 'troffer' ? ceilingZ + 0.056 : part.fixture === 'pendant' ? Math.max(ceilingZ, base + PENDANT_CLEAR_M + PENDANT_DROP_M) : ceilingZ;
          add(fixtureModel(part.fixture), [part.x, part.y, top], part.yaw);
        }
      }
      const light = placed[0].k === 'light';
      byModel.forEach((copies, model) => draw(model, copies, light ? { noShadow: true } : {}));
      labelAt = [placed[0].x, placed[0].y, light ? top - 1 : base + top + 0.3];
    } else if (planSize) {
      labelAt = [item.xM, item.yM, base + heightM + 0.3];
      count += 1;
      pieces.push({ ...common, key: `load:${item.id}`, shape: 'box', center: [item.xM, item.yM, base + heightM / 2], size: [planSize.lengthM, planSize.widthM, heightM], yaw: (item.yawDeg * Math.PI) / 180, fill: true, edges: true });
    }
    // Nothing to draw (no room, none of it, or no space for it): a marker on the floor, as on the plan.
    if (count === 0) pieces.push({ ...common, key: `load:${item.id}`, shape: 'puck', at: [item.xM, item.yM, base + 0.04], radius: 0.3, height: 0.08 });
    labels.push({ key: `load:${item.id}:label`, category: common.category, text: loadLabel(item, product), at: labelAt, priority: LABEL_PRIORITY.load, detailOnly: true, pick });
  }
}
