'use client';

/**
 * The air through a unit at design, beside the inputs it comes from: a summary on the unit, and on each section the
 * condition worked out for it. Results never change a field by themselves; Apply copies one in.
 */
import { createContext, useContext } from 'react';
import { unitSections } from '@/domain/airUnits';
import type { ConstructionAssembly, ConstructionMaterial } from '@/domain/constructionLibrary';
import { designLoads, whenLabel } from '@/domain/designLoads';
import { setUnitSections } from '@/domain/projectOps';
import { rhOf, wetBulb, type MoistAir } from '@/domain/psychrometrics';
import type { DesignSeason, PlacedEquipment, Project, UnitSection } from '@/domain/types';
import { UNIT_AIR_LEAVES_OUT, unitAir, unitLeaving, type AirPoint, type AirSource, type SeasonAir, type UnitAir } from '@/domain/unitAir';
import { cToTemp, formatFlow, formatHumidityRatio, formatMoisture, formatPower, formatTemp, M3S_PER_CFM, showNumber, tempToC, WATTS_PER_BTU_H } from '@/domain/units';

export interface AirInputs {
  assemblies: ConstructionAssembly[];
  materials: ConstructionMaterial[];
  /** Opens the Air chart on the canvas for a unit. */
  onAirChart?: (equipmentId: string) => void;
  /** Whether the worst duct paths of the selected unit or fan are marked on the plan, and the switch for it. */
  pathsShown?: boolean;
  onShowPaths?: (shown: boolean) => void;
}

export const AirInputsContext = createContext<AirInputs | null>(null);

export function useUnitAir(project: Project, item: PlacedEquipment | undefined): UnitAir | null {
  const inputs = useContext(AirInputsContext);
  if (!inputs || !item) return null;
  return unitAir(project, item, designLoads(project, inputs.assemblies, inputs.materials));
}

export const POINT_LABEL: Record<AirPoint['key'], string> = {
  outdoor: 'Outdoor air',
  return: 'Return air',
  recovered: 'After recovery',
  mixed: 'Mixed air',
  coil: 'Leaving the coil',
  fan: 'After the supply fan',
  supply: 'After reheat',
  room: 'Space',
};

export const SOURCE_LABEL: Record<AirSource, string> = {
  typed: 'typed',
  site: 'design day',
  worked: 'worked out',
  assumed: 'planning value',
};

/** "80 °F DB · 66 °F WB". */
export function airText(air: MoistAir, pKpa: number, units: Project['units']): string {
  return `${formatTemp(air.dbC, units)} DB · ${formatTemp(wetBulb(air, pKpa), units)} WB`;
}

/** Up to a round size: 50 CFM or 25 L/s. */
function roundFlow(m3s: number, units: Project['units']): number {
  return units === 'IP' ? Math.ceil(m3s / M3S_PER_CFM / 50) * 50 * M3S_PER_CFM : (Math.ceil((m3s * 1000) / 25) * 25) / 1000;
}

/** Up to a round size: 1,000 Btu/h or 0.5 kW. */
function roundPower(watts: number, units: Project['units']): number {
  return units === 'IP' ? Math.ceil(watts / WATTS_PER_BTU_H / 1000) * 1000 * WATTS_PER_BTU_H : Math.ceil(watts / 500) * 500;
}

/** To a tenth of a degree in the project's units. */
function roundTemp(celsius: number, units: Project['units']): number {
  return tempToC(Math.round(cToTemp(celsius, units) * 10) / 10, units);
}

function setSection(project: Project, item: PlacedEquipment, sectionId: string, change: Partial<UnitSection>): Project {
  return setUnitSections(project, item.id, unitSections(item).map(section => (section.id === sectionId ? { ...section, ...change } : section)));
}

const SEASON_LABEL: Record<DesignSeason, string> = { cooling: 'Cooling', heating: 'Heating' };

function shr(season: SeasonAir): string {
  const coil = season.coil;
  return coil && coil.totalW > 0 ? ` · SHR ${showNumber(coil.sensibleW / coil.totalW, 2)}` : '';
}

function SeasonRows({ season, air, units }: { season: SeasonAir; air: UnitAir; units: Project['units'] }) {
  const coil = season.coil;
  const supply = unitLeaving(season);
  return (
    <dl className="spec-list">
      <div>
        <dt>{SEASON_LABEL[season.season]}</dt>
        <dd>{season.at ? whenLabel(season.at) : 'Heating design day'}</dd>
      </div>
      {coil && (
        <div>
          <dt>Coil</dt>
          <dd>
            {formatPower(coil.totalW, units)}
            {coil.capacityW != null ? ` of ${formatPower(coil.capacityW, units)}` : ''}
            {season.season === 'cooling' && (
              <>
                <br />
                {`S ${formatPower(coil.sensibleW, units)} · L ${formatPower(coil.latentW, units)}${shr(season)}`}
              </>
            )}
          </dd>
        </div>
      )}
      {season.reheatW > 0 && (
        <div>
          <dt>{season.reheat ? 'Reheat coil' : 'Reheat'}</dt>
          <dd>
            {formatPower(season.reheatW, units)}
            {season.reheat?.capacityW != null ? ` of ${formatPower(season.reheat.capacityW, units)}` : ''}
          </dd>
        </div>
      )}
      {supply && (
        <div>
          <dt>Supply</dt>
          <dd>
            {formatFlow(season.supplyM3s, units)}
            {season.supplyFrom === 'worked' ? ' (worked out)' : ''} at {airText(supply.air, air.pKpa, units)}
          </dd>
        </div>
      )}
      {season.spaces && (
        <div>
          <dt>Spaces</dt>
          <dd>
            {season.season === 'cooling' ? `S ${formatPower(season.spaces.sensibleW, units)} · L ${formatPower(season.spaces.latentW, units)}` : formatPower(season.spaces.sensibleW, units)}
            {season.spaces.share < 0.999 ? ` (${showNumber(season.spaces.share * 100)}% of their load)` : ''}
          </dd>
        </div>
      )}
    </dl>
  );
}

/** On the unit: what each season asks of it, the airflow the spaces need, and the way to the Air chart. */
export function UnitAirSummary({ project, item, onChange }: { project: Project; item: PlacedEquipment; onChange: (project: Project) => void }) {
  const inputs = useContext(AirInputsContext);
  const air = useUnitAir(project, item);
  if (!air) return null;
  const units = project.units;
  const seasons = [air.cooling, air.heating].filter((season): season is SeasonAir => season != null);
  const sizing = air.cooling?.coil ? air.cooling : air.heating;
  const needed = sizing?.needed;
  const fan = unitSections(item).find(section => section.kind === 'supply-fan');
  const rounded = needed ? roundFlow(needed.supplyM3s, units) : null;
  const warnings = [...new Set(seasons.flatMap(season => season.warnings))];
  const notes = [...new Set(seasons.flatMap(season => season.notes))];
  if (seasons.length === 0 && air.missing.length === 0) return null;
  return (
    <section className="prop-block air-block">
      <div className="prop-row">
        <p className="prop-section">Air at design</p>
        {inputs?.onAirChart && seasons.length > 0 && (
          <button type="button" className="btn small" onClick={() => inputs.onAirChart?.(item.id)}>
            Air chart
          </button>
        )}
      </div>
      {seasons.map(season => (
        <SeasonRows key={season.season} season={season} air={air} units={units} />
      ))}
      {needed && fan && rounded != null && (
        <div className="air-apply">
          <span>
            Airflow for {formatTemp(needed.supplyC, units)} supply: <strong>{formatFlow(rounded, units)}</strong>
          </span>
          {Math.abs((fan.flowM3s ?? 0) - rounded) > 1e-6 && (
            <button type="button" className="btn small" title="Set the supply fan to this airflow" onClick={() => onChange(setSection(project, item, fan.id, { flowM3s: rounded }))}>
              Apply
            </button>
          )}
        </div>
      )}
      {air.missing.map(line => (
        <p key={line} className="warn-line">{line}</p>
      ))}
      {warnings.map(line => (
        <p key={line} className="warn-line">{line}</p>
      ))}
      <details className="prop-more">
        <summary>How it is worked out</summary>
        <ul className="air-notes">
          <li>Outdoor air from the site&apos;s design day at the spaces&apos; highest hour; return air from the spaces&apos; targets. Conditions typed on a section win.</li>
          <li>The supply is what meets the spaces&apos; sensible and latent load at this airflow.</li>
          {notes.map(line => (
            <li key={line}>{line}</li>
          ))}
          {UNIT_AIR_LEAVES_OUT.map(line => (
            <li key={line}>Left out: {line.charAt(0).toLowerCase() + line.slice(1)}</li>
          ))}
        </ul>
      </details>
      <p className="muted">A planning result, from planning assumptions.</p>
    </section>
  );
}

/** On a section: the condition worked out for it, and for a coil what it must do. */
export function SectionAirResult({ project, item, section, onChange }: { project: Project; item: PlacedEquipment; section: UnitSection; onChange: (project: Project) => void }) {
  const air = useUnitAir(project, item);
  if (!air) return null;
  const units = project.units;
  const coilSeason: DesignSeason | null = section.kind === 'cooling-coil' ? 'cooling' : section.kind === 'heating-coil' ? 'heating' : null;
  const rows = (['cooling', 'heating'] as const).flatMap(mode => {
    const season = air[mode];
    const point = season?.points.find(entry => entry.sectionId === section.id);
    return season && point ? [{ season, point }] : [];
  });
  const coil = coilSeason ? air[coilSeason]?.coil : null;
  const reheat = section.kind === 'reheat-coil' && air.cooling?.reheat?.sectionId === section.id ? air.cooling : null;
  if (rows.length === 0 && !coil && !reheat) return null;
  const leaving = coilSeason ? air[coilSeason]?.points.find(entry => entry.key === 'coil') : undefined;
  return (
    <section className="prop-block air-block">
      <p className="prop-section">Worked out</p>
      <dl className="spec-list">
        {rows.map(({ season, point }) => (
          <div key={season.season}>
            <dt>{SEASON_LABEL[season.season]}</dt>
            <dd>
              {airText(point.air, air.pKpa, units)}
              <br />
              <span className="muted">
                {formatHumidityRatio(point.air.w, units)} · {showNumber(Math.min(1, rhOf(point.air, air.pKpa)) * 100)}% RH · {SOURCE_LABEL[point.from]}
              </span>
            </dd>
          </div>
        ))}
        {coil && coilSeason && (
          <>
            <div>
              <dt>Entering</dt>
              <dd>{airText(coil.entering, air.pKpa, units)}</dd>
            </div>
            <div>
              <dt>Coil load</dt>
              <dd>
                {formatPower(coil.totalW, units)}
                {coilSeason === 'cooling' && (
                  <>
                    <br />
                    {`S ${formatPower(coil.sensibleW, units)} · L ${formatPower(coil.latentW, units)}${shr(air[coilSeason]!)}`}
                  </>
                )}
              </dd>
            </div>
            {coil.capacityW != null && (
              <div>
                <dt>{coil.capacityFrom === 'section' ? 'Selected' : 'Catalogue'}</dt>
                <dd>
                  {formatPower(coil.capacityW, units)} · {showNumber((coil.totalW / coil.capacityW) * 100)}% used
                </dd>
              </div>
            )}
            {coil.adp && (
              <div>
                <dt>Apparatus dew point</dt>
                <dd>
                  {formatTemp(coil.adp.dbC, units)} · bypass {showNumber(coil.adp.bypass, 2)}
                </dd>
              </div>
            )}
            {coil.waterKgS > 1e-6 && (
              <div>
                <dt>Condensate</dt>
                <dd>{formatMoisture(coil.waterKgS * 3.6e6, units)}</dd>
              </div>
            )}
          </>
        )}
        {reheat && (
          <>
            <div>
              <dt>Reheat load</dt>
              <dd>{formatPower(reheat.reheatW, units)}</dd>
            </div>
            {section.capacityW != null && section.capacityW > 0 && (
              <div>
                <dt>Selected</dt>
                <dd>
                  {formatPower(section.capacityW, units)} · {showNumber((reheat.reheatW / section.capacityW) * 100)}% used
                </dd>
              </div>
            )}
          </>
        )}
      </dl>
      {reheat && reheat.reheatW > 0 && (section.capacityW == null || reheat.reheatW > section.capacityW) && (
        <div className="button-row">
          <button type="button" className="btn small" title="Set the selected capacity to this load, rounded up" onClick={() => onChange(setSection(project, item, section.id, { capacityW: roundPower(reheat.reheatW, units) }))}>
            Apply {formatPower(roundPower(reheat.reheatW, units), units)} as capacity
          </button>
        </div>
      )}
      {coil && coilSeason && (
        <div className="button-row">
          {(section.capacityW == null || coil.totalW > section.capacityW) && coil.totalW > 0 && (
            <button type="button" className="btn small" title="Set the selected capacity to this load, rounded up" onClick={() => onChange(setSection(project, item, section.id, { capacityW: roundPower(coil.totalW, units) }))}>
              Apply {formatPower(roundPower(coil.totalW, units), units)} as capacity
            </button>
          )}
          {leaving && leaving.from !== 'typed' && (
            <button
              type="button"
              className="btn small"
              title="Type this leaving condition into the section, so it stays as it is"
              onClick={() =>
                onChange(
                  setSection(project, item, section.id, {
                    states: { ...(section.states ?? {}), [coilSeason]: { dbC: roundTemp(leaving.air.dbC, units), wbC: coilSeason === 'cooling' ? roundTemp(wetBulb(leaving.air, air.pKpa), units) : null, rh: null } },
                  }),
                )
              }
            >
              Apply leaving condition
            </button>
          )}
        </div>
      )}
    </section>
  );
}
