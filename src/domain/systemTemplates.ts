import { setTemplateProducts } from './catalog';
import type { SystemPackage } from './systemPackages';

const KEY = 'hvac-system-templates-v1';
const EVENT = 'hvac-system-templates';

/** System templates saved in this browser. */
export function loadUserPackages(): SystemPackage[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? '[]') as unknown;
    if (!Array.isArray(parsed)) return [];
    const list = parsed.filter(
      (item): item is SystemPackage =>
        !!item && typeof item.id === 'string' && typeof item.name === 'string' && Array.isArray(item.systems) && Array.isArray(item.members) && Array.isArray(item.ducts),
    ).map(item => ({ ...item, nodes: item.nodes ?? [], group: 'My templates' as const, user: true }));
    setTemplateProducts(list.flatMap(item => item.products ?? []));
    return list;
  } catch {
    return [];
  }
}

/** False when the browser could not store them; nothing is changed then. */
function write(list: SystemPackage[]): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(EVENT));
  return true;
}

export function saveUserPackage(pack: SystemPackage): boolean {
  return write([...loadUserPackages().filter(item => item.id !== pack.id), pack]);
}

/** Add templates, replacing those with the same id. */
export function saveUserPackages(packs: readonly SystemPackage[]): boolean {
  const ids = new Set(packs.map(item => item.id));
  return write([...loadUserPackages().filter(item => !ids.has(item.id)), ...packs]);
}

export function deleteUserPackage(id: string): void {
  write(loadUserPackages().filter(item => item.id !== id));
}

/** Call back when templates are saved or deleted, here or in another tab. Returns the unsubscribe. */
export function onUserPackagesChange(listener: () => void): () => void {
  const storage = (event: StorageEvent) => {
    if (event.key === KEY) listener();
  };
  window.addEventListener(EVENT, listener);
  window.addEventListener('storage', storage);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener('storage', storage);
  };
}
