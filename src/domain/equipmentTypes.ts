/**
 * Types an imported product can have. A type stands on a built-in product, which lends it its connections, casing
 * sections, plan symbol, 3D model, tag and system kind. The imported product keeps its own size, airflow and
 * capacities; what its file does not state stays "Not stated".
 */
import { getProduct, isBuiltinProduct, type CatalogProduct, type EquipmentCategory, type FlowSpec, type PowerSpec, type SizeSpec, type UnitSpec } from './catalog';
import type { CoilMedium } from './types';

export interface EquipmentType {
  id: string;
  label: string;
  /** Built-in product it stands on. Null: a plain box with no connections. */
  base: string | null;
  /** Other names files use. Compared word by word, longest first. */
  aliases: string[];
}

export const EQUIPMENT_TYPES: EquipmentType[] = [
  { id: 'rooftop-unit', label: 'Rooftop unit', base: 'rtu-12', aliases: ['roof unit', 'rtu', 'packaged rooftop', 'rooftop', 'roof top unit', 'packaged unit'] },
  { id: 'air-handler', label: 'Air handler, mixed air', base: 'ahu-csaa-12', aliases: ['ahu', 'air handling unit', 'air handler', 'fan coil', 'fan coil unit', 'fcu'] },
  { id: 'air-handler-exhaust', label: 'Air handler with exhaust fan', base: 'ahu-csaa-66', aliases: ['ahu with exhaust fan', 'air handler with relief fan', 'ahu with return fan'] },
  { id: 'makeup-air-unit', label: 'Make-up air unit', base: 'mau-40', aliases: ['mau', 'make up air', 'makeup air', 'makeup air unit', 'make up air unit', 'doas', 'dedicated outdoor air'] },
  { id: 'energy-recovery', label: 'Energy recovery ventilator, ducted', base: 'erv-20', aliases: ['erv', 'hrv', 'energy recovery', 'heat recovery', 'energy recovery ventilator', 'heat recovery ventilator'] },
  { id: 'energy-recovery-hooded', label: 'Energy recovery ventilator, hoods on the casing', base: 'erv-small-100', aliases: ['small erv', 'wall erv'] },
  { id: 'mini-split', label: 'Mini-split, wall unit', base: 'split-12', aliases: ['mini split', 'minisplit', 'ductless', 'split', 'ductless split', 'high wall'] },
  { id: 'condensing-unit', label: 'Condensing unit', base: 'cu-5', aliases: ['cu', 'condenser', 'condensing', 'outdoor unit', 'heat pump outdoor unit'] },
  { id: 'hood-wall', label: 'Kitchen hood, Type I wall', base: 'hood-wall-8', aliases: ['hood', 'kitchen hood', 'type 1 hood', 'type i hood', 'wall canopy', 'canopy hood', 'grease hood', 'wall hood', 'exhaust hood'] },
  { id: 'hood-island', label: 'Kitchen hood, Type I island', base: 'hood-island-10', aliases: ['island hood', 'island canopy', 'single island canopy'] },
  { id: 'hood-type2', label: 'Kitchen hood, Type II', base: 'hood-type2-4', aliases: ['type 2 hood', 'type ii hood', 'condensate hood', 'dishwasher hood'] },
  { id: 'fan-roof', label: 'Roof exhaust fan', base: 'fan-upblast-30', aliases: ['ef', 'exhaust fan', 'roof fan', 'upblast', 'upblast fan', 'downblast', 'roof exhaust fan'] },
  { id: 'fan-inline', label: 'Inline exhaust fan', base: 'fan-inline-8', aliases: ['inline fan', 'in line fan', 'mixed flow fan', 'duct fan'] },
  { id: 'fan-ceiling', label: 'Restroom ceiling fan', base: 'bath-fan-150', aliases: ['ceiling fan', 'bath fan', 'bathroom fan', 'restroom fan', 'bathroom exhaust fan', 'ceiling exhaust fan'] },
  { id: 'supply-diffuser', label: 'Supply diffuser', base: 'diff-sq-24', aliases: ['diffuser', 'supply grille', 'supply register', 'sd', 'ceiling diffuser'] },
  { id: 'return-grille', label: 'Return grille', base: 'grille-ret-24', aliases: ['rg', 'return register', 'return air grille'] },
  { id: 'exhaust-grille', label: 'Exhaust grille', base: 'grille-exh-12', aliases: ['eg', 'exhaust register', 'exhaust air grille'] },
  { id: 'transfer-grille', label: 'Transfer grille', base: 'grille-transfer-door', aliases: ['tg', 'door grille', 'door transfer grille'] },
  { id: 'louver-intake', label: 'Wall louver, outdoor-air intake', base: 'louver-oa', aliases: ['intake louver', 'outdoor air louver', 'oa louver', 'louver', 'louvre'] },
  { id: 'louver-exhaust', label: 'Wall louver, exhaust', base: 'louver-ea', aliases: ['exhaust louver', 'relief louver', 'discharge louver'] },
  { id: 'roof-intake', label: 'Roof hood, intake', base: 'hood-intake-roof', aliases: ['intake hood', 'roof intake', 'gravity intake'] },
  { id: 'roof-relief', label: 'Roof hood, relief', base: 'hood-relief-roof', aliases: ['relief hood', 'gravity relief', 'roof relief', 'gravity ventilator'] },
  { id: 'boiler', label: 'Boiler', base: 'boiler-crest-1500', aliases: ['hot water boiler', 'condensing boiler'] },
  { id: 'chiller', label: 'Chiller', base: 'chiller-ascend-100', aliases: ['air cooled chiller', 'water chiller'] },
  { id: 'rack', label: 'Refrigeration rack', base: 'co2-rack-advansor', aliases: ['co2 rack', 'compressor rack', 'rack'] },
  { id: 'other', label: 'Other equipment (plain box, no connections)', base: null, aliases: ['other', 'other equipment'] },
];

const BY_ID = new Map(EQUIPMENT_TYPES.map(type => [type.id, type]));

export function getEquipmentType(id: string | null | undefined): EquipmentType | undefined {
  return id ? BY_ID.get(id) : undefined;
}

/** Types in the order of the Catalogue's groups, for pickers. */
export function typeGroups(): { label: string; types: EquipmentType[] }[] {
  const pick = (...ids: string[]) => ids.map(id => BY_ID.get(id)!);
  return [
    { label: 'Air units', types: pick('rooftop-unit', 'air-handler', 'air-handler-exhaust', 'makeup-air-unit', 'energy-recovery', 'energy-recovery-hooded', 'mini-split', 'condensing-unit') },
    { label: 'Hoods and fans', types: pick('hood-wall', 'hood-island', 'hood-type2', 'fan-roof', 'fan-inline', 'fan-ceiling') },
    { label: 'Diffusers, grilles and openings', types: pick('supply-diffuser', 'return-grille', 'exhaust-grille', 'transfer-grille', 'louver-intake', 'louver-exhaust', 'roof-intake', 'roof-relief') },
    { label: 'Plant and other', types: pick('boiler', 'chiller', 'rack', 'other') },
  ];
}

const plain = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\btype i\b/g, 'type 1').replace(/\btype ii\b/g, 'type 2');
/** Without plural s, so "Diffusers" is a diffuser. */
const single = (text: string) => plain(text).split(' ').map(word => (word.length > 3 ? word.replace(/s$/, '') : word)).join(' ');

/** The type a cell of a Type column names outright, or null. */
export function typeNamed(text: string): EquipmentType | null {
  const cell = single(text);
  if (!cell) return null;
  return EQUIPMENT_TYPES.find(type => [type.id, type.label, ...type.aliases].some(name => single(name) === cell)) ?? null;
}

/** The type a description suggests ("Gas-fired packaged rooftop unit"), for the user to confirm. Null when none does. */
export function typeSuggested(text: string): EquipmentType | null {
  const padded = ` ${single(text)} `;
  let best: { type: EquipmentType; length: number } | null = null;
  for (const type of EQUIPMENT_TYPES) {
    if (type.id === 'other') continue;
    for (const name of [type.label, ...type.aliases]) {
      const key = single(name);
      if (key.length > 1 && padded.includes(` ${key} `) && (!best || key.length > best.length)) best = { type, length: key.length };
    }
  }
  return best?.type ?? null;
}

export interface ProductFields {
  /** Unique in its database. */
  key: string;
  type: EquipmentType;
  name: string;
  manufacturer: string;
  model: string;
  supplier: string;
  dimensions: SizeSpec | null;
  airflow: FlowSpec | null;
  outdoorAir: FlowSpec | null;
  cooling: PowerSpec | null;
  heating: PowerSpec | null;
  heatingMedium: CoilMedium | null;
  coolingMedium: CoilMedium | null;
  electrical: string | null;
  connections: string | null;
  documentUrl: string | null;
  source: string;
  notes: string;
  pictureFile: string;
  modelFile: string;
  /** What the file left out, in words. */
  gaps: string[];
}

export function productId(databaseId: string, key: string): string {
  return `${databaseId}:${key}`;
}

/** Tons above which a rooftop unit is drawn with two condenser fans. A planning value. */
const TWO_FANS_W = 9 * 3516.85;

/** Note on a coil whose heating or cooling type the file didn't state: the type's usual one is drawn. */
export const UNSTATED_MEDIUM = 'Type of coil not in your file: a planning value.';

/** The type's casing sections with this product's own airflows and capacities. Nothing is carried over from the built-in product's figures. */
function unitFor(base: CatalogProduct, fields: ProductFields): UnitSpec {
  const flow = fields.airflow?.valueM3s ?? null;
  const outdoor = fields.outdoorAir?.valueM3s ?? null;
  const allOutdoor = fields.type.id === 'makeup-air-unit' || fields.type.id.startsWith('energy-recovery');
  const packaged = fields.type.id === 'rooftop-unit';
  const sections = base.unit!.sections.map(section => {
    const { flowM3s: _flow, capacityW: _capacity, note, ...kept } = section;
    switch (section.kind) {
      case 'oa-damper':
        return { ...kept, flowM3s: outdoor ?? (allOutdoor ? flow : null) };
      case 'supply-fan':
        return { ...kept, flowM3s: flow };
      case 'relief-fan':
        return { ...kept, flowM3s: allOutdoor ? flow : null };
      case 'exhaust-damper':
        return { ...kept, flowM3s: allOutdoor ? flow : null, ...(packaged && note ? { note } : {}) };
      case 'cooling-coil':
        return { ...kept, medium: fields.coolingMedium ?? (packaged ? section.medium : ('chilled-water' as const)), capacityW: fields.cooling?.valueW ?? null, ...(fields.coolingMedium ? {} : { note: UNSTATED_MEDIUM }) };
      case 'heating-coil':
        return { ...kept, medium: fields.heatingMedium ?? (packaged || allOutdoor ? section.medium : ('hot-water' as const)), capacityW: fields.heating?.valueW ?? null, ...(fields.heatingMedium ? {} : { note: UNSTATED_MEDIUM }) };
      case 'condenser':
        return { ...kept, fanCount: (fields.cooling?.valueW ?? 0) > TWO_FANS_W ? 2 : 1, note: 'Fan count is a planning value.' };
      default:
        return kept;
    }
  });
  return { sections, portAt: base.unit!.portAt };
}

/** A catalogue product from an imported row. */
export function importedProduct(fields: ProductFields, database: { id: string; name: string }): CatalogProduct {
  const base = fields.type.base && isBuiltinProduct(fields.type.base) ? getProduct(fields.type.base) : undefined;
  const category: EquipmentCategory = base?.category ?? 'other';
  return {
    id: productId(database.id, fields.key),
    manufacturer: fields.manufacturer || 'Not stated',
    model: fields.model || fields.name,
    name: fields.name,
    category,
    supplier: fields.supplier || 'Not stated',
    mount: base?.mount ?? 'grade',
    dimensions: fields.dimensions,
    airflow: fields.airflow,
    cooling: fields.cooling,
    heating: fields.heating,
    electrical: fields.electrical,
    connections: fields.connections,
    documentUrl: fields.documentUrl,
    image: null,
    source: fields.source,
    reviewStatus: 'needs-confirmation',
    gaps: fields.gaps,
    ...(fields.notes ? { notes: fields.notes } : {}),
    ...(fields.pictureFile || fields.modelFile ? { files: { ...(fields.pictureFile ? { picture: fields.pictureFile } : {}), ...(fields.modelFile ? { model: fields.modelFile } : {}) } } : {}),
    ...(base?.unit ? { unit: unitFor(base, fields) } : { ports: base?.ports ?? [] }),
    ...(base?.terminal ? { terminal: base.terminal } : {}),
    ...(base ? { like: base.id } : {}),
    typeId: fields.type.id,
    database,
  };
}

const own = (product: CatalogProduct): string => JSON.stringify(Object.entries({ ...product, source: null, database: null }).sort(([a], [b]) => a.localeCompare(b)));

/** True when two versions of an imported product hold the same data. Which file it came from doesn't count. */
export function sameProduct(a: CatalogProduct, b: CatalogProduct): boolean {
  return own(a) === own(b);
}
