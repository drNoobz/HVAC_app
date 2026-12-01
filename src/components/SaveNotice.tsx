'use client';

import type { SaveProblem } from '@/domain/projectStore';

const WHY: Record<SaveProblem, string> = {
  full: 'This browser’s storage for the app is full. Save project files, delete projects you don’t need, then try again.',
  newer: 'The projects here were saved by a newer version of the app. Reload this page to get it.',
  blocked: 'This browser isn’t letting the app save. Private windows and blocked site data do this.',
};

/** Shown while changes are only in this tab. */
export function SaveNotice({ problem, onSaveFile, onRetry }: { problem: SaveProblem; onSaveFile: () => void; onRetry: () => void }) {
  return (
    <div className="save-notice" role="alert">
      <div>
        <strong>Your last changes are not saved</strong>
        <span>{WHY[problem]}</span>
      </div>
      <button type="button" className="btn primary" onClick={onSaveFile}>
        Save to a file
      </button>
      <button type="button" className="btn" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}
