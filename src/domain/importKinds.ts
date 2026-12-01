/** The three kinds of list a user can import, each with its reading, its types, its template file and its export. */
import type { CatalogProduct } from './catalog';
import type { ConstructionAssembly, ConstructionMaterial, ItemOwner } from './constructionLibrary';
import { sameConstruction } from './constructionLibrary';
import { sameProduct, typeGroups } from './equipmentTypes';
import { checkMaterials, checkStackups, MATERIAL_EXAMPLES, MATERIAL_TYPES, materialRow, STACKUP_EXAMPLES, STACKUP_TYPES, stackupRow, unknownCategories, unknownSurfaces } from './importConstruction';
import { checkEquipment, EQUIPMENT_EXAMPLES, equipmentRow, headerFor, IMPORT_FIELDS, toCsv, unknownEquipmentTypes, type CheckOptions, type ImportKind, type ImportRow, type Mapping, type RawTable, type UnknownText } from './importTable';
import { allMaterials } from './constructionLibrary';
import type { ItemSet } from './itemStore';

export type AnyItem = CatalogProduct | ConstructionMaterial | ConstructionAssembly;

/** Where a database holds each kind. */
export const KIND_LIST = { equipment: 'products', materials: 'materials', stackups: 'assemblies' } as const satisfies Record<ImportKind, keyof ItemSet>;

export const KIND_LABEL: Record<ImportKind, string> = { equipment: 'Equipment', materials: 'Materials', stackups: 'Stackups' };
export const KIND_HINT: Record<ImportKind, string> = {
  equipment: 'Units, fans, hoods, diffusers and grilles. One row each.',
  materials: 'What layers are made of, and whole windows and doors. One row each.',
  stackups: 'Floors, walls, ceilings and roofs, layer by layer.',
};
export const KIND_ORDER: ImportKind[] = ['equipment', 'materials', 'stackups'];
/** The import step that checks a kind's types. */
export const TYPE_LABEL: Record<ImportKind, string> = { equipment: 'Type', materials: 'Category', stackups: 'Surface and class' };

export function checkRows(kind: ImportKind, table: RawTable, mapping: Mapping, options: CheckOptions): ImportRow[] {
  return kind === 'equipment' ? checkEquipment(table, mapping, options) : kind === 'materials' ? checkMaterials(table, mapping, options) : checkStackups(table, mapping, options);
}

export function unknownTypes(kind: ImportKind, table: RawTable, mapping: Mapping): UnknownText[] {
  return kind === 'equipment' ? unknownEquipmentTypes(table, mapping) : kind === 'materials' ? unknownCategories(table, mapping) : unknownSurfaces(table, mapping);
}

export const typeChoices = (kind: ImportKind): { label: string; types: { id: string; label: string }[] }[] => (kind === 'equipment' ? typeGroups() : kind === 'materials' ? MATERIAL_TYPES : STACKUP_TYPES);

/** The materials a stackup's layers can name: the database's own, then built-in, then other databases'. */
export function materialsFor(databaseId: string | null): ConstructionMaterial[] {
  const rank = (item: ConstructionMaterial) => (item.database?.id === databaseId && databaseId != null ? 0 : item.database ? 2 : 1);
  return [...allMaterials()].sort((a, b) => rank(a) - rank(b));
}

export function itemsFrom(rows: readonly ImportRow[], database: ItemOwner): ItemSet {
  const made = rows.flatMap(row => (row.make ? [row.make({ id: database.id, name: database.name })] : []));
  return {
    products: made.flatMap(item => item.product ?? []),
    materials: made.flatMap(item => item.material ?? []),
    assemblies: made.flatMap(item => item.assembly ?? []),
  };
}

/* ---- Comparing with what a database holds ---- */

const same = (a: AnyItem, b: AnyItem): boolean => ('manufacturer' in a && 'manufacturer' in b ? sameProduct(a, b) : sameConstruction(a as ConstructionMaterial, b as ConstructionMaterial));

export const rowOf = (kind: ImportKind, item: AnyItem): Record<string, string> =>
  kind === 'equipment' ? equipmentRow(item as CatalogProduct) : kind === 'materials' ? materialRow(item as ConstructionMaterial) : stackupRow(item as ConstructionAssembly, allMaterials());

/** A stackup's layers as a person reads them. */
const readable = (id: string, value: string): string =>
  id !== 'layers'
    ? value
    : value
        .split('|')
        .map(layer => {
          const [text, mm] = layer.split('~');
          return mm ? `${text} ${mm} mm` : text;
        })
        .join(', ');

/** What differs between two versions of an item, in words: "Airflow 2000 → 2200 CFM". */
export function changesIn(kind: ImportKind, before: AnyItem, after: AnyItem): string[] {
  const a = rowOf(kind, before);
  const b = rowOf(kind, after);
  const label = (id: string) => IMPORT_FIELDS[kind].find(field => field.id === id);
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .filter(id => id !== 'id' && (a[id] ?? '') !== (b[id] ?? ''))
    .map(id => {
      const field = label(id);
      return `${id === 'layers' ? 'Layers' : (field?.label ?? id)} ${readable(id, a[id] ?? '') || 'Not stated'} → ${readable(id, b[id] ?? '') || 'Not stated'}${field?.unit && b[id] ? ` ${field.unit}` : ''}`;
    });
}

export interface Comparison {
  fresh: Set<string>;
  changed: Map<string, string[]>;
  same: Set<string>;
  /** In the database, not in the file. */
  gone: AnyItem[];
}

export function compare(kind: ImportKind, before: ItemSet, after: ItemSet): Comparison {
  const list = KIND_LIST[kind];
  const old = new Map<string, AnyItem>((before[list] as AnyItem[]).filter(item => !('unitOf' in item && item.unitOf)).map(item => [item.id, item]));
  const result: Comparison = { fresh: new Set(), changed: new Map(), same: new Set(), gone: [] };
  for (const item of after[list] as AnyItem[]) {
    const was = old.get(item.id);
    if (!was) result.fresh.add(item.id);
    else if (same(was, item)) result.same.add(item.id);
    else result.changed.set(item.id, changesIn(kind, was, item));
    old.delete(item.id);
  }
  result.gone = [...old.values()];
  return result;
}

/** A database's items with those read put in, and those `gone` taken out. */
export function merged(before: ItemSet, incoming: ItemSet, gone: readonly AnyItem[]): ItemSet {
  const out = new Set(gone.map(item => item.id));
  const join = <T extends { id: string }>(a: readonly T[], b: readonly T[]): T[] => {
    const all = new Map(a.filter(item => !out.has(item.id) && !out.has((item as { unitOf?: string }).unitOf ?? '')).map(item => [item.id, item]));
    for (const item of b) all.set(item.id, item);
    return [...all.values()];
  };
  // A window or door that became something else has no component of its own any more.
  const made = new Set(incoming.assemblies.map(item => item.id));
  const read = new Set(incoming.materials.map(item => item.id));
  const assemblies = before.assemblies.filter(item => !item.unitOf || !read.has(item.unitOf) || made.has(item.id));
  return { products: join(before.products, incoming.products), materials: join(before.materials, incoming.materials), assemblies: join(assemblies, incoming.assemblies) };
}

/* ---- Files ---- */

/** Column names and rows. A stackup has a column for each layer, its thickness and its place. */
function sheet(kind: ImportKind, rows: readonly Record<string, string>[]): string[][] {
  const fields = IMPORT_FIELDS[kind].filter(field => !field.many);
  const thickness = IMPORT_FIELDS[kind].find(field => field.many && field.unit);
  const layers = rows.map(row => (row.layers ? row.layers.split('|').map(layer => layer.split('~')) : []));
  const most = thickness ? Math.max(0, ...layers.map(list => list.length)) : 0;
  const numbers = Array.from({ length: most }, (_, i) => i + 1);
  return [
    [...fields.map(headerFor), ...numbers.flatMap(n => [`Layer ${n}`, `Layer ${n} thickness (${thickness!.unit})`, `Layer ${n} place`])],
    ...rows.map((row, i) => [...fields.map(field => row[field.id] ?? ''), ...numbers.flatMap(n => [0, 1, 2].map(part => layers[i][n - 1]?.[part] ?? ''))]),
  ];
}

const EXAMPLES: Record<ImportKind, Record<string, string>[]> = { equipment: EQUIPMENT_EXAMPLES, materials: MATERIAL_EXAMPLES, stackups: STACKUP_EXAMPLES };

export const templateCsv = (kind: ImportKind): string => toCsv(sheet(kind, EXAMPLES[kind]));

/** What a database holds of a kind, without the components made from its own windows and doors. */
export const itemsOfKind = (kind: ImportKind, items: ItemSet): AnyItem[] => (items[KIND_LIST[kind]] as AnyItem[]).filter(item => !('unitOf' in item && item.unitOf));

/** One kind of a database's items as a file of the template's form, to edit in a spreadsheet and import again. */
export const databaseCsv = (kind: ImportKind, items: ItemSet): string => toCsv(sheet(kind, itemsOfKind(kind, items).map(item => rowOf(kind, item))));

/** Every kind a database holds, as one JSON file that can be imported again. */
export function databaseJson(items: ItemSet): string {
  const lists = KIND_ORDER.flatMap(kind => {
    const [headers, ...rows] = sheet(kind, itemsOfKind(kind, items).map(item => rowOf(kind, item)));
    return rows.length > 0 ? [[kind, rows.map(row => Object.fromEntries(headers.flatMap((header, i) => (row[i] ? [[header, row[i]]] : []))))] as const] : [];
  });
  return JSON.stringify(Object.fromEntries(lists), null, 2);
}

export const kindsIn = (items: ItemSet): ImportKind[] => KIND_ORDER.filter(kind => itemsOfKind(kind, items).length > 0);
