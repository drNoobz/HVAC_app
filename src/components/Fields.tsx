'use client';

import { useEffect, useRef, useState } from 'react';
import { formatNumber, readNumber } from '@/domain/units';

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
