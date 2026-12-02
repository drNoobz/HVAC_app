'use client';

/** The site on the plan: ground areas and objects around the building, and the handles of the selected one. */
import { memo, type MouseEvent as ReactMouseEvent } from 'react';
import { getOutdoorProduct, outdoorCorners, outdoorMarkings, outdoorName, outdoorOrder, outdoorColor, outdoorSeed } from '@/domain/outdoor';
import { ink, PLAN_COLOR, wash } from '@/domain/theme';
import type { OutdoorItem, Selection } from '@/domain/types';
import { LABEL_ACTIVE, LABEL_PRIORITY } from '@/domain/viewRules';

const SELECT = PLAN_COLOR.select;

/** Where an item's resize handles stand: at its corners, as signs along its length and width. */
export const OUTDOOR_CORNERS: readonly [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

/** The colour of an item in lists: ground areas as they are drawn, objects in ink. */
export function outdoorSwatch(kind: string): string {
  const product = getOutdoorProduct(kind);
  if (!product) return 'transparent';
  return product.form === 'area' ? wash(product.color) : ink(product.color);
}

/** A crown seen from above: a round outline with soft lobes. */
function crown(r: number, lobes: number, depth: number, turn: number): string {
  const steps = lobes * 6;
  const points = Array.from({ length: steps }, (_, index) => {
    const t = (index / steps) * Math.PI * 2;
    const at = r * (1 - depth + depth * Math.abs(Math.cos((t * lobes) / 2 + turn)));
    return `${(at * Math.cos(t)).toFixed(3)},${(at * Math.sin(t)).toFixed(3)}`;
  });
  return points.join(' ');
}

/** One item round its own centre, as the plan draws it. */
export function OutdoorShape({ item, color, active }: { item: OutdoorItem; color: string; active: boolean }) {
  const l = item.lengthM;
  const w = item.widthM;
  const line = { stroke: ink(color), strokeWidth: 1, vectorEffect: 'non-scaling-stroke' as const };
  const rect = { x: -l / 2, y: -w / 2, width: l, height: w };
  switch (item.kind) {
    case 'tree':
    case 'shrub':
      return (
        <>
          <polygon points={crown(l / 2, item.kind === 'tree' ? 9 : 6, 0.14, outdoorSeed(item) % 7)} fill={ink(color)} fillOpacity={0.3} {...line} />
          {item.kind === 'tree' && <circle r={Math.min(0.2, l * 0.06)} fill={ink(color)} />}
        </>
      );
    case 'conifer':
      return (
        <>
          <polygon points={crown(l / 2, 14, 0.2, outdoorSeed(item) % 7)} fill={ink(color)} fillOpacity={0.3} {...line} />
          {[0, 1, 2, 3].map(index => (
            <line key={index} x1={(-l / 2) * 0.75 * Math.cos((index * Math.PI) / 4)} y1={(-l / 2) * 0.75 * Math.sin((index * Math.PI) / 4)} x2={(l / 2) * 0.75 * Math.cos((index * Math.PI) / 4)} y2={(l / 2) * 0.75 * Math.sin((index * Math.PI) / 4)} {...line} strokeOpacity={0.6} />
          ))}
        </>
      );
    case 'lamp':
      return (
        <>
          <circle r={l / 2} fill={ink(color)} fillOpacity={0.35} {...line} />
          <line x1={0} y1={0} x2={1.25} y2={0} {...line} strokeWidth={1.6} />
          <rect x={0.8} y={-0.12} width={0.45} height={0.24} fill={ink(color)} />
        </>
      );
    case 'car':
      return (
        <>
          <rect {...rect} rx={w * 0.28} fill={ink(color)} fillOpacity={0.45} {...line} />
          <rect x={-l * 0.3} y={-w * 0.4} width={l * 0.46} height={w * 0.8} rx={w * 0.12} fill={ink(color)} fillOpacity={0.35} {...line} strokeOpacity={0.7} />
        </>
      );
    case 'truck':
      return (
        <>
          <rect {...rect} rx={0.08} fill={ink(color)} fillOpacity={0.4} {...line} />
          <line x1={l / 2 - l * 0.27} y1={-w / 2} x2={l / 2 - l * 0.27} y2={w / 2} {...line} />
        </>
      );
    case 'hedge':
      return <rect {...rect} rx={Math.min(w, l) * 0.3} fill={ink(color)} fillOpacity={0.45} {...line} />;
    case 'fence':
    case 'screen':
    case 'bench':
      return <rect {...rect} fill={ink(color)} fillOpacity={0.7} {...line} />;
    case 'building':
      return (
        <>
          <rect {...rect} fill={wash(color)} {...line} strokeWidth={1.4} />
          <line x1={-l / 2} y1={-w / 2} x2={l / 2} y2={w / 2} {...line} strokeOpacity={0.4} />
          <line x1={-l / 2} y1={w / 2} x2={l / 2} y2={-w / 2} {...line} strokeOpacity={0.4} />
        </>
      );
    default:
      return (
        <>
          <rect {...rect} fill={wash(color)} {...line} strokeOpacity={active ? 1 : 0.55} />
          {outdoorMarkings(item).map((mark, index) => (
            <rect key={index} x={mark.x0} y={mark.y0} width={mark.x1 - mark.x0} height={mark.y1 - mark.y0} fill={PLAN_COLOR.halo} />
          ))}
        </>
      );
  }
}

/**
 * `active`: clicks reach the items (Spaces and Check). In the other phases the site only shows, so a lawn under an
 * outdoor unit never takes its clicks.
 */
export const OutdoorMarks = memo(function OutdoorMarks({ items, selection, fontM, labels, active, onContextMenu }: { items: readonly OutdoorItem[]; selection: Selection; fontM: number; labels: boolean; active: boolean; onContextMenu: (selection: Selection, x: number, y: number) => void }) {
  return (
    <g pointerEvents={active ? undefined : 'none'}>
      {outdoorOrder(items).map(item => {
        const product = getOutdoorProduct(item.kind);
        if (!product) return null;
        const selected = selection.kind === 'outdoor' && selection.id === item.id;
        const color = outdoorColor(item);
        const menu = (event: ReactMouseEvent) => {
          event.preventDefault();
          event.stopPropagation();
          onContextMenu({ kind: 'outdoor', id: item.id }, event.clientX, event.clientY);
        };
        return (
          <g key={item.id} data-hit="outdoor" data-id={item.id} data-kind={item.kind} transform={`translate(${item.xM} ${item.yM}) rotate(${item.yawDeg})`} onContextMenu={menu}>
            <OutdoorShape item={item} color={color} active={selected} />
          </g>
        );
      })}
      {/* After every mark, so no neighbour covers a name. */}
      {items.map(item => {
        const selected = selection.kind === 'outdoor' && selection.id === item.id;
        if (!getOutdoorProduct(item.kind) || !(labels || (selected && active) || (item.name && nameFits(item, fontM * 0.8)))) return null;
        return (
          <g key={item.id} transform={`translate(${item.xM} ${item.yM}) scale(1,-1)`} pointerEvents="none">
            <text data-label={selected ? LABEL_ACTIVE : LABEL_PRIORITY.load} textAnchor="middle" dominantBaseline="middle" fontSize={fontM * 0.8} fill={PLAN_COLOR.ink} stroke={PLAN_COLOR.halo} strokeWidth={3} paintOrder="stroke" vectorEffect="non-scaling-stroke">
              {outdoorName(item)}
            </text>
          </g>
        );
      })}
    </g>
  );
});

/** A named area shows its name only where the name fits inside it; a named object always does. */
function nameFits(item: OutdoorItem, fontM: number): boolean {
  if (getOutdoorProduct(item.kind)?.form !== 'area') return true;
  const corners = outdoorCorners(item);
  const span = (values: number[]) => Math.max(...values) - Math.min(...values);
  return span(corners.map(corner => corner.x)) > outdoorName(item).length * fontM * 0.58 && span(corners.map(corner => corner.y)) > fontM * 1.2;
}

/** Outline, rotate handle and corner handles of the selected item, over everything else on the plan. */
export function OutdoorHandles({ item, fontM, locked }: { item: OutdoorItem; fontM: number; locked: boolean }) {
  const product = getOutdoorProduct(item.kind);
  if (!product) return null;
  const l = item.lengthM / 2;
  const w = item.widthM / 2;
  const reach = l + fontM * 1.6;
  const line = { stroke: ink(SELECT), vectorEffect: 'non-scaling-stroke' as const };
  const size = fontM * 0.72;
  return (
    <g transform={`translate(${item.xM} ${item.yM}) rotate(${item.yawDeg})`}>
      {product.form === 'round' ? (
        <circle r={l} fill="none" strokeWidth={2.25} {...line} pointerEvents="none" />
      ) : (
        <rect x={-l} y={-w} width={l * 2} height={w * 2} fill="none" strokeWidth={2.25} {...line} pointerEvents="none" />
      )}
      {!locked && (product.form !== 'round' || item.kind === 'lamp') && (
        <g data-hit="outdoor-rotate" data-id={item.id} aria-label="Rotate">
          <line x1={l} y1={0} x2={reach} y2={0} strokeWidth={1.15} {...line} pointerEvents="none" />
          <circle cx={reach} cy={0} r={fontM * 0.48} fill={PLAN_COLOR.paper} strokeWidth={2.25} {...line} />
        </g>
      )}
      {!locked &&
        !product.fixedShape &&
        OUTDOOR_CORNERS.map(([u, v], corner) => (
          <rect
            key={corner}
            data-hit="outdoor-size"
            data-id={item.id}
            data-corner={corner}
            aria-label="Resize"
            x={(product.form === 'round' ? u * l * Math.SQRT1_2 : u * l) - size / 2}
            y={(product.form === 'round' ? v * l * Math.SQRT1_2 : v * w) - size / 2}
            width={size}
            height={size}
            fill={PLAN_COLOR.paper}
            strokeWidth={1.8}
            {...line}
          />
        ))}
    </g>
  );
}

/** The area being drawn. */
export function OutdoorDraft({ kind, rect }: { kind: string; rect: { xM: number; yM: number; lengthM: number; widthM: number } }) {
  const product = getOutdoorProduct(kind);
  if (!product) return null;
  return <rect x={rect.xM} y={rect.yM} width={rect.lengthM} height={rect.widthM} fill={wash(product.color)} fillOpacity={0.8} stroke={ink(SELECT)} strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none" />;
}
