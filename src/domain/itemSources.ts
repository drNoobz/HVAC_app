/** Which databases the Catalogue and the pickers list. An item of one that is off can still be looked up and drawn. */
let off: ReadonlySet<string> = new Set();

/** The starter set's id in the list of databases. */
export const BUILTIN_SOURCE = 'builtin';

export function setSourcesOff(ids: Iterable<string>): void {
  off = new Set(ids);
}

/** Database id, or undefined for a built-in item. */
export function isSourceOn(id: string | undefined): boolean {
  return !off.has(id ?? BUILTIN_SOURCE);
}
