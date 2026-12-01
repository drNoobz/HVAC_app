export type CatalogDrag =
  | { kind: 'equipment'; id: string }
  | { kind: 'load'; id: string }
  | { kind: 'duct'; id: string }
  /** A wall kind (WALL_TYPES) or a wall construction, for a wall. */
  | { kind: 'wall'; id: string }
  /** A floor, ceiling or roof construction, for a space. */
  | { kind: 'stackup'; id: string }
  | { kind: 'package'; id: string }
  | { kind: 'outdoor'; id: string }
  /** A sensor or valve (`controlCatalog.ts`). */
  | { kind: 'control'; id: string }
  /** With a door or window construction, or without one. */
  | { kind: 'opening'; opening: 'door' | 'window'; assemblyId?: string };

export function catalogToken(drag: CatalogDrag): string {
  return drag.kind === 'opening' ? `opening:${drag.opening}${drag.assemblyId ? `:${drag.assemblyId}` : ''}` : `${drag.kind}:${drag.id}`;
}

export function parseCatalogDrag(token: string): CatalogDrag | null {
  const split = token.indexOf(':');
  if (split < 0) return token ? { kind: 'equipment', id: token } : null;
  const kind = token.slice(0, split);
  const id = token.slice(split + 1);
  if (!id) return null;
  if (kind === 'equipment' || kind === 'load' || kind === 'duct' || kind === 'wall' || kind === 'stackup' || kind === 'package' || kind === 'outdoor' || kind === 'control') return { kind, id };
  if (kind === 'opening') {
    // A construction's id can hold colons of its own.
    const [, opening, , assemblyId] = /^(door|window)(:(.+))?$/.exec(id) ?? [];
    if (opening === 'door' || opening === 'window') return assemblyId ? { kind, opening, assemblyId } : { kind, opening };
  }
  return null;
}

/**
 * The catalogue item being dragged right now. Browsers hide drag data until the drop, so the canvas reads this to
 * show what a drop will do while the pointer moves.
 */
let activeDrag: CatalogDrag | null = null;

export function setActiveCatalogDrag(token: string | null): void {
  activeDrag = token ? parseCatalogDrag(token) : null;
}

export function activeCatalogDrag(): CatalogDrag | null {
  return activeDrag;
}
