/**
 * Search in the Catalogue and in the project. Every word typed has to start a word of the item, so "fan" finds an
 * exhaust fan and "light" does not find a flight. Trade short forms and everyday words are understood (RTU, MAU,
 * fridge, couch).
 */
import { CATEGORY_LABEL, getProduct, listProducts, shelfOf, type CatalogProduct } from './catalog';
import { plainName } from './catalogNames';
import { ASSEMBLY_CATEGORIES } from './constructionLibrary';
import { DUCT_CATALOG, type DuctProduct } from './ductCatalog';
import { LOAD_CATALOG, LOAD_CATEGORY_LABEL, type LoadProduct } from './loadCatalog';
import { OUTDOOR_CATALOG, type OutdoorProduct } from './outdoor';
import { CONTROL_CATALOG, controlSearchText } from './controlCatalog';
import { matchesSearch, searchWords } from './searchWords';
import { plainOpenings, shelf, wallTypes } from './spaceShelves';
import type { SystemPackage } from './systemPackages';
import { tagKind } from './tags';

export { matchesSearch };

export const equipmentSearchText = (product: CatalogProduct): string =>
  `${plainName(product)} ${product.name} ${product.manufacturer} ${product.model} ${product.supplier} ${tagKind(product).prefix} ${tagKind(product).kind} ${CATEGORY_LABEL[shelfOf(product)].replace(/\(.*\)/, '')} ${product.database?.name ?? ''}`;

export const ductSearchText = (product: DuctProduct): string => `${product.name} ${product.manufacturer} ${product.model} ${product.supplier} ${product.group} duct`;

/** A template is found by its name and by the units in it, not by every diffuser it has. */
export const packageSearchText = (item: SystemPackage): string =>
  `${item.name} ${item.group} ${item.members
    .map(member => getProduct(member.catalogId))
    .filter(product => product && product.category !== 'air-terminal')
    .map(product => `${tagKind(product).prefix} ${tagKind(product).kind}`)
    .join(' ')}`;

export const loadSearchText = (product: LoadProduct): string => `${product.name} ${product.group} ${LOAD_CATEGORY_LABEL[product.category]}`;

export const outdoorSearchText = (product: OutdoorProduct): string => `${product.name} ${product.hint} site`;

export type CatalogPhase = 'spaces' | 'fixtures' | 'loads' | 'systems' | 'controls';

/** What a search finds in the Catalogue of each phase. Fixtures are in their own phase when it is on, else in Spaces and Loads. */
export function catalogMatches(query: string, packages: readonly SystemPackage[], fixturesPhase: boolean): Record<CatalogPhase, { id: string; name: string }[]> {
  if (!searchWords(query).length) return { spaces: [], fixtures: [], loads: [], systems: [], controls: [] };
  const find = (text: string) => matchesSearch(query, text);
  const loads = LOAD_CATALOG.filter(item => find(loadSearchText(item))).map(item => ({ id: item.id, name: item.name, fixture: item.category === 'fixtures' }));
  return {
    spaces: [
      ...wallTypes(query, 'all').map(item => ({ id: `wall:${item.id}`, name: item.label })),
      ...plainOpenings(query, 'all').map(kind => ({ id: `opening:${kind}`, name: kind === 'door' ? 'Door' : 'Window' })),
      ...ASSEMBLY_CATEGORIES.flatMap(category => shelf(category, query, 'all')).map(item => ({ id: `stackup:${item.id}`, name: item.name })),
      ...(fixturesPhase ? [] : loads.filter(item => item.fixture)),
      ...OUTDOOR_CATALOG.filter(item => find(outdoorSearchText(item))).map(item => ({ id: `site:${item.id}`, name: item.name })),
    ],
    fixtures: fixturesPhase ? loads.filter(item => item.fixture) : [],
    loads: fixturesPhase ? loads.filter(item => !item.fixture) : loads,
    systems: [
      ...listProducts().filter(item => find(equipmentSearchText(item))).map(item => ({ id: item.id, name: plainName(item) })),
      ...DUCT_CATALOG.filter(item => find(ductSearchText(item))).map(item => ({ id: item.id, name: item.name })),
      ...packages.filter(item => find(packageSearchText(item))).map(item => ({ id: item.id, name: item.name })),
    ],
    controls: CONTROL_CATALOG.filter(item => find(controlSearchText(item))).map(item => ({ id: `control:${item.id}`, name: item.name })),
  };
}
