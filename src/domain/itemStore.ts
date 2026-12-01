/**
 * The user's own databases of items (src/domain/equipmentTypes.ts). They live in this browser's IndexedDB, which has
 * room for thousands of items, and are read into memory before the workspace opens so product lookups stay immediate.
 * A project keeps a copy of everything of the user's that it uses (`Project.products`, `Project.constructions`), so it
 * opens without the database.
 */
import { keepLocal } from './keepLocal';
import { databaseProduct, getProduct, isBuiltinProduct, setUserProducts, type CatalogProduct } from './catalog';
import {
  cloneLayers,
  databaseAssembly,
  databaseMaterial,
  getAssembly,
  getMaterial,
  isBuiltinAssembly,
  isBuiltinMaterial,
  loadAddedAssemblies,
  loadAddedMaterials,
  parseAssembly,
  parseMaterial,
  sameConstruction,
  sameLayers,
  setUserConstructions,
  type ConstructionAssembly,
  type ConstructionMaterial,
  type KeptConstructions,
} from './constructionLibrary';
import { sameProduct } from './equipmentTypes';
import { nowIso } from './ids';
import { defaultSections } from './airUnits';
import { withStores } from './itemDb';
import { openItemFiles } from './itemFiles';
import { BUILTIN_SOURCE, setSourcesOff } from './itemSources';
import type { PlacedEquipment, Project, StackLayer, UnitSection } from './types';

export interface ItemDatabase {
  id: string;
  name: string;
  /** The last file read into it. Empty when its items were added by hand. */
  fileName: string;
  createdAt: string;
  updatedAt: string;
  products: CatalogProduct[];
  materials: ConstructionMaterial[];
  assemblies: ConstructionAssembly[];
  /** Its items are left out of the Catalogue and the pickers. */
  off?: boolean;
}

/** Items to put in, or of one database. */
export interface ItemSet {
  products: CatalogProduct[];
  materials: ConstructionMaterial[];
  assemblies: ConstructionAssembly[];
}

/** Things added by hand, and those kept before there were databases. */
export const MY_ITEMS = { id: 'user-my-items', name: 'My items' } as const;

const CHANNEL = 'hvac-item-databases';
const BUILTIN_OFF_KEY = 'hvac-library-builtin-off';
const MOVED_KEY = 'hvac-library-moved-v1';

let databases: ItemDatabase[] = [];
let builtinOff = false;
let problem: string | null = null;
const listeners = new Set<() => void>();
let channel: BroadcastChannel | null = null;

function publish(next: ItemDatabase[]): void {
  databases = [...next].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  setUserProducts(databases.flatMap(item => item.products));
  setUserConstructions(databases.flatMap(item => item.materials), databases.flatMap(item => item.assemblies));
  setSourcesOff([...databases.filter(item => item.off).map(item => item.id), ...(builtinOff ? [BUILTIN_SOURCE] : [])]);
  listeners.forEach(listener => listener());
}

const isProduct = (value: unknown): value is CatalogProduct => {
  const item = value as Partial<CatalogProduct> | null;
  return !!item && typeof item === 'object' && typeof item.id === 'string' && typeof item.name === 'string' && typeof item.category === 'string' && Array.isArray(item.gaps);
};

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** A stored or backed-up database, with what can't be used left out. Null when it isn't one. */
export function parseDatabase(value: unknown): ItemDatabase | null {
  const row = value as Partial<ItemDatabase> | null;
  if (!row || typeof row.id !== 'string' || typeof row.name !== 'string' || !row.id.startsWith('user-')) return null;
  const owner = { id: row.id, name: row.name };
  const origin = (item: unknown) => ((item as { origin?: unknown } | null)?.origin === 'manual' ? ('manual' as const) : ('import' as const));
  return {
    ...owner,
    fileName: String(row.fileName ?? ''),
    createdAt: String(row.createdAt ?? ''),
    updatedAt: String(row.updatedAt ?? ''),
    products: list(row.products).filter(isProduct).filter(item => !isBuiltinProduct(item.id)),
    materials: list(row.materials).flatMap(item => {
      const read = parseMaterial(item, origin(item));
      return read.ok && !isBuiltinMaterial(read.material.id) ? [{ ...read.material, database: owner }] : [];
    }),
    assemblies: list(row.assemblies).flatMap(item => {
      const read = parseAssembly(item, origin(item));
      return read.ok && !isBuiltinAssembly(read.assembly.id) ? [{ ...read.assembly, database: owner }] : [];
    }),
    ...(row.off === true ? { off: true } : {}),
  };
}

async function read(): Promise<ItemDatabase[]> {
  const rows = await withStores<unknown[]>(['databases'], 'readonly', store => store('databases').getAll());
  return rows.flatMap(value => parseDatabase(value) ?? []);
}

function readSettings(): void {
  try {
    builtinOff = window.localStorage.getItem(BUILTIN_OFF_KEY) === '1';
  } catch {
    builtinOff = false;
  }
}

/**
 * Materials and components added before there were databases move into "My items", keeping their ids. What they were
 * kept in is left as it was.
 */
async function moveOldItems(): Promise<void> {
  try {
    if (window.localStorage.getItem(MOVED_KEY)) return;
  } catch {
    return;
  }
  const taken = new Set(databases.flatMap(item => [...item.materials, ...item.assemblies].map(entry => entry.id)));
  const fresh = <T extends { id: string }>(items: T[]): T[] => items.filter(item => !taken.has(item.id)).map(item => ({ ...item, database: MY_ITEMS }));
  const materials = fresh(loadAddedMaterials());
  const assemblies = fresh(loadAddedAssemblies());
  if (materials.length + assemblies.length > 0) {
    const mine = myItems();
    await saveDatabase({ ...mine, materials: [...mine.materials, ...materials], assemblies: [...mine.assemblies, ...assemblies] });
  }
  if (!problem) keepLocal(MOVED_KEY, nowIso());
}

/** Read the databases into memory. Never rejects: a browser without storage starts with none, and says so. */
export async function openItemStore(): Promise<void> {
  if (typeof window === 'undefined') return;
  await openItemFiles();
  readSettings();
  try {
    publish(await read());
    problem = null;
  } catch {
    problem = 'This browser can’t store databases (a private window, or storage is blocked). Imported items last until you close the tab.';
    publish(databases);
  }
  await moveOldItems().catch(() => undefined);
  if (!channel && typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = () => {
      readSettings();
      void read().then(publish, () => undefined);
    };
  }
}

export function listDatabases(): ItemDatabase[] {
  return databases;
}

/** Why databases can't be kept, if they can't. */
export function storeProblem(): string | null {
  return problem;
}

export function onDatabasesChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const itemCount = (database: ItemSet): number => database.products.length + database.materials.length + database.assemblies.length;

/** Add or replace databases. Rejects when the browser refuses to store them; nothing changes then. */
export async function saveDatabases(next: readonly ItemDatabase[]): Promise<void> {
  if (!problem)
    await withStores(['databases'], 'readwrite', store => {
      for (const database of next) store('databases').put(database);
    });
  const ids = new Set(next.map(item => item.id));
  publish([...databases.filter(item => !ids.has(item.id)), ...next]);
  channel?.postMessage('changed');
}

export const saveDatabase = (database: ItemDatabase): Promise<void> => saveDatabases([database]);

export async function removeDatabase(id: string): Promise<void> {
  if (!problem) await withStores(['databases'], 'readwrite', store => void store('databases').delete(id));
  publish(databases.filter(item => item.id !== id));
  channel?.postMessage('changed');
}

export async function setDatabaseOn(id: string, on: boolean): Promise<void> {
  const found = databases.find(item => item.id === id);
  if (found) await saveDatabase({ ...found, off: on ? undefined : true });
}

export const isBuiltinOn = (): boolean => !builtinOff;

/** List the starter set's equipment, materials and components, or leave them out. Other built-in items always show. */
export function setBuiltinOn(on: boolean): void {
  builtinOff = !on;
  try {
    if (on) window.localStorage.removeItem(BUILTIN_OFF_KEY);
    else window.localStorage.setItem(BUILTIN_OFF_KEY, '1');
  } catch {
    // Lasts until the tab closes.
  }
  publish(databases);
  channel?.postMessage('changed');
}

function myItems(): ItemDatabase {
  return databases.find(item => item.id === MY_ITEMS.id) ?? { ...MY_ITEMS, fileName: '', createdAt: nowIso(), updatedAt: nowIso(), products: [], materials: [], assemblies: [] };
}

const put = <T extends { id: string }>(items: readonly T[], item: T): T[] => (items.some(entry => entry.id === item.id) ? items.map(entry => (entry.id === item.id ? item : entry)) : [...items, item]);

/** Add a material by hand, or change one of the user's: it stays in the database it is in. */
export async function saveMaterial(item: ConstructionMaterial): Promise<void> {
  const home = databases.find(database => database.materials.some(entry => entry.id === item.id)) ?? myItems();
  await saveDatabase({ ...home, updatedAt: nowIso(), materials: put(home.materials, { ...item, database: { id: home.id, name: home.name } }) });
}

export async function saveAssembly(item: ConstructionAssembly): Promise<void> {
  const home = databases.find(database => database.assemblies.some(entry => entry.id === item.id)) ?? myItems();
  await saveDatabase({ ...home, updatedAt: nowIso(), assemblies: put(home.assemblies, { ...item, database: { id: home.id, name: home.name } }) });
}

/** Take one material or component out of its database. A window or door material takes its ready-made component along. */
export async function removeConstruction(id: string): Promise<void> {
  const home = databases.find(database => database.materials.some(entry => entry.id === id) || database.assemblies.some(entry => entry.id === id));
  if (!home) return;
  await saveDatabase({ ...home, updatedAt: nowIso(), materials: home.materials.filter(entry => entry.id !== id), assemblies: home.assemblies.filter(entry => entry.id !== id && entry.unitOf !== id) });
}

/** Other databases whose components have layers of this one's materials. */
export function databasesNeeding(database: ItemDatabase): ItemDatabase[] {
  const ids = new Set(database.materials.map(item => item.id));
  return databases.filter(item => item.id !== database.id && item.assemblies.some(assembly => assembly.layers.some(layer => ids.has(layer.materialId))));
}

/** The project with a copy of each imported product it uses. The same project when its copies are already right. */
function keepProducts(project: Project): Project {
  const kept: Record<string, CatalogProduct> = {};
  for (const item of project.equipment) {
    if (isBuiltinProduct(item.catalogId) || kept[item.catalogId]) continue;
    const product = project.products?.[item.catalogId] ?? getProduct(item.catalogId);
    if (product) kept[item.catalogId] = product;
  }
  const before = project.products ?? {};
  const ids = Object.keys(kept);
  if (ids.length === Object.keys(before).length && ids.every(id => before[id] === kept[id])) return project;
  return { ...project, products: ids.length > 0 ? kept : undefined };
}

type Assignment = { constructionId?: string | null; layers?: StackLayer[] };

/** Every surface, shared wall, door and window of a project that can have a construction. */
function assignmentsOf(project: Project): Assignment[] {
  return [
    ...project.rooms.flatMap(room => [room.surfaces.floor, room.surfaces.ceiling, ...Object.values(room.surfaces.walls), ...(room.edgeWalls ?? []), ...room.openings]),
    ...Object.values(project.interfaceWalls ?? {}),
  ].filter(Boolean);
}

const sameKeys = (a: object, b: object) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(key => key in b);

/** The project with a copy of each of the user's materials and components it uses. */
function keepConstructions(project: Project): Project {
  const before: KeptConstructions = project.constructions ?? { materials: {}, assemblies: {} };
  const next: KeptConstructions = { materials: {}, assemblies: {} };
  const layer = ({ materialId: id }: StackLayer) => {
    if (next.materials[id] || isBuiltinMaterial(id)) return;
    const found = before.materials[id] ?? getMaterial(id);
    if (found) next.materials[id] = found;
  };
  for (const { constructionId: id, layers } of assignmentsOf(project)) {
    layers?.forEach(layer);
    if (!id || next.assemblies[id] || isBuiltinAssembly(id)) continue;
    // Before components, a surface could name a single material.
    const found = before.assemblies[id] ?? getAssembly(id);
    if (found) {
      next.assemblies[id] = found;
      found.layers.forEach(layer);
    } else layer({ materialId: id, thicknessMm: null, place: '' });
  }
  const same = <T>(a: Record<string, T>, b: Record<string, T>) => sameKeys(a, b) && Object.keys(a).every(id => a[id] === b[id]);
  if (same(before.materials, next.materials) && same(before.assemblies, next.assemblies)) return project;
  return { ...project, constructions: Object.keys(next.materials).length + Object.keys(next.assemblies).length > 0 ? next : undefined };
}

/** The project with its own copy of everything of the user's that it uses. */
export function keepItems(project: Project): Project {
  return keepConstructions(keepProducts(project));
}

/** What this project keeps that differs from its database now. */
export function outdatedItems(project: Project): ItemSet {
  return {
    products: Object.values(project.products ?? {}).flatMap(kept => {
      const now = databaseProduct(kept.id);
      return now && !sameProduct(kept, now) ? [now] : [];
    }),
    materials: Object.values(project.constructions?.materials ?? {}).flatMap(kept => {
      const now = databaseMaterial(kept.id);
      return now && !sameConstruction(kept, now) ? [now] : [];
    }),
    assemblies: Object.values(project.constructions?.assemblies ?? {}).flatMap(kept => {
      const now = databaseAssembly(kept.id);
      return now && !sameConstruction(kept, now) ? [now] : [];
    }),
  };
}

const bare = (sections: readonly UnitSection[]): string => JSON.stringify(sections.map(({ id: _id, ...section }) => section));

/** Take the databases' data for these products. Placed units whose sections were never edited take the new ones too. */
function updateProducts(project: Project, products: readonly CatalogProduct[]): Project {
  if (products.length === 0) return project;
  const next = new Map(products.map(item => [item.id, item]));
  const equipment = project.equipment.map((item): PlacedEquipment => {
    const now = next.get(item.catalogId);
    const before = project.products?.[item.catalogId];
    if (!now) return item;
    const untouched = item.sections && before?.unit && bare(item.sections) === bare(before.unit.sections.map(section => ({ ...section, id: '' })));
    return untouched ? { ...item, sections: defaultSections(now) } : { ...item };
  });
  return { ...project, equipment, products: { ...project.products, ...Object.fromEntries(next) } };
}

/** Take the databases' materials and components. Surfaces whose layers were never edited take the new layers too. */
function updateConstructions(project: Project, materials: readonly ConstructionMaterial[], assemblies: readonly ConstructionAssembly[]): Project {
  if (materials.length + assemblies.length === 0) return project;
  const before = project.constructions ?? { materials: {}, assemblies: {} };
  const next = new Map(assemblies.map(item => [item.id, item]));
  const fresh = <T extends Assignment>(assignment: T): T => {
    const now = assignment?.constructionId ? next.get(assignment.constructionId) : undefined;
    const old = now && before.assemblies[now.id];
    return now && old && assignment.layers && sameLayers(assignment.layers, old.layers) ? { ...assignment, layers: cloneLayers(now.layers) } : assignment;
  };
  const updated: Project = {
    ...project,
    rooms: project.rooms.map(room => ({
      ...room,
      surfaces: {
        floor: fresh(room.surfaces.floor),
        ceiling: fresh(room.surfaces.ceiling),
        walls: { px: fresh(room.surfaces.walls.px), nx: fresh(room.surfaces.walls.nx), py: fresh(room.surfaces.walls.py), ny: fresh(room.surfaces.walls.ny) },
      },
      ...(room.edgeWalls ? { edgeWalls: room.edgeWalls.map(fresh) } : {}),
      openings: room.openings.map(fresh),
    })),
    ...(project.interfaceWalls ? { interfaceWalls: Object.fromEntries(Object.entries(project.interfaceWalls).map(([key, item]) => [key, fresh(item)])) } : {}),
    constructions: {
      materials: { ...before.materials, ...Object.fromEntries(materials.map(item => [item.id, item])) },
      assemblies: { ...before.assemblies, ...Object.fromEntries(next) },
    },
  };
  // New layers may be of materials it had no copy of.
  return keepConstructions(updated);
}

export function updateItems(project: Project, items: ItemSet): Project {
  return updateConstructions(updateProducts(project, items.products), items.materials, items.assemblies);
}

/** Names of the projects that use any of these items. */
export function projectsUsing(projects: readonly Project[], items: ItemSet): string[] {
  const products = new Set(items.products.map(item => item.id));
  const materials = new Set(items.materials.map(item => item.id));
  const assemblies = new Set(items.assemblies.map(item => item.id));
  return projects
    .filter(
      project =>
        project.equipment.some(item => products.has(item.catalogId)) ||
        (materials.size + assemblies.size > 0 && assignmentsOf(project).some(item => (item.constructionId != null && (assemblies.has(item.constructionId) || materials.has(item.constructionId))) || item.layers?.some(layer => materials.has(layer.materialId)))),
    )
    .map(project => project.name);
}

/** Unique name for a new database. */
export function freshName(wanted: string): string {
  const names = new Set(databases.map(item => item.name));
  if (!names.has(wanted)) return wanted;
  for (let n = 2; ; n += 1) if (!names.has(`${wanted} ${n}`)) return `${wanted} ${n}`;
}

