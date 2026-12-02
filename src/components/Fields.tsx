'use client';

import { useEffect, useRef, useState } from 'react';
import type { UnitSystem } from '@/domain/types';
import { cToTemp, formatNumber, readNumber, tempToC, tempUnit } from '@/domain/units';

export function UnitField({
  label,
  unit,
  value,
  onCommit,
}: {
  label: string;
  unit: string;
  value: number;
  onCommit: (value: number) => void;
}) {
  // A hundredth of a foot, a millimetre. What is stored keeps all its decimals until something else is typed.
  const shown = formatNumber(value, unit === 'ft' ? 2 : 3);
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  return (
    <label className="field">
      <span>{label}</span>
      <span className="unit-input">
        <input
          inputMode="decimal"
          value={text}
          onChange={event => setText(event.target.value)}
          onBlur={event => {
            const next = readNumber(event.currentTarget.value);
            if (event.currentTarget.value !== shown && Number.isFinite(next)) onCommit(next);
            else setText(shown);
          }}
          onKeyDown={event => {
            if (event.key === 'Enter') (event.currentTarget as HTMLInputElement).blur();
          }}
        />
        <em>{unit}</em>
      </span>
    </label>
  );
}

export function TextField({
  label,
  value,
  onCommit,
  multiline = false,
  focusToken = 0,
}: {
  label: string;
  value: string;
  onCommit: (value: string) => void;
  multiline?: boolean;
  focusToken?: number;
}) {
  const [text, setText] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (!focusToken) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusToken]);
  const commit = (current: string) => {
    if (current !== value) onCommit(current);
  };
  return (
    <label className="field">
      <span>{label}</span>
      {multiline ? (
        <textarea value={text} rows={4} onChange={event => setText(event.target.value)} onBlur={event => commit(event.currentTarget.value)} />
      ) : (
        <input
          ref={inputRef}
          value={text}
          onChange={event => setText(event.target.value)}
          onBlur={event => commit(event.currentTarget.value)}
          onKeyDown={event => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
        />
      )}
    </label>
  );
}

/** A number that may be left empty. `placeholder` says what is used then. */
export function NullableNumberField({
  label,
  unit,
  value,
  digits = 2,
  placeholder,
  onCommit,
}: {
  label: string;
  unit: string;
  value: number | null;
  digits?: number;
  placeholder?: string;
  onCommit: (value: number | null) => void;
}) {
  const shown = value == null ? '' : formatNumber(value, digits);
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  return (
    <label className="field">
      <span>{label}</span>
      <span className="unit-input">
        <input
          inputMode="decimal"
          value={text}
          placeholder={placeholder}
          onChange={event => setText(event.target.value)}
          onBlur={() => {
            const raw = text.trim();
            // Only looked at: what is stored keeps its decimals.
            if (raw === shown) return;
            if (raw === '') {
              onCommit(null);
              return;
            }
            const next = readNumber(raw);
            if (Number.isFinite(next)) onCommit(next);
            else setText(shown);
          }}
          onKeyDown={event => {
            if (event.key === 'Enter') (event.currentTarget as HTMLInputElement).blur();
          }}
        />
        {unit ? <em>{unit}</em> : null}
      </span>
    </label>
  );
}

export function TempField({
  label,
  valueC,
  units,
  placeholderC,
  onCommitC,
}: {
  label: string;
  valueC: number | null;
  units: UnitSystem;
  placeholderC?: number;
  onCommitC: (valueC: number | null) => void;
}) {
  return (
    <NullableNumberField
      label={label}
      unit={tempUnit(units)}
      value={valueC == null ? null : cToTemp(valueC, units)}
      digits={1}
      placeholder={placeholderC == null ? undefined : formatNumber(cToTemp(placeholderC, units), 1)}
      onCommit={value => onCommitC(value == null ? null : tempToC(value, units))}
    />
  );
}
