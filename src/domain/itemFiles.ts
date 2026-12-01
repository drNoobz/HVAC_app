/**
 * What each catalogue item is drawn with: its 2D picture on the plan and its 3D model. Left alone, an item is drawn as
 * its type is. The user can pick another built-in item's, or their own file: an image, or a STEP (.stp) model that was
 * read once (`stepReader.ts`) and is kept as triangles. Choices and files live in this browser, beside the databases;
 * a project opened elsewhere draws its items as their types are.
 */
import { withStores } from './itemDb';
import type { UnitMaterial, UnitPart, V3 } from './unitModels';

export interface PictureFile {
  id: string;
  kind: 'picture';
  name: string;
  /** PNG as a data address. A line drawing holds only its ink, as transparency. */
  url: string;
  /** A line drawing takes the plan's colour, so it reads in both themes. */
  line: boolean;
  w: number;
  h: number;
  addedAt: string;
}

export interface ModelFile {
  id: string;
  kind: 'model';
  name: string;
  /** As the file has it, metres. */
  size: V3;
  triangles: number;
  addedAt: string;
}

/** Triangles of one colour, metres, as the file has them. */
export interface ModelMesh {
  m: UnitMaterial;
  /** The file's own colour, where it is none of the app's materials. */
  tint?: string;
  position: Float32Array;
  normal: Float32Array;
}

export type PictureChoice = { from: 'item'; id: string } | { from: 'file'; id: string };

export interface ModelTurn {
  /** The file's axis that points up. */
  up: 'x' | 'y' | 'z';
  /** Then turned this far round, anticlockwise from above. */
  turn: 0 | 90 | 180 | 270;
  /** Stretched to the item's size, instead of keeping its shape inside it. */
  stretch: boolean;
}
export type ModelChoice = { from: 'item'; id: string } | ({ from: 'file'; id: string } & ModelTurn);

export interface ItemChoice {
  /** Product id. */
  id: string;
  picture?: PictureChoice;
  model?: ModelChoice;
}

type ItemFile = PictureFile | ModelFile;

let files: ReadonlyMap<string, ItemFile> = new Map();
let choices: ReadonlyMap<string, ItemChoice> = new Map();
const meshes = new Map<string, ModelMesh[]>();
const asked = new Set<string>();
let kept = true;
let version = 0;
const listeners = new Set<() => void>();
let channel: BroadcastChannel | null = null;

function changed(tell: boolean): void {
  version += 1;
  listeners.forEach(listener => listener());
  if (tell) channel?.postMessage('changed');
}

async function read(): Promise<void> {
  const [fileRows, choiceRows] = await Promise.all([
    withStores<ItemFile[]>(['files'], 'readonly', store => store('files').getAll()),
    withStores<ItemChoice[]>(['choices'], 'readonly', store => store('choices').getAll()),
  ]);
  files = new Map(fileRows.map(item => [item.id, item]));
  choices = new Map(choiceRows.map(item => [item.id, item]));
}

/** Never rejects: a browser without storage keeps files until the tab closes. */
export async function openItemFiles(): Promise<void> {
  try {
    await read();
    kept = true;
  } catch {
    kept = false;
  }
  changed(false);
  if (!channel && typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel('hvac-item-files');
    channel.onmessage = () => void read().then(() => changed(false), () => undefined);
  }
}

/** Goes up whenever anything here changes. */
export const itemFilesVersion = (): number => version;

export function onItemFilesChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const byName = (a: ItemFile, b: ItemFile) => a.name.localeCompare(b.name);
export const listPictures = (): PictureFile[] => [...files.values()].filter((item): item is PictureFile => item.kind === 'picture').sort(byName);
export const listModels = (): ModelFile[] => [...files.values()].filter((item): item is ModelFile => item.kind === 'model').sort(byName);

export const allChoices = (): ItemChoice[] => [...choices.values()];
export const choiceOf = (productId: string): ItemChoice | undefined => choices.get(productId);

/** The user's image for an item, if it has one. */
export function pictureFileOf(productId: string): PictureFile | null {
  const choice = choices.get(productId)?.picture;
  const file = choice?.from === 'file' ? files.get(choice.id) : null;
  return file?.kind === 'picture' ? file : null;
}

/** The user's model for an item, if it has one. */
export function modelFileOf(productId: string): { file: ModelFile; turn: ModelTurn } | null {
  const choice = choices.get(productId)?.model;
  const file = choice?.from === 'file' ? files.get(choice.id) : null;
  return choice?.from === 'file' && file?.kind === 'model' ? { file, turn: choice } : null;
}

/** Whether a file of the user's is here already. */
export const hasItemFile = (id: string): boolean => files.has(id);

export function modelFile(id: string): ModelFile | null {
  const file = files.get(id);
  return file?.kind === 'model' ? file : null;
}

/** A model's triangles, or null while they are read. Those listening are told when they are here. */
export function modelMeshes(id: string): ModelMesh[] | null {
  const hit = meshes.get(id);
  if (hit) return hit;
  if (kept && !asked.has(id)) {
    asked.add(id);
    withStores<ModelMesh[] | undefined>(['meshes'], 'readonly', store => store('meshes').get(id)).then(
      found => {
        if (!found) return;
        meshes.set(id, found);
        changed(false);
      },
      () => undefined
    );
  }
  return null;
}

export async function addPicture(file: PictureFile): Promise<void> {
  if (kept) await withStores(['files'], 'readwrite', store => void store('files').put(file));
  files = new Map(files).set(file.id, file);
  changed(true);
}

export async function addModel(file: ModelFile, shape: ModelMesh[], source: ArrayBuffer): Promise<void> {
  if (kept)
    await withStores(['files', 'meshes', 'sources'], 'readwrite', store => {
      store('files').put(file);
      store('meshes').put(shape, file.id);
      store('sources').put(source, file.id);
    });
  meshes.set(file.id, shape);
  files = new Map(files).set(file.id, file);
  changed(true);
}

/** The file as it was given, to download again. */
export async function modelSource(id: string): Promise<ArrayBuffer | null> {
  if (!kept) return null;
  return (await withStores<ArrayBuffer | undefined>(['sources'], 'readonly', store => store('sources').get(id))) ?? null;
}

/** Change what some items are drawn with. One without a picture or model of its own choosing is drawn as its type. */
export async function setChoices(next: readonly ItemChoice[]): Promise<void> {
  const empty = (item: ItemChoice) => !item.picture && !item.model;
  if (kept)
    await withStores(['choices'], 'readwrite', store => {
      for (const item of next) {
        if (empty(item)) store('choices').delete(item.id);
        else store('choices').put(item);
      }
    });
  const all = new Map(choices);
  for (const item of next) {
    if (empty(item)) all.delete(item.id);
    else all.set(item.id, item);
  }
  choices = all;
  changed(true);
}

/** Product ids drawn with a file. */
export const itemsWithFile = (fileId: string): string[] =>
  [...choices.values()].filter(item => (item.picture?.from === 'file' && item.picture.id === fileId) || (item.model?.from === 'file' && item.model.id === fileId)).map(item => item.id);

/** Remove a file. The items that had it are drawn as their types again. */
export async function removeItemFile(id: string): Promise<void> {
  const without = itemsWithFile(id).map((productId): ItemChoice => {
    const item = choices.get(productId)!;
    return { id: productId, picture: item.picture?.id === id ? undefined : item.picture, model: item.model?.id === id ? undefined : item.model };
  });
  await setChoices(without);
  if (kept)
    await withStores(['files', 'meshes', 'sources'], 'readwrite', store => {
      store('files').delete(id);
      store('meshes').delete(id);
      store('sources').delete(id);
    });
  const all = new Map(files);
  all.delete(id);
  files = all;
  meshes.delete(id);
  changed(true);
}

/* ---- Standing a model in an item's place ---- */

const UP: Record<ModelTurn['up'], (p: V3) => V3> = {
  z: p => p,
  y: ([x, y, z]) => [x, -z, y],
  x: ([x, y, z]) => [-z, y, x],
};

function turner({ up, turn }: Pick<ModelTurn, 'up' | 'turn'>): (p: V3) => V3 {
  const stand = UP[up];
  const [c, s] = turn === 90 ? [0, 1] : turn === 180 ? [-1, 0] : turn === 270 ? [0, -1] : [1, 0];
  return p => {
    const [x, y, z] = stand(p);
    return [x * c - y * s, x * s + y * c, z];
  };
}

/** A model's size as it stands. */
export const turnedSize = (size: V3, turn: Pick<ModelTurn, 'up' | 'turn'>): V3 => turner(turn)(size).map(Math.abs) as V3;

/** The way up and round that fits an item's proportions best. The file's own way up wins unless another is clearly better. */
export function bestTurn(size: V3, box: V3): ModelTurn {
  const off = (a: V3) => {
    const scale = Math.min(...a.map((side, i) => box[i] / Math.max(side, 1e-6)));
    return a.reduce((sum, side, i) => sum + Math.abs(Math.log(Math.max(side * scale, 1e-6) / box[i])), 0);
  };
  let best: { turn: ModelTurn; off: number } | null = null;
  for (const up of ['z', 'y', 'x'] as const) {
    for (const turn of [0, 90] as const) {
      const here = off(turnedSize(size, { up, turn })) + (up === 'z' ? 0 : up === 'y' ? 0.25 : 0.5) + (turn === 0 ? 0 : 0.02);
      if (!best || here < best.off) best = { turn: { up, turn, stretch: false }, off: here };
    }
  }
  return best!.turn;
}

/** The parts of a model stood in an item's footprint, on its underside. */
export function modelParts(shape: readonly ModelMesh[], turn: ModelTurn, box: V3): UnitPart[] {
  const place = turner(turn);
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  const turned = shape.map(mesh => {
    const position = new Float32Array(mesh.position.length);
    const normal = new Float32Array(mesh.normal.length);
    for (let i = 0; i < position.length; i += 3) {
      const p = place([mesh.position[i], mesh.position[i + 1], mesh.position[i + 2]]);
      const n = place([mesh.normal[i], mesh.normal[i + 1], mesh.normal[i + 2]]);
      for (let k = 0; k < 3; k += 1) {
        position[i + k] = p[k];
        normal[i + k] = n[k];
        lo[k] = Math.min(lo[k], p[k]);
        hi[k] = Math.max(hi[k], p[k]);
      }
    }
    return { mesh, position, normal };
  });
  const ratio = box.map((side, k) => side / Math.max(hi[k] - lo[k], 1e-6)) as V3;
  const same = Math.min(...ratio);
  const scale: V3 = turn.stretch ? ratio : [same, same, same];
  const from: V3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]];
  return turned.map(({ mesh, position, normal }): UnitPart => {
    for (let i = 0; i < position.length; i += 3) {
      for (let k = 0; k < 3; k += 1) {
        position[i + k] = (position[i + k] - from[k]) * scale[k];
        normal[i + k] /= scale[k];
      }
      const length = Math.hypot(normal[i], normal[i + 1], normal[i + 2]) || 1;
      for (let k = 0; k < 3; k += 1) normal[i + k] /= length;
    }
    return { k: 'mesh', m: mesh.m, position, normal, ...(mesh.tint ? { tint: mesh.tint } : {}) };
  });
}
