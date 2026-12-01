/** Search in the project: everything in it, in every phase, by name, tag, kind, or the space or system it is in. */
import { getProduct } from './catalog';
import { equipmentSearchText, loadSearchText, matchesSearch, type CatalogPhase } from './catalogSearch';
import { pointName } from './controlCatalog';
import { LOOP_FLUID_LABEL, pointsList } from './controls';
import { phaseOfLoad } from './checks';
import { getLoadProduct } from './loadCatalog';
import { loadLabel } from './loads';
import { outdoorName } from './outdoor';
import { systemOutline, type OutlineNode } from './systemTree';
import type { Project, Selection, ValveKind } from './types';
import { WALL_FACES } from './types';
import { wallName, wallRoleLabel } from './walls';

export interface ProjectHit {
  key: string;
  phase: CatalogPhase;
  label: string;
  /** Where it is or what it is, in grey. */
  detail: string;
  selection: Selection;
  /** For the row's picture. */
  roomId?: string;
  equipmentId?: string;
  ductId?: string;
  wall?: { constructionId: string | null | undefined };
  valve?: ValveKind;
}

/** Every hit: the one so named (SD-1 before SD-10), then names that match, then what is in a space or system that does. */
export function projectHits(project: Project, query: string): ProjectHit[] {
  if (!query.trim()) return [];
  const exact: ProjectHit[] = [];
  const first: ProjectHit[] = [];
  const rest: ProjectHit[] = [];
  const add = (hit: ProjectHit, more = '') => {
    if (hit.label.toLowerCase() === query.trim().toLowerCase()) exact.push(hit);
    else if (matchesSearch(query, hit.label)) first.push(hit);
    else if (matchesSearch(query, `${hit.label} ${hit.detail} ${more}`)) rest.push(hit);
  };
  const roomName = new Map(project.rooms.map(room => [room.id, room.name || 'Space']));
  for (const room of project.rooms) {
    const name = room.name || 'Space';
    add({ key: `room:${room.id}`, phase: 'spaces', label: name, detail: 'Space', selection: { kind: 'room', id: room.id }, roomId: room.id }, room.use);
    const wall = (ref: { edge: number } | { face: (typeof WALL_FACES)[number]['id'] }, constructionId: string | null | undefined) =>
      add({
        key: `wall:${room.id}:${'edge' in ref ? ref.edge : ref.face}`,
        phase: 'spaces',
        label: wallName(room, ref, project.rooms, project.northDeg),
        detail: name,
        selection: 'edge' in ref ? { kind: 'surface', roomId: room.id, face: 'walls', edge: ref.edge } : { kind: 'surface', roomId: room.id, face: 'walls', wallFace: ref.face },
        wall: { constructionId },
      }, constructionId ? wallRoleLabel(constructionId) : '');
    if (room.outline && room.outline.length >= 3) room.outline.forEach((_, edge) => wall({ edge }, room.edgeWalls?.[edge]?.constructionId));
    else WALL_FACES.forEach(face => wall({ face: face.id }, room.surfaces.walls[face.id].constructionId));
    for (const opening of room.openings)
      add({ key: `opening:${opening.id}`, phase: 'spaces', label: opening.kind === 'door' ? 'Door' : opening.kind === 'window' ? 'Window' : 'Opening', detail: name, selection: { kind: 'opening', roomId: room.id, id: opening.id } });
  }
  for (const item of project.outdoor ?? []) add({ key: `outdoor:${item.id}`, phase: 'spaces', label: outdoorName(item), detail: 'Site', selection: { kind: 'outdoor', id: item.id } });
  for (const item of project.loads ?? []) {
    const product = getLoadProduct(item.loadId);
    add({ key: `load:${item.id}`, phase: phaseOfLoad(project, item.loadId), label: loadLabel(item, product), detail: roomName.get(item.roomId ?? '') ?? 'No space', selection: { kind: 'load', id: item.id } }, product ? loadSearchText(product) : '');
  }
  const equipment = new Map(project.equipment.map(item => [item.id, item]));
  const walk = (node: OutlineNode, system: string) => {
    if (node.selection?.kind === 'system') add({ key: node.key, phase: 'systems', label: node.label, detail: 'System', selection: node.selection, equipmentId: node.equipmentId });
    else if (node.selection?.kind === 'equipment') {
      const item = equipment.get(node.selection.id);
      const product = item && getProduct(item.catalogId);
      const place = (item?.roomId && roomName.get(item.roomId)) || system;
      add({ key: node.key, phase: 'systems', label: node.label, detail: [node.kind, place].filter(Boolean).join(' · '), selection: node.selection, equipmentId: node.selection.id }, `${product ? equipmentSearchText(product) : ''} ${system}`);
    } else if (node.selection?.kind === 'duct') add({ key: node.key, phase: 'systems', label: node.label, detail: `Duct · ${system}`, selection: node.selection, ductId: node.ductId }, node.meta);
    node.children?.forEach(child => walk(child, system));
  };
  systemOutline(project).forEach(node => walk(node, node.label));
  for (const loop of project.plantLoops ?? []) add({ key: `loop:${loop.id}`, phase: 'systems', label: loop.name, detail: `Piping · ${LOOP_FLUID_LABEL[loop.fluid]}`, selection: { kind: 'loop', id: loop.id } });
  for (const point of project.controlPoints ?? [])
    add({ key: `point:${point.id}`, phase: 'controls', label: point.tag, detail: pointName(point), selection: { kind: 'point', id: point.id } });
  for (const row of pointsList(project))
    if (row.valve) add({ key: `valve:${row.tag}:${row.location}`, phase: 'controls', label: row.tag, detail: `${row.device} · ${row.location}`, selection: row.selection, valve: row.valve });
  return [...exact, ...first, ...rest];
}
