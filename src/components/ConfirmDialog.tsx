'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/** A question before something that can't be undone. Escape, and the first focus, are on Cancel. */
export function ConfirmDialog({ title, children, confirm, also, onConfirm, onClose }: {
  title: string;
  children: ReactNode;
  /** The button that does it, as a verb and what it acts on: "Delete project". */
  confirm: string;
  /** Something safer to do first. The question stays open. */
  also?: { label: string; run: () => void };
  onConfirm: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog ref={ref} className="confirm" aria-label={title} onClose={onClose}>
      <h2>{title}</h2>
      <div className="confirm-text">{children}</div>
      <div className="button-row">
        {also && (
          <button type="button" className="btn confirm-also" onClick={also.run}>
            {also.label}
          </button>
        )}
        <button type="button" className="btn" autoFocus onClick={() => ref.current?.close()}>
          Cancel
        </button>
        <button
          type="button"
          className="btn danger"
          onClick={() => {
            onClose();
            onConfirm();
          }}
        >
          {confirm}
        </button>
      </div>
    </dialog>
  );
}

/** True while a window is open over the app: keys belong to it, not to what is selected behind it. */
export function windowOpen(): boolean {
  return document.querySelector('[aria-modal="true"], dialog[open], form.dialog') !== null;
}
