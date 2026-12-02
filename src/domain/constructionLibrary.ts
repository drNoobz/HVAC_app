import assemblyFile from './construction-assemblies.json';
import seedFile from './construction-materials.json';
import { isSourceOn } from './itemSources';
import type { OpeningKind, StackLayer, SurfaceFace, UnitSystem } from './types';

export const CONSTRUCTION_CATEGORIES = ['floor', 'wall', 'ceiling', 'roof', 'window', 'door', 'insulation', 'other'] as const;

export type ConstructionCategory = (typeof CONSTRUCTION_CATEGORIES)[number];

export const constructionCategoryLabel: Record<ConstructionCategory, string> = {
  floor: 'Floors',
  wall: 'Walls',
  ceiling: 'Ceilings',
  roof: 'Roofs',
  window: 'Windows',
  door: 'Doors',
  insulation: 'Insulation',
  other: 'Other',
};

export interface ConstructionMaterial {
  id: string;
  name: string;
  category: ConstructionCategory;
  typicalUse: string;
  thicknessMm: number | null;
  /** R-value, h·ft²·°F/Btu. Null when the source did not state R. */
  rIp: number | null;
  /** U-factor, Btu/(h·ft²·°F). Null when the source did not state an IP U-factor. */
  uIp: number | null;
  /** U-factor, W/(m²·K). Null when the source did not state an SI U-factor. */
  uSi: number | null;
  shgc: number | null;
  /** Thermal conductivity, W/(m·K). Gives R with a thickness, where the source states neither R nor U. */
  conductivity?: number | null;
  /** kg/m³, and J/(kg·K): how much heat it stores. Not stated: estimated from its conductivity. */
  density?: number | null;
  specificHeat?: number | null;
  /** When false, a missing R or U stays blank instead of being filled by the reciprocal. */
  deriveComplement: boolean;
  source: string;
  notes: string;
  /** Possible product supplier. Empty when none is named. */
  potentialSupplier: string;
  origin: 'builtin' | 'manual' | 'import';
  /** The user's database it is in. Absent on built-in materials. */
  database?: ItemOwner;
}

export interface ItemOwner {
  id: string;
  name: string;
}

function readOwner(value: unknown): { database?: ItemOwner } {
  const owner = value as Partial<ItemOwner> | null | undefined;
  return owner && typeof owner.id === 'string' && typeof owner.name === 'string' ? { database: { id: owner.id, name: owner.name } } : {};
}

const U_SI_PER_IP = 5.678263337;
/** Where added materials were kept before databases. Only read, to move them. */
const STORAGE_KEY = 'hvac-construction-library-v1';

interface SeedFile {
  schemaVersion: number;
  note: string;
  materials: unknown[];
}

const seed = seedFile as SeedFile;

function trimNum(value: number): string {
  const digits = Math.abs(value) >= 10 ? 1 : Math.abs(value) >= 1 ? 2 : 3;
  return value.toFixed(digits).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

function isCategory(value: string): value is ConstructionCategory {
  return (CONSTRUCTION_CATEGORIES as readonly string[]).includes(value);
}

function readNumber(
  value: unknown,
  label: string,
  allow: (value: number) => boolean
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value == null || value === '') return { ok: true, value: null };
  const number = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
  if (!Number.isFinite(number) || !allow(number)) return { ok: false, error: `${label} is not a valid number.` };
  return { ok: true, value: number };
}

function readText(value: unknown, label: string, max: number, fallback = ''): { ok: true; value: string } | { ok: false; error: string } {
  if (value == null) return { ok: true, value: fallback };
  if (typeof value !== 'string') return { ok: false, error: `${label} must be text.` };
  const text = value.trim();
  if (text.length > max) return { ok: false, error: `${label} must be ${max} characters or fewer.` };
  return { ok: true, value: text };
}

export function parseMaterial(
  input: unknown,
  origin: ConstructionMaterial['origin']
): { ok: true; material: ConstructionMaterial } | { ok: false; error: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, error: 'Each material must be an object.' };
  const row = input as Record<string, unknown>;
  const id = readText(row.id, 'Id', 200);
  if (!id.ok) return id;
  if (!id.value) return { ok: false, error: 'Id is required.' };
  const name = readText(row.name, 'Name', 160);
  if (!name.ok) return name;
  if (!name.value) return { ok: false, error: 'Name is required.' };
  if (typeof row.category !== 'string' || !isCategory(row.category)) {
    return { ok: false, error: 'Category must be floor, wall, ceiling, roof, window, door, insulation, or other.' };
  }
  const typicalUse = readText(row.typicalUse, 'Typical use', 400);
  if (!typicalUse.ok) return typicalUse;
  const source = readText(row.source, 'Source', 500);
  if (!source.ok) return source;
  const notes = readText(row.notes, 'Notes', 1200);
  if (!notes.ok) return notes;
  const potentialSupplier = readText(row.potentialSupplier, 'Potential supplier', 200);
  if (!potentialSupplier.ok) return potentialSupplier;
  const thicknessMm = readNumber(row.thicknessMm, 'Thickness', value => value > 0 && value < 10000);
  if (!thicknessMm.ok) return thicknessMm;
  const rIp = readNumber(row.rIp, 'R-value', value => value > 0 && value < 1000);
  if (!rIp.ok) return rIp;
  const uIp = readNumber(row.uIp, 'U-factor (IP)', value => value > 0 && value < 100);
  if (!uIp.ok) return uIp;
  const uSi = readNumber(row.uSi, 'U-factor (SI)', value => value > 0 && value < 100);
  if (!uSi.ok) return uSi;
  const shgc = readNumber(row.shgc, 'SHGC', value => value >= 0 && value <= 1);
  if (!shgc.ok) return shgc;
  const conductivity = readNumber(row.conductivity, 'Conductivity', value => value > 0 && value < 1000);
  if (!conductivity.ok) return conductivity;
  const density = readNumber(row.density, 'Density', value => value > 0 && value < 25000);
  if (!density.ok) return density;
  const specificHeat = readNumber(row.specificHeat, 'Specific heat', value => value > 0 && value < 10000);
  if (!specificHeat.ok) return specificHeat;
  if (row.deriveComplement != null && typeof row.deriveComplement !== 'boolean') {
    return { ok: false, error: 'deriveComplement must be true or false.' };
  }
  return {
    ok: true,
    material: {
      id: id.value,
      name: name.value,
      category: row.category,
      typicalUse: typicalUse.value,
      thicknessMm: thicknessMm.value,
      rIp: rIp.value,
      uIp: uIp.value,
      uSi: uSi.value,
      shgc: shgc.value,
      deriveComplement: row.deriveComplement ?? true,
      source: source.value,
      notes: notes.value,
      potentialSupplier: potentialSupplier.value,
      origin,
      ...(conductivity.value == null ? {} : { conductivity: conductivity.value }),
      ...(density.value == null ? {} : { density: density.value }),
      ...(specificHeat.value == null ? {} : { specificHeat: specificHeat.value }),
      ...readOwner(row.database),
    },
  };
}

function loadBuiltin(): ConstructionMaterial[] {
  if (seed.schemaVersion !== 1 || !Array.isArray(seed.materials)) {
    throw new Error('Construction library seed is missing schemaVersion 1.');
  }
  const seen = new Set<string>();
  return seed.materials.map((item, index) => {
    const parsed = parseMaterial(item, 'builtin');
    if (!parsed.ok) throw new Error(`Construction library row ${index + 1}: ${parsed.error}`);
    if (seen.has(parsed.material.id)) throw new Error(`Duplicate construction material id ${parsed.material.id}.`);
    seen.add(parsed.material.id);
    return parsed.material;
  });
}

export const BUILTIN_MATERIALS = loadBuiltin();

const builtinIds = new Set(BUILTIN_MATERIALS.map(item => item.id));

/** Materials added before databases, to move into one. */
export function loadAddedMaterials(): ConstructionMaterial[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { schemaVersion?: number; materials?: unknown };
    if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.materials)) return [];
    return parsed.materials.flatMap(item => {
      const material = parseMaterial(item, item && typeof item === 'object' && (item as { origin?: string }).origin === 'import' ? 'import' : 'manual');
      return material.ok && !builtinIds.has(material.material.id) ? [material.material] : [];
    });
  } catch {
    return [];
  }
}

export function publishedU(material: ConstructionMaterial): { uIp: number | null; uSi: number | null } {
  if (material.uIp != null && material.uSi != null) return { uIp: material.uIp, uSi: material.uSi };
  if (material.uIp != null) return { uIp: material.uIp, uSi: material.uIp * U_SI_PER_IP };
  if (material.uSi != null) return { uSi: material.uSi, uIp: material.uSi / U_SI_PER_IP };
  if (material.deriveComplement && material.rIp != null && material.rIp > 0) {
    const uIp = 1 / material.rIp;
    return { uIp, uSi: uIp * U_SI_PER_IP };
  }
  const rIp = resistanceOf(material.conductivity, material.thicknessMm);
  return rIp == null ? { uIp: null, uSi: null } : { uIp: 1 / rIp, uSi: U_SI_PER_IP / rIp };
}

/** R of a thickness of something, h·ft²·°F/Btu. */
function resistanceOf(conductivity: number | null | undefined, thicknessMm: number | null): number | null {
  return conductivity && thicknessMm ? (thicknessMm / 1000 / conductivity) * U_SI_PER_IP : null;
}

export function publishedR(material: ConstructionMaterial): { rIp: number | null; rSi: number | null } {
  if (material.rIp != null) {
    const rIp = material.rIp;
    return { rIp, rSi: rIp / U_SI_PER_IP };
  }
  if (!material.deriveComplement) return { rIp: null, rSi: null };
  const u = publishedU(material);
  if (u.uIp == null || u.uIp <= 0) return { rIp: null, rSi: null };
  const rIp = 1 / u.uIp;
  return { rIp, rSi: rIp / U_SI_PER_IP };
}

export function formatThickness(thicknessMm: number | null, units: UnitSystem): string {
  if (thicknessMm == null) return 'Not stated';
  if (units === 'SI') return `${trimNum(thicknessMm)} mm`;
  return `${trimNum(thicknessMm / 25.4)} in`;
}

export function formatR(material: ConstructionMaterial, units: UnitSystem): string {
  const value = publishedR(material);
  const number = units === 'IP' ? value.rIp : value.rSi;
  if (number == null) return 'Not stated';
  return units === 'IP' ? `R-${trimNum(number)}` : `${trimNum(number)} m²·K/W`;
}

export function formatU(material: ConstructionMaterial, units: UnitSystem): string {
  const value = publishedU(material);
  const number = units === 'IP' ? value.uIp : value.uSi;
  if (number == null) return 'Not stated';
  return units === 'IP' ? `${trimNum(number)} Btu/(h·ft²·°F)` : `${trimNum(number)} W/(m²·K)`;
}

export function formatShgc(material: ConstructionMaterial): string {
  return material.shgc == null ? 'Not stated' : trimNum(material.shgc);
}

export function findConstruction(materials: ConstructionMaterial[], id: string | null | undefined): ConstructionMaterial | undefined {
  if (!id) return undefined;
  return materials.find(item => item.id === id);
}

export const ASSEMBLY_CATEGORIES = ['floor', 'wall', 'ceiling', 'roof', 'window', 'door'] as const;
export type AssemblyCategory = (typeof ASSEMBLY_CATEGORIES)[number];

export interface ConstructionAssembly {
  id: string;
  name: string;
  category: AssemblyCategory;
  /** Envelope class (ASSEMBLY_FAMILIES), used to group the picker. Missing on added components. */
  family?: AssemblyFamilyId;
  typicalUse: string;
  orderLabel: string;
  /** True when the layers sit in contact and their R-values can be added. */
  series: boolean;
  layers: StackLayer[];
  source: string;
  notes: string;
  origin: 'builtin' | 'manual' | 'import';
  /** The user's database it is in. Absent on built-in components. */
  database?: ItemOwner;
  /** Made from this window or door material, which is a whole unit by itself. */
  unitOf?: string;
}

/**
 * Envelope classes for grouping components. Walls, roofs and floors follow the classes of ASHRAE 90.1 and the IECC
 * (mass, steel-framed, wood-framed, metal building; insulation above deck; slab on grade), so a component can later
 * be checked against the code's maximum U-factor for the climate zone. Listed in picker order.
 */
export const ASSEMBLY_FAMILIES = [
  { id: 'slab-on-grade', category: 'floor', label: 'Slab on grade' },
  { id: 'floor-exposed', category: 'floor', label: 'Over an unconditioned space' },
  { id: 'floor-between', category: 'floor', label: 'Between floors' },
  { id: 'floor-panel', category: 'floor', label: 'Insulated panel' },
  { id: 'steel-framed', category: 'wall', label: 'Steel-framed' },
  { id: 'wood-framed', category: 'wall', label: 'Wood-framed' },
  { id: 'mass', category: 'wall', label: 'Mass (block, concrete, brick)' },
  { id: 'metal-building', category: 'wall', label: 'Metal building' },
  { id: 'glazed', category: 'wall', label: 'Glass (storefront, curtain wall)' },
  { id: 'partition', category: 'wall', label: 'Interior partition' },
  { id: 'wall-panel', category: 'wall', label: 'Insulated panel (walk-in, cold room)' },
  { id: 'ceiling-dropped', category: 'ceiling', label: 'Dropped ceiling' },
  { id: 'ceiling-gypsum', category: 'ceiling', label: 'Gypsum ceiling' },
  { id: 'ceiling-under-floor', category: 'ceiling', label: 'Under a floor above' },
  { id: 'ceiling-panel', category: 'ceiling', label: 'Insulated panel' },
  { id: 'roof-above-deck', category: 'roof', label: 'No ceiling: insulation above the deck' },
  { id: 'roof-metal-building', category: 'roof', label: 'No ceiling: metal building roof' },
] as const satisfies readonly { id: string; category: AssemblyCategory; label: string }[];

export type AssemblyFamilyId = (typeof ASSEMBLY_FAMILIES)[number]['id'];

function isAssemblyFamily(value: unknown): value is AssemblyFamilyId {
  return typeof value === 'string' && ASSEMBLY_FAMILIES.some(item => item.id === value);
}

/** The family of a component, for code that only has its id (plan colours, wall kinds). */
export function assemblyFamily(id: string | null | undefined): AssemblyFamilyId | undefined {
  return id ? getAssembly(id)?.family : undefined;
}

export interface AssemblyGroup {
  key: string;
  label: string;
  items: ConstructionAssembly[];
}

/**
 * Components for a picker, grouped by family in the order above. `suggested` ids come first under their own label;
 * they are still listed in their family too. Components without a family go under their category.
 */
export function groupAssemblies(
  assemblies: ConstructionAssembly[],
  categories: readonly AssemblyCategory[],
  suggested: { label: string; ids: string[] } | null = null
): AssemblyGroup[] {
  const options = assemblies.filter(item => categories.includes(item.category) && isListed(item));
  const groups: AssemblyGroup[] = [];
  if (suggested) {
    const items = suggested.ids.flatMap(id => options.filter(item => item.id === id));
    if (items.length > 0) groups.push({ key: 'suggested', label: suggested.label, items });
  }
  for (const category of categories) {
    for (const family of ASSEMBLY_FAMILIES.filter(item => item.category === category)) {
      const items = options.filter(item => item.family === family.id);
      if (items.length > 0) groups.push({ key: family.id, label: family.label, items });
    }
    const loose = options.filter(item => item.category === category && !item.family);
    if (loose.length > 0) groups.push({ key: category, label: ASSEMBLY_CATEGORY_LABEL[category], items: loose });
  }
  return groups;
}

export const ASSEMBLY_CATEGORY_LABEL: Record<AssemblyCategory, string> = {
  floor: 'Other floors',
  wall: 'Other walls',
  ceiling: 'Other ceilings',
  roof: 'Other roofs',
  window: 'Windows',
  door: 'Doors',
};

const ASSEMBLY_KEY = 'hvac-construction-assemblies-v1';

interface AssemblySeed {
  schemaVersion: number;
  note: string;
  assemblies: unknown[];
}

const assemblySeed = assemblyFile as AssemblySeed;

function isAssemblyCategory(value: string): value is AssemblyCategory {
  return (ASSEMBLY_CATEGORIES as readonly string[]).includes(value);
}

export function parseStackLayer(input: unknown): { ok: true; layer: StackLayer } | { ok: false; error: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, error: 'Each layer must be an object.' };
  const row = input as Record<string, unknown>;
  const materialId = readText(row.materialId, 'Layer material', 200);
  if (!materialId.ok) return materialId;
  if (!materialId.value) return { ok: false, error: 'Layer material is required.' };
  const place = readText(row.place, 'Layer place', 160);
  if (!place.ok) return place;
  const thicknessMm = readNumber(row.thicknessMm, 'Layer thickness', value => value > 0 && value < 10000);
  if (!thicknessMm.ok) return thicknessMm;
  return { ok: true, layer: { materialId: materialId.value, place: place.value, thicknessMm: thicknessMm.value } };
}

export function parseAssembly(
  input: unknown,
  origin: ConstructionAssembly['origin']
): { ok: true; assembly: ConstructionAssembly } | { ok: false; error: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, error: 'Each component must be an object.' };
  const row = input as Record<string, unknown>;
  const id = readText(row.id, 'Id', 200);
  if (!id.ok) return id;
  if (!id.value) return { ok: false, error: 'Id is required.' };
  const name = readText(row.name, 'Name', 160);
  if (!name.ok) return name;
  if (!name.value) return { ok: false, error: 'Name is required.' };
  if (typeof row.category !== 'string' || !isAssemblyCategory(row.category)) {
    return { ok: false, error: 'Category must be floor, wall, ceiling, roof, window, or door.' };
  }
  const typicalUse = readText(row.typicalUse, 'Typical use', 400);
  if (!typicalUse.ok) return typicalUse;
  const orderLabel = readText(row.orderLabel, 'Order', 80);
  if (!orderLabel.ok) return orderLabel;
  if (!orderLabel.value) return { ok: false, error: 'Order is required.' };
  const source = readText(row.source, 'Source', 500);
  if (!source.ok) return source;
  const notes = readText(row.notes, 'Notes', 1200);
  if (!notes.ok) return notes;
  if (row.family != null && !isAssemblyFamily(row.family)) return { ok: false, error: `Family ${String(row.family)} is not a known envelope class.` };
  if (typeof row.series !== 'boolean') return { ok: false, error: 'Series must be true or false.' };
  if (!Array.isArray(row.layers) || row.layers.length === 0) return { ok: false, error: 'A component needs at least one layer.' };
  const layers: StackLayer[] = [];
  for (let index = 0; index < row.layers.length; index += 1) {
    const layer = parseStackLayer(row.layers[index]);
    if (!layer.ok) return { ok: false, error: `Layer ${index + 1}: ${layer.error}` };
    layers.push(layer.layer);
  }
  return {
    ok: true,
    assembly: {
      id: id.value,
      name: name.value,
      category: row.category,
      ...(isAssemblyFamily(row.family) ? { family: row.family } : {}),
      typicalUse: typicalUse.value,
      orderLabel: orderLabel.value,
      series: row.series,
      layers,
      source: source.value,
      notes: notes.value,
      origin,
      ...readOwner(row.database),
      ...(typeof row.unitOf === 'string' ? { unitOf: row.unitOf } : {}),
    },
  };
}

function loadBuiltinAssemblies(): ConstructionAssembly[] {
  if (assemblySeed.schemaVersion !== 1 || !Array.isArray(assemblySeed.assemblies)) {
    throw new Error('Construction assembly seed is missing schemaVersion 1.');
  }
  const materialIds = new Set(BUILTIN_MATERIALS.map(item => item.id));
  const seen = new Set<string>();
  return assemblySeed.assemblies.map((item, index) => {
    const parsed = parseAssembly(item, 'builtin');
    if (!parsed.ok) throw new Error(`Construction assembly ${index + 1}: ${parsed.error}`);
    if (seen.has(parsed.assembly.id)) throw new Error(`Duplicate construction assembly id ${parsed.assembly.id}.`);
    seen.add(parsed.assembly.id);
    const family = ASSEMBLY_FAMILIES.find(item => item.id === parsed.assembly.family);
    if (family && family.category !== parsed.assembly.category) {
      throw new Error(`Assembly ${parsed.assembly.id} is a ${parsed.assembly.category} in the ${family.category} family ${family.id}.`);
    }
    for (const layer of parsed.assembly.layers) {
      if (!materialIds.has(layer.materialId)) {
        throw new Error(`Assembly ${parsed.assembly.id} uses unknown material ${layer.materialId}.`);
      }
    }
    return parsed.assembly;
  });
}

export const BUILTIN_ASSEMBLIES = loadBuiltinAssemblies();

const builtinAssemblyIds = new Set(BUILTIN_ASSEMBLIES.map(item => item.id));

export function builtinAssembly(id: string): ConstructionAssembly | undefined {
  return BUILTIN_ASSEMBLIES.find(item => item.id === id);
}

export function cloneLayers(layers: StackLayer[]): StackLayer[] {
  return layers.map(layer => ({ ...layer }));
}

/*
 * Every material and component there is. Three places can hold a user's: the open project's own copy (so a project
 * opens without the database and keeps its data until the user updates it), the user's databases, and, in the starter
 * set, the app itself.
 */
export interface KeptConstructions {
  materials: Record<string, ConstructionMaterial>;
  assemblies: Record<string, ConstructionAssembly>;
}

const BUILTIN_MATERIAL_BY_ID: ReadonlyMap<string, ConstructionMaterial> = new Map(BUILTIN_MATERIALS.map(item => [item.id, item]));
const BUILTIN_ASSEMBLY_BY_ID: ReadonlyMap<string, ConstructionAssembly> = new Map(BUILTIN_ASSEMBLIES.map(item => [item.id, item]));
let userMaterials: ReadonlyMap<string, ConstructionMaterial> = new Map();
let userAssemblies: ReadonlyMap<string, ConstructionAssembly> = new Map();
let kept: KeptConstructions | undefined;
let everyMaterial: ConstructionMaterial[] | null = null;
let everyAssembly: ConstructionAssembly[] | null = null;

export function setUserConstructions(materials: readonly ConstructionMaterial[], assemblies: readonly ConstructionAssembly[]): void {
  userMaterials = new Map(materials.map(item => [item.id, item]));
  userAssemblies = new Map(assemblies.map(item => [item.id, item]));
  everyMaterial = everyAssembly = null;
}

/** The open project's copies. Safe to call on every render. */
export function setProjectConstructions(next: KeptConstructions | undefined): void {
  if (next === kept) return;
  kept = next;
  everyMaterial = everyAssembly = null;
}

export const isBuiltinMaterial = (id: string): boolean => BUILTIN_MATERIAL_BY_ID.has(id);
export const isBuiltinAssembly = (id: string): boolean => BUILTIN_ASSEMBLY_BY_ID.has(id);

export function getMaterial(id: string): ConstructionMaterial | undefined {
  return BUILTIN_MATERIAL_BY_ID.get(id) ?? kept?.materials[id] ?? userMaterials.get(id);
}

export function getAssembly(id: string): ConstructionAssembly | undefined {
  return BUILTIN_ASSEMBLY_BY_ID.get(id) ?? kept?.assemblies[id] ?? userAssemblies.get(id);
}

/** The database's own version, whatever the open project keeps. */
export const databaseMaterial = (id: string): ConstructionMaterial | undefined => userMaterials.get(id);
export const databaseAssembly = (id: string): ConstructionAssembly | undefined => userAssemblies.get(id);

function every<T extends { id: string }>(builtin: readonly T[], user: ReadonlyMap<string, T>, mine: Record<string, T> | undefined): T[] {
  const added = [...user.values()].map(item => mine?.[item.id] ?? item);
  const orphans = Object.values(mine ?? {}).filter(item => !user.has(item.id));
  return [...builtin, ...added, ...orphans];
}

/** Built-in, the user's and the project's own, whether listed or not: for looking things up. */
export function allMaterials(): ConstructionMaterial[] {
  return (everyMaterial ??= every(BUILTIN_MATERIALS, userMaterials, kept?.materials));
}

export function allAssemblies(): ConstructionAssembly[] {
  return (everyAssembly ??= every(BUILTIN_ASSEMBLIES, userAssemblies, kept?.assemblies));
}

/** Offered in pickers and the Catalogue: in the starter set or a database, and that one is on. */
export function isListed(item: ConstructionMaterial | ConstructionAssembly): boolean {
  if (item.origin !== 'builtin' && !userMaterials.has(item.id) && !userAssemblies.has(item.id)) return false;
  return isSourceOn(item.database?.id);
}

/** Two versions hold the same data. Which file it came from doesn't count. */
export function sameConstruction<T extends ConstructionMaterial | ConstructionAssembly>(a: T, b: T): boolean {
  const own = (item: T) => JSON.stringify(Object.entries({ ...item, source: null, origin: null, database: null }).sort(([x], [y]) => x.localeCompare(y)));
  return own(a) === own(b);
}

export const sameLayers = (a: readonly StackLayer[], b: readonly StackLayer[]): boolean =>
  a.length === b.length && a.every((layer, i) => layer.materialId === b[i].materialId && layer.thicknessMm === b[i].thicknessMm);

/** Components added before databases, to move into one. */
export function loadAddedAssemblies(): ConstructionAssembly[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ASSEMBLY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { schemaVersion?: number; assemblies?: unknown };
    if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.assemblies)) return [];
    return parsed.assemblies.flatMap(item => {
      const origin = item && typeof item === 'object' && (item as { origin?: string }).origin === 'import' ? 'import' : 'manual';
      const assembly = parseAssembly(item, origin);
      return assembly.ok && !builtinAssemblyIds.has(assembly.assembly.id) ? [assembly.assembly] : [];
    });
  } catch {
    return [];
  }
}

export function assemblyCategoriesForFace(face: SurfaceFace): AssemblyCategory[] {
  if (face === 'floor') return ['floor'];
  if (face === 'walls') return ['wall'];
  return ['ceiling', 'roof'];
}

export function assemblyCategoriesForOpening(kind: OpeningKind): AssemblyCategory[] {
  if (kind === 'door') return ['door'];
  if (kind === 'window') return ['window'];
  return [];
}

export function findAssembly(assemblies: ConstructionAssembly[], id: string | null | undefined): ConstructionAssembly | undefined {
  if (!id) return undefined;
  return assemblies.find(item => item.id === id);
}

export function resolveStack(
  assignment: { constructionId?: string | null; layers?: StackLayer[] },
  assemblies: ConstructionAssembly[],
  materials: ConstructionMaterial[]
): StackLayer[] {
  if (assignment.layers && assignment.layers.length > 0) return assignment.layers;
  const assembly = findAssembly(assemblies, assignment.constructionId);
  if (assembly) return assembly.layers;
  if (assignment.constructionId && materials.some(item => item.id === assignment.constructionId)) {
    return [{ materialId: assignment.constructionId, thicknessMm: null, place: 'Single layer' }];
  }
  return [];
}

export function layerResistance(layer: Pick<StackLayer, 'materialId' | 'thicknessMm'>, materials: ConstructionMaterial[]): { rIp: number | null; thicknessMm: number | null } {
  const material = findConstruction(materials, layer.materialId);
  if (!material) return { rIp: null, thicknessMm: layer.thicknessMm };
  const thicknessMm = layer.thicknessMm ?? material.thicknessMm;
  if (material.rIp != null && material.thicknessMm && thicknessMm && thicknessMm !== material.thicknessMm) {
    return { rIp: material.rIp * (thicknessMm / material.thicknessMm), thicknessMm };
  }
  const own = publishedR(material).rIp;
  // Only its conductivity is known: R follows this layer's thickness.
  const worked = material.rIp == null && material.uIp == null && material.uSi == null ? resistanceOf(material.conductivity, thicknessMm) : null;
  return { rIp: worked ?? own, thicknessMm };
}

export function stackResistance(layers: Pick<StackLayer, 'materialId' | 'thicknessMm'>[], materials: ConstructionMaterial[], series: boolean): number | null {
  if (!series || layers.length === 0) return null;
  let sum = 0;
  for (const layer of layers) {
    const resistance = layerResistance(layer, materials).rIp;
    if (resistance == null) return null;
    sum += resistance;
  }
  return sum;
}

export function formatResistance(rIp: number | null, units: UnitSystem): string {
  if (rIp == null) return 'Not stated';
  const number = units === 'IP' ? rIp : rIp / U_SI_PER_IP;
  return units === 'IP' ? `R-${trimNum(number)}` : `${trimNum(number)} m²·K/W`;
}
