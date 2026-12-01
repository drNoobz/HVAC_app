'use client';

/** A floor, wall, ceiling or roof cut through: in 2D as a section, and in 3D as a block with its layers stepped back. */
import { useId } from 'react';
import type { AssemblyCategory, ConstructionAssembly, ConstructionMaterial } from '@/domain/constructionLibrary';
import { drawnLayers, MAKE_COLOR, type DrawnLayer, type MaterialMake } from '@/domain/materialLooks';
import { ink } from '@/domain/theme';
import { OpeningPicture } from './itemSymbols';
import { ICON_H, ICON_W } from './unitSymbols';

/** The hatch drawings use for a material, in a 6 × 6 tile. Plain where there is none. */
const HATCH: Partial<Record<MaterialMake, string>> = {
  masonry: 'M 0 6 L 6 0',
  concrete: 'M 1 2 h 0.8 M 4 4.5 h 0.8 M 3.4 1 h 0.6 M 1.4 5 h 0.6',
  insulation: 'M 0 6 L 3 0 L 6 6',
  wood: 'M 0 2 H 6 M 0 4.6 H 6',
  metal: 'M 0 6 L 6 0 M -1 1 L 1 -1 M 5 7 L 7 5',
  finish: 'M 0 3 H 6',
  gypsum: 'M 2 2 h 0.7 M 5 5 h 0.7',
};

/** Layers in the order they are seen: from the top down, or a wall's from the outside, at the left. */
function seen(layers: readonly DrawnLayer[], category: AssemblyCategory): DrawnLayer[] {
  return category === 'ceiling' ? [...layers].reverse() : [...layers];
}

function Fill({ id, makes }: { id: string; makes: readonly MaterialMake[] }) {
  return (
    <defs>
      {[...new Set(makes)].map(make =>
        HATCH[make] ? (
          <pattern key={make} id={`${id}-${make}`} width={6} height={6} patternUnits="userSpaceOnUse">
            <path d={HATCH[make]} fill="none" stroke={ink(MAKE_COLOR[make])} strokeWidth={0.9} />
          </pattern>
        ) : null,
      )}
    </defs>
  );
}

const safeId = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, '');

interface PictureProps {
  layers: ConstructionAssembly['layers'];
  category: AssemblyCategory;
  w?: number;
  h?: number;
}

/** A section through the layers. */
export function StackPicture({ layers, category, w = ICON_W, h = ICON_H }: PictureProps) {
  const id = safeId(useId());
  if (category === 'window' || category === 'door') return <OpeningPicture kind={category} w={w} h={h} />;
  const drawn = seen(drawnLayers(layers), category);
  const upright = category === 'wall';
  const x0 = 1.5;
  const y0 = 1.5;
  const width = w - 3;
  const height = h - 3;
  // A wall is cut across a short length of it; a floor runs the width of the picture.
  const along = upright ? Math.min(width, height * 1.5) : width;
  const left = x0 + (width - along) / 2;
  let at = 0;
  return (
    <svg className="product-symbol" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <Fill id={id} makes={drawn.map(layer => layer.make)} />
      {drawn.map((layer, i) => {
        const box = upright ? { x: left + at * along, y: y0, width: layer.share * along, height } : { x: left, y: y0 + at * height, width: along, height: layer.share * height };
        at += layer.share;
        return (
          <g key={i}>
            <rect {...box} fill={ink(MAKE_COLOR[layer.make])} fillOpacity={0.2} />
            {HATCH[layer.make] && <rect {...box} fill={`url(#${id}-${layer.make})`} fillOpacity={0.9} />}
            <rect {...box} fill="none" stroke={ink(MAKE_COLOR[layer.make])} strokeWidth={1} />
          </g>
        );
      })}
    </svg>
  );
}

/** A block of it from above and the side, each layer stepped back from the one before. */
export function StackBlock({ layers, category, w = 72, h = 52 }: PictureProps) {
  if (category === 'window' || category === 'door') {
    const tall = h * 0.82;
    const wide = category === 'door' ? tall * 0.46 : tall * 0.8;
    const x = (w - wide) / 2 - 3;
    const y = (h - tall) / 2 + 2;
    const d = 6;
    const frame = ink(category === 'door' ? MAKE_COLOR.wood : MAKE_COLOR.metal);
    const glass = ink(MAKE_COLOR.glass);
    return (
      <svg className="product-symbol" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <path d={`M ${x} ${y} l ${d} ${-d * 0.5} h ${wide} l ${-d} ${d * 0.5} Z`} fill={frame} fillOpacity={0.35} stroke={frame} />
        <path d={`M ${x + wide} ${y} l ${d} ${-d * 0.5} v ${tall} l ${-d} ${d * 0.5} Z`} fill={frame} fillOpacity={0.6} stroke={frame} />
        <rect x={x} y={y} width={wide} height={tall} fill={frame} fillOpacity={category === 'door' ? 0.45 : 0.25} stroke={frame} />
        {category === 'window' ? (
          [0, 1].map(i => <rect key={i} x={x + 3 + (i * (wide - 3)) / 2} y={y + 3} width={(wide - 9) / 2} height={tall - 6} fill={glass} fillOpacity={0.45} stroke={glass} />)
        ) : (
          <circle cx={x + wide - 4} cy={y + tall * 0.52} r={1.4} fill={frame} />
        )}
      </svg>
    );
  }
  const drawn = seen(drawnLayers(layers), category);
  const upright = category === 'wall';
  const n = drawn.length;
  const deep = upright ? w * 0.4 : h * 0.4;
  const piece = (layer: DrawnLayer, key: number, faces: string[]) => {
    const color = ink(MAKE_COLOR[layer.make]);
    return (
      <g key={key}>
        {faces.map((d, i) => (
          <g key={i}>
            <path d={d} fill="var(--surface)" />
            <path d={d} fill={color} fillOpacity={[0.35, 0.62, 0.85][i]} stroke={color} strokeWidth={0.7} strokeLinejoin="round" />
          </g>
        ))}
      </g>
    );
  };
  if (upright) {
    // Seen from outside: the layer behind stands taller than the one before it.
    let at = 0;
    const pieces = drawn.map((layer, i) => {
      const x = w * 0.1 + at * deep;
      const t = Math.max(2, layer.share * deep);
      at += layer.share;
      const bottom = h - 5 - (at - layer.share) * deep * 0.3;
      const tall = (h - 12 - deep * 0.3) * (0.62 + (0.38 * (i + 1)) / n);
      const run = w * 0.34;
      const top = bottom - tall;
      const up = t * 0.3;
      return piece(layer, i, [
        `M ${x} ${top} l ${t} ${-up} l ${run} ${run * 0.3} l ${-t} ${up} Z`,
        `M ${x} ${bottom} l ${run} ${run * 0.3 - run * 0.3} V ${top + run * 0.3} L ${x} ${top} Z`,
        `M ${x + run} ${bottom} l ${t} ${-up} V ${top + run * 0.3 - up} l ${-t} ${up} Z`,
      ]);
    });
    return (
      <svg className="product-symbol" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        {[...pieces].reverse()}
      </svg>
    );
  }
  // From the bottom up: each layer on top reaches less far, so the one below shows.
  const below = [...drawn].reverse();
  const bx = w * 0.07;
  const skewX = w * 0.26;
  const skewY = h * 0.26;
  let from = 0;
  return (
    <svg className="product-symbol" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      {below.map((layer, i) => {
        const t = Math.max(2.4, layer.share * deep);
        const y = h - 4 - from;
        from += t;
        const run = w * 0.58 * (1 - (0.45 * i) / Math.max(1, n));
        const top = y - t;
        return piece(layer, i, [
          `M ${bx} ${top} l ${skewX} ${-skewY} h ${run} l ${-skewX} ${skewY} Z`,
          `M ${bx} ${y} V ${top} h ${run} V ${y} Z`,
          `M ${bx + run} ${y} V ${top} l ${skewX} ${-skewY} V ${y - skewY} Z`,
        ]);
      })}
    </svg>
  );
}

/** Both, side by side, as the Library shows every item. */
export function StackPictures({ item }: { item: Pick<ConstructionAssembly, 'layers' | 'category' | 'name'> }) {
  return (
    <div className="item-pictures is-row" role="img" aria-label={`${item.name} in 2D and 3D`}>
      <figure>
        <StackPicture layers={item.layers} category={item.category} w={64} h={44} />
      </figure>
      <figure>
        <StackBlock layers={item.layers} category={item.category} />
      </figure>
    </div>
  );
}

/** A material on its own: a piece of it. */
export function MaterialPictures({ item }: { item: ConstructionMaterial }) {
  const category: AssemblyCategory = item.category === 'window' || item.category === 'door' ? item.category : item.category === 'wall' ? 'wall' : 'floor';
  return <StackPictures item={{ name: item.name, category, layers: [{ materialId: item.id, thicknessMm: null, place: '' }] }} />;
}
