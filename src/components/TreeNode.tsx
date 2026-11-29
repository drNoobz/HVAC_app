'use client';

/** The rows of every tree in the sidebar: what is open is kept in this browser, and a row can be dragged onto the plan. */
import { useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { CATALOG_MIME } from '@/domain/catalog';
import { setActiveCatalogDrag } from '@/domain/catalogDrag';

export function readExpanded(storageKey: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === 'string'));
  } catch {
    return new Set();
  }
}

export function writeExpanded(storageKey: string, keys: Set<string>) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify([...keys]));
  } catch {
    /* storage unavailable */
  }
}

export function TreeNode({
  active = false,
  collapsed,
  title,
  toggleLabel,
  onToggle,
  onSelect,
  onMenu,
  dragId,
  content,
  children,
}: {
  active?: boolean;
  collapsed?: boolean;
  title?: string;
  toggleLabel?: string;
  onToggle?: () => void;
  onSelect: () => void;
  onMenu?: (event: ReactMouseEvent) => void;
  dragId?: string;
  content: ReactNode;
  children?: ReactNode;
}) {
  const dragged = useRef(false);
  return (
    <li>
      <div className={`tree-row${onToggle ? ' branch' : ''}${active ? ' active' : ''}`}>
        {onToggle ? (
          <button type="button" className="tree-exp" aria-expanded={!collapsed} aria-label={toggleLabel} onClick={event => { event.stopPropagation(); onToggle(); }}>
            {collapsed ? '+' : '−'}
          </button>
        ) : (
          <span className="tree-exp leaf" aria-hidden="true" />
        )}
        <div
          role="button"
          tabIndex={0}
          className={`tree-item${dragId ? ' draggable' : ''}`}
          title={title}
          draggable={dragId != null}
          onDragStart={event => {
            if (!dragId) return;
            dragged.current = true;
            event.dataTransfer.setData(CATALOG_MIME, dragId);
            event.dataTransfer.effectAllowed = 'copy';
            setActiveCatalogDrag(dragId);
          }}
          onDragEnd={() => {
            setActiveCatalogDrag(null);
            window.setTimeout(() => {
              dragged.current = false;
            }, 50);
          }}
          onClick={event => {
            if (dragged.current) return;
            if (event.button !== 0) return;
            onSelect();
          }}
          onKeyDown={event => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            onSelect();
          }}
          onContextMenu={event => {
            event.preventDefault();
            event.stopPropagation();
            onMenu?.(event);
          }}
        >
          {content}
        </div>
      </div>
      {onToggle && !collapsed ? <ul>{children}</ul> : null}
    </li>
  );
}

/** Which branches of a tree are open, kept under a key. */
export function useExpanded(storageKey: string): { closed: (key: string) => boolean; toggle: (key: string) => void; open: (keys: readonly string[]) => void } {
  const [expanded, setExpanded] = useState<Set<string>>(() => readExpanded(storageKey));
  const [loadedFor, setLoadedFor] = useState(storageKey);
  if (loadedFor !== storageKey) {
    setLoadedFor(storageKey);
    setExpanded(readExpanded(storageKey));
  }
  return {
    closed: key => !expanded.has(key),
    toggle: key =>
      setExpanded(current => {
        const next = new Set(current);
        if (!next.delete(key)) next.add(key);
        writeExpanded(storageKey, next);
        return next;
      }),
    open: keys =>
      setExpanded(current => {
        if (keys.every(key => current.has(key))) return current;
        const next = new Set([...current, ...keys]);
        writeExpanded(storageKey, next);
        return next;
      }),
  };
}
