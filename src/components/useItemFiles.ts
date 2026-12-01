'use client';

import { useSyncExternalStore } from 'react';
import { itemFilesVersion, onItemFilesChange } from '@/domain/itemFiles';

/** A number that changes when what any item is drawn with changes: use it where a drawing is remembered. */
export function useItemFiles(): number {
  return useSyncExternalStore(onItemFilesChange, itemFilesVersion, () => 0);
}
