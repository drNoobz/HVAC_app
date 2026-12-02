'use client';

/**
 * The Air chart: a psychrometric chart on the canvas for one unit, with the air through it at design drawn as points
 * and processes. Lines come from the same formulas as the results (psychrometrics.ts); nothing is a picture of a chart.
 */
import { useMemo, useState } from 'react';
import type { ConstructionAssembly, ConstructionMaterial } from '@/domain/constructionLibrary';
import { SERVICE_COLOR } from '@/domain/ductCatalog';
import { designLoads, whenLabel } from '@/domain/designLoads';
import { enthalpy, rhLine, rhOf, saturationW, wetBulb, wetBulbLine, type MoistAir } from '@/domain/psychrometrics';
import { equipmentTag } from '@/domain/tags';
import { ink } from '@/domain/theme';
import type { DesignSeason, PlacedEquipment, Project, Selection } from '@/domain/types';
import { unitAir, unitLeaving, type AirPoint, type SeasonAir } from '@/domain/unitAir';
import { cToTemp, formatHumidityRatio, formatTemp, showNumber, tempToC, tempUnit } from '@/domain/units';
import { POINT_LABEL, SOURCE_LABEL } from './UnitAirFields';

const W = 560;
const H = 340;
const PAD = { left: 14, right: 46, top: 12, bottom: 30 };

const SHORT: Record<AirPoint['key'], string> = {
  outdoor: 'OA',
  return: 'RA',
  recovered: 'ER',
  mixed: 'MA',
  fan: 'Fan',
  coil: 'Off coil',
  supply: 'Reheat',
  room: 'Space',
};

const POINT_COLOR: Record<AirPoint['key'], string> = {
  outdoor: SERVICE_COLOR.outdoor,
  return: SERVICE_COLOR.return,
  recovered: SERVICE_COLOR.outdoor,
  mixed: SERVICE_COLOR.mixed,
  fan: SERVICE_COLOR.supply,
  coil: SERVICE_COLOR.supply,
  supply: SERVICE_COLOR.supply,
  room: 'var(--ink)',
};

/** The lines between points: mixing streams, coil and reheat, and supply into the space. */
function processes(season: SeasonAir): { from: AirPoint; to: AirPoint; kind: 'mix' | 'coil' | 'space' }[] {
  const at = (key: AirPoint['key']) => season.points.find(point => point.key === key);
  const out: ReturnType<typeof processes> = [];
  const add = (from: AirPoint | undefined, to: AirPoint | undefined, kind: 'mix' | 'coil' | 'space') => {
    if (from && to && (Math.abs(from.air.dbC - to.air.dbC) > 0.01 || Math.abs(from.air.w - to.air.w) > 1e-6)) out.push({ from, to, kind });
  };
  const outdoor = at('outdoor');
  const recovered = at('recovered');
  const fresh = recovered ?? outdoor;
  if (recovered) add(outdoor, recovered, 'coil');
  const mixed = at('mixed');
  if (mixed) {
    add(fresh, mixed, 'mix');
    add(at('return'), mixed, 'mix');
  }
  // Through the unit in order: fan, coil and reheat, whichever it has.
  const chain = season.points.filter(point => point.key === 'fan' || point.key === 'coil' || point.key === 'supply');
  let last = mixed ?? fresh;
  for (const point of chain) {
    add(last, point, 'coil');
    last = point;
  }
  add(last, at('room'), 'space');
  return out;
}

function niceStep(span: number, target: number): number {
  const raw = span / target;
  const base = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map(step => step * base).find(step => step >= raw) ?? 10 * base;
}

export function AirChart({
  project,
  item,
  assemblies,
  materials,
  onSelect,
  onClose,
}: {
  project: Project;
  item: PlacedEquipment;
  assemblies: ConstructionAssembly[];
  materials: ConstructionMaterial[];
  onSelect: (selection: Selection) => void;
  onClose: () => void;
}) {
  const units = project.units;
  const air = useMemo(() => unitAir(project, item, designLoads(project, assemblies, materials)), [project, item, assemblies, materials]);
  const [picked, setPicked] = useState<DesignSeason>('cooling');
  const [hover, setHover] = useState<AirPoint['key'] | null>(null);
  const season = air[picked] ?? air.cooling ?? air.heating;
  const p = air.pKpa;

  const frame = useMemo(() => {
    const points = season?.points ?? [];
    const show = (c: number) => cToTemp(c, units);
    const adpC = season?.coil?.adp?.dbC;
    const dbs = [...points.map(point => show(point.air.dbC)), ...(adpC == null ? [] : [show(adpC)])];
    const span = units === 'IP' ? 40 : 22;
    let lo = Math.min(...dbs, show(18)) - (units === 'IP' ? 8 : 4);
    let hi = Math.max(...dbs, show(30)) + (units === 'IP' ? 8 : 4);
    if (hi - lo < span) hi = lo + span;
    lo = Math.max(lo, show(-30));
    hi = Math.min(hi, show(55));
    const xStep = niceStep(hi - lo, 8);
    lo = Math.floor(lo / xStep) * xStep;
    hi = Math.ceil(hi / xStep) * xStep;
    // Room above the wettest point; dry winter air gets a short axis so its points spread out.
    const wTop = Math.min(0.04, Math.max(0.005, ...points.map(point => point.air.w * 1.35)));
    const wShow = (w: number) => (units === 'IP' ? w * 7000 : w * 1000);
    const yStep = niceStep(wShow(wTop), 6);
    const yTop = Math.ceil(wShow(wTop) / yStep) * yStep;
    return { lo, hi, xStep, yTop, yStep, wMax: units === 'IP' ? yTop / 7000 : yTop / 1000 };
  }, [season, units, p]);

  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (c: number) => PAD.left + ((cToTemp(c, units) - frame.lo) / (frame.hi - frame.lo)) * plotW;
  const y = (w: number) => PAD.top + plotH - (w / frame.wMax) * plotH;
  const path = (line: [number, number][]) => line.map(([t, w], index) => `${index === 0 ? 'M' : 'L'}${x(t).toFixed(1)},${y(w).toFixed(1)}`).join('');
  const loC = tempToC(frame.lo, units);
  const hiC = tempToC(frame.hi, units);

  const grid = useMemo(() => {
    const step = (hiC - loC) / 120;
    const rh = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].map(value => ({ value, line: rhLine(value, loC, hiC, p, step) }));
    const saturation = rhLine(1, loC, hiC, p, step);
    const wbStep = frame.xStep / 2;
    const wb: { label: number; line: [number, number][] }[] = [];
    for (let t = Math.ceil(frame.lo / wbStep) * wbStep; t <= frame.hi; t += wbStep) wb.push({ label: t, line: wetBulbLine(tempToC(t, units), hiC, p) });
    return { rh, saturation, wb };
  }, [loC, hiC, p, units, frame.lo, frame.hi, frame.xStep]);

  const xTicks: number[] = [];
  for (let t = frame.lo; t <= frame.hi + 1e-9; t += frame.xStep) xTicks.push(t);
  const yTicks: number[] = [];
  for (let v = 0; v <= frame.yTop + 1e-9; v += frame.yStep) yTicks.push(v);
  const label = (value: number) => {
    // RH labels where each curve leaves the plot: the top edge, else the right edge.
    const line = grid.rh.find(entry => entry.value === value)?.line ?? [];
    const inside = line.filter(([, w]) => w <= frame.wMax);
    return inside[inside.length - 1];
  };
  const flows = season ? processes(season) : [];
  const shown = season?.points ?? [];
  // Points in one place (return air is the space's air) share one marker and one label.
  const names = new Map<AirPoint['key'], string>();
  // The air leaving the unit is the supply (SA), unless it is just off the coil.
  const out = season ? unitLeaving(season) : undefined;
  const short = (point: AirPoint) => (point === out && (point.key === 'fan' || point.key === 'supply') ? 'SA' : SHORT[point.key]);
  for (const point of shown) {
    const same = shown.find(other => other !== point && names.has(other.key) && Math.hypot(x(other.air.dbC) - x(point.air.dbC), y(other.air.w) - y(point.air.w)) < 4);
    if (same) names.set(same.key, `${names.get(same.key)} · ${short(point)}`);
    else names.set(point.key, short(point));
  }
  // Labels of points close together (off coil, then the fan a degree warmer) take the first free side.
  const places = new Map<AirPoint['key'], { x: number; y: number; anchor: 'start' | 'end' }>();
  const taken: { x0: number; x1: number; y0: number; y1: number }[] = [];
  for (const point of shown) {
    const name = names.get(point.key);
    if (!name) continue;
    const cx = x(point.air.dbC);
    const cy = y(point.air.w);
    const width = name.length * 6.4 + 2;
    const rightFirst = cx <= PAD.left + plotW - 60;
    const sides = rightFirst ? (['r', 'l'] as const) : (['l', 'r'] as const);
    const candidates = [-6, 15].flatMap(dy => sides.map(side => ({ x: side === 'r' ? cx + 8 : cx - 8, y: cy + dy, anchor: side === 'r' ? ('start' as const) : ('end' as const) })));
    const box = (c: (typeof candidates)[number]) => ({ x0: c.anchor === 'start' ? c.x : c.x - width, x1: c.anchor === 'start' ? c.x + width : c.x, y0: c.y - 10, y1: c.y + 2 });
    const free = candidates.find(c => {
      const b = box(c);
      return !taken.some(o => b.x0 < o.x1 && o.x0 < b.x1 && b.y0 < o.y1 && o.y0 < b.y1);
    });
    const place = free ?? candidates[0];
    taken.push(box(place));
    places.set(point.key, place);
  }
  const hovered = shown.find(point => point.key === hover);
  const adp = season?.coil?.adp;
  const offCoil = shown.find(point => point.key === 'coil');
  const describe = (state: MoistAir) => `${formatTemp(state.dbC, units)} DB · ${formatTemp(wetBulb(state, p), units)} WB`;

  return (
    <section className="air-chart" aria-label={`Air chart of ${equipmentTag(item)}`}>
      <header className="air-chart-head">
        <h3>
          Air chart <span className="mini-chip">{equipmentTag(item)}</span>
        </h3>
        <div className="seg-row" role="group" aria-label="Season">
          {(['cooling', 'heating'] as const).map(mode => (
            <button key={mode} type="button" className={season?.season === mode ? 'active' : ''} disabled={!air[mode]} onClick={() => setPicked(mode)}>
              {mode === 'cooling' ? 'Cooling' : 'Heating'}
            </button>
          ))}
        </div>
        <button type="button" className="btn ghost icon" aria-label="Close the Air chart" onClick={onClose}>
          ×
        </button>
      </header>
      {!season ? (
        <p className="muted air-chart-empty">{air.missing[0] ?? 'This unit has no coil or energy recovery to chart.'}</p>
      ) : (
        <>
          <div className="air-chart-plot">
            <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Psychrometric chart, ${season.season}`}>
              <defs>
                <clipPath id="air-clip">
                  <rect x={PAD.left} y={PAD.top} width={plotW} height={plotH} />
                </clipPath>
                <marker id="air-arrow-coil" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M0,0 L8,4 L0,8 z" fill={ink(SERVICE_COLOR.supply)} />
                </marker>
                <marker id="air-arrow-space" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M0,0 L8,4 L0,8 z" fill="var(--muted)" />
                </marker>
              </defs>
              <g className="air-grid">
                {xTicks.map(t => (
                  <line key={`x${t}`} x1={x(tempToC(t, units))} x2={x(tempToC(t, units))} y1={PAD.top + plotH} y2={y(saturationW(tempToC(t, units), p))} clipPath="url(#air-clip)" />
                ))}
                {yTicks.map(v => (
                  <line key={`y${v}`} x1={PAD.left} x2={PAD.left + plotW} y1={y(units === 'IP' ? v / 7000 : v / 1000)} y2={y(units === 'IP' ? v / 7000 : v / 1000)} />
                ))}
              </g>
              <g clipPath="url(#air-clip)">
                {grid.wb.map(entry => (
                  <path key={`wb${entry.label}`} className="air-wb" d={path(entry.line)} />
                ))}
                {grid.rh.map(entry => (
                  <path key={`rh${entry.value}`} className="air-rh" d={path(entry.line)} />
                ))}
                <path className="air-sat" d={path(grid.saturation)} />
              </g>
              <g className="air-labels">
                {grid.rh.map(entry => {
                  const at = label(entry.value);
                  if (!at || x(at[0]) < PAD.left + 30) return null;
                  const byTop = at[1] > frame.wMax * 0.97;
                  if (byTop && (Math.round(entry.value * 10) % 2 === 1 || entry.value > 0.85)) return null;
                  return (
                    <text key={`rl${entry.value}`} x={Math.min(x(at[0]) - 2, PAD.left + plotW - 4)} y={Math.max(y(at[1]) + 10, PAD.top + 10)} textAnchor="end">
                      {Math.round(entry.value * 100)}%
                    </text>
                  );
                })}
                {grid.wb.map(entry => {
                  const [t, w] = entry.line[0];
                  if (w > frame.wMax || x(t) < PAD.left + 8) return null;
                  return (
                    <text key={`wl${entry.label}`} x={x(t) - 3} y={y(w) - 3} textAnchor="end" className="air-wb-label">
                      {showNumber(entry.label, units === 'IP' ? 0 : 1)}
                    </text>
                  );
                })}
              </g>
              <g className="air-axis">
                {xTicks.map(t => (
                  <text key={`xt${t}`} x={x(tempToC(t, units))} y={H - PAD.bottom + 13} textAnchor="middle">
                    {showNumber(t)}
                  </text>
                ))}
                <text x={PAD.left + plotW / 2} y={H - 3} textAnchor="middle">
                  Dry bulb, {tempUnit(units)}
                </text>
                {yTicks.map(v => (
                  <text key={`yt${v}`} x={PAD.left + plotW + 4} y={y(units === 'IP' ? v / 7000 : v / 1000) + 3}>
                    {showNumber(v)}
                  </text>
                ))}
                <text transform={`translate(${W - 4},${PAD.top + plotH / 2}) rotate(-90)`} textAnchor="middle">
                  {units === 'IP' ? 'Moisture, gr/lb' : 'Moisture, g/kg'}
                </text>
              </g>
              {adp && offCoil && (
                <g className="air-adp">
                  <line x1={x(offCoil.air.dbC)} y1={y(offCoil.air.w)} x2={x(adp.dbC)} y2={y(saturationW(adp.dbC, p))} />
                  <circle cx={x(adp.dbC)} cy={y(saturationW(adp.dbC, p))} r={3.5} />
                  <text x={x(adp.dbC) - 6} y={y(saturationW(adp.dbC, p)) - 5} textAnchor="end">
                    ADP
                  </text>
                </g>
              )}
              <g>
                {flows.map(({ from, to, kind }) => (
                  <line
                    key={`${from.key}-${to.key}`}
                    className={`air-flow is-${kind}`}
                    x1={x(from.air.dbC)}
                    y1={y(from.air.w)}
                    x2={x(to.air.dbC)}
                    y2={y(to.air.w)}
                    stroke={kind === 'coil' ? ink(SERVICE_COLOR.supply) : undefined}
                    markerEnd={kind === 'mix' ? undefined : `url(#air-arrow-${kind})`}
                  />
                ))}
              </g>
              <g>
                {shown.map(point => {
                  const cx = x(point.air.dbC);
                  const cy = y(point.air.w);
                  const place = places.get(point.key);
                  return (
                    <g
                      key={point.key}
                      className={`air-point${hover === point.key ? ' is-hover' : ''}`}
                      onPointerEnter={() => setHover(point.key)}
                      onPointerLeave={() => setHover(current => (current === point.key ? null : current))}
                      onClick={() => onSelect(point.sectionId ? { kind: 'section', equipmentId: item.id, id: point.sectionId } : { kind: 'equipment', id: item.id })}
                    >
                      <circle cx={cx} cy={cy} r={12} className="air-hit" />
                      <circle cx={cx} cy={cy} r={4.5} fill={point.key === 'room' ? 'var(--ink)' : ink(POINT_COLOR[point.key])} />
                      {place && (
                        <text x={place.x} y={place.y} textAnchor={place.anchor}>
                          {names.get(point.key)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            </svg>
            {hovered && (
              <div
                className="air-tip"
                style={{ left: `${(x(hovered.air.dbC) / W) * 100}%`, top: `${(y(hovered.air.w) / H) * 100}%` }}
                role="status"
              >
                <strong>{POINT_LABEL[hovered.key]}</strong>
                <span>{describe(hovered.air)}</span>
                <span>
                  {formatHumidityRatio(hovered.air.w, units)} · {showNumber(Math.min(1, rhOf(hovered.air, p)) * 100)}% RH
                </span>
                <span>
                  {units === 'IP' ? `${showNumber(enthalpy(hovered.air) / 2.326 + 7.687, 1)} Btu/lb` : `${showNumber(enthalpy(hovered.air), 1)} kJ/kg`} · {SOURCE_LABEL[hovered.from]}
                </span>
              </div>
            )}
          </div>
          <details className="air-chart-table">
            <summary>Points</summary>
            <table>
              <thead>
                <tr>
                  <th>Point</th>
                  <th>DB</th>
                  <th>WB</th>
                  <th>Moisture</th>
                  <th>RH</th>
                  <th>From</th>
                </tr>
              </thead>
              <tbody>
                {shown.map(point => (
                  <tr key={point.key}>
                    <td>{POINT_LABEL[point.key]}</td>
                    <td>{formatTemp(point.air.dbC, units)}</td>
                    <td>{formatTemp(wetBulb(point.air, p), units)}</td>
                    <td>{formatHumidityRatio(point.air.w, units)}</td>
                    <td>{showNumber(Math.min(1, rhOf(point.air, p)) * 100)}%</td>
                    <td>{SOURCE_LABEL[point.from]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
          <p className="air-chart-foot">
            {season.at ? whenLabel(season.at) : 'Heating design day'} · {showNumber(p, 1)} kPa · a planning result. Click a point to open its section.
          </p>
        </>
      )}
    </section>
  );
}
