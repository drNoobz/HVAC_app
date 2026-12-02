'use client';

/**
 * Stage 3 results where the thing is: on a duct, what the air does in it and the size equal friction gives; on a unit
 * or fan, the static pressure it works against, its power and its heat. Nothing is written until Apply.
 */
import { useContext } from 'react';
import { isUnit } from '@/domain/airUnits';
import { getProduct } from '@/domain/catalog';
import { DESIGN_FRICTION_PAM, DUCT_DESIGN_LEAVES_OUT, ductDesign, FAN_EFFICIENCY, fanOf, TERMINAL_PA } from '@/domain/ductDesign';
import { DUCT_SERVICE_LABEL, ductSizeLabel } from '@/domain/ducts';
import { updateDuct } from '@/domain/projectOps';
import { equipmentTag } from '@/domain/tags';
import type { DuctRun, PlacedEquipment, Project } from '@/domain/types';
import { formatFriction, formatLength, formatPressure, formatSpeed, plural, showNumber } from '@/domain/units';
import { AirInputsContext } from './UnitAirFields';

const tagOf = (project: Project, id: string | null) => {
  const item = id ? project.equipment.find(entry => entry.id === id) : undefined;
  return item ? equipmentTag(item) : null;
};

function fanPowerText(watts: number, units: Project['units']): string {
  return units === 'IP' ? `${showNumber(watts / 745.7, 2)} hp` : `${showNumber(watts / 1000, 2)} kW`;
}

function riseText(kelvin: number, units: Project['units']): string {
  return units === 'IP' ? `${showNumber(kelvin * 1.8, 1)} °F` : `${showNumber(kelvin, 1)} K`;
}

/** The size equal friction picks for a run, in the run's own words. */
function sizedLabel(run: DuctRun, section: { shape: 'round' | 'rect'; widthM: number; heightM: number | null }, units: Project['units']): string {
  return ductSizeLabel({ shape: section.shape, widthM: section.widthM, heightM: section.heightM }, units);
}

/** On a duct: velocity, friction, fittings, its terminal, and the equal-friction size with Apply. */
export function DuctRunResult({ project, run, onChange }: { project: Project; run: DuctRun; onChange: (project: Project) => void }) {
  const design = ductDesign(project);
  const result = design.runs.get(run.id);
  if (!result) return null;
  const units = project.units;
  const onPath = design.ports.find(port => port.runIds.includes(run.id));
  const sized = result.sized;
  const same = sized && sizedLabel(run, sized.section, units) === ductSizeLabel(run, units);
  return (
    <section className="prop-block air-block">
      <p className="prop-section">Worked out</p>
      <dl className="spec-list">
        <div>
          <dt>Air</dt>
          <dd>
            {formatSpeed(result.air.velocityMs, units)} · velocity pressure {formatPressure(result.air.pvPa, units)}
          </dd>
        </div>
        <div>
          <dt>Friction</dt>
          <dd>
            {formatFriction(result.air.frictionPaM, units)} over {formatLength(result.lengthM, units, 1)}: {formatPressure(result.frictionPa, units)}
          </dd>
        </div>
        {result.fittingsPa > 0 && (
          <div>
            <dt>Fittings</dt>
            <dd>
              {result.bends > 0 ? plural(result.bends, 'bend') : 'Junction'}: {formatPressure(result.fittingsPa, units)}
            </dd>
          </div>
        )}
        {result.terminalPa > 0 && (
          <div>
            <dt>Terminal</dt>
            <dd>{formatPressure(result.terminalPa, units)}, a planning value</dd>
          </div>
        )}
        <div>
          <dt>Run</dt>
          <dd>{formatPressure(result.totalPa, units)}</dd>
        </div>
        {onPath && (
          <div>
            <dt>Worst path</dt>
            <dd>
              On the {DUCT_SERVICE_LABEL[onPath.service].toLowerCase()} path of {tagOf(project, onPath.equipmentId)}: {formatPressure(onPath.worstPa, units)}
            </dd>
          </div>
        )}
      </dl>
      {sized && (
        <div className="air-apply">
          <span>
            Equal friction ({formatFriction(DESIGN_FRICTION_PAM, units)}): <strong>{sizedLabel(run, sized.section, units)}</strong> at {formatSpeed(sized.air.velocityMs, units)}
            {!sized.holds && ', the largest size, still over the rate'}
          </span>
          {!same && (
            <button
              type="button"
              className="btn small"
              title="Set this run to that size"
              onClick={() => onChange(updateDuct(project, run.id, { widthM: sized.section.widthM, heightM: sized.section.heightM }))}
            >
              Apply
            </button>
          )}
        </div>
      )}
      {result.unsized && <p className="muted">{result.unsized}</p>}
      <details className="prop-more">
        <summary>How it is worked out</summary>
        <ul className="air-notes">
          <li>Friction by Darcy and Colebrook (ASHRAE Fundamentals Ch. 21) for this duct&apos;s roughness, in standard air.</li>
          {sized && (
            <li>
              Equal friction keeps {formatFriction(DESIGN_FRICTION_PAM, units)} and, for quiet, at most {formatSpeed(sized.limitMs, units)} in this run{' '}
              ({sized.limitMs < 7 ? 'the last run to a room terminal' : 'a main'}): planning values.
            </li>
          )}
          {DUCT_DESIGN_LEAVES_OUT.map(line => (
            <li key={line}>Left out: {line.charAt(0).toLowerCase() + line.slice(1)}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}

/** Runs of the networks a unit or fan moves air through, with a size equal friction would change. */
function resizable(project: Project, item: PlacedEquipment): { id: string; widthM: number; heightM: number | null }[] {
  const design = ductDesign(project);
  const ids = new Set(design.ports.filter(port => port.equipmentId === item.id).flatMap(port => port.allRunIds));
  return (project.ducts ?? []).flatMap(run => {
    const sized = ids.has(run.id) ? design.runs.get(run.id)?.sized : null;
    if (!sized || !sized.holds) return [];
    if (sizedLabel(run, sized.section, project.units) === ductSizeLabel(run, project.units)) return [];
    return [{ id: run.id, widthM: sized.section.widthM, heightM: sized.section.heightM }];
  });
}

/** On a unit or a fan: the pressure it works against, its power and its heat, and its worst paths on the plan. */
export function FanDuctSummary({ project, item, onChange }: { project: Project; item: PlacedEquipment; onChange: (project: Project) => void }) {
  const inputs = useContext(AirInputsContext);
  const fan = fanOf(project, item);
  if (!fan) return null;
  const units = project.units;
  const unit = isUnit(getProduct(item.catalogId));
  const changes = resizable(project, item);
  return (
    <section className="prop-block air-block">
      <div className="prop-row">
        <p className="prop-section">Fan and ducts</p>
        {inputs?.onShowPaths && fan.paths.length > 0 && (
          <button type="button" className={`btn small${inputs.pathsShown ? ' active' : ''}`} aria-pressed={!!inputs.pathsShown} onClick={() => inputs.onShowPaths?.(!inputs.pathsShown)}>
            {inputs.pathsShown ? 'Hide worst paths' : 'Show worst paths'}
          </button>
        )}
      </div>
      <dl className="spec-list">
        {fan.paths.map(port => (
          <div key={`${port.equipmentId}-${port.portId}`}>
            <dt>{DUCT_SERVICE_LABEL[port.service]}</dt>
            <dd>
              {formatPressure(port.worstPa, units)}
              {port.terminalId ? ` to ${tagOf(project, port.terminalId)}` : ''} · {plural(port.runIds.length, 'run')}
              {port.partial ? ' · open ends left out' : ''}
            </dd>
          </div>
        ))}
        {unit && (
          <div>
            <dt>External static</dt>
            <dd>{formatPressure(fan.externalPa, units)}</dd>
          </div>
        )}
        {fan.internal.length > 0 && (
          <div>
            <dt>Unit sections</dt>
            <dd>{formatPressure(fan.internalPa, units)}, planning values</dd>
          </div>
        )}
        <div>
          <dt>Fan static</dt>
          <dd>{formatPressure(fan.totalPa, units)}</dd>
        </div>
        {fan.powerW != null && (
          <div>
            <dt>Fan power</dt>
            <dd>
              About {fanPowerText(fan.powerW, units)}
              {unit ? ` · warms the air ${riseText(fan.heatK, units)}` : ''}
            </dd>
          </div>
        )}
      </dl>
      {changes.length > 0 && (
        <div className="air-apply">
          <span>Equal friction resizes {plural(changes.length, 'run')} of its ducts.</span>
          <button
            type="button"
            className="btn small"
            title="Set those runs to their equal-friction sizes"
            onClick={() => onChange(changes.reduce((next, change) => updateDuct(next, change.id, { widthM: change.widthM, heightM: change.heightM }), project))}
          >
            Apply sizes
          </button>
        </div>
      )}
      <details className="prop-more">
        <summary>How it is worked out</summary>
        <ul className="air-notes">
          <li>Each path adds up friction, fittings and the terminal from the fan to its farthest terminal, the one that loses most.</li>
          {unit && <li>A unit that mixes return air draws through its return or outdoor-air path, whichever loses more.</li>}
          <li>
            Terminals at {formatPressure(TERMINAL_PA.supply, units)} (diffusers), {formatPressure(TERMINAL_PA.grille, units)} (grilles), {formatPressure(TERMINAL_PA.hood, units)}{' '}
            (kitchen hoods); power at {Math.round(FAN_EFFICIENCY * 100)}% fan, motor and drive efficiency: planning values.
          </li>
          {DUCT_DESIGN_LEAVES_OUT.map(line => (
            <li key={line}>Left out: {line.charAt(0).toLowerCase() + line.slice(1)}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}
