'use client';

/** Reads the user's images and STEP files into the Library, and gives them to the items they are named after. */
import type { CatalogProduct } from '@/domain/catalog';
import { equipmentSizeM } from '@/domain/catalog';
import { createId, nowIso } from '@/domain/ids';
import { addModel, addPicture, bestTurn, choiceOf, listModels, listPictures, setChoices, type ItemChoice, type ModelFile, type PictureFile } from '@/domain/itemFiles';
import { isPictureName, readPicture } from './pictureReader';
import { readStep } from './stepReader';

export const isModelName = (name: string): boolean => /\.(stp|step|p21)$/i.test(name);
export { isPictureName };

const REFUSED = 'could not be stored: this browser’s storage may be full.';

type Added<T> = { ok: true; file: T } | { ok: false; error: string };

export async function addPictureFile(file: File): Promise<Added<PictureFile>> {
  const read = await readPicture(file.name, file);
  if (!read.ok) return read;
  const made: PictureFile = { id: createId('pic'), kind: 'picture', name: file.name, url: read.url, line: read.line, w: read.w, h: read.h, addedAt: nowIso() };
  try {
    await addPicture(made);
  } catch {
    return { ok: false, error: `${file.name} ${REFUSED}` };
  }
  return { ok: true, file: made };
}

export async function addModelFile(file: File): Promise<Added<ModelFile>> {
  const source = await file.arrayBuffer();
  const read = await readStep(file.name, source);
  if (!read.ok) return read;
  const made: ModelFile = { id: createId('stp'), kind: 'model', name: file.name, size: read.model.size, triangles: read.model.triangles, addedAt: nowIso() };
  try {
    await addModel(made, read.model.meshes, source);
  } catch {
    return { ok: false, error: `${file.name} ${REFUSED}` };
  }
  return { ok: true, file: made };
}

const box = (product: CatalogProduct) => {
  const { lengthM, widthM, heightM } = equipmentSizeM(product);
  return [lengthM, widthM, heightM] as [number, number, number];
};

/** The choice of a model file for an item, standing the way that fits the item best. */
export const modelChoiceFor = (product: CatalogProduct, file: ModelFile): NonNullable<ItemChoice['model']> => ({ from: 'file', id: file.id, ...bestTurn(file.size, box(product)) });

const plainText = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
const baseName = (name: string) => plainText(name.replace(/^.*[\\/]/, '').replace(/\.[a-z0-9]+$/i, ''));

/** Items a file is named after: the file its row names, or its ID, model or name. */
function itemsNamed(fileName: string, kind: 'picture' | 'model', products: readonly CatalogProduct[]): CatalogProduct[] {
  const name = baseName(fileName);
  const stated = products.filter(product => product.files?.[kind] && baseName(product.files[kind]!) === name);
  if (stated.length > 0) return stated;
  return products.filter(product => [product.id.slice(product.id.indexOf(':') + 1), product.model, product.name].some(text => plainText(text) === name));
}

export interface FilesAdded {
  /** Items that now have a picture or a model of their own. */
  items: number;
  files: number;
  /** Kept, but named after no item. */
  unmatched: string[];
  errors: string[];
}

/** Give files already in the Library to the items that name them. */
export async function matchKnownFiles(products: readonly CatalogProduct[]): Promise<void> {
  const next = products.flatMap((product): ItemChoice[] => {
    const now = choiceOf(product.id) ?? { id: product.id };
    const picture = now.picture || !product.files?.picture ? undefined : listPictures().find(file => baseName(file.name) === baseName(product.files!.picture!));
    const model = now.model || !product.files?.model ? undefined : listModels().find(file => baseName(file.name) === baseName(product.files!.model!));
    if (!picture && !model) return [];
    return [{ ...now, ...(picture ? { picture: { from: 'file' as const, id: picture.id } } : {}), ...(model ? { model: modelChoiceFor(product, model) } : {}) }];
  });
  if (next.length > 0) await setChoices(next).catch(() => undefined);
}

export async function addNamedFiles(files: readonly File[], products: readonly CatalogProduct[], progress: (text: string) => void): Promise<FilesAdded> {
  const result: FilesAdded = { items: 0, files: 0, unmatched: [], errors: [] };
  const touched = new Set<string>();
  for (const [index, file] of files.entries()) {
    progress(files.length > 1 ? `Reading ${file.name} (${index + 1} of ${files.length})…` : `Reading ${file.name}…`);
    const picture = isPictureName(file.name);
    const added = picture ? await addPictureFile(file) : await addModelFile(file);
    if (!added.ok) {
      result.errors.push(added.error);
      continue;
    }
    result.files += 1;
    const items = itemsNamed(file.name, picture ? 'picture' : 'model', products);
    if (items.length === 0) {
      result.unmatched.push(file.name);
      continue;
    }
    await setChoices(
      items.map(product => ({
        ...(choiceOf(product.id) ?? { id: product.id }),
        ...(added.file.kind === 'picture' ? { picture: { from: 'file' as const, id: added.file.id } } : { model: modelChoiceFor(product, added.file) }),
      }))
    ).catch(() => result.errors.push(`${file.name}: the choice ${REFUSED}`));
    items.forEach(product => touched.add(product.id));
  }
  result.items = touched.size;
  return result;
}
