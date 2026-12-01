'use client';

import { useEffect } from 'react';

/** Escape closes a window, before anything behind it hears the key. A search box with words in it clears first. */
export function useEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (event.target instanceof HTMLInputElement && event.target.classList.contains('panel-search') && event.target.value) return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
}
