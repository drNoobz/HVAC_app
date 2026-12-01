import { isBuiltinProduct, withProjectProducts, type CatalogProduct } from './catalog';
import { parseAssembly, parseMaterial, type KeptConstructions } from './constructionLibrary';
import { nowIso } from './ids';
import { assignTags } from './tags';
import { BUILDING_TYPES, type Project, type StoredTemplate } from './types';
import { normalizeProject } from './walls';

/**
 * The projects kept in this browser. Nothing here may lose one:
 * - each project is read by itself, and one that can't be read is kept as it is;
 * - when the whole store can't be read, nothing is written over it until the user says so;
 * - a save adds what other tabs wrote since, and a save that fails says why.
 */
export const PROJECTS_KEY = 'hvac-planner-state-v1';

const EMPTY_WALL_NOTE = 'No construction material assigned. Choose one from the material library, or add a row there.';

/** A project or template that can't be read, exactly as it was stored. */
export interface UnreadableEntry {
  what: 'project' | 'template';
  name: string;
  value: unknown;
}

export interface PlannerState {
  projects: Project[];
  templates: StoredTemplate[];
  unreadable: UnreadableEntry[];
}

/** Why the store could not be read: not ours to understand, from a newer version, or the browser gives no access. */
export type ReadProblem = 'damaged' | 'newer' | 'blocked';
export type SaveProblem = 'full' | 'newer' | 'blocked';

export type StoredRead = { ok: true; state: PlannerState } | { ok: false; problem: Exclude<ReadProblem, 'blocked'> };

export const emptyState = (): PlannerState => ({ projects: [], templates: [], unreadable: [] });

const record = (value: unknown): Record<string, unknown> | null => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null);
const text = (value: unknown, otherwise = ''): string => (typeof value === 'string' ? value : otherwise);
const list = <T>(value: T[] | undefined): T[] => (Array.isArray(value) ? value : []);

function readKept(value: KeptConstructions | undefined): KeptConstructions | undefined {
  const origin = (item: { origin?: string } | null) => (item?.origin === 'manual' ? 'manual' : 'import');
  const materials = Object.values(value?.materials ?? {}).flatMap(item => {
    const read = parseMaterial(item, origin(item));
    return read.ok ? [[read.material.id, read.material] as const] : [];
  });
  const assemblies = Object.values(value?.assemblies ?? {}).flatMap(item => {
    const read = parseAssembly(item, origin(item));
    return read.ok ? [[read.assembly.id, read.assembly] as const] : [];
  });
  return materials.length + assemblies.length > 0 ? { materials: Object.fromEntries(materials), assemblies: Object.fromEntries(assemblies) } : undefined;
}

function normalized(project: Project): Project {
  const next = normalizeProject(project, EMPTY_WALL_NOTE);
  const products = Object.fromEntries(
    Object.entries(project.products ?? {}).filter(([id, item]: [string, CatalogProduct | null]) => !isBuiltinProduct(id) && !!item && item.id === id && typeof item.name === 'string' && typeof item.category === 'string' && Array.isArray(item.gaps)),
  );
  return { ...next, products: Object.keys(products).length > 0 ? products : undefined, constructions: readKept(project.constructions) };
}

/** A stored project. Throws when it is not one; a missing label or date is filled in. */
export function readProject(value: unknown, tagged = true): Project {
  const raw = record(value) as Partial<Project> | null;
  if (!raw || typeof raw.id !== 'string' || !raw.id || !Array.isArray(raw.rooms)) throw new Error('not a project');
  for (const room of raw.rooms) {
    const sized = room && typeof room.id === 'string' && record(room.surfaces) && record(room.surfaces.floor) && record(room.surfaces.ceiling) && [room.xM, room.yM, room.lengthM, room.widthM, room.heightM].every(Number.isFinite);
    if (!sized) throw new Error('a space can’t be read');
  }
  const origin = record(raw.createdFrom);
  const created = text(raw.createdAt) || text(raw.updatedAt) || nowIso();
  const project: Project = {
    ...(raw as Project),
    schemaVersion: 1,
    name: text(raw.name, 'Untitled project'),
    location: text(raw.location),
    subtype: text(raw.subtype),
    details: text(raw.details),
    buildingType: BUILDING_TYPES.some(item => item.id === raw.buildingType) ? raw.buildingType! : 'other',
    units: raw.units === 'SI' ? 'SI' : 'IP',
    createdFrom: origin && typeof origin.label === 'string' ? (raw.createdFrom as Project['createdFrom']) : { kind: 'blank', label: 'Project' },
    rooms: raw.rooms.map(room => ({ ...room, name: text(room.name, 'Space'), use: text(room.use, 'Unassigned'), zM: Number.isFinite(room.zM) ? room.zM : 0, openings: list(room.openings).filter(item => !!item && typeof item.id === 'string') })),
    systems: list(raw.systems).filter(system => !!system && typeof system.id === 'string'),
    equipment: list(raw.equipment),
    preliminary: true,
    createdAt: created,
    updatedAt: text(raw.updatedAt, created),
  };
  return withProjectProducts(project.products, () => (tagged ? assignTags(normalized(project)) : normalized(project)));
}

function readTemplate(value: unknown): StoredTemplate {
  const raw = record(value);
  if (!raw || typeof raw.id !== 'string' || typeof raw.name !== 'string') throw new Error('not a template');
  return { id: raw.id, name: raw.name, description: text(raw.description), updatedAt: text(raw.updatedAt) || nowIso(), project: readProject(raw.project, false) };
}

const nameOf = (value: unknown, otherwise: string): string => text(record(value)?.name).trim() || otherwise;

/** Read projects and templates one by one. What can't be read comes back as it was. */
export function readEntries(projects: readonly unknown[], templates: readonly unknown[], prepare: (project: Project) => Project): PlannerState {
  const state = emptyState();
  for (const value of projects) {
    try {
      state.projects.push(prepare(readProject(value)));
    } catch {
      state.unreadable.push({ what: 'project', name: nameOf(value, 'Project'), value });
    }
  }
  for (const value of templates) {
    try {
      const template = readTemplate(value);
      state.templates.push({ ...template, project: prepare(template.project) });
    } catch {
      state.unreadable.push({ what: 'template', name: nameOf(value, 'Template'), value });
    }
  }
  return state;
}

/** Read the whole store. What could not be read last time is tried again. */
export function readPlanner(raw: string | null, prepare: (project: Project) => Project): StoredRead {
  if (!raw) return { ok: true, state: emptyState() };
  let value: Record<string, unknown> | null;
  try {
    value = record(JSON.parse(raw));
  } catch {
    return { ok: false, problem: 'damaged' };
  }
  if (!value) return { ok: false, problem: 'damaged' };
  if (typeof value.schemaVersion === 'number' && value.schemaVersion > 1) return { ok: false, problem: 'newer' };
  if (!Array.isArray(value.projects) || (value.templates != null && !Array.isArray(value.templates))) return { ok: false, problem: 'damaged' };
  const before = Array.isArray(value.unreadable) ? (value.unreadable as unknown[]).flatMap<Record<string, unknown>>(item => record(item) ?? []) : [];
  const again = (what: UnreadableEntry['what']) => before.filter(item => item.what === what).map(item => item.value);
  return {
    ok: true,
    state: readEntries([...value.projects, ...again('project')], [...((value.templates as unknown[] | undefined) ?? []), ...again('template')], prepare),
  };
}

export function loadPlanner(prepare: (project: Project) => Project): { raw: string | null; read: StoredRead | { ok: false; problem: 'blocked' } } {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(PROJECTS_KEY);
  } catch {
    return { raw: null, read: { ok: false, problem: 'blocked' } };
  }
  return { raw, read: readPlanner(raw, prepare) };
}

/** One list after this tab's changes since `base` are made to what is stored. */
function mergeList<T extends { id: string }>(after: readonly T[], base: readonly T[], stored: readonly T[]): T[] {
  const was = new Map(base.map(item => [item.id, item]));
  const now = new Map(stored.map(item => [item.id, item]));
  const kept = after.flatMap(item => {
    const before = was.get(item.id);
    // Changed or made here.
    if (before !== item) return [item];
    // Not touched here: as the other tab left it, or gone if it deleted it.
    return now.get(item.id) ?? [];
  });
  const here = new Set(after.map(item => item.id));
  return [...kept, ...stored.filter(item => !here.has(item.id) && !was.has(item.id))];
}

const sameList = <T>(a: readonly T[], b: readonly T[]) => a === b || (a.length === b.length && a.every((item, i) => item === b[i]));

export const sameState = (a: PlannerState, b: PlannerState): boolean => sameList(a.projects, b.projects) && sameList(a.templates, b.templates) && sameList(a.unreadable, b.unreadable);

/** What this tab has, with what other tabs stored since it last read or wrote (`base`). */
export function mergeStored(after: PlannerState, base: PlannerState, stored: PlannerState): PlannerState {
  if (sameState(after, base)) return stored;
  return {
    projects: mergeList(after.projects, base.projects, stored.projects),
    templates: mergeList(after.templates, base.templates, stored.templates),
    unreadable: sameList(after.unreadable, base.unreadable) ? stored.unreadable : after.unreadable,
  };
}

export type SaveResult = { ok: true; raw: string; state: PlannerState } | { ok: false; problem: SaveProblem };

/** Write the store, with other tabs' changes since `lastRaw` kept. */
export function savePlanner(after: PlannerState, base: PlannerState, lastRaw: string | null, prepare: (project: Project) => Project): SaveResult {
  let state = after;
  try {
    const raw = window.localStorage.getItem(PROJECTS_KEY);
    if (raw !== lastRaw && raw) {
      const read = readPlanner(raw, prepare);
      if (read.ok) state = mergeStored(after, base, read.state);
      else if (read.problem === 'newer') return { ok: false, problem: 'newer' };
    }
  } catch {
    return { ok: false, problem: 'blocked' };
  }
  const raw = JSON.stringify({ schemaVersion: 1, projects: state.projects, templates: state.templates, ...(state.unreadable.length > 0 ? { unreadable: state.unreadable } : {}) });
  try {
    window.localStorage.setItem(PROJECTS_KEY, raw);
  } catch (error) {
    const full = error instanceof DOMException && (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED');
    return { ok: false, problem: full ? 'full' : 'blocked' };
  }
  return { ok: true, raw, state };
}
