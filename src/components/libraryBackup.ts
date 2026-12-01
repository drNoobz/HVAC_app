'use client';

/** The whole Library in one file: the user's databases, pictures, STP models, system templates and column matchings. */
import { nowIso } from '@/domain/ids';
import { addModel, addPicture, allChoices, hasItemFile, listModels, listPictures, modelSource, setChoices, type ItemChoice, type ModelFile, type PictureFile } from '@/domain/itemFiles';
import { allMappings, restoreMappings } from '@/domain/importTable';
import { listDatabases, parseDatabase, saveDatabases, type ItemDatabase } from '@/domain/itemStore';
import type { SystemPackage } from '@/domain/systemPackages';
import { loadUserPackages, saveUserPackages } from '@/domain/systemTemplates';
import { readStep } from './stepReader';

const KIND = 'hvac-library-backup';

interface SavedModel extends ModelFile {
  /** The STEP file, base64. */
  source: string;
}

export interface LibraryBackup {
  savedAt: string;
  databases: ItemDatabase[];
  pictures: PictureFile[];
  models: SavedModel[];
  choices: ItemChoice[];
  templates: SystemPackage[];
  mappings: Record<string, unknown>;
}

async function toBase64(buffer: ArrayBuffer): Promise<string> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([buffer]));
  });
  return url.slice(url.indexOf(',') + 1);
}

function fromBase64(text: string): ArrayBuffer {
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes.buffer;
}

export async function makeBackup(): Promise<Blob> {
  const models = await Promise.all(
    listModels().map(async (file): Promise<SavedModel[]> => {
      const source = await modelSource(file.id);
      return source ? [{ ...file, source: await toBase64(source) }] : [];
    }),
  );
  const backup: LibraryBackup = { savedAt: nowIso(), databases: listDatabases(), pictures: listPictures(), models: models.flat(), choices: allChoices(), templates: loadUserPackages(), mappings: allMappings() };
  return new Blob([JSON.stringify({ kind: KIND, schemaVersion: 1, ...backup })], { type: 'application/json' });
}

const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object') : []);

/** A backup, or null when the text isn't one. What can't be used in it is left out. */
export function readBackup(text: string): LibraryBackup | null {
  if (!text.slice(0, 400).includes(KIND)) return null;
  let value: Record<string, unknown>;
  try {
    value = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (value?.kind !== KIND) return null;
  const named = (item: Record<string, unknown>) => typeof item.id === 'string' && typeof item.name === 'string';
  return {
    savedAt: typeof value.savedAt === 'string' ? value.savedAt : '',
    databases: list(value.databases).flatMap(item => parseDatabase(item) ?? []),
    pictures: list(value.pictures).filter(item => named(item) && typeof item.url === 'string' && item.url.startsWith('data:image/png;base64,') && typeof item.w === 'number' && typeof item.h === 'number') as unknown as PictureFile[],
    models: list(value.models).filter(item => named(item) && typeof item.source === 'string') as unknown as SavedModel[],
    choices: list(value.choices).filter(item => typeof item.id === 'string') as unknown as ItemChoice[],
    templates: list(value.templates).filter(item => named(item) && Array.isArray(item.systems) && Array.isArray(item.members) && Array.isArray(item.ducts)) as unknown as SystemPackage[],
    mappings: value.mappings && typeof value.mappings === 'object' ? (value.mappings as Record<string, unknown>) : {},
  };
}

/** Put a backup back, the databases given of it. Files already here are kept. Returns what could not be restored. */
export async function restoreBackup(backup: LibraryBackup, databaseIds: ReadonlySet<string>, onProgress: (text: string) => void): Promise<string[]> {
  const errors: string[] = [];
  await saveDatabases(backup.databases.filter(item => databaseIds.has(item.id)));
  for (const file of backup.pictures) {
    if (hasItemFile(file.id)) continue;
    const { id, name, url, line, w, h, addedAt } = file;
    await addPicture({ id, kind: 'picture', name, url, line: !!line, w, h, addedAt: addedAt ?? '' }).catch(() => errors.push(name));
  }
  for (const { source, ...file } of backup.models) {
    if (hasItemFile(file.id)) continue;
    onProgress(`Reading ${file.name}…`);
    try {
      const bytes = fromBase64(source);
      const read = await readStep(file.name, bytes);
      if (read.ok) await addModel({ id: file.id, kind: 'model', name: file.name, size: read.model.size, triangles: read.model.triangles, addedAt: file.addedAt ?? '' }, read.model.meshes, bytes);
      else errors.push(file.name);
    } catch {
      errors.push(file.name);
    }
  }
  if (backup.choices.length > 0) await setChoices(backup.choices).catch(() => errors.push('the pictures and models picked'));
  if (backup.templates.length > 0) {
    if (!saveUserPackages(backup.templates)) errors.push('system templates');
  }
  restoreMappings(backup.mappings);
  return errors;
}
