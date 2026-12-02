/**
 * Reading a user's file of equipment, materials or stackups: CSV (or other delimited text) and JSON. Nothing is guessed
 * silently: a figure without a unit waits for the user to pick one, a missing value stays "Not stated", and a row that
 * can't be used says why. One list of fields for each kind makes the column matching, the template file and the export.
 * What is particular to materials and stackups is in `importConstruction.ts`.
 */
import type { CatalogProduct, FlowSpec, PowerSpec, SizeSpec } from './catalog';
import type { ConstructionAssembly, ConstructionMaterial, ItemOwner } from './constructionLibrary';
import { getEquipmentType, importedProduct, typeNamed, typeSuggested, UNSTATED_MEDIUM, type ProductFields } from './equipmentTypes';
import type { CoilMedium } from './types';

/** What a list holds. */
export type ImportKind = 'equipment' | 'materials' | 'stackups';

export type FieldKind = 'text' | 'type' | 'flow' | 'power' | 'length' | 'medium' | 'resistance' | 'transmittance' | 'conductivity' | 'density' | 'specificHeat';
type MeasureKind = 'flow' | 'power' | 'length' | 'resistance' | 'transmittance' | 'conductivity' | 'density' | 'specificHeat';

export interface ImportField {
  id: string;
  label: string;
  kind: FieldKind;
  /** Header words that mean this field, after units and punctuation are taken off. */
  names: string[];
  hint: string;
  /** Unit used in the template file. */
  unit?: string;
  /** Header words that rule this field out. */
  not?: RegExp;
  /** Other header words that mean this field. */
  like?: RegExp;
  /** Several columns can be this field, read from left to right. */
  many?: boolean;
}

const NAME_FIELD: ImportField = { id: 'name', label: 'Name', kind: 'text', names: ['name', 'description', 'title', 'item'], hint: 'What the pickers show.' };
const ID_FIELD: ImportField = { id: 'id', label: 'ID', kind: 'text', names: ['id', 'item id', 'code', 'ref', 'reference'], hint: 'Your own code. Recognises the item when you import a newer file.' };
const USE_FIELD: ImportField = { id: 'use', label: 'Typical use', kind: 'text', names: ['typical use', 'use', 'used for', 'application'], hint: '' };
const SOURCE_FIELD: ImportField = { id: 'source', label: 'Source', kind: 'text', names: ['source', 'data source', 'standard', 'table'], hint: 'Where the figures are published.' };
const NOTES_FIELD: ImportField = { id: 'notes', label: 'Notes', kind: 'text', names: ['notes', 'note', 'remarks', 'comments', 'comment'], hint: '' };

const MATERIAL_FIELDS: ImportField[] = [
  { ...ID_FIELD, names: [...ID_FIELD.names, 'material id', 'sku'] },
  { ...NAME_FIELD, names: [...NAME_FIELD.names, 'material', 'material name', 'layer'] },
  { id: 'type', label: 'Category', kind: 'type', names: ['category', 'type', 'class', 'group', 'kind', 'material type'], hint: 'Floor, wall, ceiling, roof, window, door, insulation or other.' },
  { id: 'thickness', label: 'Thickness', kind: 'length', names: ['thickness', 'thick', 'thk', 'depth'], hint: '', unit: 'mm' },
  { id: 'resistance', label: 'R-value', kind: 'resistance', names: ['r value', 'r', 'rvalue', 'resistance', 'thermal resistance', 'rsi', 'r si', 'r ip'], hint: '', unit: 'h·ft²·°F/Btu' },
  { id: 'transmittance', label: 'U-factor', kind: 'transmittance', names: ['u factor', 'u value', 'u', 'ufactor', 'uvalue', 'thermal transmittance', 'transmittance', 'conductance', 'u si', 'u ip'], hint: 'Whole units: windows, doors, rated assemblies.', unit: 'Btu/(h·ft²·°F)' },
  { id: 'conductivity', label: 'Conductivity', kind: 'conductivity', names: ['conductivity', 'thermal conductivity', 'k', 'k value', 'lambda', 'lambda value'], hint: 'R is worked out from it and the thickness, where no R or U is given.', unit: 'W/(m·K)' },
  { id: 'density', label: 'Density', kind: 'density', names: ['density', 'rho'], hint: 'How much heat it stores, with the specific heat. Left out: estimated.', unit: 'kg/m³' },
  { id: 'specificHeat', label: 'Specific heat', kind: 'specificHeat', names: ['specific heat', 'specific heat capacity', 'heat capacity', 'cp'], hint: 'Left out: estimated.', unit: 'J/(kg·K)' },
  { id: 'shgc', label: 'SHGC', kind: 'text', names: ['shgc', 'solar heat gain coefficient', 'g value', 'g'], hint: 'Windows: 0 to 1.' },
  { id: 'supplier', label: 'Supplier', kind: 'text', names: ['supplier', 'manufacturer', 'vendor', 'potential supplier', 'make', 'brand'], hint: '' },
  USE_FIELD,
  SOURCE_FIELD,
  NOTES_FIELD,
];

const STACKUP_FIELDS: ImportField[] = [
  { ...ID_FIELD, names: [...ID_FIELD.names, 'stackup id', 'assembly id', 'construction id', 'component id'] },
  { ...NAME_FIELD, names: [...NAME_FIELD.names, 'stackup', 'stackup name', 'assembly', 'assembly name', 'construction', 'construction name', 'component', 'component name', 'build up', 'buildup'], hint: 'What the Catalogue shows. Rows with the same name are the layers of one stackup.' },
  { id: 'type', label: 'Surface', kind: 'type', names: ['surface', 'surface type', 'category', 'type', 'kind', 'element'], hint: 'Floor, wall, ceiling, roof, window or door.' },
  { id: 'family', label: 'Class', kind: 'text', names: ['family', 'class', 'envelope class', 'construction type', 'construction class', 'group'], hint: 'Steel-framed, mass, slab on grade and so on. Gives the plan colour and 3D look.' },
  { id: 'layer', label: 'Layer', kind: 'text', names: ['material', 'layers', 'layer material', 'layer name', 'material name', 'material id'], like: /^(layer|material) ?\d*( material| name| id)?$/, many: true, hint: 'One column per layer, one row per layer, or all in one cell with ; between them.' },
  { id: 'thickness', label: 'Layer thickness', kind: 'length', names: ['thickness', 'layer thickness', 'thk', 'thick'], like: /^((layer|material) ?\d* ?)?(thickness|thk|thick)( ?\d+)?$/, many: true, hint: 'Blank uses the material’s own.', unit: 'mm' },
  { id: 'place', label: 'Layer place', kind: 'text', names: ['place', 'layer place', 'function', 'layer function', 'position'], like: /^layer ?\d+ (place|function|position)$/, many: true, hint: 'Finish, insulation, structure.' },
  { id: 'series', label: 'Layers touch', kind: 'text', names: ['layers touch', 'series', 'in series', 'layers in contact'], hint: 'Yes: the layers’ R-values add up. No: a plenum or attic is between them.' },
  USE_FIELD,
  SOURCE_FIELD,
  NOTES_FIELD,
];

const EQUIPMENT_FIELDS: ImportField[] = [
  { id: 'id', label: 'ID', kind: 'text', names: ['id', 'item id', 'sku', 'part number', 'part no', 'item number', 'code'], hint: 'Your own code. Recognises the item when you import a newer file.' },
  { id: 'type', label: 'Type', kind: 'type', names: ['type', 'equipment type', 'category', 'kind', 'product type', 'class'], hint: 'What it is: Rooftop unit, Kitchen hood, Supply diffuser.' },
  { id: 'name', label: 'Name', kind: 'text', names: ['name', 'description', 'product', 'product name', 'title', 'item', 'equipment'], hint: 'What the Catalogue shows.' },
  { id: 'manufacturer', label: 'Manufacturer', kind: 'text', names: ['manufacturer', 'mfr', 'mfg', 'make', 'maker', 'brand'], hint: '' },
  { id: 'model', label: 'Model', kind: 'text', names: ['model', 'model number', 'model no', 'model name'], hint: '' },
  { id: 'supplier', label: 'Supplier', kind: 'text', names: ['supplier', 'vendor', 'distributor', 'potential supplier'], hint: '' },
  { id: 'airflow', label: 'Airflow', kind: 'flow', names: ['airflow', 'air flow', 'flow', 'supply air', 'supply airflow', 'cfm', 'air volume', 'exhaust airflow', 'flow rate', 'airflow rate', 'supply', 'exhaust'], hint: '', unit: 'CFM', not: /outdoor|outside|fresh|ventilation|\boa\b/ },
  { id: 'outdoorAir', label: 'Minimum outdoor air', kind: 'flow', names: ['outdoor air', 'outside air', 'minimum outdoor air', 'min outdoor air', 'min oa', 'oa', 'fresh air', 'ventilation air', 'outdoor airflow'], hint: 'Air units only.', unit: 'CFM' },
  { id: 'cooling', label: 'Cooling capacity', kind: 'power', names: ['cooling', 'cooling capacity', 'total cooling', 'cooling total', 'nominal cooling', 'tons', 'ton', 'tonnage', 'nominal tons', 'nominal'], hint: '', unit: 'ton', not: /sensible|type|medium|fuel/ },
  { id: 'heating', label: 'Heating capacity', kind: 'power', names: ['heating', 'heating capacity', 'heat', 'heating output', 'heat output', 'heating input'], hint: '', unit: 'kBtu/h', not: /type|medium|fuel/ },
  { id: 'coolingMedium', label: 'Cooling type', kind: 'medium', names: ['cooling type', 'cooling medium', 'cooling coil'], hint: 'DX, chilled water, glycol or CO₂. Air units only.' },
  { id: 'heatingMedium', label: 'Heating type', kind: 'medium', names: ['heating type', 'heating medium', 'heating fuel', 'fuel', 'fuel type', 'heat type', 'heating coil'], hint: 'Gas, electric, hot water, steam or glycol. Air units only.' },
  { id: 'length', label: 'Length', kind: 'length', names: ['length', 'l', 'overall length', 'long'], hint: 'Along the airflow for air units.', unit: 'in' },
  { id: 'width', label: 'Width or depth', kind: 'length', names: ['width', 'w', 'depth', 'd', 'overall width', 'deep', 'width or depth'], hint: '', unit: 'in' },
  { id: 'height', label: 'Height', kind: 'length', names: ['height', 'h', 'overall height', 'high'], hint: '', unit: 'in' },
  { id: 'electrical', label: 'Electrical', kind: 'text', names: ['electrical', 'power supply', 'voltage', 'volts', 'electrical data'], hint: '' },
  { id: 'connections', label: 'Connections', kind: 'text', names: ['connections', 'connection', 'connection notes'], hint: '' },
  { id: 'document', label: 'Document link', kind: 'text', names: ['document', 'link', 'url', 'datasheet', 'data sheet', 'document link', 'submittal', 'spec sheet', 'document url'], hint: 'Opens from the inspector and the schedule.' },
  { id: 'pictureFile', label: '2D picture file', kind: 'text', names: ['2d picture', '2d picture file', '2d image', '2d file', '2d', 'image', 'image file', 'picture', 'picture file', 'icon', 'symbol'], hint: 'Name of its image, such as rx5.svg. Drop the image files afterwards.' },
  { id: 'modelFile', label: '3D model file', kind: 'text', names: ['3d model', '3d model file', '3d file', '3d', 'stp', 'stp file', 'step', 'step file', 'cad', 'cad file', 'model file'], hint: 'Name of its STEP file, such as rx5.stp. Drop the STEP files afterwards.' },
  { id: 'notes', label: 'Notes', kind: 'text', names: ['notes', 'note', 'remarks', 'comments', 'comment'], hint: '' },
];

export const IMPORT_FIELDS: Record<ImportKind, ImportField[]> = { equipment: EQUIPMENT_FIELDS, materials: MATERIAL_FIELDS, stackups: STACKUP_FIELDS };

const FIELD = Object.fromEntries(Object.entries(IMPORT_FIELDS).map(([kind, fields]) => [kind, new Map(fields.map(field => [field.id, field]))])) as Record<ImportKind, Map<string, ImportField>>;

export const importField = (kind: ImportKind, id: string): ImportField => FIELD[kind].get(id)!;

/* ---- Units ---- */

interface Unit {
  id: string;
  /** Multiply to get m³/s, W, m, or R and U in h·ft²·°F/Btu and its inverse, or W/(m·K). */
  factor: number;
  names: RegExp;
}

const FOOT = 0.3048;
const BTUH = 0.29307107;
const U_SI_PER_IP = 5.678263337;

const UNITS: Record<MeasureKind, Unit[]> = {
  flow: [
    { id: 'CFM', factor: 0.0004719474432, names: /^(a?cfm|scfm|ft3\/min|cu ?ft\/min)$/ },
    { id: 'L/s', factor: 0.001, names: /^(l\/s|lps|lit(re|er)s?\/s)$/ },
    { id: 'm³/h', factor: 1 / 3600, names: /^(m3\/hr?|cmh|m3h|cu ?m\/h)$/ },
    { id: 'm³/s', factor: 1, names: /^(m3\/s|m3s|cms)$/ },
  ],
  power: [
    { id: 'ton', factor: 12000 * BTUH, names: /^(tons?|tr|tonnage)$/ },
    { id: 'kBtu/h', factor: 1000 * BTUH, names: /^(kbtu\/?hr?|kbtuh|mbh|mbtu\/?hr?)$/ },
    { id: 'Btu/h', factor: BTUH, names: /^(btu\/?hr?|btuh|btu)$/ },
    { id: 'kW', factor: 1000, names: /^(kw|kilowatts?)$/ },
    { id: 'W', factor: 1, names: /^(w|watts?)$/ },
  ],
  length: [
    { id: 'in', factor: 0.0254, names: /^(in|inch|inches|")$/ },
    { id: 'ft', factor: FOOT, names: /^(ft|foot|feet|')$/ },
    { id: 'mm', factor: 0.001, names: /^(mm|millimet(er|re)s?)$/ },
    { id: 'cm', factor: 0.01, names: /^(cm|centimet(er|re)s?)$/ },
    { id: 'm', factor: 1, names: /^(m|met(er|re)s?)$/ },
  ],
  resistance: [
    { id: 'h·ft²·°F/Btu', factor: 1, names: /^((h(r)?ft2f|ft2h(r)?f|ft2fh(r)?|h(r)?sqftf|sqfth(r)?f)\/btu|ip|imperial)$/ },
    { id: 'm²·K/W', factor: U_SI_PER_IP, names: /^(m2(k|c)\/w|rsi|si|metric)$/ },
  ],
  transmittance: [
    { id: 'Btu/(h·ft²·°F)', factor: 1, names: /^(btu\/(h(r)?\/?ft2\/?f|ft2h(r)?f|ft2fh(r)?|h(r)?sqftf)|ip|imperial)$/ },
    { id: 'W/(m²·K)', factor: 1 / U_SI_PER_IP, names: /^(w\/m2\/?(k|c)|usi|si|metric)$/ },
  ],
  conductivity: [
    { id: 'W/(m·K)', factor: 1, names: /^(w\/m\/?(k|c)|si|metric)$/ },
    { id: 'Btu·in/(h·ft²·°F)', factor: 0.1442279, names: /^btuin\/(h(r)?ft2f|ft2h(r)?f)$/ },
    { id: 'Btu/(h·ft·°F)', factor: 1.730735, names: /^btu\/(h(r)?ftf|fth(r)?f)$/ },
  ],
  density: [
    { id: 'kg/m³', factor: 1, names: /^(kg\/m3|si|metric)$/ },
    { id: 'lb/ft³', factor: 16.018463, names: /^(lbm?\/(ft3|cuft)|pcf|ip|imperial)$/ },
  ],
  specificHeat: [
    { id: 'J/(kg·K)', factor: 1, names: /^(j\/kg\/?(k|c)|si|metric)$/ },
    { id: 'kJ/(kg·K)', factor: 1000, names: /^kj\/kg\/?(k|c)$/ },
    { id: 'Btu/(lb·°F)', factor: 4186.8, names: /^(btu\/lbm?\/?f|ip|imperial)$/ },
  ],
};

/** Thermal units are written with dots, spaces, brackets and degree signs or without. */
const isThermal = (kind: FieldKind) => kind === 'resistance' || kind === 'transmittance' || kind === 'conductivity' || kind === 'density' || kind === 'specificHeat';

const isMeasure = (kind: FieldKind): kind is MeasureKind => kind in UNITS;

export function unitsFor(kind: FieldKind): string[] {
  return isMeasure(kind) ? UNITS[kind].map(unit => unit.id) : [];
}

const unitText = (text: string) => text.toLowerCase().replace(/³/g, '3').replace(/[.\s]+$/g, '').replace(/\bper\b/g, '/').replace(/\s*\/\s*/g, '/').trim();

function unitNamed(kind: FieldKind, text: string): Unit | null {
  if (!isMeasure(kind)) return null;
  const key = isThermal(kind) ? unitText(text).replace(/²/g, '2').replace(/[^a-z0-9/]/g, '') : unitText(text);
  return key ? (UNITS[kind].find(unit => unit.names.test(key)) ?? null) : null;
}

/** "1,600" is 1600. "1.600,5" and "12,5" have a decimal comma. Null when it isn't a number. */
export function readNumber(text: string): number | null {
  let t = text.replace(/[\s  ']/g, '');
  if (!t) return null;
  if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else if (/^[+-]?\d{1,3}(\.\d{3})+,\d+$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^[+-]?\d+,\d+$/.test(t)) t = t.replace(',', '.');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)) return null;
  const value = Number(t);
  return Number.isFinite(value) ? value : null;
}

/** A fraction, a mixed number ("7 1/2"), or a plain number. */
function readAmount(text: string): number | null {
  const t = text.trim();
  const mixed = /^(\d+)[\s-]+(\d+)\/(\d+)$/.exec(t) ?? /^()(\d+)\/(\d+)$/.exec(t);
  if (mixed && Number(mixed[3]) > 0) return Number(mixed[1] || 0) + Number(mixed[2]) / Number(mixed[3]);
  return readNumber(t);
}

type Measure = { ok: true; si: number; stated: string } | { ok: false; reason: 'blank' | 'unit' | 'bad' };

/** Blank, a dash, "n/a", "TBD": not stated. */
const isBlank = (text: string) => /^(|-+|–|—|n\/?a|none|tbd|null|undefined|not stated|\?)$/i.test(text.trim());

function amount(value: number, factor: number, stated: string): Measure {
  if (value === 0) return { ok: false, reason: 'blank' };
  return value > 0 ? { ok: true, si: value * factor, stated } : { ok: false, reason: 'bad' };
}

/** One measured cell: its own unit if it has one ("2000 CFM", 6' 2"), else the column's. */
export function readMeasure(kind: MeasureKind, text: string, columnUnit: string | null): Measure {
  const cell = text.trim().replace(/[”″]/g, '"').replace(/[’′]/g, "'");
  if (isBlank(cell)) return { ok: false, reason: 'blank' };
  if (kind === 'length') {
    const feet = /^(\d+(?:\.\d+)?)\s*(?:'|ft\.?|feet)[\s-]*(\d[\d\s./]*?)\s*(?:"|in\.?|inch(?:es)?)$/i.exec(cell);
    const inches = feet ? readAmount(feet[2]) : null;
    if (feet && inches != null) return amount(Number(feet[1]) * FOOT + inches * 0.0254, 1, cell);
  }
  const whole = readAmount(cell);
  if (whole != null) {
    const unit = columnUnit ? UNITS[kind].find(item => item.id === columnUnit) : null;
    return unit ? amount(whole, unit.factor, `${cell} ${unit.id}`) : whole === 0 ? { ok: false, reason: 'blank' } : { ok: false, reason: 'unit' };
  }
  // R-13 is the everyday way of writing R in h·ft²·°F/Btu; U-0.32 doesn't say its unit.
  const named = kind === 'resistance' || kind === 'transmittance' ? /^([ru])[\s-]*([\d.,]+)$/i.exec(cell) : null;
  if (named) return readMeasure(kind, named[2], kind === 'resistance' && named[1].toLowerCase() === 'r' && columnUnit == null ? UNITS.resistance[0].id : columnUnit);
  const split = /^([\d.,\s/+-]*\d)\s*-?\s*([^\d\s].*)$/.exec(cell);
  const value = split ? readAmount(split[1]) : null;
  const unit = split ? unitNamed(kind, split[2].replace(/^nominal\s+/i, '')) : null;
  if (!split || value == null || !unit) return { ok: false, reason: 'bad' };
  return amount(value, unit.factor, `${split[1].trim()} ${unit.id}`);
}

const MEDIA: [RegExp, CoilMedium][] = [
  [/co2|r-?744/i, 'co2-dx'],
  [/chilled|chw|\bcw\b/i, 'chilled-water'],
  [/hot[ -]?water|hhw|\bhw\b|hydronic/i, 'hot-water'],
  [/glycol/i, 'glycol'],
  [/steam/i, 'steam'],
  [/gas|propane|lpg/i, 'gas'],
  [/electric|resistance/i, 'electric'],
  [/\bdx\b|refrigerant|direct expansion|heat pump/i, 'dx'],
];

const HEATING: CoilMedium[] = ['hot-water', 'glycol', 'steam', 'gas', 'electric'];
const COOLING: CoilMedium[] = ['dx', 'co2-dx', 'chilled-water', 'glycol'];

/* ---- Files ---- */

export interface RawTable {
  headers: string[];
  rows: string[][];
  /** Line of the file (or item number in JSON) each row came from. */
  lines: number[];
}

export interface FilePart {
  kind: ImportKind;
  table: RawTable;
}

export interface ReadFile {
  /** The lists in it. Materials come before the stackups made of them. */
  parts: FilePart[];
  /** Other kinds of items in the same JSON file, which this import does not read. */
  others: { key: string; count: number }[];
}

export type FileResult = ({ ok: true } & ReadFile) | { ok: false; error: string };

/** Rows of a delimited file. Quotes, doubled quotes and line breaks in quotes are understood. */
export function parseDelimited(text: string, delimiter: string): { cells: string[]; line: number }[] {
  const out: { cells: string[]; line: number }[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let started = 1;
  const endRow = () => {
    cells.push(cell.trim());
    cell = '';
    if (cells.some(value => value !== '')) out.push({ cells, line: started });
    cells = [];
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else {
        if (ch === '\n') line += 1;
        cell += ch;
      }
    } else if (ch === '"' && cell.trim() === '') {
      // A quote only opens a quoted cell at its start, so 24" stays an inch mark.
      quoted = true;
      cell = '';
    } else if (ch === delimiter) {
      cells.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      endRow();
      line += 1;
      started = line;
    } else cell += ch;
  }
  endRow();
  return out;
}

function delimiterOf(text: string): string {
  const head = text.slice(0, 20000).split(/\r?\n/).filter(Boolean).slice(0, 8).join('\n');
  let best = ',';
  let most = 0;
  for (const mark of [',', ';', '\t', '|']) {
    const score = parseDelimited(head, mark).reduce((sum, row) => sum + row.cells.length, 0);
    if (score > most) {
      most = score;
      best = mark;
    }
  }
  return best;
}

const KINDS: ImportKind[] = ['equipment', 'materials', 'stackups'];

/** How many cells of a row read as column names. */
const headerScore = (cells: string[]) => Math.max(...KINDS.map(kind => cells.filter(cell => guessField(kind, cell) != null).length));

/** What a table lists, from its column names. */
export function guessKind(headers: readonly string[]): ImportKind {
  const has = (kind: ImportKind, ids: string[]) => headers.some(header => ids.includes(guessField(kind, header)?.field.id ?? ''));
  const says = (pattern: RegExp) => headers.some(header => pattern.test(words(header)));
  if (says(/^layer/) || (says(/^(stackup|assembly|construction|component|build ?up)/) && has('stackups', ['layer']))) return 'stackups';
  if (has('equipment', ['airflow', 'outdoorAir', 'cooling', 'heating'])) return 'equipment';
  if (has('materials', ['resistance', 'transmittance', 'conductivity', 'shgc'])) return 'materials';
  return 'equipment';
}

function tableFromText(text: string): FileResult {
  const rows = parseDelimited(text, delimiterOf(text));
  if (rows.length === 0) return { ok: false, error: 'This file is empty.' };
  // Titles and notes may sit above the column names.
  let top = 0;
  let most = 0;
  rows.slice(0, 15).forEach((row, index) => {
    const score = headerScore(row.cells);
    if (score > most) {
      most = score;
      top = index;
    }
  });
  const width = Math.max(...rows.slice(top).map(row => row.cells.length));
  const headers = Array.from({ length: width }, (_, i) => rows[top].cells[i] || `Column ${i + 1}`);
  const body = rows.slice(top + 1);
  if (body.length === 0) return { ok: false, error: 'This file has column names but no rows under them.' };
  const table = { headers, rows: body.map(row => headers.map((_, i) => row.cells[i] ?? '')), lines: body.map(row => row.line) };
  return { ok: true, parts: [{ kind: guessKind(headers), table }], others: [] };
}

const cellOf = (value: unknown): string => (value == null ? '' : Array.isArray(value) ? value.map(cellOf).filter(Boolean).join(', ') : typeof value === 'object' ? JSON.stringify(value) : String(value));

/** One level of nesting becomes "airflow" with its unit, or "dimensions length". */
function flat(item: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(item)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const part = value as Record<string, unknown>;
      if ('value' in part) out[key] = [cellOf(part.value), cellOf(part.unit ?? part.units ?? '')].filter(Boolean).join(' ');
      else for (const [inner, deep] of Object.entries(part)) out[`${key} ${inner}`] = cellOf(deep);
    } else out[key] = cellOf(value);
  }
  return out;
}

/** A stackup's list of layers as columns: Layer 1, Layer 1 thickness, Layer 1 place. */
function flatStackup(item: Record<string, unknown>): Record<string, string> {
  const { layers, ...rest } = item;
  if (!Array.isArray(layers)) return flat(item);
  const out = flat(rest);
  layers.forEach((value: unknown, i) => {
    const layer = value && typeof value === 'object' ? (value as Record<string, unknown>) : { name: value };
    const name = `Layer ${i + 1}`;
    out[name] = cellOf(layer.materialId ?? layer.material ?? layer.name ?? layer.id);
    out[`${name} thickness`] = layer.thicknessMm != null ? `${cellOf(layer.thicknessMm)} mm` : (flat({ thickness: layer.thickness }).thickness ?? '');
    out[`${name} place`] = cellOf(layer.place ?? layer.function);
  });
  return out;
}

const LIST_KEYS: [ImportKind, string[]][] = [
  ['materials', ['materials', 'layers']],
  ['stackups', ['assemblies', 'stackups', 'constructions', 'components']],
  ['equipment', ['equipment', 'products', 'items', 'units']],
];
const OTHER_KEYS: Record<string, string> = { loads: 'loads', ducts: 'ducts', fixtures: 'fixtures', systems: 'system templates' };

function tableFromJson(text: string): FileResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not valid JSON. Check that it was saved in full.' };
  }
  const object = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  const listAt = (key: string): unknown[] | null => (Array.isArray(object[key]) && (object[key] as unknown[]).length > 0 ? (object[key] as unknown[]) : null);
  const records = (list: unknown[]) => list.map(item => (item && typeof item === 'object' && !Array.isArray(item) ? (item as Record<string, unknown>) : null));
  const tableOf = (list: unknown[], kind: ImportKind): RawTable | null => {
    const items = records(list).map(item => item && (kind === 'stackups' ? flatStackup(item) : flat(item)));
    const headers = [...new Set(items.flatMap(item => (item ? Object.keys(item) : [])))];
    if (kind === 'stackups') headers.sort((x, y) => (Number(/^Layer (\d+)/.exec(x)?.[1] ?? 0) || 0) - (Number(/^Layer (\d+)/.exec(y)?.[1] ?? 0) || 0));
    const held = items.flatMap((item, index) => (item ? [{ item, index }] : []));
    return headers.length === 0 ? null : { headers, rows: held.map(({ item }) => headers.map(name => item[name] ?? '')), lines: held.map(({ index }) => index + 1) };
  };
  const others = Object.entries(OTHER_KEYS).flatMap(([name, label]) => {
    const found = listAt(name);
    return found ? [{ key: label, count: found.length }] : [];
  });
  const parts: FilePart[] = [];
  if (Array.isArray(parsed)) {
    const layered = records(parsed).some(item => item && Array.isArray(item.layers));
    const table = tableOf(parsed, layered ? 'stackups' : 'equipment');
    if (table) parts.push({ kind: layered ? 'stackups' : guessKind(table.headers), table });
  } else {
    for (const [kind, names] of LIST_KEYS) {
      const name = names.find(listAt);
      const table = name ? tableOf(listAt(name)!, kind) : null;
      if (table) parts.push({ kind, table });
    }
  }
  if (parts.length === 0) {
    const found = others.map(item => `${item.count} ${item.key}`).join(' and ');
    return {
      ok: false,
      error: found
        ? `This file holds only ${found}. Equipment, materials and stackups are read here for now.`
        : 'No list of items was found. The file should be a list, or hold lists called “equipment”, “materials” or “stackups”.',
    };
  }
  return { ok: true, parts, others };
}

export const MOST_ROWS = 20000;

export function readFile(name: string, raw: string): FileResult {
  const text = raw.replace(/^﻿/, '');
  if (/\.xlsx?$/i.test(name) || text.startsWith('PK\u0003\u0004')) return { ok: false, error: 'Excel files can’t be read yet. In Excel, choose File, Save As, CSV UTF-8, then import that file.' };
  if (text.includes('\u0000')) return { ok: false, error: 'This doesn’t look like a CSV or JSON file.' };
  const result = /\.json$/i.test(name) || /^\s*(\{|\[\s*[{\]])/.test(text) ? tableFromJson(text) : tableFromText(text);
  const rows = result.ok ? Math.max(...result.parts.map(part => part.table.rows.length)) : 0;
  if (rows > MOST_ROWS) return { ok: false, error: `This file has ${rows.toLocaleString('en-US')} rows. Split it into files of ${MOST_ROWS.toLocaleString('en-US')} or fewer.` };
  return result;
}

/* ---- Matching columns ---- */

export interface Mapping {
  /** Field id for each column, or null when it isn't used. */
  fields: (string | null)[];
  /** Unit of each measured column, or null when not known. */
  units: (string | null)[];
}

const words = (text: string) =>
  text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/³/g, '3')
    .replace(/[_-]+/g, ' ')
    .replace(/\bk (btu|w)\b/g, 'k$1')
    .replace(/\b(k?btu|m3) (h|hr)\b/g, '$1/h')
    .replace(/\b(l|m3) s\b/g, '$1/s')
    .replace(/\s+/g, ' ')
    .trim();

/** The name in a header without its unit, and what may be the unit: "Airflow (CFM)", "cooling_tons", "Length [in]". */
function headerParts(header: string): { name: string; splits: { bare: string; end: string }[]; units: string[] } {
  const units: string[] = [];
  let name = words(header).replace(/[([{]([^)\]}]*)[)\]}]/g, (_match, inner: string) => {
    units.push(inner);
    return ' ';
  });
  const tail = /[,:]\s*([^,:]+)$/.exec(name);
  if (tail) {
    units.push(tail[1]);
    name = name.slice(0, tail.index);
  }
  name = name.replace(/[^a-z0-9/ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  // A unit at the end can be more than one word ("conductivity w/m k").
  const parts = name.split(' ');
  const splits = parts.map((_, i) => ({ bare: parts.slice(0, i).join(' '), end: parts.slice(i).join(' ') }));
  units.push(...splits.map(split => split.end).reverse());
  return { name, splits, units };
}

/** Which field a header names, and its unit. */
export function guessField(kind: ImportKind, header: string): { field: ImportField; unit: string | null } | null {
  const { name, splits, units } = headerParts(header);
  for (const field of IMPORT_FIELDS[kind]) {
    if (field.not?.test(name)) continue;
    const unit = units.map(text => unitNamed(field.kind, text)).find(Boolean) ?? null;
    const before = splits.filter(split => split.bare && unitNamed(field.kind, split.end)).map(split => split.bare);
    if ([name, ...before].some(text => field.names.includes(text) || field.like?.test(text))) return { field, unit: unit?.id ?? null };
  }
  // "dimensions length" from nested JSON.
  const nested = /^(?:dimensions?|size) (.+)$/.exec(name);
  return nested ? guessField(kind, nested[1]) : null;
}

/** The first guess at what each column is. Each field is used once, unless it takes many. */
export function guessMapping(kind: ImportKind, table: RawTable): Mapping {
  const taken = new Set<string>();
  const guesses = table.headers.map(header => guessField(kind, header));
  const fields = guesses.map(guess => {
    if (!guess || (taken.has(guess.field.id) && !guess.field.many)) return null;
    taken.add(guess.field.id);
    return guess.field.id;
  });
  return { fields, units: fields.map((id, i) => (id ? (guesses[i]?.unit ?? null) : null)) };
}

/** Columns with figures that have no unit, in the header or in the cells. These wait for the user. */
export function columnsWithoutUnit(of: ImportKind, table: RawTable, mapping: Mapping): number[] {
  return mapping.fields.flatMap((id, i) => {
    if (!id || mapping.units[i]) return [];
    const { kind } = importField(of, id);
    if (!isMeasure(kind)) return [];
    const missing = table.rows.some(row => {
      const read = readMeasure(kind, row[i], null);
      return !read.ok && read.reason === 'unit';
    });
    return missing ? [i] : [];
  });
}

const MAPPING_KEY = 'hvac-import-mappings-v1';
const MOST_REMEMBERED = 20;
const signature = (headers: readonly string[]) => headers.map(words).join('|');

interface Remembered {
  mapping: Mapping;
  /** Type chosen for a text in the Type column. */
  types: Record<string, string>;
  /** Material chosen for a text in a layer column. */
  materials?: Record<string, string>;
  kind?: ImportKind;
}

function readMappings(): Record<string, Remembered> {
  try {
    const all = JSON.parse(window.localStorage.getItem(MAPPING_KEY) ?? '{}') as unknown;
    return all && typeof all === 'object' ? (all as Record<string, Remembered>) : {};
  } catch {
    return {};
  }
}

/** The matching the user made for a file with the same columns. */
export function rememberedMapping(headers: readonly string[]): Required<Remembered> | null {
  const found = readMappings()[signature(headers)];
  const kind = found?.kind && KINDS.includes(found.kind) ? found.kind : 'equipment';
  const { fields, units } = found?.mapping ?? {};
  if (!Array.isArray(fields) || !Array.isArray(units) || fields.length !== headers.length || units.length !== headers.length) return null;
  if (fields.some(id => id != null && !FIELD[kind].has(id))) return null;
  return { mapping: { fields, units }, types: found.types ?? {}, materials: found.materials ?? {}, kind };
}

export function rememberMapping(headers: readonly string[], what: Remembered): void {
  const key = signature(headers);
  const kept = Object.entries(readMappings()).filter(([name]) => name !== key).slice(1 - MOST_REMEMBERED);
  try {
    window.localStorage.setItem(MAPPING_KEY, JSON.stringify({ ...Object.fromEntries(kept), [key]: what }));
  } catch {
    // Only a convenience: the next import asks again.
  }
}

/** Every remembered matching, for a backup. */
export const allMappings = (): Record<string, unknown> => readMappings();

/** Put matchings back. Those made here since are kept. */
export function restoreMappings(mappings: Record<string, unknown>): void {
  try {
    window.localStorage.setItem(MAPPING_KEY, JSON.stringify({ ...mappings, ...readMappings() }));
  } catch {
    // Only a convenience.
  }
}

/* ---- Checking rows ---- */

export interface ImportRow {
  index: number;
  line: number;
  status: 'ready' | 'look' | 'stop';
  /** Why it can't be used, or what to look at. */
  notes: string[];
  name: string;
  typeId: string | null;
  /** Rows of the file it was read from, where that is more than one. */
  rows?: number[];
  /** Its layers, for a stackup. */
  layers?: { text: string; known: boolean }[];
  /** Makes its item for a database. Null when it can't be used. */
  make: ((database: ItemOwner) => MadeItem) | null;
}

export interface MadeItem {
  product?: CatalogProduct;
  material?: ConstructionMaterial;
  assembly?: ConstructionAssembly;
}

export interface CheckOptions {
  /** Type chosen for each text in the Type column that isn't a type by itself. */
  types: Record<string, string>;
  /** Type chosen for one row, by row index. */
  rowTypes: Record<number, string>;
  fileName: string;
  /** Stackups: the materials a layer can name, best first. */
  known: readonly ConstructionMaterial[];
  /** Stackups: material chosen for a text in a layer column that names none. */
  materials: Record<string, string>;
  /** Stackups: the file lists layers from the other side. */
  reversed: boolean;
}

export const slug = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

function webLink(text: string): string | null {
  if (!/^https?:\/\//i.test(text)) return null;
  try {
    return new URL(text).href;
  } catch {
    return null;
  }
}

/** Outside these a figure is still used, but the user is asked to check its unit. */
const USUAL: Partial<Record<MeasureKind, [number, number]>> = { flow: [0.002, 120], power: [100, 2e7], length: [0.05, 25] };

/** Types that work without an airflow. */
const NO_AIRFLOW = new Set(['boiler', 'chiller', 'rack', 'condensing-unit', 'other', 'transfer-grille', 'roof-intake', 'roof-relief', 'louver-intake', 'louver-exhaust']);

export interface UnknownText {
  text: string;
  /** Rows that have it. */
  count: number;
  /** The type or material it may be. */
  suggested: string | null;
}

/** Texts in the Type column that aren't types by themselves, with how many rows have each. */
export function unknownEquipmentTypes(table: RawTable, mapping: Mapping): UnknownText[] {
  const at = mapping.fields.indexOf('type');
  if (at < 0) return [];
  const counts = new Map<string, number>();
  for (const row of table.rows) {
    const text = row[at].trim();
    if (!isBlank(text) && !typeNamed(text)) counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  return [...counts].map(([text, count]) => ({ text, count, suggested: typeSuggested(text)?.id ?? null })).sort((a, b) => b.count - a.count);
}

/** A cell's text: blank marks are none, and the mark that keeps a formula as text is taken off. */
export function cellText(value: string | undefined): string {
  const text = (value ?? '').trim().replace(/^'(?=[=+\-@])/, '');
  return isBlank(text) ? '' : text;
}

/** Reads the cells of a row by field. */
export function cellReader(mapping: Mapping): (row: readonly string[], id: string) => string {
  const columns = new Map<string, number>();
  mapping.fields.forEach((id, i) => {
    if (id && !columns.has(id)) columns.set(id, i);
  });
  return (row, id) => cellText(columns.has(id) ? row[columns.get(id)!] : undefined);
}

export function checkEquipment(table: RawTable, mapping: Mapping, options: CheckOptions): ImportRow[] {
  const columns = new Map(mapping.fields.flatMap((id, i) => (id ? [[id, i] as const] : [])));
  const textAt = cellReader(mapping);
  const seen = new Map<string, { line: number; row: string }>();
  return table.rows.map((row, index): ImportRow => {
    const line = table.lines[index];
    const looks: string[] = [];
    const stops: string[] = [];
    const gaps: string[] = [];
    const measure = (id: string): { si: number; stated: string } | null => {
      const i = columns.get(id);
      if (i == null) return null;
      const field = importField('equipment', id);
      const kind = field.kind as MeasureKind;
      const read = readMeasure(kind, row[i], mapping.units[i]);
      if (read.ok) {
        const [least, most] = USUAL[kind] ?? [0, Infinity];
        if (read.si < least || read.si > most) looks.push(`${field.label} ${read.stated} is unusually ${read.si < least ? 'small' : 'large'}. Check its unit.`);
        return read;
      }
      if (read.reason === 'unit') stops.push(`${field.label} “${row[i]}” has no unit.`);
      if (read.reason === 'bad') looks.push(`${field.label} “${row[i]}” isn’t a figure the app can read. It will be “Not stated”.`);
      return null;
    };
    const flow = (id: string): FlowSpec | null => {
      const read = measure(id);
      return read && { stated: read.stated, status: 'assumption', valueM3s: read.si };
    };
    const power = (id: string): PowerSpec | null => {
      const read = measure(id);
      return read && { stated: read.stated, status: 'assumption', valueW: read.si };
    };
    const medium = (id: string, allowed: CoilMedium[]): CoilMedium | null => {
      const value = textAt(row, id);
      const found = MEDIA.find(([pattern]) => pattern.test(value))?.[1];
      if (!value || (found && allowed.includes(found))) return found ?? null;
      looks.push(`${importField('equipment', id).label} “${value}” isn’t one the app knows. It will be left out.`);
      return null;
    };

    const manufacturer = textAt(row, 'manufacturer');
    const model = textAt(row, 'model');
    const written = textAt(row, 'name');
    const typeText = textAt(row, 'type');
    const chosen = getEquipmentType(options.rowTypes[index]) ?? typeNamed(typeText) ?? getEquipmentType(options.types[typeText]) ?? null;
    const guessed = chosen ? null : (typeSuggested(typeText) ?? typeSuggested(written));
    const type = chosen ?? guessed;
    const name = written || [manufacturer, model].filter(Boolean).join(' ');
    if (!name) stops.push('No name, and no manufacturer or model to make one from.');
    if (!type) stops.push(typeText ? `“${typeText}” is not a type the app knows. Pick one.` : 'No type. Pick one.');
    else if (guessed) looks.push(`Type taken from “${typeSuggested(typeText) ? typeText : written}”. Check it.`);

    const airflow = flow('airflow');
    const outdoorAir = flow('outdoorAir');
    const cooling = power('cooling');
    const heating = power('heating');
    const [l, w, h] = [measure('length'), measure('width'), measure('height')];
    let dimensions: SizeSpec | null = null;
    if (l && w && h) dimensions = { stated: `${l.stated} × ${w.stated} × ${h.stated}`, status: 'assumption', lengthM: l.si, widthM: w.si, heightM: h.si };
    else {
      const missing = [l ? '' : 'length', w ? '' : 'width', h ? '' : 'height'].filter(Boolean).join(', ');
      if (stops.length === 0) looks.push(`${l || w || h ? `No ${missing}` : 'No size'}: drawn as a 2 ft marker until its size is known.`);
      gaps.push(`Size not stated in full (${missing}).`);
    }
    if (outdoorAir && airflow && outdoorAir.valueM3s > airflow.valueM3s * 1.001) looks.push('Minimum outdoor air is more than the airflow.');
    if (!airflow && type && !NO_AIRFLOW.has(type.id)) {
      looks.push('No airflow: duct flows won’t add up until you set one on the plan.');
      gaps.push('Airflow not stated.');
    }
    const documentText = textAt(row, 'document');
    const documentUrl = webLink(documentText);
    if (documentText && !documentUrl) looks.push(`Document “${documentText}” isn’t a web link. It will be left out.`);
    const heatingMedium = medium('heatingMedium', HEATING);
    const coolingMedium = medium('coolingMedium', COOLING);

    const ownId = slug(textAt(row, 'id'));
    let key = ownId || slug([manufacturer, model, written].filter(Boolean).join(' ')) || `item-${index + 1}`;
    if (stops.length === 0) {
      const content = JSON.stringify(row);
      const twin = seen.get(key);
      if (twin && twin.row === content) stops.push(`The same as line ${twin.line}.`);
      else if (twin && ownId) stops.push(`The same ID as line ${twin.line}.`);
      else {
        // Two sizes of one model without IDs are two items.
        if (twin) {
          let n = 2;
          while (seen.has(`${key}-${n}`)) n += 1;
          key = `${key}-${n}`;
        }
        seen.set(key, { line, row: content });
      }
    }
    const usable = stops.length === 0 ? type : null;
    return {
      index,
      line,
      status: stops.length > 0 ? 'stop' : looks.length > 0 ? 'look' : 'ready',
      notes: [...stops, ...looks],
      name,
      typeId: type?.id ?? null,
      make: usable ? database => ({ product: importedProduct(fields(usable), database) }) : null,
    };
    function fields(made: NonNullable<typeof type>): ProductFields {
      return {
        key,
        type: made,
        name,
        manufacturer,
        model,
        supplier: textAt(row, 'supplier'),
        dimensions,
        airflow,
        outdoorAir,
        cooling,
        heating,
        heatingMedium,
        coolingMedium,
        electrical: textAt(row, 'electrical') || null,
        connections: textAt(row, 'connections') || null,
        documentUrl,
        source: `Your file ${options.fileName}. Planning values: confirm on a current submittal.`,
        notes: textAt(row, 'notes'),
        pictureFile: textAt(row, 'pictureFile'),
        modelFile: textAt(row, 'modelFile'),
        gaps,
      };
    }
  });
}

/* ---- Writing files ---- */

const quote = (cell: string) => (/[",\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell);
/** A cell that starts like a formula stays text when a spreadsheet opens the file. */
const safe = (cell: string) => (/^[=+\-@]/.test(cell) && readNumber(cell) == null ? `'${cell}` : cell);
export const toCsv = (rows: string[][]): string => `﻿${rows.map(row => row.map(cell => quote(safe(cell))).join(',')).join('\r\n')}\r\n`;
export const headerFor = (field: ImportField): string => (field.unit ? `${field.label} (${field.unit})` : field.label);

/** Figures that only show what goes where. Named as examples so nobody takes them for products. */
const EQUIPMENT_EXAMPLES: Record<string, string>[] = [
  { id: 'EX-1', type: 'Rooftop unit', name: 'Example rooftop unit', manufacturer: 'Example maker', model: 'RT-060', supplier: 'Example supplier', airflow: '2000', outdoorAir: '400', cooling: '5', heating: '115', coolingMedium: 'DX', heatingMedium: 'Gas', length: '88', width: '59', height: '42', electrical: '208/230 V, 3 phase', connections: 'Side supply and return', notes: 'Delete the example rows' },
  { id: 'EX-2', type: 'Roof exhaust fan', name: 'Example roof fan', manufacturer: 'Example maker', model: 'UB-18', airflow: '1500', length: '36', width: '36', height: '30' },
  { id: 'EX-3', type: 'Supply diffuser', name: 'Example diffuser', manufacturer: 'Example maker', model: 'SD-24', airflow: '350', length: '24', width: '24', height: '10' },
];

/** A figure in the template's unit. */
export function inUnit(kind: ImportKind, id: string, si: number | null | undefined): string {
  const field = importField(kind, id);
  if (si == null || !isMeasure(field.kind)) return '';
  const unit = UNITS[field.kind].find(item => item.id === field.unit)!;
  return String(Number((si / unit.factor).toPrecision(6)));
}

export function equipmentRow(product: CatalogProduct): Record<string, string> {
  const section = (kind: string) => product.unit?.sections.find(item => item.kind === kind);
  const stated = (text: string) => (text === 'Not stated' ? '' : text);
  const outdoor = section('oa-damper')?.flowM3s;
  const mediumOf = (kind: 'cooling-coil' | 'heating-coil') => (section(kind)?.note === UNSTATED_MEDIUM ? '' : (section(kind)?.medium ?? ''));
  return {
    id: product.id.slice(product.id.indexOf(':') + 1),
    type: getEquipmentType(product.typeId)?.label ?? '',
    name: product.name,
    manufacturer: stated(product.manufacturer),
    model: product.model === product.name ? '' : product.model,
    supplier: stated(product.supplier),
    airflow: inUnit('equipment', 'airflow', product.airflow?.valueM3s),
    outdoorAir: outdoor === product.airflow?.valueM3s ? '' : inUnit('equipment', 'outdoorAir', outdoor),
    cooling: inUnit('equipment', 'cooling', product.cooling?.valueW),
    heating: inUnit('equipment', 'heating', product.heating?.valueW),
    coolingMedium: mediumOf('cooling-coil'),
    heatingMedium: mediumOf('heating-coil'),
    length: inUnit('equipment', 'length', product.dimensions?.lengthM),
    width: inUnit('equipment', 'width', product.dimensions?.widthM),
    height: inUnit('equipment', 'height', product.dimensions?.heightM),
    electrical: product.electrical ?? '',
    connections: product.connections ?? '',
    document: product.documentUrl ?? '',
    pictureFile: product.files?.picture ?? '',
    modelFile: product.files?.model ?? '',
    notes: product.notes ?? '',
  };
}

export { EQUIPMENT_EXAMPLES };
