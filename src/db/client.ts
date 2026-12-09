import { Platform } from 'react-native';

export type SqlBindValue = string | number | null;

export interface DatabaseAdapter {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: SqlBindValue[]): Promise<{ changes: number; lastInsertRowId: number }>;
  getFirstAsync<T>(sql: string, params?: SqlBindValue[]): Promise<T | null>;
  getAllAsync<T>(sql: string, params?: SqlBindValue[]): Promise<T[]>;
  withTransactionAsync<T>(task: () => Promise<T>): Promise<T>;
}

let activeAdapter: DatabaseAdapter | null = null;
let initPromise: Promise<DatabaseAdapter> | null = null;

/**
 * Allows Jest integration tests to inject a real sql.js SQLite adapter
 * without requiring native expo-sqlite bindings.
 */
export function setDatabaseAdapter(adapter: DatabaseAdapter | null): void {
  activeAdapter = adapter;
  initPromise = adapter ? Promise.resolve(adapter) : null;
}

export async function getDatabase(): Promise<DatabaseAdapter> {
  if (activeAdapter) {
    return activeAdapter;
  }
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    // Synchronous require keeps expo-sqlite in the main bundle (avoids Metro Web async-require chunk mismatches)
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const SQLite = require('expo-sqlite') as typeof import('expo-sqlite');
    const db = await SQLite.openDatabaseAsync('sur_sangrah.db');
    if (Platform.OS !== 'web') {
      await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    } else {
      await db.execAsync('PRAGMA foreign_keys = ON;');
    }

    let webTxQueue: Promise<unknown> = Promise.resolve();
    let inWebTx = false;

    const adapter: DatabaseAdapter = {
      execAsync: (sql) => db.execAsync(sql),
      runAsync: async (sql, params = []) => {
        const res = await db.runAsync(sql, params);
        return { changes: res.changes, lastInsertRowId: res.lastInsertRowId };
      },
      getFirstAsync: (sql, params = []) => db.getFirstAsync(sql, params),
      getAllAsync: (sql, params = []) => db.getAllAsync(sql, params),
      withTransactionAsync: async <T>(task: () => Promise<T>): Promise<T> => {
        if (Platform.OS === 'web') {
          if (inWebTx) {
            return task();
          }
          const run = webTxQueue.then(async () => {
            inWebTx = true;
            let result!: T;
            try {
              await db.withTransactionAsync(async () => {
                result = await task();
              });
            } finally {
              inWebTx = false;
            }
            return result;
          });
          webTxQueue = run.catch(() => undefined);
          return run;
        }

        let result!: T;
        await db.withExclusiveTransactionAsync(async (txn) => {
          const prev = activeAdapter;
          activeAdapter = {
            execAsync: (s) => txn.execAsync(s),
            runAsync: async (s, p = []) => {
              const r = await txn.runAsync(s, p);
              return { changes: r.changes, lastInsertRowId: r.lastInsertRowId };
            },
            getFirstAsync: (s, p = []) => txn.getFirstAsync(s, p),
            getAllAsync: (s, p = []) => txn.getAllAsync(s, p),
            withTransactionAsync: (inner) => inner(),
          };
          try {
            result = await task();
          } finally {
            activeAdapter = prev;
          }
        });
        return result;
      },
    };

    activeAdapter = adapter;
    return adapter;
  })();

  return initPromise;
}
