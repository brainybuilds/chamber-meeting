import type { StatementSync } from "node:sqlite";
import { MIGRATIONS } from "./migrations";
import type { SqliteModule } from "./runtime";
import { nowIso } from "./values";

/**
 * SQLite 访问层：语句缓存、事务与迁移。
 *
 * 参数只接受 node:sqlite 支持的类型（字符串/数字/null/Uint8Array），
 * 布尔值在写入前统一转成 0/1。
 */

export type SqlParam = string | number | null | Uint8Array;

export type Database = {
  /** 直接执行多语句 SQL（DDL、PRAGMA）。 */
  exec: (sql: string) => void;
  all: <T>(sql: string, params?: SqlParam[]) => T[];
  get: <T>(sql: string, params?: SqlParam[]) => T | undefined;
  run: (sql: string, params?: SqlParam[]) => void;
  transaction: <T>(fn: () => T) => T;
  /** 数据库文件与版本信息。 */
  info: () => { version: string; path: string };
  close: () => void;
};

export function openDatabase(module: SqliteModule, path: string): Database {
  const raw = new module.DatabaseSync(path);
  raw.exec("PRAGMA journal_mode = WAL");
  raw.exec("PRAGMA foreign_keys = ON");
  raw.exec("PRAGMA busy_timeout = 5000");

  const cache = new Map<string, StatementSync>();
  const statement = (sql: string): StatementSync => {
    const existing = cache.get(sql);
    if (existing) return existing;
    const prepared = raw.prepare(sql);
    cache.set(sql, prepared);
    return prepared;
  };

  const database: Database = {
    exec: (sql) => {
      raw.exec(sql);
    },
    // 行结构由本服务的读写语句保证，这里从 unknown 收敛到调用方声明的行类型。
    all: <T>(sql: string, params: SqlParam[] = []) => statement(sql).all(...params) as T[],
    get: <T>(sql: string, params: SqlParam[] = []) => statement(sql).get(...params) as T | undefined,
    run: (sql, params = []) => {
      statement(sql).run(...params);
    },
    transaction: <T>(fn: () => T): T => {
      raw.exec("BEGIN");
      try {
        const value = fn();
        raw.exec("COMMIT");
        return value;
      } catch (error) {
        try {
          raw.exec("ROLLBACK");
        } catch {
          /* 回滚失败时保留原始错误 */
        }
        throw error;
      }
    },
    info: () => ({
      version: String((database.get<{ v: string }>("SELECT sqlite_version() AS v") ?? { v: "unknown" }).v),
      path,
    }),
    close: () => {
      cache.clear();
      raw.close();
    },
  };

  migrate(database);
  return database;
}

/** 按 version 递增补齐迁移；已应用的迁移不会重复执行。 */
function migrate(database: Database): void {
  database.exec(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       version    INTEGER PRIMARY KEY,
       name       TEXT NOT NULL,
       applied_at TEXT NOT NULL
     )`,
  );
  const applied = new Set(
    database.all<{ version: number }>("SELECT version FROM schema_migrations").map((row) => row.version),
  );
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    database.transaction(() => {
      database.exec(migration.sql);
      database.run("INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)", [
        migration.version,
        migration.name,
        nowIso(),
      ]);
    });
  }
}
