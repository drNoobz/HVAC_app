import { downloadText, fileSlug } from './download';
import { createId, nowIso } from './ids';
import { PROJECTS_KEY, readEntries, type PlannerState, type UnreadableEntry } from './projectStore';
import type { Project, StoredTemplate } from './types';

const KIND = 'hvac-project-file';
const EXTENSION = '.hvac.json';

const day = () => new Date().toLocaleDateString('en-CA');

function fileText(projects: readonly unknown[], templates: readonly unknown[]): string {
  return JSON.stringify({ kind: KIND, schemaVersion: 1, savedAt: nowIso(), projects, templates });
}

/** Save one project as a file that opens again here or in another browser. */
export function saveProjectFile(project: Project): void {
  downloadText(`${fileSlug(project.name)}${EXTENSION}`, fileText([project], []), 'application/json');
}

/** Every project and saved template in one file, with those that can't be read as they are. */
export function saveAllFile(state: PlannerState): void {
  const raw = (what: UnreadableEntry['what']) => state.unreadable.filter(item => item.what === what).map(item => item.value);
  downloadText(`hvac-projects-${day()}${EXTENSION}`, fileText([...state.projects, ...raw('project')], [...state.templates, ...raw('template')]), 'application/json');
}

/** One that can't be read, as it is. */
export function saveUnreadableFile(entry: UnreadableEntry): void {
  const value = entry.what === 'project' ? fileText([entry.value], []) : fileText([], [entry.value]);
  downloadText(`${fileSlug(entry.name)}-unreadable${EXTENSION}`, value, 'application/json');
}

/** The store exactly as the browser has it, for when the app can't read it. False when the browser gives no access. */
export function saveStoreFile(): boolean {
  try {
    downloadText(`hvac-projects-as-stored-${day()}.json`, window.localStorage.getItem(PROJECTS_KEY) ?? '', 'application/json');
    return true;
  } catch {
    return false;
  }
}

export type OpenedFile = { ok: true; state: PlannerState } | { ok: false; message: string };

/** Read a project file. Also reads one project on its own and the store as the browser has it. */
export function readProjectFile(name: string, text: string, prepare: (project: Project) => Project): OpenedFile {
  const fail = (message: string): OpenedFile => ({ ok: false, message });
  let value: Record<string, unknown> | null = null;
  try {
    const parsed = JSON.parse(text) as unknown;
    value = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return fail(`${name} is not a project file, or it is damaged.`);
  }
  if (value && typeof value.schemaVersion === 'number' && value.schemaVersion > 1) return fail(`${name} is from a newer version of this app.`);
  if (value?.kind === 'hvac-library-backup') return fail(`${name} is a Library backup. Drop it in the Library.`);
  const single = value && value.kind == null && Array.isArray(value.rooms) && typeof value.id === 'string';
  const projects = single ? [value] : Array.isArray(value?.projects) ? value.projects : [];
  const templates = Array.isArray(value?.templates) ? value.templates : [];
  if (projects.length + templates.length === 0) return fail(`${name} has no project in it. A project file is saved with Export, then Project file.`);
  const state = readEntries(projects, templates, prepare);
  if (state.projects.length + state.templates.length === 0) return fail(`The project in ${name} can’t be read.`);
  return { ok: true, state };
}

/** "Office", "Office 2", "Office 3": the first that is free. */
function freeName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  let n = 2;
  while (taken.has(`${name} ${n}`)) n += 1;
  return `${name} ${n}`;
}

/** Opened projects never replace one that is here: the same project opened again becomes a second one. */
export function addOpened(projects: readonly Project[], templates: readonly StoredTemplate[], opened: PlannerState): { projects: Project[]; templates: StoredTemplate[]; added: Project[] } {
  const ids = new Set(projects.map(item => item.id));
  const names = new Set(projects.map(item => item.name));
  const added = opened.projects.map(item => {
    const name = freeName(item.name, names);
    const id = ids.has(item.id) ? createId('prj') : item.id;
    names.add(name);
    ids.add(id);
    return id === item.id && name === item.name ? item : { ...item, id, name };
  });
  const templateIds = new Set(templates.map(item => item.id));
  const fresh = opened.templates.map(item => (templateIds.has(item.id) ? { ...item, id: createId('tpl') } : item));
  return { projects: [...added, ...projects], templates: [...fresh, ...templates], added };
}

/** A second copy of a project. Nothing in it changes but its name. */
export function copyOfProject(project: Project, projects: readonly Project[]): Project {
  const now = nowIso();
  return { ...project, id: createId('prj'), name: freeName(`${project.name} copy`, new Set(projects.map(item => item.name))), createdAt: now, updatedAt: now };
}
