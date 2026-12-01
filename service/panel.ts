import { readFileSync, statSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { join } from "node:path";
import { HttpError } from "./http";
import { PACKAGE_ROOT, assertInside, type ServiceEnv } from "./runtime";

/**
 * 独立访问：本地服务顺带托管面板产物。
 *
 * 扩展方式下面板靠宿主的 postMessage 代理访问本服务；但用户想用浏览器
 * 独立访问（顶层文档才拿得到麦克风）时，如果打开的是宿主托管的地址，
 * 就没有宿主、也就没有数据库。所以服务自己也托管一份面板：
 * 浏览器直接打开这个地址，页面与接口同源，读写数据库与录音文件不需要任何配置。
 *
 * 静态文件本身不含机密（就是扩展目录里的界面代码），因此不校验令牌；
 * 令牌只注入到 index.html 里，供页面调用接口时使用。
 */

const PANEL_DIR = join(PACKAGE_ROOT, "panel");

/** 页面启动时读取接入信息的全局变量名。 */
const ACCESS_GLOBAL = "__CM_SERVICE_ACCESS__";

/** 允许托管的扩展名 → 内容类型。 */
const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
};

/** 独立访问地址：不含令牌，令牌由页面注入。 */
export const standalonePanelUrl = (env: ServiceEnv): string => `http://127.0.0.1:${env.port}/panel/index.html`;

/** 静态响应统一不带缓存：面板每次都由服务现场注入接入信息。 */
function send(response: ServerResponse, status: number, type: string, body: string | Buffer): void {
  response.writeHead(status, {
    "content-type": type,
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  response.end(body);
}

/**
 * 把「本页由本地服务托管」的标记注入到页面 <head> 里。
 *
 * 这里**不下发令牌**：令牌改为同时下发的同源 HttpOnly Cookie，
 * 页面脚本读不到它，别的来源即使读到这份 HTML 也拿不到可用的凭据。
 */
function injectAccess(html: string): string {
  // 只标记「本页由本地服务托管」；接口地址页面用 location.origin 自己推。
  const script = `<script>window.${ACCESS_GLOBAL}={panel:true};</script>`;
  return html.includes("</head>") ? html.replace("</head>", `${script}</head>`) : `${script}${html}`;
}

/**
 * 读取要托管的面板文件。
 *
 * 只允许 panel 目录下、扩展名在允许列表内的文件：目录穿越与任意文件读取都被拒。
 */
function readPanelFile(pathname: string): { body: Buffer; type: string } {
  const relative = decodeURIComponent(pathname).replace(/^\/panel\/?/, "");
  if (!relative) throw HttpError.notFound("请指定面板文件，例如 /panel/index.html");
  const target = assertInside(PANEL_DIR, join(PANEL_DIR, relative));
  const dot = target.lastIndexOf(".");
  const type = dot < 0 ? undefined : CONTENT_TYPES[target.slice(dot).toLowerCase()];
  if (!type) throw HttpError.badRequest(`不允许托管的文件类型：${relative}`, "BAD_TYPE");
  try {
    if (!statSync(target).isFile()) throw new Error("不是文件");
    return { body: readFileSync(target), type };
  } catch {
    throw HttpError.notFound(`找不到面板文件 ${relative}`);
  }
}

/** Cookie 名：与 service/main.ts 保持一致。 */
const COOKIE_NAME = "cm_service";

/**
 * 处理 `GET /panel/*`：托管面板产物。
 *
 * 返回 index.html 时同时下发同源 HttpOnly Cookie，页面后续调用接口
 * 由浏览器自动带上；页面脚本本身拿不到令牌（HttpOnly）。
 */
export function servePanelFile(response: ServerResponse, pathname: string, env: ServiceEnv): void {
  const file = readPanelFile(pathname);
  if (file.type.startsWith("text/html")) {
    response.setHeader(
      "set-cookie",
      `${COOKIE_NAME}=${encodeURIComponent(env.token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`,
    );
    send(response, 200, file.type, injectAccess(file.body.toString("utf8")));
    return;
  }
  send(response, 200, file.type, file.body);
}

/** 处理 `GET /`：给直接用浏览器打开服务端口的人一句可执行的话。 */
export function serveRootPage(response: ServerResponse, env: ServiceEnv): void {
  const html = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>会议助手 · 本地服务</title>
  </head>
  <body style="margin:0;padding:32px;font-family:system-ui,-apple-system,'Microsoft YaHei',sans-serif;line-height:1.8;color:#16181d">
    <h1 style="font-size:18px;margin:0 0 12px">会议助手本地服务正在运行</h1>
    <p style="margin:0 0 6px">监听端口：${env.port}（仅 127.0.0.1）</p>
    <p style="margin:0 0 6px">数据库：${env.dbPath}</p>
    <p style="margin:0 0 6px">录音目录：${env.audioDir}</p>
    <p style="margin:16px 0 0">
      独立访问面板：<a href="/panel/index.html">/panel/index.html</a>（可直接读写本地数据库）
    </p>
  </body>
</html>`;
  send(response, 200, "text/html; charset=utf-8", html);
}
