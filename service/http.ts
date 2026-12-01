import type { IncomingMessage, ServerResponse } from "node:http";
import type { ServiceContext } from "./context";

/** 统一的 HTTP 错误：处理函数抛出后由入口转成 JSON 响应。 */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
  }

  static badRequest(message: string, code = "BAD_REQUEST"): HttpError {
    return new HttpError(400, code, message);
  }

  static notFound(message: string, code = "NOT_FOUND"): HttpError {
    return new HttpError(404, code, message);
  }

  static conflict(message: string, code = "CONFLICT"): HttpError {
    return new HttpError(409, code, message);
  }
}

/** 请求体上限：宿主单次请求本身就有上限，这里再设一道防线防止异常输入。 */
const MAX_BODY_BYTES = 2 * 1024 * 1024;

export async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = chunk as Buffer;
    size += buffer.length;
    if (size > MAX_BODY_BYTES) throw HttpError.badRequest("请求体过大");
    chunks.push(buffer);
  }
  if (size === 0) return null;
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw HttpError.badRequest("请求体不是合法 JSON");
  }
}

export function sendJson(response: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload ?? null);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
  });
  response.end(body);
}

export type RouteContext = {
  /** 服务运行上下文（数据目录、数据库句柄、版本）。 */
  service: ServiceContext;
  params: Record<string, string>;
  query: URLSearchParams;
  body: unknown;
};

export type RouteHandler = (ctx: RouteContext) => unknown | Promise<unknown>;

export type Route = {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  pattern: string;
  handler: RouteHandler;
};

const segments = (path: string): string[] => path.split("/").filter((part) => part.length > 0);

/** 简单路由匹配：`:name` 段作为路径参数，其余按字面比较。 */
export function matchRoute(routes: readonly Route[], method: string, pathname: string): { route: Route; params: Record<string, string> } | null {
  const parts = segments(pathname);
  for (const route of routes) {
    if (route.method !== method) continue;
    const expected = segments(route.pattern);
    if (expected.length !== parts.length) continue;
    const params: Record<string, string> = {};
    let matched = true;
    for (let index = 0; index < expected.length; index += 1) {
      const segment = expected[index];
      if (segment.startsWith(":")) {
        params[segment.slice(1)] = decodeURIComponent(parts[index]);
        continue;
      }
      if (segment !== parts[index]) {
        matched = false;
        break;
      }
    }
    if (matched) return { route, params };
  }
  return null;
}
