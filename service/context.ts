import type { Database } from "./db";
import { HttpError } from "./http";
import type { ServiceEnv } from "./runtime";
import type { ServiceSettings } from "./settings";

/** 处理函数共享的运行时上下文。 */
export type ServiceContext = {
  env: ServiceEnv;
  /** 数据库不可用（Node 不支持 node:sqlite）时为 null。 */
  db: Database | null;
  /** 数据库不可用的原因，直接展示给用户。 */
  sqliteReason: string | null;
  /** 服务自身的配置（目前只有「允许本机网页免令牌访问」）。 */
  settings: ServiceSettings;
  /** 更新配置并落盘。 */
  saveSettings: (next: ServiceSettings) => void;
  /** 固定端口是否真的在监听（被占用时为 false）。 */
  localPortBound: boolean;
  startedAt: string;
  version: string;
};

/** 需要数据库的处理函数先取句柄；不可用时给出可定位的错误。 */
export function requireDb(ctx: ServiceContext): Database {
  if (!ctx.db) {
    throw new HttpError(503, "DB_UNAVAILABLE", ctx.sqliteReason ?? "本地数据库不可用");
  }
  return ctx.db;
}
