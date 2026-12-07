declare module 'sql.js' {
  interface SqlStatement {
    bind(values?: unknown): boolean;
    step(): boolean;
    getAsObject(params?: unknown): Record<string, unknown>;
    free(): boolean;
  }

  interface SqlDatabase {
    run(sql: string): SqlDatabase;
    exec(sql: string): Array<{ columns: string[]; values: unknown[][] }>;
    prepare(sql: string): SqlStatement;
  }

  interface SqlJsStatic {
    Database: new (data?: ArrayLike<number> | Buffer | null) => SqlDatabase;
  }

  export default function initSqlJs(config?: unknown): Promise<SqlJsStatic>;
}
