'use client';

/** Sensors, valves and the points of a unit, as they are drawn on a controls drawing. */
import { SECTION_TAG } from '@/domain/airUnits';
import type { ControlProduct } from '@/domain/controlCatalog';
import type { PointRow } from '@/domain/controls';
import { ink } from '@/domain/theme';
import type { UnitSectionKind, ValveKind } from '@/domain/types';
import { MARK_COLOR } from '@/domain/walls';
import { stroke, Valve } from './hvacSymbols';
import { SensorPicture, TREE_H, TREE_W } from './itemSymbols';

interface Size {
  w?: number;
  h?: number;
}

export function ValvePicture({ valve, w = TREE_W, h = TREE_H }: Size & { valve: ValveKind }) {
  const size = h * 0.36;
  return (
    <svg className="product-symbol" width={w} height={h} viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`} aria-hidden="true">
      <g transform="scale(1 -1)">
        <g transform={`translate(${-size * 0.5} 0)`}>
          <line x1={0} y1={-h / 2 + 1} x2={0} y2={h / 2 - 1} {...stroke(MARK_COLOR.equipment)} />
          <Valve x={0} y={0} size={size} kind={valve} color={MARK_COLOR.equipment} />
        </g>
      </g>
    </svg>
  );
}

/** A damper's blades and motor, or a fan, with the tag of the section they are in. */
function SectionPicture({ section, w = TREE_W, h = TREE_H }: Size & { section: UnitSectionKind }) {
  const damper = section.endsWith('damper');
  const s = h / 2 - 1;
  return (
    <svg className="product-symbol" width={w} height={h} viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`} aria-hidden="true">
      <title>{SECTION_TAG[section]}</title>
      {damper ? (
        <>
          <rect x={-s} y={-s * 0.8} width={s * 1.2} height={s * 1.6} {...stroke(MARK_COLOR.equipment)} />
          {[-0.5, 0, 0.5].map(y => (
            <line key={y} x1={-s * 0.8} y1={y * s + s * 0.2} x2={0} y2={y * s - s * 0.2} {...stroke(MARK_COLOR.equipment)} />
          ))}
          <line x1={s * 0.2} y1={0} x2={s * 0.55} y2={0} {...stroke(MARK_COLOR.equipment)} />
          <circle cx={s * 0.95} cy={0} r={s * 0.4} {...stroke(MARK_COLOR.equipment)} />
          <text x={s * 0.95} y={0} textAnchor="middle" dominantBaseline="central" fontSize={s * 0.55} fill={ink(MARK_COLOR.equipment)}>
            M
          </text>
        </>
      ) : (
        <>
          <circle r={s} {...stroke(MARK_COLOR.equipment)} />
          {[0, 120, 240].map(turn => (
            <path key={turn} d={`M0 0 C ${s * 0.2} ${-s * 0.5} ${s * 0.6} ${-s * 0.6} ${s * 0.5} ${-s * 0.1} Z`} transform={`rotate(${turn})`} {...stroke(MARK_COLOR.equipment)} />
          ))}
        </>
      )}
    </svg>
  );
}

export function ControlPicture({ product, ...size }: Size & { product: ControlProduct }) {
  if (product.valve) return <ValvePicture valve={product.valve} {...size} />;
  return product.sensor ? <SensorPicture sensor={product.sensor} {...size} /> : null;
}

export function PointPicture({ row, ...size }: Size & { row: PointRow }) {
  if (row.valve) return <ValvePicture valve={row.valve} {...size} />;
  if (row.sensor) return <SensorPicture sensor={row.sensor} {...size} />;
  return row.section ? <SectionPicture section={row.section} {...size} /> : null;
}
