/**
 * What a catalogue row says: the kind of thing in plain words, its size as one figure, and then who makes it. The
 * product's own full name stays in the inspector, the Library and the schedule.
 */
import type { CatalogProduct } from './catalog';
import { formatFlow, formatNumber, formatPower } from './units';
import type { Project } from './types';

const PLAIN: Record<string, string> = {
  'hood-wall-8': 'Type I wall hood, 8 ft',
  'hood-wall-10': 'Type I wall hood, 10 ft',
  'hood-type2-4': 'Type II dishwasher hood, 4 ft',
  'hood-island-10': 'Type I island hood, 10 ft',
  'fan-upblast-30': 'Roof exhaust fan, upblast',
  'fan-inline-8': 'Inline exhaust fan',
  'mau-40': 'Make-up air unit, gas',
  'bath-fan-150': 'Restroom ceiling fan',
  'rtu-12': 'Rooftop unit',
  'rtu-4': 'Rooftop unit',
  'rtu-75': 'Rooftop unit',
  'erv-20': 'Energy recovery ventilator, outdoor',
  'erv-small-100': 'Energy recovery ventilator, small',
  'split-12': 'Mini-split heat pump',
  'cu-5': 'Condensing unit, air-cooled',
  'ahu-csaa-12': 'Air handler, mixed air, indoor',
  'ahu-csaa-66': 'Air handler, economizer and exhaust fan',
  'diff-sq-24': 'Supply diffuser, 24 × 24 in',
  'grille-ret-24': 'Return grille, 24 × 24 in',
  'grille-exh-12': 'Exhaust grille, 12 × 12 in',
  'grille-transfer-door': 'Door transfer grille, 18 × 12 in',
  'louver-oa': 'Wall louver, outdoor-air intake',
  'louver-ea': 'Wall louver, exhaust',
  'hood-intake-roof': 'Roof hood, intake',
  'hood-relief-roof': 'Roof hood, relief',
  'boiler-crest-1500': 'Hot-water boiler, condensing',
  'chiller-ascend-100': 'Chiller, air-cooled scroll',
  'co2-rack-advansor': 'CO₂ refrigeration rack',
};

const W_PER_TON = 3516.8528;

/** Tons in IP, as units are picked; kW in SI. */
function capacity(watts: number, units: Project['units']): string {
  return units === 'IP' ? `${formatNumber(watts / W_PER_TON, 1)} ton` : formatPower(watts, units);
}

export function plainName(product: CatalogProduct): string {
  return PLAIN[product.id] ?? product.name;
}

/** The one figure a product is picked by: its airflow, else its cooling, else its heating. A planning value. */
export function plainSize(product: CatalogProduct, units: Project['units']): string | null {
  if (product.airflow) return formatFlow(product.airflow.valueM3s, units);
  if (product.cooling) return capacity(product.cooling.valueW, units);
  if (product.heating) return formatPower(product.heating.valueW, units);
  return null;
}

/** The grey line under the name: the cooling when the figure is the airflow, maker and model, and the user's database. */
export function plainMaker(product: CatalogProduct, units: Project['units']): string {
  const alone = product.manufacturer === product.model || product.manufacturer === 'Planning placeholder';
  const named = [product.manufacturer === 'Not stated' ? '' : product.manufacturer, alone || product.model === product.name ? '' : product.model].filter(Boolean).join(' ');
  const cooling = product.airflow && product.cooling ? capacity(product.cooling.valueW, units) : '';
  return [cooling, named, product.database?.name ?? ''].filter(Boolean).join(' · ');
}
