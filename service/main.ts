import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import packageJson from "../package.json";
import { killAsr } from "./asr";
import { killCapture } from "./capture";
import type { ServiceContext } from "./context";
import { openDatabase, type Database } from "./db";
import { serveExportDownload } from "./exports";
import { HttpError, matchRoute, readJsonBody, sendJson, type Route } from "./http";
import { servePanelFile, serveRootPage } from "./panel";
import { createRoutes } from "./routes";
import { readSettings, writeSettings } from "./settings";
import { ensureSqliteRuntime, prepareDirectories, readEnv, sqlite, type ServiceEnv } from "./runtime";

/**
 * 会议助手本地服务。
 *
 * 由宿主拉起，只监听 127.0.0.1，全部请求都要带 Bearer 令牌。
 * 职责：SQLite（会议 / 参与人 / 逐字记录 / 待办 / 处理记录）
 * 与文件系统（录音音频）的唯一入口；面板不直接碰这两者。
 */

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function fail(reason: string): never {
  process.stderr.write(`[meeting-service] ${reason}\n`);
  process.exit(1);
}

/** 令牌比较用定时安全实现，避免长度与内容泄漏。 */
function sameSecret(received: string, expected: string): boolean {
  const left = Buffer.from(received);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/** 同源 Cookie 名：由托管面板的 HTML 下发，页面脚本读不到值。 */
const COOKIE_NAME = "cm_service";

/** 从 Cookie 头里取指定 Cookie（先 URL 解码）。 */
function readCookie(request: IncomingMessage, name: string): string | null {
  const header = request.headers.cookie;
  if (!header) return null;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== name) continue;
    const raw = part.slice(index + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}

/** 请求是否与本地服务同源（同源时才认 Cookie，跨源必须显式带令牌）。 */
function isSameOrigin(request: IncomingMessage): boolean {
  const origin = request.headers.origin;
  if (!origin) return true;
  const host = request.headers.host;
  if (!host) return false;
  return origin === `http://${host}` || origin === `https://${host}`;
}

/**
 * 鉴权：显式 Bearer 令牌、同源 Cookie，或（用户开启后）本机来源免令牌。
 *
 * Cookie 只在同源请求上有效：自建 web 服务托管的页面读得到托管页面的 HTML，
 * 也拿不到可用的 Cookie。免令牌那条只在 `allowLocalOrigins` 打开时生效，
 * 且只认本机来源（localhost / 127.0.0.1 / ::1）；默认关闭。
 */
function authorized(request: IncomingMessage, context: ServiceContext): boolean {
  const header = request.headers.authorization ?? "";
  if (sameSecret(header, `Bearer ${context.env.token}`)) return true;
  const origin = request.headers.origin ?? "";
  if (!isSameOrigin(request)) {
    return context.settings.allowLocalOrigins && origin !== "" && loopbackOrigin(origin);
  }
  const cookie = readCookie(request, COOKIE_NAME);
  return cookie !== null && sameSecret(cookie, context.env.token);
}

/* ---------------- 跨域（自建 web 服务托管面板时需要） ---------------- */

/** 允许跨域的本机主机名：页面由用户自己的 web 服务托管时通常就是这些。 */
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/** 只有本机来源才回跨域头：公网页面拿不到任何响应内容。 */
function loopbackOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    return LOOPBACK_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

/** 给本机来源的请求补跨域头；返回是否命中。 */
function applyCors(request: IncomingMessage, response: ServerResponse): boolean {
  const origin = request.headers.origin;
  if (!origin || !loopbackOrigin(origin)) return false;
  response.setHeader("access-control-allow-origin", origin);
  response.setHeader("vary", "Origin");
  response.setHeader("access-control-allow-methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  response.setHeader("access-control-allow-headers", "authorization,content-type");
  response.setHeader("access-control-max-age", "600");
  return true;
}

function openDatabaseIfPossible(boot: ReturnType<typeof ensureSqliteRuntime>, env: ServiceEnv): {
  db: Database | null;
  reason: string | null;
} {
  if (!boot.ok) return { db: null, reason: boot.reason };
  const module = sqlite();
  if (!module) return { db: null, reason: `当前 Node（${process.version}）没有可用的 node:sqlite 模块` };
  try {
    return { db: openDatabase(module, env.dbPath), reason: null };
  } catch (error) {
    return { db: null, reason: `打开数据库失败：${message(error)}` };
  }
}

async function handleRequest(
  context: ServiceContext,
  routes: readonly Route[],
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  try {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    applyCors(request, response);
    // 预检请求不需要鉴权：它只问「能不能跨域调用」。
    if (request.method === "OPTIONS") {
      response.writeHead(204).end();
      return;
    }
    // 独立访问：把面板产物托管在自己的端口上，浏览器直接打开即可读写数据库。
    // 静态文件不含机密，因此不校验令牌；页面凭 HTTP Only Cookie 调用接口。
    if (request.method === "GET" && url.pathname === "/") {
      serveRootPage(response, context.env);
      return;
    }
    if (request.method === "GET" && url.pathname.startsWith("/panel/")) {
      servePanelFile(response, url.pathname, context.env);
      return;
    }
    // 导出下载：地址里的随机 id 就是凭据（10 分钟有效、下载一次即失效），
    // 系统浏览器没有令牌，因此这条 GET 不校验 Bearer。
    if (request.method === "GET" && url.pathname.startsWith("/exports/")) {
      serveExportDownload(context, url.pathname, response);
      return;
    }
    if (!authorized(request, context)) {
      sendJson(response, 401, { ok: false, code: "UNAUTHORIZED", error: "访问令牌缺失或不正确" });
      return;
    }
    const matched = matchRoute(routes, request.method ?? "GET", url.pathname);
    if (!matched) {
      sendJson(response, 404, {
        ok: false,
        code: "NOT_FOUND",
        error: `未知接口 ${request.method ?? "GET"} ${url.pathname}`,
      });
      return;
    }
    const body = await readJsonBody(request);
    const payload = await matched.route.handler({
      service: context,
      params: matched.params,
      query: url.searchParams,
      body,
    });
    sendJson(response, 200, payload ?? { ok: true });
  } catch (error) {
    if (error instanceof HttpError) {
      sendJson(response, error.status, { ok: false, code: error.code, error: error.message });
      return;
    }
    process.stderr.write(`[meeting-service] 未处理错误：${message(error)}\n`);
    sendJson(response, 500, { ok: false, code: "INTERNAL", error: message(error) });
  }
}

function main(): void {
  // 这一步可能带 --experimental-sqlite 重启自己，之后才读环境变量。
  const boot = ensureSqliteRuntime();

  let env: ServiceEnv;
  try {
    env = readEnv();
  } catch (error) {
    fail(message(error));
  }

  const cleaned = prepareDirectories(env);
  const { db, reason } = openDatabaseIfPossible(boot, env);
  const context: ServiceContext = {
    env,
    db,
    sqliteReason: reason,
    settings: readSettings(env.dataDir),
    saveSettings: (next) => {
      writeSettings(env.dataDir, next);
      context.settings = next;
    },
    localPortBound: false,
    startedAt: new Date().toISOString(),
    version: typeof packageJson.version === "string" ? packageJson.version : "0.0.0",
  };
  const routes = createRoutes();

  const server = createServer((request, response) => {
    void handleRequest(context, routes, request, response);
  });
  server.on("error", (error) => fail(`监听 ${env.port} 失败：${message(error)}`));
  server.listen(env.port, "127.0.0.1", () => {
    const state = db ? env.dbPath : `不可用（${reason ?? "未知原因"}）`;
    process.stdout.write(
      `[meeting-service] 已启动 · 端口 ${env.port} · 数据库 ${state}${cleaned ? ` · 清理临时文件 ${cleaned} 个` : ""}\n`,
    );
  });

  /**
   * 固定端口上的第二份监听。
   *
   * 面板由用户自己的 web 服务托管时无从得知宿主分配的临时端口，
   * 因此这里再绑一个固定端口供面板探测；被占用时只记一行日志，
   * 不影响主端口（宿主代理那条路照常工作）。
   */
  const localServer = createServer((request, response) => {
    void handleRequest(context, routes, request, response);
  });
  localServer.on("error", (error) => {
    process.stdout.write(`[meeting-service] 固定端口 ${env.localPort} 不可用：${message(error)}\n`);
  });
  localServer.listen(env.localPort, "127.0.0.1", () => {
    context.localPortBound = true;
    process.stdout.write(`[meeting-service] 固定端口已监听 · http://127.0.0.1:${env.localPort}/panel/index.html\n`);
  });

  const shutdown = (): void => {
    // 先把正在跑的录音收尾，否则会被当成异常退出的半截 WAV
    killCapture();
    killAsr();
    server.close();
    localServer.close();
    try {
      db?.close();
    } catch {
      /* 关闭失败不再阻塞退出 */
    }
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main();
