export const TABLES = [
  'sources',
  'items',
  'decisions',
  'skipped',
  /** Folders unpacked in Swipe; added in version 2. */
  'unpacked',
  'history',
  'operations',
  'cache',
] as const;
export type Table = (typeof TABLES)[number];

/** Without a value the key is deleted. */
export interface Write {
  table: Table;
  key: string;
  value?: unknown;
}

export interface Database {
  /** Every row of a table, ordered by key. */
  readAll<T>(table: Table): Promise<[string, T][]>;
  /** All or nothing. */
  write(writes: readonly Write[]): Promise<void>;
}

const done = (transaction: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    transaction.onerror = () => reject(transaction.error);
  });

export function openDatabase(name = 'sorta'): Promise<Database> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 2);
    // Adds what an older version lacks; existing tables keep their rows.
    request.onupgradeneeded = () => {
      for (const table of TABLES) {
        if (!request.result.objectStoreNames.contains(table)) {
          request.result.createObjectStore(table);
        }
      }
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      resolve({
        readAll<T>(table: Table) {
          const transaction = db.transaction(table, 'readonly');
          const store = transaction.objectStore(table);
          const keys = store.getAllKeys();
          const values = store.getAll();
          return done(transaction).then(() =>
            keys.result.map((key, i) => [String(key), values.result[i] as T] as [string, T]),
          );
        },
        write(writes) {
          if (writes.length === 0) return Promise.resolve();
          const tables = [...new Set(writes.map((w) => w.table))];
          // Written to disk before it counts: a decision or a journal entry must
          // survive the app being closed right after.
          const transaction = db.transaction(tables, 'readwrite', { durability: 'strict' });
          for (const { table, key, value } of writes) {
            const store = transaction.objectStore(table);
            if (value === undefined) store.delete(key);
            else store.put(value, key);
          }
          return done(transaction);
        },
      });
    };
  });
}

/** For tests. */
export function memoryDatabase(): Database {
  const tables = new Map<Table, Map<string, string>>(TABLES.map((t) => [t, new Map()]));
  return {
    readAll<T>(table: Table) {
      const rows = [...tables.get(table)!].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
      return Promise.resolve(rows.map(([key, value]) => [key, JSON.parse(value) as T]));
    },
    write(writes) {
      for (const { table, key, value } of writes) {
        if (value === undefined) tables.get(table)!.delete(key);
        else tables.get(table)!.set(key, JSON.stringify(value));
      }
      return Promise.resolve();
    },
  };
}
