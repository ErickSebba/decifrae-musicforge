/**
 * SQLite de verdade em memória (auxiliar de teste), via `node:sqlite`, com a mesma forma
 * do objeto do tauri-plugin-sql (`select`/`execute`, parâmetros `$1..$n`). Executa o SQL
 * real do app: pega erro de sintaxe, de coluna e de migração que um mock não enxerga.
 *
 * `node:sqlite` existe a partir do Node 22.5; em versões anteriores `createSqlite` é null
 * e quem usa deve pular a suíte.
 */

interface Statement {
  all: (params?: Record<string, unknown>) => unknown[];
  run: (params?: Record<string, unknown>) => unknown;
}
interface NativeDb {
  prepare: (sql: string) => Statement;
}
interface NodeProcess {
  getBuiltinModule?: (id: string) => { DatabaseSync: new (path: string) => NativeDb } | undefined;
}

export interface SqliteDouble {
  select: <T>(sql: string, params?: unknown[]) => Promise<T>;
  execute: (sql: string, params?: unknown[]) => Promise<void>;
}

const nodeProcess = (globalThis as unknown as { process?: NodeProcess }).process;
const sqlite = nodeProcess?.getBuiltinModule?.("node:sqlite");

const bind = (params: unknown[]) =>
  Object.fromEntries(params.map((value, i) => [`$${i + 1}`, value]));

export const createSqlite: (() => SqliteDouble) | null = sqlite
  ? () => {
      const db = new sqlite.DatabaseSync(":memory:");
      return {
        select: async <T>(sql: string, params: unknown[] = []) =>
          db
            .prepare(sql)
            .all(bind(params))
            .map((row) => ({ ...(row as object) })) as T,
        execute: async (sql: string, params: unknown[] = []) => {
          db.prepare(sql).run(bind(params));
        },
      };
    }
  : null;
