'use client';

import { useState } from 'react';
import type { ConstructionAssembly, ConstructionMaterial } from '@/domain/constructionLibrary';
import { COOL_PARTS, designLoads, HEAT_PARTS, MONTH_NAMES, PART_LABEL, whenLabel, type RoomDesignLoad } from '@/domain/designLoads';
import { siteOf } from '@/domain/climate';
import { COLD_ROOM_C, indoorKind, INDOOR_KIND_LABEL, usualIndoorKind } from '@/domain/indoor';
import { updateRoom } from '@/domain/projectOps';
import { clockLabel, hoursLabel, isAllDay, usualHours } from '@/domain/spaceHours';
import { INDOOR_KINDS, type IndoorKind, type Project, type Room, type RoomIndoor, type Selection, type UseHours } from '@/domain/types';
import { cToTemp, formatNumber, formatPower, tempUnit } from '@/domain/units';
import { NullableNumberField, TempField } from './Fields';

const CLOCK = Array.from({ length: 25 }, (_, hour) => hour);

/** Hours of use: what they usually are, all day, or a start and an end. */
export function HoursFields({ label, value, usual, usualName, onCommit }: { label: string; value: UseHours | undefined; usual: UseHours; usualName: string; onCommit: (hours: UseHours | undefined) => void }) {
  const choice = !value ? 'usual' : isAllDay(value) ? 'all' : 'set';
  return (
    <>
      <label className="field">
        <span>{label}</span>
        <select
          value={choice}
          onChange={event => {
            const next = event.target.value;
            onCommit(next === 'usual' ? undefined : next === 'all' ? { from: 0, to: 24 } : isAllDay(usual) ? { from: 8, to: 18 } : { ...usual });
          }}
        >
          <option value="usual">
            {usualName} ({hoursLabel(usual).toLowerCase()})
          </option>
          <option value="all">All day</option>
          <option value="set">Set hours</option>
        </select>
      </label>
      {value && choice === 'set' && (
        <div className="field-grid">
          {(['from', 'to'] as const).map(end => (
            <label className="field" key={end}>
              <span>{end === 'from' ? 'From' : 'To'}</span>
              <select value={value[end]} onChange={event => onCommit({ ...value, [end]: Number(event.target.value) })}>
                {CLOCK.filter(hour => (end === 'from' ? hour < 24 : hour > 0) && hour !== value[end === 'from' ? 'to' : 'from'] && !(end === 'from' ? hour === 0 && value.to === 24 : hour === 24 && value.from === 0)).map(hour => (
                  <option key={hour} value={hour}>
                    {clockLabel(hour)}
                  </option>
                ))}
                {CLOCK.includes(value[end]) ? null : <option value={value[end]}>{clockLabel(value[end])}</option>}
              </select>
            </label>
          ))}
        </div>
      )}
    </>
  );
}

/** How the space is kept, when it is used and how much air leaks into it: what its design load starts from. */
export function RoomConditions({ project, room, onChange }: { project: Project; room: Room; onChange: (project: Project) => void }) {
  const site = siteOf(project);
  const kind = indoorKind(room);
  const usualKind = usualIndoorKind(room);
  const setIndoor = (patch: Partial<RoomIndoor>) => {
    const next = Object.fromEntries(Object.entries({ ...room.indoor, ...patch }).filter(([, value]) => value != null)) as RoomIndoor;
    onChange(updateRoom(project, room.id, { indoor: Object.keys(next).length > 0 ? next : undefined }));
  };
  return (
    <section className="prop-block">
      <p className="prop-section">Conditions</p>
      <label className="field">
        <span>Kept</span>
        <select
          value={room.indoor?.kind ?? ''}
          onChange={event => {
            const next = (event.target.value || undefined) as IndoorKind | undefined;
            // A cooler's temperature means nothing to an office.
            setIndoor((next ?? usualKind) === kind ? { kind: next } : { kind: next, coolC: null, heatC: null });
          }}
        >
          <option value="">Automatic ({INDOOR_KIND_LABEL[usualKind].toLowerCase()})</option>
          {INDOOR_KINDS.map(id => (
            <option key={id} value={id}>
              {INDOOR_KIND_LABEL[id]}
            </option>
          ))}
        </select>
      </label>
      {kind === 'conditioned' && (
        <div className="field-grid">
          <TempField label="Cooled to" valueC={room.indoor?.coolC ?? null} placeholderC={site.indoorCoolC} units={project.units} onCommitC={coolC => setIndoor({ coolC })} />
          <TempField label="Heated to" valueC={room.indoor?.heatC ?? null} placeholderC={site.indoorHeatC} units={project.units} onCommitC={heatC => setIndoor({ heatC })} />
        </div>
      )}
      {kind === 'cold' && <TempField label="Kept at" valueC={room.indoor?.coolC ?? null} placeholderC={COLD_ROOM_C} units={project.units} onCommitC={coolC => setIndoor({ coolC })} />}
      <HoursFields label="Hours of use" value={room.hours} usual={usualHours(project, room)} usualName="Usual" onCommit={hours => onChange(updateRoom(project, room.id, { hours }))} />
      {kind !== 'cold' && (
        <NullableNumberField
          label="Air leakage"
          unit="ACH"
          value={room.infiltrationAch ?? null}
          placeholder={site.infiltrationAch == null ? 'Not set' : formatNumber(site.infiltrationAch, 2)}
          onCommit={value => {
            if (value == null || value >= 0) onChange(updateRoom(project, room.id, { infiltrationAch: value }));
          }}
        />
      )}
    </section>
  );
}

const CHART = { width: 264, height: 84, left: 0, top: 6, bottom: 14 };

/** Sensible cooling through the design day, an hour a bar, its highest in full colour. */
function DayChart({ load, units }: { load: RoomDesignLoad; units: Project['units'] }) {
  const [over, setOver] = useState<number | null>(null);
  const cooling = load.cooling!;
  const month = load.months.find(item => item.month === cooling.month)!;
  const top = Math.max(...month.sensible);
  const floor = CHART.height - CHART.bottom;
  const step = CHART.width / 24;
  const hour = over == null ? cooling.hour : over + 1;
  return (
    <figure className="day-chart">
      <figcaption>
        <span>Sensible cooling, {MONTH_NAMES[cooling.month - 1]} design day</span>
        <span>
          {clockLabel(hour)}: {formatPower(month.sensible[hour - 1], units)}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${CHART.width} ${CHART.height}`} role="img" aria-label={`Sensible cooling by hour, highest ${formatPower(top, units)} at ${clockLabel(cooling.hour)}`} onPointerLeave={() => setOver(null)}>
        {month.sensible.map((value, index) => {
          const height = Math.max(0, (value / top) * (floor - CHART.top));
          const state = over === index ? 'over' : index + 1 === cooling.hour ? 'peak' : 'bar';
          return (
            <g key={index}>
              <rect className={`day-${state}`} x={index * step + 1} y={floor - height} width={step - 2} height={height} rx={Math.min(2, height / 2)} />
              <rect x={index * step} y={0} width={step} height={CHART.height} fill="transparent" onPointerEnter={() => setOver(index)} />
            </g>
          );
        })}
        <line x1={0} x2={CHART.width} y1={floor + 0.5} y2={floor + 0.5} className="day-axis" />
        {[6, 12, 18].map(mark => (
          <text key={mark} x={(mark - 0.5) * step} y={CHART.height - 2} textAnchor="middle" className="day-mark">
            {clockLabel(mark)}
          </text>
        ))}
      </svg>
    </figure>
  );
}

function Parts({ rows, units }: { rows: [string, number][]; units: Project['units'] }) {
  return (
    <dl className="spec-list">
      {rows
        .filter(([, value]) => Math.abs(value) >= 1)
        .sort((a, b) => b[1] - a[1])
        .map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{formatPower(value, units)}</dd>
          </div>
        ))}
    </dl>
  );
}

/** What the space needs at its worst hour, what it is made of, and what is left out. */
export function RoomDesignLoads({ project, roomId, assemblies, materials, onSelect }: { project: Project; roomId: string; assemblies: ConstructionAssembly[]; materials: ConstructionMaterial[]; onSelect: (selection: Selection) => void }) {
  const report = designLoads(project, assemblies, materials);
  const load = report.rooms.find(room => room.roomId === roomId);
  if (!load) return null;
  const units = project.units;
  const { cooling, heating, drifts } = load;
  const site = siteOf(project);
  const temp = (celsius: number) => `${formatNumber(cToTemp(celsius, units), 0)} ${tempUnit(units)}`;
  return (
    <section className="prop-block">
      <p className="prop-section">Design load</p>
      {site.coolingDbC == null && site.heatingDbC == null ? (
        <>
          <p className="muted">Set the design day first.</p>
          <button type="button" className="btn" onClick={() => onSelect({ kind: 'site' })}>
            Open Climate
          </button>
        </>
      ) : drifts ? (
        <p className="muted">
          Nothing heats or cools it, so it has no load.
          {drifts.warmC != null ? ` It gets to about ${temp(drifts.warmC)} on the cooling day` : ''}
          {drifts.warmC != null && drifts.coldC != null ? ` and ${temp(drifts.coldC)} on the heating day` : ''}
          {drifts.warmC == null && drifts.coldC != null ? ` It gets to about ${temp(drifts.coldC)} on the heating day` : ''}. The spaces beside it count that.
        </p>
      ) : (
        <>
          {cooling && (
            <>
              <dl className="spec-list">
                <div>
                  <dt>{load.kind === 'cold' ? 'Refrigeration' : 'Cooling'}</dt>
                  <dd>
                    {formatPower(cooling.sensibleW, units)} sensible
                    <br />
                    {formatPower(cooling.latentW, units)} latent
                  </dd>
                </div>
                <div>
                  <dt>Highest at</dt>
                  <dd>{whenLabel(cooling)}</dd>
                </div>
                {heating && (
                  <div>
                    <dt>Heating</dt>
                    <dd>{formatPower(heating.totalW, units)}</dd>
                  </div>
                )}
              </dl>
              {cooling.sensibleW > 0 && <DayChart load={load} units={units} />}
              <details className="prop-more">
                <summary>What the cooling is made of</summary>
                <Parts rows={[...COOL_PARTS.map((part): [string, number] => [PART_LABEL[part], cooling.parts[part]]), ['Latent, people and equipment', cooling.latent.internal], ['Latent, air leakage', cooling.latent.infiltration]]} units={units} />
              </details>
            </>
          )}
          {!cooling && heating && (
            <dl className="spec-list">
              <div>
                <dt>Heating</dt>
                <dd>{formatPower(heating.totalW, units)}</dd>
              </div>
            </dl>
          )}
          {heating && (
            <details className="prop-more">
              <summary>What the heating is made of</summary>
              <Parts rows={HEAT_PARTS.map((part): [string, number] => [PART_LABEL[part], heating.parts[part]])} units={units} />
            </details>
          )}
        </>
      )}
      {load.missing.map(note => (
        <p key={note} className="warn-line">
          {note}
        </p>
      ))}
      {!drifts && (cooling || heating) && <p className="muted">A planning estimate. Outdoor air brought in by units is not in it.{report.gaps.length > 0 ? ' Climate lists what else is left out.' : ''}</p>}
    </section>
  );
}
