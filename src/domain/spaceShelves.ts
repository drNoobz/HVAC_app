/** What the Spaces Catalogue lists of constructions: the starter set's and the users', by where they go. */
import { matchesSearch } from './searchWords';
import { allAssemblies, ASSEMBLY_FAMILIES, isListed, type AssemblyCategory, type ConstructionAssembly } from './constructionLibrary';
import { isSourceOn } from './itemSources';
import { WALL_TYPES } from './walls';

/** 'all', 'builtin' or a database's id. */
export type CatalogSource = string;

export const showsBuiltin = (source: CatalogSource): boolean => source === 'all' || source === 'builtin';

const inSource = (item: ConstructionAssembly, source: CatalogSource): boolean =>
  source === 'all' || (source === 'builtin' ? item.origin === 'builtin' : item.database?.id === source);

export const wallSearchText = (type: (typeof WALL_TYPES)[number]): string => `${type.label} ${type.detail}`;

export const openingSearchText = (kind: 'door' | 'window'): string => `${kind} opening`;

export const assemblySearchText = (item: ConstructionAssembly): string =>
  `${item.name} ${item.category} ${ASSEMBLY_FAMILIES.find(family => family.id === item.family)?.label ?? ''} ${item.typicalUse} ${item.database?.name ?? ''}`;

/** The starter set's wall kinds: each is painted by its label. */
export function wallTypes(query: string, source: CatalogSource) {
  return showsBuiltin(source) && isSourceOn(undefined) ? WALL_TYPES.filter(type => matchesSearch(query, wallSearchText(type))) : [];
}

/** Door and window, with the constructions the app picks. Always there: they are places, not products. */
export function plainOpenings(query: string, source: CatalogSource) {
  return showsBuiltin(source) ? (['door', 'window'] as const).filter(kind => matchesSearch(query, openingSearchText(kind))) : [];
}

const TYPED = new Set(WALL_TYPES.map(type => type.assemblyId));

/** Constructions of one kind. Walls leave out the ones already listed as a wall kind. */
export function shelf(category: AssemblyCategory, query: string, source: CatalogSource): ConstructionAssembly[] {
  return allAssemblies().filter(item => item.category === category && isListed(item) && inSource(item, source) && !TYPED.has(item.id) && matchesSearch(query, assemblySearchText(item)));
}

/** In the order of ASSEMBLY_FAMILIES, the ones without a family last. */
export function byFamily(items: readonly ConstructionAssembly[]): { key: string; label: string; items: ConstructionAssembly[] }[] {
  const groups = ASSEMBLY_FAMILIES.map(family => ({ key: family.id as string, label: family.label as string, items: items.filter(item => item.family === family.id) }));
  return [...groups, { key: 'other', label: 'Other', items: items.filter(item => !item.family) }].filter(group => group.items.length > 0);
}
