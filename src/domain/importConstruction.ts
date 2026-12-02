/**
 * Reading a user's list of materials or of stackups (floors, walls, ceilings, roofs, windows and doors, layer by layer).
 * A layer names a material: one of the same database, a built-in one, or one of another database. A layer whose material
 * isn't known stops its stackup, so none is added with a hole in it.
 */
import {
  ASSEMBLY_CATEGORIES,
  ASSEMBLY_CATEGORY_LABEL,
  ASSEMBLY_FAMILIES,
  CONSTRUCTION_CATEGORIES,
  constructionCategoryLabel,
  getMaterial,
  isBuiltinMaterial,
  type AssemblyCategory,
  type AssemblyFamilyId,
  type ConstructionAssembly,
  type ConstructionCategory,
  type ConstructionMaterial,
  type ItemOwner,
} from './constructionLibrary';
import { cellReader, cellText, importField, inUnit, readMeasure, readNumber, slug, type CheckOptions, type ImportRow, type MadeItem, type Mapping, type RawTable, type UnknownText } from './importTable';
import type { StackLayer } from './types';

const U_SI_PER_IP = 5.678263337;

const plain = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();

/* ---- Materials ---- */

const CATEGORY_NAMES: [ConstructionCategory, RegExp][] = [
  ['window', /^(windows?|glazing|glass|skylights?|fenestration|curtain walls?)$/],
  ['door', /^doors?$/],
  ['roof', /^(roof(s|ing)?( (finish|material|membrane)(es|s)?)?)$/],
  ['ceiling', /^ceilings?( (finish|tile)(es|s)?)?$/],
  ['floor', /^floor(s|ing)?( (finish|covering)(es|s)?)?$/],
  ['wall', /^(walls?( (finish|panel|board)(es|s)?)?|cladding|siding|masonry|brick|framing|facade)$/],
  ['insulation', /^insulations?( materials?)?$/],
  ['other', /^(other|misc|miscellaneous|general)$/],
];

const CATEGORY_HINTS: [ConstructionCategory, RegExp][] = [
  ['insulation', /insulat|polyiso|\b(xps|eps|pir|pur)\b|mineral wool|rock ?wool|fiberglass|fibreglass|\bbatt|cellulose|spray foam|\bfoam\b/],
  ['window', /glazing|glass|window|skylight/],
  ['door', /\bdoors?\b/],
  ['floor', /carpet|\btile\b|vinyl|\bvct\b|linoleum|hardwood|parquet|slab|screed|subfloor|floor/],
  ['ceiling', /acoustic|ceiling|lay in/],
  ['roof', /membrane|shingle|\b(epdm|tpo|bur)\b|roof|standing seam/],
  ['wall', /brick|\bcmu\b|block|gypsum|drywall|plaster|stucco|siding|stud|cladding|sheathing|render|wall/],
];

export function materialCategoryNamed(text: string): ConstructionCategory | null {
  const key = plain(text);
  return CATEGORY_NAMES.find(([, names]) => names.test(key))?.[0] ?? null;
}

function materialCategorySuggested(text: string): ConstructionCategory | null {
  const key = plain(text);
  return CATEGORY_HINTS.find(([, hints]) => hints.test(key))?.[0] ?? null;
}

const isCategory = (id: string | undefined): id is ConstructionCategory => (CONSTRUCTION_CATEGORIES as readonly string[]).includes(id ?? '');

export function unknownCategories(table: RawTable, mapping: Mapping): UnknownText[] {
  return unknownIn(table, mapping, 'type', text => !!materialCategoryNamed(text), materialCategorySuggested);
}

function unknownIn(table: RawTable, mapping: Mapping, field: string, known: (text: string) => boolean, suggest: (text: string) => string | null): UnknownText[] {
  const textAt = cellReader(mapping);
  const counts = new Map<string, number>();
  for (const row of table.rows) {
    const text = textAt(row, field);
    if (text && !known(text)) counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  return [...counts].map(([text, count]) => ({ text, count, suggested: suggest(text) })).sort((a, b) => b.count - a.count);
}

/** Outside these a figure is still used, but the user is asked to check its unit. R and U in IP. */
const USUAL = { thickness: [0.0001, 1.5], resistance: [0.01, 80], transmittance: [0.01, 2.5], conductivity: [0.01, 450], density: [5, 12000], specificHeat: [300, 4500] } as const;

export function checkMaterials(table: RawTable, mapping: Mapping, options: CheckOptions): ImportRow[] {
  const textAt = cellReader(mapping);
  const seen = new Map<string, number>();
  return table.rows.map((row, index): ImportRow => {
    const line = table.lines[index];
    const stops: string[] = [];
    const looks: string[] = [];
    const measure = (id: keyof typeof USUAL) => {
      const at = mapping.fields.indexOf(id);
      if (at < 0) return null;
      const field = importField('materials', id);
      const read = readMeasure(id === 'thickness' ? 'length' : id, row[at], mapping.units[at]);
      if (read.ok) {
        const [least, most] = USUAL[id];
        if (read.si < least || read.si > most) looks.push(`${field.label} ${read.stated} is unusually ${read.si < least ? 'small' : 'large'}. Check its unit.`);
        return read.si;
      }
      if (read.reason === 'unit') stops.push(`${field.label} “${row[at]}” has no unit.`);
      if (read.reason === 'bad') looks.push(`${field.label} “${row[at]}” isn’t a figure the app can read. It will be “Not stated”.`);
      return null;
    };
    const name = textAt(row, 'name').slice(0, 160);
    if (!name) stops.push('No name.');
    const typeText = textAt(row, 'type');
    const picked = options.rowTypes[index] ?? options.types[typeText];
    const chosen = isCategory(options.rowTypes[index]) ? options.rowTypes[index] : (materialCategoryNamed(typeText) ?? (isCategory(picked) ? picked : null));
    const guessed = chosen ? null : (materialCategorySuggested(typeText) ?? materialCategorySuggested(name));
    const category = (chosen ?? guessed ?? 'other') as ConstructionCategory;
    if (!chosen && name) looks.push(guessed ? `Category taken from “${materialCategorySuggested(typeText) ? typeText : name}”. Check it.` : 'Category not known: listed under Other.');

    const thickness = measure('thickness');
    const r = measure('resistance');
    const u = measure('transmittance');
    const k = measure('conductivity');
    const density = measure('density');
    const specificHeat = measure('specificHeat');
    const siU = mapping.units[mapping.fields.indexOf('transmittance')] === 'W/(m²·K)';
    if (r == null && u == null && k == null && name) looks.push('No R, U or conductivity: stackups with it have no R-value.');
    else if (r == null && u == null && thickness == null) looks.push('No thickness: its R is worked out where a stackup gives one.');
    let shgc: number | null = null;
    const shgcText = textAt(row, 'shgc');
    if (shgcText) {
      const value = readNumber(shgcText.replace(/%$/, ''));
      const ratio = value != null && shgcText.endsWith('%') ? value / 100 : value;
      if (ratio != null && ratio >= 0 && ratio <= 1) shgc = ratio;
      else looks.push(`SHGC “${shgcText}” isn’t between 0 and 1. It will be “Not stated”.`);
    }
    if (category === 'window' && name && shgc == null) looks.push('No SHGC: sun through it is not counted.');

    const ownId = slug(textAt(row, 'id'));
    const key = uniqueKey(ownId, slug(name) || `item-${index + 1}`, line, seen, stops);
    const whole = category === 'window' || category === 'door';
    const make = ({ id, name: databaseName }: ItemOwner): MadeItem => {
      const database = { id, name: databaseName };
      const material: ConstructionMaterial = {
        id: `${id}:${key}`,
        name,
        category,
        typicalUse: textAt(row, 'use').slice(0, 400),
        thicknessMm: thickness == null ? null : Number((thickness * 1000).toPrecision(8)),
        rIp: r == null ? null : Number(r.toPrecision(8)),
        uIp: u == null || siU ? null : Number(u.toPrecision(8)),
        uSi: u == null || !siU ? null : Number((u * U_SI_PER_IP).toPrecision(8)),
        shgc,
        deriveComplement: true,
        source: textAt(row, 'source').slice(0, 500) || `Your file ${options.fileName}. Planning value.`,
        notes: textAt(row, 'notes').slice(0, 1200),
        potentialSupplier: textAt(row, 'supplier').slice(0, 200),
        origin: 'import',
        ...(k == null ? {} : { conductivity: Number(k.toPrecision(8)) }),
        ...(density == null ? {} : { density: Number(density.toPrecision(8)) }),
        ...(specificHeat == null ? {} : { specificHeat: Number(specificHeat.toPrecision(8)) }),
        database,
      };
      return whole ? { material, assembly: unitAssembly(material, category, database) } : { material };
    };
    return { index, line, status: stops.length > 0 ? 'stop' : looks.length > 0 ? 'look' : 'ready', notes: [...stops, ...looks], name, typeId: category, make: stops.length === 0 ? make : null };
  });
}

/** A key of its own in the file. Two rows with one ID are a mistake; two with one name are two items. */
function uniqueKey(ownId: string, named: string, line: number, seen: Map<string, number>, stops: string[]): string {
  let key = ownId || named;
  if (stops.length > 0) return key;
  if (seen.has(key)) {
    if (ownId) stops.push(`The same ID as line ${seen.get(key)}.`);
    else {
      let n = 2;
      while (seen.has(`${key}-${n}`)) n += 1;
      key = `${key}-${n}`;
    }
  }
  if (stops.length === 0) seen.set(key, line);
  return key;
}

/** A window or door is a whole unit: a component of one layer, ready to place. */
function unitAssembly(material: ConstructionMaterial, category: 'window' | 'door', database: ItemOwner): ConstructionAssembly {
  return {
    id: `${material.id}-unit`,
    name: material.name,
    category,
    typicalUse: material.typicalUse,
    orderLabel: 'Outside → inside',
    series: true,
    layers: [{ materialId: material.id, thicknessMm: null, place: category === 'window' ? 'Window' : 'Door' }],
    source: material.source,
    notes: material.notes,
    origin: 'import',
    database,
    unitOf: material.id,
  };
}

export const MATERIAL_TYPES = [{ label: 'Category', types: CONSTRUCTION_CATEGORIES.map(id => ({ id: id as string, label: constructionCategoryLabel[id] })) }];

export const MATERIAL_EXAMPLES: Record<string, string>[] = [
  { id: 'EX-BRICK', name: 'Example brick', type: 'Wall', thickness: '90', resistance: '0.44', supplier: 'Example supplier', source: 'Where the figure is published', notes: 'Delete the example rows' },
  { id: 'EX-WOOL', name: 'Example mineral wool', type: 'Insulation', thickness: '100', conductivity: '0.036' },
  { id: 'EX-WINDOW', name: 'Example window', type: 'Window', transmittance: '0.3', shgc: '0.35' },
];

export function materialRow(item: ConstructionMaterial): Record<string, string> {
  return {
    id: keyOf(item),
    name: item.name,
    type: constructionCategoryLabel[item.category],
    thickness: inUnit('materials', 'thickness', item.thicknessMm == null ? null : item.thicknessMm / 1000),
    resistance: inUnit('materials', 'resistance', item.rIp),
    transmittance: inUnit('materials', 'transmittance', item.uIp ?? (item.uSi == null ? null : item.uSi / U_SI_PER_IP)),
    conductivity: inUnit('materials', 'conductivity', item.conductivity),
    density: inUnit('materials', 'density', item.density),
    specificHeat: inUnit('materials', 'specificHeat', item.specificHeat),
    shgc: item.shgc == null ? '' : String(item.shgc),
    supplier: item.potentialSupplier,
    use: item.typicalUse,
    source: /^Your file /.test(item.source) ? '' : item.source,
    notes: item.notes,
  };
}

/** An item's id in its own database. */
const keyOf = (item: { id: string }): string => item.id.slice(item.id.indexOf(':') + 1);

/* ---- Stackups ---- */

/** A stackup's type is its envelope class, or just its surface: "wall", "window". */
export const STACKUP_TYPES = ASSEMBLY_CATEGORIES.map(category => ({
  label: category === 'ceiling' ? 'Ceilings' : constructionCategoryLabel[category],
  types: [
    ...ASSEMBLY_FAMILIES.filter(family => family.category === category).map(family => ({ id: family.id as string, label: family.label as string })),
    { id: category as string, label: category === 'window' ? 'Window' : category === 'door' ? 'Door' : ASSEMBLY_CATEGORY_LABEL[category].replace(/s$/, '') },
  ],
}));

const stackupType = (id: string | null | undefined): { category: AssemblyCategory; family?: AssemblyFamilyId } | null => {
  const family = ASSEMBLY_FAMILIES.find(item => item.id === id);
  if (family) return { category: family.category, family: family.id };
  const category = ASSEMBLY_CATEGORIES.find(item => item === id);
  return category ? { category } : null;
};

/** "Wall", "Exterior walls", "Roof" name a surface; "Partition" and the classes' own names say more. */
function surfaceNamed(text: string): string | null {
  const key = plain(text);
  if (!key) return null;
  const family = ASSEMBLY_FAMILIES.find(item => plain(item.label) === key || item.id.replace(/-/g, ' ') === key);
  if (family) return family.id;
  if (/^(interior|internal|inside) walls?$|^partitions?$/.test(key)) return 'partition';
  const bare = key.replace(/^(exterior|external|outside|above grade|below grade) /, '');
  if (/^(slab|slabs)( on grade)?$/.test(bare)) return 'slab-on-grade';
  if (/^(floor|slab|flooring)s?$/.test(bare)) return 'floor';
  if (/^walls?$/.test(bare)) return 'wall';
  if (/^ceilings?$/.test(bare)) return 'ceiling';
  if (/^roofs?( ceilings?)?$/.test(bare)) return 'roof';
  if (/^(windows?|glazing|skylights?|fenestration)$/.test(bare)) return 'window';
  if (/^doors?$/.test(bare)) return 'door';
  return null;
}

function surfaceSuggested(text: string): string | null {
  const key = plain(text);
  const found = /\b(partition|window|glazing|skylight|door|wall|roof|ceiling|floor|slab)s?\b/.exec(key)?.[1];
  return found ? surfaceNamed(found) : null;
}

const FAMILY_HINTS: [AssemblyFamilyId, RegExp][] = [
  ['floor-panel', /walk ?in|cooler|freezer|panel/],
  ['slab-on-grade', /grade|ground/],
  ['floor-exposed', /unconditioned|crawl|garage|exposed|overhang/],
  ['floor-between', /deck|joist|between|interior|suspended|hollow ?core/],
  ['glazed', /storefront|curtain|glaz|window/],
  ['partition', /partition|interior|internal|demising/],
  ['wall-panel', /walk ?in|cooler|freezer|cold room/],
  ['metal-building', /metal building|\bimp\b|insulated (metal )?panel|pre ?engineered|sandwich panel/],
  ['steel-framed', /(steel|metal) (stud|frame|framed|framing)|light gauge|\bcfs\b/],
  ['wood-framed', /wood|timber|\b2 ?x ?[46]\b/],
  ['mass', /brick|block|\bcmu\b|concrete|masonry|precast|tilt|stone|\bmass\b/],
  ['ceiling-panel', /walk ?in|cooler|freezer|panel/],
  ['ceiling-under-floor', /under floor|floor above/],
  ['ceiling-dropped', /acoustic|tile|lay ?in|drop|suspend|t bar|\bact\b/],
  ['ceiling-gypsum', /gyp|drywall|plaster/],
  ['roof-metal-building', /metal building|standing seam|purlin/],
  ['roof-above-deck', /deck|membrane|\b(epdm|tpo|bur)\b|polyiso|built up|insulation above|concrete/],
];

/** The class a stackup's words suggest, among those of its surface. */
function familySuggested(category: AssemblyCategory, ...texts: string[]): AssemblyFamilyId | null {
  const mine = new Set(ASSEMBLY_FAMILIES.filter(item => item.category === category).map(item => item.id as AssemblyFamilyId));
  for (const text of texts) {
    const found = FAMILY_HINTS.find(([id, hints]) => mine.has(id) && hints.test(plain(text)));
    if (found) return found[0];
  }
  return null;
}

/** The material a layer's text names: by its id, its key in its database, or its name. Best first. */
export function materialNamed(text: string, known: readonly ConstructionMaterial[]): ConstructionMaterial | null {
  const key = text.trim();
  const exact = known.find(item => item.id === key || (item.database && keyOf(item) === key));
  if (exact) return exact;
  const name = plain(key);
  return name ? (known.find(item => plain(item.name) === name || (item.database && keyOf(item) === slug(key))) ?? null) : null;
}

interface ReadLayer {
  text: string;
  thickness: string;
  unit: string | null;
  place: string;
}

interface Group {
  /** Rows of the file, by index. */
  rows: number[];
  layers: ReadLayer[];
}

/** One stackup may be one row with a column for each layer, or a row for each layer. */
function groupsOf(table: RawTable, mapping: Mapping): Group[] {
  const textAt = cellReader(mapping);
  const layerColumns = mapping.fields.flatMap((id, i) => (id === 'layer' ? [i] : []));
  /** The column of a kind that goes with a layer column: after it, before the next layer. With one layer column, anywhere. */
  const beside = (field: string, at: number, next: number) => mapping.fields.findIndex((id, i) => id === field && (layerColumns.length === 1 || (i > at && i < next)));
  const columns = layerColumns.map((at, i) => {
    const next = layerColumns[i + 1] ?? Infinity;
    return { at, thickness: beside('thickness', at, next), place: beside('place', at, next) };
  });
  const groups: Group[] = [];
  const byName = new Map<string, Group>();
  let last: Group | null = null;
  table.rows.forEach((row, index) => {
    const layers = columns.flatMap(({ at, thickness, place }): ReadLayer[] => {
      const cell = cellText(row[at]);
      if (!cell) return [];
      const parts = cell.split(/\s*[;|\n]\s*/).filter(Boolean);
      return parts.map((text): ReadLayer => ({ text, thickness: parts.length === 1 && thickness >= 0 ? cellText(row[thickness]) : '', unit: thickness >= 0 ? mapping.units[thickness] : null, place: parts.length === 1 && place >= 0 ? cellText(row[place]) : '' }));
    });
    const id = textAt(row, 'id');
    const name = textAt(row, 'name');
    const key = id || name;
    // A row with no name of its own goes on with the stackup above it.
    const joined = layerColumns.length === 1 && layers.length < 2 ? (key ? byName.get(plain(key)) : last) : null;
    if (joined) {
      joined.rows.push(index);
      joined.layers.push(...layers);
      last = joined;
      return;
    }
    last = { rows: [index], layers };
    groups.push(last);
    if (key) byName.set(plain(key), last);
  });
  return groups;
}

/** A layer text that ends with its thickness: "Brick (90 mm)", "Polyiso @ 2 in". */
function withThickness(text: string): { name: string; metres: number } | null {
  const found = /^(.+?)[\s,]*[@(]\s*([\d./\s]+\s*[a-z"']+)\.?\s*\)?$/i.exec(text);
  const read = found ? readMeasure('length', found[2], null) : null;
  return found && read?.ok ? { name: found[1].trim(), metres: read.si } : null;
}

function resolve(layer: ReadLayer, options: Pick<CheckOptions, 'known' | 'materials'>): { material: ConstructionMaterial | null; metres: number | null } {
  const picked = options.materials[layer.text];
  const direct = materialNamed(layer.text, options.known) ?? (picked ? (options.known.find(item => item.id === picked) ?? null) : null);
  if (direct) return { material: direct, metres: null };
  const split = withThickness(layer.text);
  return split ? { material: materialNamed(split.name, options.known), metres: split.metres } : { material: null, metres: null };
}

export function unknownSurfaces(table: RawTable, mapping: Mapping): UnknownText[] {
  return unknownIn(table, mapping, 'type', text => !!surfaceNamed(text), surfaceSuggested);
}

const commonWords = (a: string, b: string) => {
  const have = new Set(plain(b).split(' '));
  return plain(a).split(' ').filter(word => word.length > 2 && have.has(word)).length;
};

/** Layer texts that name no material, with the one that shares most words with each. */
export function unknownMaterials(table: RawTable, mapping: Mapping, known: readonly ConstructionMaterial[]): UnknownText[] {
  const counts = new Map<string, number>();
  for (const layer of groupsOf(table, mapping).flatMap(group => group.layers)) {
    if (!resolve(layer, { known, materials: {} }).material) counts.set(layer.text, (counts.get(layer.text) ?? 0) + 1);
  }
  return [...counts]
    .map(([text, count]) => {
      const best = known.reduce<{ item: ConstructionMaterial; score: number } | null>((top, item) => {
        const score = commonWords(text, item.name);
        return score > (top?.score ?? 0) ? { item, score } : top;
      }, null);
      return { text, count, suggested: best?.item.id ?? null };
    })
    .sort((a, b) => b.count - a.count);
}

const ORDER: Record<AssemblyCategory, string> = { floor: 'Top → bottom', ceiling: 'Room side → outside', wall: 'Outside → inside', roof: 'Outside → inside', window: 'Outside → inside', door: 'Outside → inside' };

export function checkStackups(table: RawTable, mapping: Mapping, options: CheckOptions): ImportRow[] {
  const seen = new Map<string, number>();
  const textAt = cellReader(mapping);
  return groupsOf(table, mapping).map((group): ImportRow => {
    const index = group.rows[0];
    const line = table.lines[index];
    const at = (id: string) => group.rows.map(row => textAt(table.rows[row], id)).find(Boolean) ?? '';
    const stops: string[] = [];
    const looks: string[] = [];
    const name = (at('name') || at('id')).slice(0, 160);
    if (!name) stops.push('No name.');

    const layers = group.layers.map(layer => {
      const found = resolve(layer, options);
      let metres = found.metres;
      if (layer.thickness) {
        const read = readMeasure('length', layer.thickness, layer.unit);
        if (read.ok) metres = read.si;
        else if (read.reason === 'unit') stops.push(`Thickness “${layer.thickness}” has no unit.`);
        else if (read.reason === 'bad') looks.push(`Thickness “${layer.thickness}” isn’t a figure the app can read. The material’s own is used.`);
      }
      return { ...layer, material: found.material, metres };
    });
    if (layers.length === 0) stops.push('No layers.');
    const missing = [...new Set(layers.filter(layer => !layer.material).map(layer => layer.text))];
    if (missing.length > 0) stops.push(`No material called ${missing.map(text => `“${text}”`).join(', ')}. Pick one under Match columns, or import your materials first.`);
    if (options.reversed) layers.reverse();

    const typeText = at('type');
    const familyText = at('family');
    const words = layers.map(layer => layer.material?.name ?? layer.text).join(' ');
    const named = stackupType(options.rowTypes[index]);
    let type = named ?? stackupType(surfaceNamed(familyText)) ?? null;
    if (!type) {
      const surface = surfaceNamed(typeText) ?? options.types[typeText] ?? null;
      const base = stackupType(surface) ?? stackupType(surfaceSuggested(typeText) ?? surfaceSuggested(name));
      if (base) {
        if (!stackupType(surface) && name) looks.push(`Surface taken from “${surfaceSuggested(typeText) ? typeText : name}”. Check it.`);
        const family = base.family ?? familySuggested(base.category, familyText, name, words);
        type = family ? { category: base.category, family } : base;
        if (!base.family && family) looks.push('Class taken from its name and layers. Check it.');
      }
    }
    if (!type) stops.push(typeText ? `“${typeText}” is not a surface the app knows. Pick one.` : 'No surface. Pick one.');
    else if (!type.family && type.category === 'wall' && !named) looks.push('No class: drawn plain on the plan.');
    if (layers.some(layer => layer.material && layer.metres == null && layer.material.thicknessMm == null && layer.material.rIp == null && layer.material.uIp == null && layer.material.uSi == null && layer.material.conductivity)) looks.push('A layer has a conductivity but no thickness: it has no R-value yet.');

    const seriesText = plain(at('series'));
    const series = /^(no|false|n|0)$/.test(seriesText) ? false : /^(yes|true|y|1)$/.test(seriesText) ? true : type?.category !== 'ceiling';
    const key = uniqueKey(slug(at('id')), slug(name) || `item-${index + 1}`, line, seen, stops);
    const made = type;
    return {
      index,
      line,
      status: stops.length > 0 ? 'stop' : looks.length > 0 ? 'look' : 'ready',
      notes: [...stops, ...looks],
      name,
      typeId: made ? (made.family ?? made.category) : null,
      rows: group.rows,
      layers: layers.map(layer => ({ text: layer.material?.name ?? layer.text, known: !!layer.material })),
      make:
        stops.length === 0 && made
          ? ({ id, name: databaseName }) => ({
              assembly: {
                id: `${id}:${key}`,
                name,
                category: made.category,
                ...(made.family ? { family: made.family } : {}),
                typicalUse: at('use').slice(0, 400),
                orderLabel: ORDER[made.category],
                series,
                layers: layers.map((layer, i): StackLayer => ({ materialId: layer.material!.id, thicknessMm: layer.metres == null ? null : Number((layer.metres * 1000).toPrecision(8)), place: layer.place.slice(0, 160) || `Layer ${i + 1}` })),
                source: at('source').slice(0, 500) || `Your file ${options.fileName}. Planning values.`,
                notes: at('notes').slice(0, 1200),
                origin: 'import',
                database: { id, name: databaseName },
              },
            })
          : null,
    };
  });
}

export const STACKUP_EXAMPLES: Record<string, string>[] = [
  { id: 'EX-W1', name: 'Example brick wall', type: 'Wall', family: 'Steel-framed', layers: 'Example brick~90~Cladding|Example mineral wool~100~Insulation|Gypsum board, 1/2 in~~Inside', notes: 'Delete the example rows' },
  { id: 'EX-F1', name: 'Example carpet floor', type: 'Floor', family: 'Slab on grade', layers: 'Carpet with a fibrous pad~~Finish|Heavyweight concrete slab, 4 in~~Slab' },
];

export function stackupRow(item: ConstructionAssembly, known: readonly ConstructionMaterial[]): Record<string, string> {
  const typeLabel = constructionCategoryLabel[item.category].replace(/s$/, '');
  return {
    id: keyOf(item),
    name: item.name,
    type: typeLabel,
    family: ASSEMBLY_FAMILIES.find(family => family.id === item.family)?.label ?? '',
    series: item.series ? 'Yes' : 'No',
    use: item.typicalUse,
    source: /^Your file /.test(item.source) ? '' : item.source,
    notes: item.notes,
    layers: item.layers
      .map(layer => {
        const material = known.find(entry => entry.id === layer.materialId) ?? getMaterial(layer.materialId);
        // Its name, unless another material has that name too.
        const text = material && materialNamed(material.name, known)?.id === material.id ? material.name : isBuiltinMaterial(layer.materialId) ? layer.materialId : (material?.id ?? layer.materialId);
        return `${text.replace(/[~|;]/g, ' ')}~${layer.thicknessMm ?? ''}~${layer.place}`;
      })
      .join('|'),
  };
}
