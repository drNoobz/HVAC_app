'use client';

/**
 * The rows of every tree in the sidebar: what is open is kept in this browser, a row can be dragged onto the plan, the
 * selected row comes into view, and the arrow keys walk the rows of a focused tree.
 */
import { createContext, useContext, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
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

/** Scrolls its list so the row shows, unless another selected row (a wall is listed under both its spaces) already does. */
function showRow(row: HTMLElement) {
  const list = row.closest<HTMLElement>('.side-scroll');
  if (!list) return;
  const frame = list.getBoundingClientRect();
  const inView = (element: Element) => {
    const box = element.getBoundingClientRect();
    return box.top >= frame.top && box.bottom <= frame.bottom;
  };
  if ([...list.querySelectorAll('.tree-row.active')].some(inView)) return;
  const box = row.getBoundingClientRect();
  list.scrollTop += box.top - frame.top - (frame.height - box.height) / 2;
}

/** Up and down the rows; right opens a branch or steps into it, left closes it or steps out. */
function walkRows(event: ReactKeyboardEvent<HTMLElement>, collapsed: boolean | undefined, onToggle: (() => void) | undefined): boolean {
  const here = event.currentTarget;
  const tree = here.closest('.side-scroll') ?? here.closest('.tn-tree');
  if (!tree) return false;
  const rows = [...tree.querySelectorAll<HTMLElement>('.tree-item')];
  const at = rows.indexOf(here);
  const parent = here.closest('li')?.parentElement?.closest('li')?.querySelector<HTMLElement>(':scope > .tree-row > .tree-item');
  const go = (row: HTMLElement | null | undefined) => {
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'nearest' });
  };
  if (event.key === 'ArrowDown') go(rows[at + 1]);
  else if (event.key === 'ArrowUp') go(rows[at - 1]);
  else if (event.key === 'Home') go(rows[0]);
  else if (event.key === 'End') go(rows[rows.length - 1]);
  else if (event.key === 'ArrowRight') {
    if (!onToggle) return true;
    if (collapsed) onToggle();
    else go(rows[at + 1]);
  } else if (event.key === 'ArrowLeft') {
    if (onToggle && !collapsed) onToggle();
    else go(parent);
  } else return false;
  return true;
}

/** The Catalogue's rows (those with a `dragId`): which one the inspector shows, and how a click picks one. */
export const CatalogPick = createContext<{ token: string | null; pick: (token: string) => void } | null>(null);

export function TreeNode({
  active: chosen = false,
  collapsed,
  title,
  toggleLabel,
  onToggle,
  onSelect: choose,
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
  /** For a Catalogue row, what a click does besides showing it in the inspector. */
  onSelect?: () => void;
  onMenu?: (event: ReactMouseEvent) => void;
  dragId?: string;
  content: ReactNode;
  children?: ReactNode;
}) {
  const dragged = useRef(false);
  const catalog = useContext(CatalogPick);
  const active = chosen || (dragId != null && catalog?.token === dragId);
  const onSelect = () => {
    if (dragId) catalog?.pick(dragId);
    choose?.();
  };
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (active && row.current) showRow(row.current);
  }, [active]);
  return (
    <li>
      <div ref={row} className={`tree-row${onToggle ? ' branch' : ''}${active ? ' active' : ''}`}>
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
            if (event.key === 'Enter' || event.key === ' ') onSelect();
            else if (!walkRows(event, collapsed, onToggle)) return;
            event.preventDefault();
            event.stopPropagation();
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
