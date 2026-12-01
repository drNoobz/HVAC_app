'use client';

/** The width of the left panel: dragged at its edge, or with the arrow keys on it, and kept in this browser. */
import { useEffect, useRef, useState, type HTMLAttributes, type KeyboardEvent, type PointerEvent } from 'react';

const KEY = 'hvac-side-width';
const USUAL = 300;
const LEAST = 240;
const MOST = 560;
const STEP = 20;

const within = (width: number) => Math.round(Math.min(MOST, Math.max(LEAST, width)));

export function useSideWidth(): { width: number; grip: HTMLAttributes<HTMLDivElement> } {
  const [width, setWidth] = useState(USUAL);
  const from = useRef<{ x: number; width: number } | null>(null);
  useEffect(() => {
    const kept = Number(window.localStorage.getItem(KEY));
    if (kept) setWidth(within(kept));
  }, []);
  const keep = (next: number) => {
    setWidth(next);
    try {
      window.localStorage.setItem(KEY, String(next));
    } catch {
      /* storage unavailable */
    }
  };
  return {
    width,
    grip: {
      role: 'separator',
      tabIndex: 0,
      title: 'Drag to make the panel wider or narrower. Double-click for the usual width.',
      'aria-label': 'Width of the left panel',
      'aria-orientation': 'vertical',
      'aria-valuemin': LEAST,
      'aria-valuemax': MOST,
      'aria-valuenow': width,
      onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        from.current = { x: event.clientX, width };
      },
      onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
        if (from.current) setWidth(within(from.current.width + event.clientX - from.current.x));
      },
      onPointerUp: () => {
        if (!from.current) return;
        from.current = null;
        keep(width);
      },
      onPointerCancel: () => {
        from.current = null;
      },
      onDoubleClick: () => keep(USUAL),
      onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        event.stopPropagation();
        keep(within(width + (event.key === 'ArrowRight' ? STEP : -STEP)));
      },
    },
  };
}
