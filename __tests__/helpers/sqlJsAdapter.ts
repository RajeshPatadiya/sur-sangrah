import initSqlJs from 'sql.js';
import type { DatabaseAdapter, SqlBindValue } from '@/db/client';

/**
 * Real SQLite database adapter backed by WebAssembly sql.js for Node/Jest tests.
 * Executes the exact same SQL schema, migrations, foreign keys, and queries as on-device expo-sqlite.
 */
export async function createSqlJsTestAdapter(): Promise<DatabaseAdapter> {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run('PRAGMA foreign_keys = ON;');

  const adapter: DatabaseAdapter = {
    async execAsync(sql: string): Promise<void> {
      db.exec(sql);
    },
    async runAsync(sql: string, params: SqlBindValue[] = []) {
      const stmt = db.prepare(sql);
      stmt.bind(params);
      stmt.step();
      stmt.free();
      const row = db.exec('SELECT changes() AS c, last_insert_rowid() AS id');
      const changes = Number(row[0]?.values[0]?.[0] ?? 0);
      const lastInsertRowId = Number(row[0]?.values[0]?.[1] ?? 0);
      return { changes, lastInsertRowId };
    },
    async getFirstAsync<T>(sql: string, params: SqlBindValue[] = []): Promise<T | null> {
      const stmt = db.prepare(sql);
      stmt.bind(params);
      if (!stmt.step()) {
        stmt.free();
        return null;
      }
      const obj = stmt.getAsObject() as T;
      stmt.free();
      return obj;
    },
    async getAllAsync<T>(sql: string, params: SqlBindValue[] = []): Promise<T[]> {
      const stmt = db.prepare(sql);
      stmt.bind(params);
      const rows: T[] = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as T);
      }
      stmt.free();
      return rows;
    },
    async withTransactionAsync<T>(task: () => Promise<T>): Promise<T> {
      db.run('BEGIN TRANSACTION;');
      try {
        const res = await task();
        db.run('COMMIT;');
        return res;
      } catch (err) {
        db.run('ROLLBACK;');
        throw err;
      }
    },
  };

  return adapter;
}
