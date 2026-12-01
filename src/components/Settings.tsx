'use client';

/** Settings: how the app behaves in this browser, opened from the bottom left of every screen. Guides are in Help. */
import { useState } from 'react';
import { version } from '../../package.json';
import { usePreferences } from '@/domain/preferences';
import { useThemePreference, type ThemePreference } from '@/domain/theme';
import { useEscape } from './useEscape';

const PAGES = [
  { id: 'general', label: 'General' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'about', label: 'About' },
] as const;

function General() {
  const [preferences, setPreferences] = usePreferences();
  return (
    <div>
      <h1>General</h1>
      <h2 className="settings-subhead">New projects</h2>
      <div className="settings-rows">
        <label>
          <span>
            <strong>Units</strong>
            <small>Saved templates keep their own.</small>
          </span>
          <select value={preferences.units} onChange={event => setPreferences({ units: event.target.value === 'SI' ? 'SI' : 'IP' })}>
            <option value="IP">IP (ft, CFM, Btu/h)</option>
            <option value="SI">SI (m, L/s, kW)</option>
          </select>
        </label>
        <label>
          <span>
            <strong>Fixtures phase</strong>
            <small>Start blank projects with the phase for toilets, furniture and decor.</small>
          </span>
          <input type="checkbox" checked={preferences.fixturesPhase} onChange={event => setPreferences({ fixturesPhase: event.target.checked })} />
        </label>
      </div>
      <p className="settings-note">To change a project you have, open it and use ⋯ → Project settings.</p>
    </div>
  );
}

function About() {
  return (
    <div>
      <h1>About</h1>
      <div className="settings-rows">
        <div>
          <strong>HVAC Project Planner</strong>
          <span>Version {version}</span>
        </div>
        <div>
          <strong>Where your work is kept</strong>
          <span>In this browser, on this computer</span>
        </div>
      </div>
      <p className="settings-note">Every number in the app is a planning assumption. Confirm equipment and code requirements with a mechanical engineer before construction.</p>
    </div>
  );
}

const THEME_CHOICES: { id: ThemePreference; label: string; note: string }[] = [
  { id: 'system', label: 'Match system', note: 'Follows your computer’s light or dark setting.' },
  { id: 'light', label: 'Light', note: 'Light panels and a paper-white plan.' },
  { id: 'dark', label: 'Dark', note: 'Dark panels and a dark plan, easier on the eyes at night.' },
];

function Appearance() {
  const [preference, setPreference] = useThemePreference();
  return (
    <div className="appearance">
      <h1>Appearance</h1>
      <h2 className="settings-subhead">Theme</h2>
      <div className="theme-choices" role="radiogroup" aria-label="Theme">
        {THEME_CHOICES.map(choice => (
          <button
            key={choice.id}
            type="button"
            role="radio"
            aria-checked={preference === choice.id}
            className={`theme-choice${preference === choice.id ? ' active' : ''}`}
            onClick={() => setPreference(choice.id)}
          >
            <ThemePreview kind={choice.id} />
            <strong>{choice.label}</strong>
            <span>{choice.note}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** A small drawing of the workspace in a theme's own colours (fixed, so each card shows its theme). */
function ThemePreview({ kind }: { kind: ThemePreference }) {
  const frame = (theme: 'light' | 'dark') => (
    <span className={`theme-preview tp-${theme}`}>
      <span className="tp-top" />
      <span className="tp-body">
        <span className="tp-side">
          <i />
          <i />
          <i />
        </span>
        <span className="tp-plan">
          <span className="tp-room">
            <span className="tp-duct" />
            <span className="tp-return" />
          </span>
        </span>
        <span className="tp-inspector">
          <i />
          <i />
        </span>
      </span>
    </span>
  );
  if (kind !== 'system') return frame(kind);
  return (
    <span className="theme-preview-split">
      {frame('light')}
      {frame('dark')}
    </span>
  );
}

/** The gear button. `floating` pins it to the bottom-left of the window, for screens without a status bar. */
export function SettingsButton({ floating = false }: { floating?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`settings-button${floating ? ' floating' : ''}`} onClick={() => setOpen(true)} aria-haspopup="dialog" title="Settings">
        <GearIcon />
        <span>Settings</span>
      </button>
      {open && <SettingsDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function SettingsDialog({ onClose }: { onClose: () => void }) {
  const [page, setPage] = useState<(typeof PAGES)[number]['id']>('general');
  useEscape(onClose);
  return (
    <div className="win-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}>
      <div className="win is-settings" role="dialog" aria-modal="true" aria-label="Settings">
        <nav className="win-nav" aria-label="Settings pages">
          <h2>Settings</h2>
          {PAGES.map(item => (
            <button key={item.id} type="button" className={item.id === page ? 'active' : ''} aria-current={item.id === page ? 'page' : undefined} onClick={() => setPage(item.id)}>
              {item.label}
            </button>
          ))}
        </nav>
        <section className="win-content">
          <button type="button" className="win-close" onClick={onClose} aria-label="Close settings">
            ×
          </button>
          {page === 'general' ? <General /> : page === 'appearance' ? <Appearance /> : <About />}
        </section>
      </div>
    </div>
  );
}

function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  );
}
