'use client';

import { useSyncExternalStore } from 'react';
import { listDatabases, onDatabasesChange, type ItemDatabase } from '@/domain/itemStore';

const NONE: ItemDatabase[] = [];

/** The user's databases, kept current when one is imported or removed, here or in another tab. */
export function useItemDatabases(): ItemDatabase[] {
  return useSyncExternalStore(onDatabasesChange, listDatabases, () => NONE);
}
