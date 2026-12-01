'use client';

import { useState } from 'react';
import type { Project } from './types';

/** Choices of the person using this browser, set in Settings. Nothing here changes a project that exists. */
export interface Preferences {
  /** Units a new project starts in. */
  units: Project['units'];
  /** Whether a new blank project starts with the optional Fixtures phase. */
  fixturesPhase: boolean;
}

const KEY = 'hvac-preferences';
const DEFAULTS: Preferences = { units: 'IP', fixturesPhase: false };

export function loadPreferences(): Preferences {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Partial<Preferences> | null;
    return { units: raw?.units === 'SI' ? 'SI' : DEFAULTS.units, fixturesPhase: raw?.fixturesPhase === true };
  } catch {
    return DEFAULTS;
  }
}

/** The stored preferences and a setter that saves. Only for client-rendered UI (Settings). */
export function usePreferences(): [Preferences, (patch: Partial<Preferences>) => void] {
  const [preferences, setPreferences] = useState(loadPreferences);
  return [
    preferences,
    patch => {
      const next = { ...preferences, ...patch };
      setPreferences(next);
      try {
        window.localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Storage full or blocked: the choice holds until Settings closes.
      }
    },
  ];
}

/** A project just made from the start page. Only a blank one takes the Fixtures choice: templates bring their own phases. */
export function withPreferences(project: Project): Project {
  const { units, fixturesPhase } = loadPreferences();
  return { ...project, units, ...(project.createdFrom.kind === 'blank' && fixturesPhase ? { fixturesPhase: true } : {}) };
}
