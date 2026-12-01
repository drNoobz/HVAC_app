/** This browser's IndexedDB for the Library: databases, what each item is drawn with, and the user's pictures and models. */
const DB_NAME = 'hvac-item-databases';
const VERSION = 2;

export type ItemDbStore = 'databases' | 'choices' | 'files' | 'meshes' | 'sources';

const STORES: { name: ItemDbStore; keyPath?: string }[] = [
  { name: 'databases', keyPath: 'id' },
  { name: 'choices', keyPath: 'id' },
  { name: 'files', keyPath: 'id' },
  { name: 'meshes' },
  { name: 'sources' },
];

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, VERSION);
    request.onupgradeneeded = () => {
      for (const { name, keyPath } of STORES) if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, keyPath ? { keyPath } : undefined);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('blocked'));
  });
}

/** One transaction over the stores named. Rejects when the browser refuses it; nothing is changed then. */
export async function withStores<T>(names: ItemDbStore[], mode: IDBTransactionMode, work: (store: (name: ItemDbStore) => IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(names, mode);
      const request = work(name => transaction.objectStore(name));
      transaction.oncomplete = () => resolve(request?.result as T);
      transaction.onabort = transaction.onerror = () => reject(transaction.error ?? request?.error);
    });
  } finally {
    db.close();
  }
}
