/** What a construction material is drawn as in section: from the words in its name, so a user's own draws like a built-in one. */
import { getMaterial, type ConstructionMaterial } from './constructionLibrary';
import type { StackLayer } from './types';

export type MaterialMake = 'masonry' | 'concrete' | 'gypsum' | 'insulation' | 'wood' | 'metal' | 'glass' | 'finish' | 'membrane' | 'air' | 'other';

/** Plan colours: pass them through `ink()`. */
export const MAKE_COLOR: Record<MaterialMake, string> = {
  masonry: '#a5583c',
  concrete: '#7d858b',
  gypsum: '#b3a78f',
  insulation: '#d08a2e',
  wood: '#9a6a3a',
  metal: '#5b6c7c',
  glass: '#3f8fbf',
  finish: '#7a6ba8',
  membrane: '#39424a',
  air: '#9fb2bf',
  other: '#8a8f94',
};

const MAKES: [MaterialMake, RegExp][] = [
  ['air', /\bair (gap|space|film|layer)|cavity|plenum/],
  ['finish', /carpet|\btile|vinyl|\bvct\b|lino|rubber|resilient|terrazzo|acoustic|ceiling tile|paint/],
  ['insulation', /insulat|polyiso|\b(xps|eps|pir|pur)\b|wool|fiberglass|fibreglass|\bbatt|cellulose|foam|polyurethane|walk-?in|cooler|freezer|r-?\d+/],
  ['glass', /glass|glaz|window|low-?e|skylight/],
  ['gypsum', /gyp|drywall|plaster|stucco|render|\beifs\b/],
  ['masonry', /brick|\bcmu\b|block|masonry|stone|\bmass\b/],
  ['concrete', /concrete|slab|screed|precast|mortar/],
  ['wood', /wood|timber|\bosb\b|joist|hardwood|oak|cedar|\bpine\b/],
  ['metal', /metal|steel|alumin|\bdeck|stud|zinc|copper/],
  ['membrane', /membrane|built-?up|\b(epdm|tpo|bur)\b|felt|bitum|shingle|vapou?r|barrier|roof/],
];

export function materialMake(material: ConstructionMaterial | undefined, id = ''): MaterialMake {
  const text = `${material?.database ? '' : id} ${material?.name ?? ''}`.toLowerCase();
  const found = MAKES.find(([, words]) => words.test(text))?.[0];
  return found ?? (material?.category === 'insulation' ? 'insulation' : material?.category === 'window' ? 'glass' : 'other');
}

export interface DrawnLayer {
  make: MaterialMake;
  /** Share of the whole thickness, 0 to 1. Thin layers are widened so they show. */
  share: number;
}

/** Layers as drawn: their thicknesses evened out, since a membrane and a slab stand side by side. */
export function drawnLayers(layers: readonly StackLayer[]): DrawnLayer[] {
  const sizes = layers.map(layer => {
    const material = getMaterial(layer.materialId);
    return { make: materialMake(material, layer.materialId), size: Math.sqrt(Math.max(8, layer.thicknessMm ?? material?.thicknessMm ?? 40)) };
  });
  const sum = sizes.reduce((total, item) => total + item.size, 0) || 1;
  return sizes.map(({ make, size }) => ({ make, share: size / sum }));
}
