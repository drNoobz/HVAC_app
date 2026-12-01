'use client';

import { saveStoreFile } from '@/domain/projectFiles';

/** Shown in place of the app when something in it fails. What was saved is untouched. */
export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="boot">
      <div className="boot-card">
        <h1>Something went wrong</h1>
        <p>The app stopped, but your saved projects are still in this browser.</p>
        <div className="button-row">
          <button type="button" className="btn primary" onClick={reset}>
            Try again
          </button>
          <button type="button" className="btn" onClick={() => window.location.assign('/')}>
            Back to projects
          </button>
          <button type="button" className="btn" onClick={() => saveStoreFile()}>
            Save a copy of all projects
          </button>
        </div>
      </div>
    </div>
  );
}
