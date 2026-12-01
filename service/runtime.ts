import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { join, resolve, sep } from "node:path";

/**
 * 服务运行环境：端口、令牌、数据目录与 SQLite 运行时。
 *
 * 宿主拉起服务时只注入 OPENCHAMBER_SERVICE_PORT / OPENCHAMBER_SERVICE_TOKEN，
 * 数据目录固定在扩展目录下（不依赖前端页面状态）。
 */

/** 扩展根目录：service/main.js 的上一级。 */
export const PACKAGE_ROOT = resolve(__dirname, "..");

/**
 * 固定监听端口。
 *
 * 宿主分配的是临时端口，用户自己用 web 服务托管面板时无从得知；
 * 因此服务额外在这个固定端口上监听一份，面板启动时会先探测它，
 * 从而在自建 web 服务场景下也能自动找到本地服务。
 */
export const LOCAL_PORT = 41933;

export type ServiceEnv = {
  port: number;
  /** 固定的备用监听端口：自建 web 服务托管面板时用它自动找到服务。 */
  localPort: number;
  token: string;
  /** 数据根目录：默认扩展目录。 */
  dataDir: string;
  /** SQLite 文件路径。 */
  dbPath: string;
  /** 录音文件目录。 */
  audioDir: string;
  /** 上传临时目录。 */
  tmpDir: string;
};

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`缺少环境变量 ${name}`);
  return value;
}

export function readEnv(): ServiceEnv {
  const port = Number(process.env.OPENCHAMBER_SERVICE_PORT ?? "");
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error("OPENCHAMBER_SERVICE_PORT 无效：宿主没有注入监听端口");
  }
  const dataDir = process.env.CM_DATA_DIR ? resolve(process.env.CM_DATA_DIR) : PACKAGE_ROOT;
  const localPort = Number(process.env.CM_LOCAL_PORT ?? "");
  return {
    port,
    localPort: Number.isInteger(localPort) && localPort > 0 && localPort !== port ? localPort : LOCAL_PORT,
    token: requireEnv("OPENCHAMBER_SERVICE_TOKEN"),
    dataDir,
    dbPath: process.env.CM_DB_PATH ? resolve(process.env.CM_DB_PATH) : join(dataDir, "meeting.db"),
    audioDir: join(dataDir, "data", "audio"),
    tmpDir: join(dataDir, "data", "tmp"),
  };
}

/** 建立数据目录，并清理上次异常退出留下的上传临时文件。 */
export function prepareDirectories(env: ServiceEnv): number {
  mkdirSync(join(env.dataDir, "data"), { recursive: true });
  mkdirSync(env.audioDir, { recursive: true });
  mkdirSync(env.tmpDir, { recursive: true });
  let cleaned = 0;
  for (const name of readdirSync(env.tmpDir)) {
    if (!name.endsWith(".part")) continue;
    try {
      removeFileQuietly(join(env.tmpDir, name));
      cleaned += 1;
    } catch {
      /* 清理失败不影响启动 */
    }
  }
  return cleaned;
}

export function directorySize(dir: string): number {
  let total = 0;
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return 0;
  }
  for (const name of entries) {
    const target = join(dir, name);
    try {
      const info = statSync(target);
      total += info.isDirectory() ? directorySize(target) : info.size;
    } catch {
      /* 文件在扫描时被删除：忽略 */
    }
  }
  return total;
}

export function fileSize(path: string): number | null {
  try {
    const info = statSync(path);
    return info.isFile() ? info.size : null;
  } catch {
    return null;
  }
}

/**
 * 删掉一个文件；文件不存在就当作已经删掉。
 *
 * 这里刻意不用 `fs.rmSync`：本机环境下，它对**文件名含非 ASCII 字符**（例如中文）
 * 的路径会「正常返回但文件还在」——静默失败比报错难查得多。会议材料、导出文件都
 * 是中文名，所以统一走 `unlinkSync`，并在这里吞掉 ENOENT，得到与
 * `rmSync(path, { force: true })` 一致的语义。
 */
export function removeFileQuietly(path: string): void {
  try {
    unlinkSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException | null)?.code !== "ENOENT") throw error;
  }
}

/** 目录边界校验：拼接后的路径必须仍在根目录内，避免路径穿越。 */
export function assertInside(root: string, target: string): string {
  const resolvedRoot = resolve(root);
  const resolved = resolve(target);
  if (resolved !== resolvedRoot && !resolved.startsWith(resolvedRoot + sep)) {
    throw new Error(`路径越界：${target}`);
  }
  return resolved;
}

/* ---------------- SQLite 运行时 ---------------- */

export type SqliteModule = typeof import("node:sqlite");

let cached: SqliteModule | null | undefined;

/**
 * 加载 node:sqlite。
 *
 * Node 22.5~23.3 需要 --experimental-sqlite，Node 23.4+ 与前后的版本无需标志，
 * 因此这里先直接 require，失败时由 `ensureSqliteRuntime` 处理。
 */
export function sqlite(): SqliteModule | null {
  if (cached !== undefined) return cached;
  try {
    cached = require("node:sqlite") as SqliteModule;
  } catch {
    cached = null;
  }
  return cached;
}

export type SqliteBoot = { ok: true } | { ok: false; reason: string };

/**
 * 保证当前进程能用 node:sqlite。
 *
 * 宿主不会给服务传任何 Node 标志，所以当当前运行时缺少该模块时，
 * 先用一个子进程探测 `--experimental-sqlite` 是否被接受；
 * 可用就带标志重启自己（同一个端口，宿主只等 /health），不可用则如实上报。
 */
export function ensureSqliteRuntime(): SqliteBoot {
  if (sqlite()) return { ok: true };
  if (process.env.CM_SQLITE_FLAG === "1") {
    return { ok: false, reason: `当前 Node（${process.version}）没有可用的 node:sqlite 模块` };
  }
  const probe = spawnSync(process.execPath, ["--experimental-sqlite", "-e", "require('node:sqlite')"], {
    encoding: "utf8",
  });
  if (probe.status !== 0) {
    const message = `${probe.stderr ?? ""}${probe.stdout ?? ""}`.trim().split("\n").slice(-3).join(" ").slice(0, 300);
    return {
      ok: false,
      reason: `当前 Node（${process.version}）不支持 node:sqlite，且无法通过 --experimental-sqlite 启用${
        message ? `：${message}` : ""
      }`,
    };
  }
  const child = spawn(process.execPath, ["--experimental-sqlite", __filename], {
    stdio: "inherit",
    env: { ...process.env, CM_SQLITE_FLAG: "1" },
  });
  child.unref();
  // 端口尚未绑定，直接退出让带标志的子进程接管即可。
  process.exit(0);
}
