/** Remember a way of viewing in this browser. When its storage is full or blocked, it lasts until the tab closes. */
export function keepLocal(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Only a convenience: projects are saved by projectStore, which says when it can't.
  }
}
