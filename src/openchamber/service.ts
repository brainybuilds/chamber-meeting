import { HostRequestError } from "@openchamber/sdk";
import type { GuestRequestMethod, ServiceStatus } from "@openchamber/sdk";
import { host, isHostReady } from "./host";

/**
 * Extension Service 的传输层。
 *
 * 有两种访问路径，业务代码不需要区分：
 *
 * - **扩展方式**：面板由宿主挂在 sandbox iframe 里，走宿主的 `serviceRequest`
 *   代理解析到本地服务；请求体要自己序列化成字符串，响应体也是字符串。
 * - **独立访问**：页面由本地服务自己托管（见 service/panel.ts），同源直连，
 *   服务把地址与令牌注入到页面里，浏览器直接打开就能读写本地数据库。
 *
 * 业务代码不应直接调用这里，统一走 services/repository。
 */

/** 本地服务调用失败：带服务端错误码或宿主错误码，便于界面给出可执行提示。 */
export class ServiceError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ServiceError";
    this.code = code;
  }
}

/** 宿主错误码 → 面向用户的说明。 */
const HOST_CODE_TEXT: Record<string, string> = {
  NO_SERVICE: "本地服务未运行或未获授权：请在 设置 → 扩展 中允许「会议」使用本地服务",
  DISABLED: "扩展已在 设置 → 扩展 中被暂停",
  SERVICE_FAILED: "本地服务启动失败，请查看扩展日志后重试",
  HOST_TIMEOUT: "本地服务响应超时，请重试",
  HOST_UNAVAILABLE: "未连接 OpenChamber 宿主，本地数据库不可用",
  HOST_REJECTED: "宿主拒绝了这次调用",
  DISCONNECTED: "与宿主的连接已断开",
  BAD_PATH: "请求路径不合法",
};

/**
 * 本地服务还在跑旧进程时的说明。
 *
 * 宿主只在服务「没起来」时重新拉起；扩展文件更新后，已经运行的服务进程会
 * 继续用旧代码应答，新增接口因此会 404。这种情况重试没有意义，要重启服务。
 */
const OUT_OF_DATE_TEXT =
  "本地服务仍是旧版本（扩展更新前启动的进程）：请在 OpenChamber 的 设置 → 扩展 中把「会议」暂停后再启用，或重启 OpenChamber";

/** 服务端「未知接口」的响应前缀：见 service/http.ts 的 404 分支。 */
const UNKNOWN_ROUTE_PREFIX = "未知接口";

/**
 * 独立访问的接入信息。
 *
 * `token` 为 null 表示「本页由本地服务托管」：接口鉴权走同源 HttpOnly Cookie，
 * 页面脚本里没有任何令牌。
 */
type DirectAccess = { base: string; token: string | null };

/** 接入信息的来源，用于界面展示与清除。 */
export type DirectSource = "injected" | "params" | "saved" | "local";

const SAVED_KEY = "cm-service-access";

/** 固定监听端口：与 service/runtime.ts 的 LOCAL_PORT 保持一致。 */
const LOCAL_PORT = 41933;

/** 探测固定端口的超时时间：本地连接要么马上成功，要么立刻被拒。 */
const PROBE_TIMEOUT_MS = 1500;

let direct: DirectAccess | null = null;
let source: DirectSource | null = null;

/** 探测结果：本机服务在不在、认不认当前这个页面。 */
type LocalProbe = { base: string; authorized: boolean };
let probe: LocalProbe | null = null;

/** 固定端口上的探测结论，供界面给出准确提示。 */
export const localServiceProbe = (): LocalProbe | null => probe;

const localBase = (): string => `http://127.0.0.1:${LOCAL_PORT}`;

/**
 * 探测固定端口上的本地服务。
 *
 * 200 说明服务已经允许本机页面免令牌访问（用户开过开关），可以直接用；
 * 401 说明服务在跑但当前页面没凭据，界面据此提示去哪开启。
 */
async function probeLocalService(): Promise<void> {
  const base = localBase();
  try {
    const response = await fetch(`${base}/health`, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
    probe = { base, authorized: response.ok };
    if (response.ok) {
      direct = { base, token: null };
      source = "local";
    }
  } catch {
    probe = null;
  }
}

/** 本页是否由本地服务托管（服务会注入标记，且令牌走 Cookie）。 */
function injectedAccess(): DirectAccess | null {
  const raw = (window as unknown as { __CM_SERVICE_ACCESS__?: { panel?: unknown } }).__CM_SERVICE_ACCESS__;
  if (!raw || raw.panel !== true) return null;
  return { base: window.location.origin, token: null };
}

/** 用户自建 web 服务时的接入参数：`?base=…&token=…`。 */
function queryAccess(): DirectAccess | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");
    if (!token) return null;
    return { base: params.get("base") ?? window.location.origin, token };
  } catch {
    return null;
  }
}

function savedAccess(): DirectAccess | null {
  try {
    const raw = window.localStorage.getItem(SAVED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { base?: unknown; token?: unknown };
    if (typeof parsed?.base !== "string" || !parsed.base) return null;
    return { base: parsed.base, token: typeof parsed.token === "string" && parsed.token ? parsed.token : null };
  } catch {
    return null;
  }
}

function saveAccess(access: DirectAccess): void {
  try {
    window.localStorage.setItem(SAVED_KEY, JSON.stringify(access));
  } catch {
    /* 无痕模式等场景写不了：当次仍然可用 */
  }
}

/** 把地址栏里的令牌去掉，避免留在历史记录里。 */
function stripAccessQuery(): void {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("token") && !url.searchParams.has("base")) return;
    url.searchParams.delete("token");
    url.searchParams.delete("base");
    window.history.replaceState(null, "", url.toString());
  } catch {
    /* 改不了地址栏不影响使用 */
  }
}

/**
 * 初始化独立访问通道。优先级：
 *
 * 1. 本页由本地服务托管 → 同源 Cookie，零配置；
 * 2. 地址里带了接入参数 → 存下来（之后同一地址不用再带参数）；
 * 3. 之前存过接入信息 → 直接用（例如收藏过的自建 web 服务地址）；
 * 4. 都不是 → 探测固定端口上的本地服务：用户开启过「允许本机网页访问」时直接接入，
 *    否则只记下「服务在跑但没授权」，供界面给出准确提示。
 */
export async function initDirectService(): Promise<void> {
  const injected = injectedAccess();
  if (injected) {
    direct = injected;
    source = "injected";
    return;
  }
  const fromQuery = queryAccess();
  if (fromQuery) {
    direct = fromQuery;
    source = "params";
    saveAccess(fromQuery);
    stripAccessQuery();
    return;
  }
  const saved = savedAccess();
  if (saved) {
    direct = saved;
    source = "saved";
    return;
  }
  await probeLocalService();
}

/** 当前接入信息来源；未接入时为 null。 */
export const directAccessSource = (): DirectSource | null => source;

export const directAccess = (): { base: string; hasToken: boolean } | null =>
  direct ? { base: direct.base, hasToken: direct.token !== null } : null;

/** 断开自建 web 服务的接入信息（托管页面无需也无法清除）。 */
export function clearDirectService(): void {
  if (source === "injected") return;
  direct = null;
  source = null;
  try {
    window.localStorage.removeItem(SAVED_KEY);
  } catch {
    /* 忽略 */
  }
}

/** 界面文案用：当前接入是不是「固定地址自动接入」。 */
export const isLocalAutoAccess = (): boolean => source === "local";

/**
 * 手工接入本地服务。
 *
 * 面板不是由本地服务托管时（例如用自建 web 服务托管 panel/ 目录），
 * 由用户填入服务地址与令牌；接入信息按来源记在 localStorage，
 * 之后同一地址直接打开即可使用。
 */
export function setDirectService(base: string, token: string): { ok: true; base: string } | { ok: false; reason: string } {
  const trimmed = base.trim().replace(/\/+$/, "");
  if (!trimmed) return { ok: false, reason: "请填写本地服务地址" };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: "服务地址格式不对，应形如 http://127.0.0.1:45917" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, reason: "服务地址必须是 http(s) 地址" };
  }
  const secret = token.trim();
  if (!secret) return { ok: false, reason: "请填写访问令牌" };
  const access: DirectAccess = { base: trimmed, token: secret };
  direct = access;
  source = "saved";
  saveAccess(access);
  return { ok: true, base: trimmed };
}

/** 当前是否由本地服务托管（独立访问且能读写数据库）。 */
export const hasDirectService = (): boolean => direct !== null;

/** 是否能访问本地服务：扩展方式看宿主，独立访问看服务注入。 */
export const isServiceUsable = (): boolean => (host !== null && isHostReady()) || direct !== null;

/** 本地服务的生命周期状态。 */
export async function localServiceStatus(): Promise<ServiceStatus | null> {
  if (direct) {
    // 探一次 /health 确认进程还在（Cookie 模式由浏览器自动带凭据）。
    try {
      const response = await fetch(`${direct.base}/health`, {
        headers: direct.token ? { authorization: `Bearer ${direct.token}` } : undefined,
        signal: AbortSignal.timeout(2000),
      });
      return response.ok ? "ready" : "failed";
    } catch {
      return "failed";
    }
  }
  if (!host) return null;
  try {
    const result = await host.serviceStatus();
    return result.status;
  } catch {
    return null;
  }
}

/**
 * 直连本地服务。
 *
 * 两种鉴权：本服务托管页面时用同源 Cookie（`token` 为 null，浏览器自动带），
 * 自建 web 服务托管页面时显式带上用户提供的令牌。
 */
async function directRequest(
  method: GuestRequestMethod,
  path: string,
  body?: unknown,
  query?: Record<string, string>,
): Promise<{ status: number; body: string }> {
  if (!direct) throw new ServiceError("HOST_UNAVAILABLE", HOST_CODE_TEXT.HOST_UNAVAILABLE);
  const url = new URL(`${direct.base}${path}`);
  for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (direct.token) headers.authorization = `Bearer ${direct.token}`;
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    throw new ServiceError(
      "SERVICE_FAILED",
      `连不上本地服务（${direct.base}）：${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (response.status === 401) {
    throw new ServiceError(
      "UNAUTHORIZED",
      direct.token
        ? "接入令牌已失效：请在 OpenChamber 的「设置 → 本地数据库」重新复制接入参数"
        : "独立访问凭据已失效：请刷新本页（页面由本地服务托管时会自动续期）",
    );
  }
  return { status: response.status, body: await response.text() };
}

/**
 * 调用本地服务。
 *
 * 非 2xx 响应按服务端的 `{ code, error }` 抛出 ServiceError；
 * 宿主层失败（未授权、超时、服务崩溃）同样抛出 ServiceError，
 * 调用方据此给出明确提示，不做静默失败。
 */
export async function serviceRequest<T>(
  method: GuestRequestMethod,
  path: string,
  body?: unknown,
  query?: Record<string, string>,
): Promise<T> {
  let result: { status: number; body: string };
  if (host !== null && isHostReady()) {
    try {
      result = await host.serviceRequest({
        method,
        path,
        query,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      if (error instanceof HostRequestError) {
        throw new ServiceError(error.code, HOST_CODE_TEXT[error.code] ?? error.message);
      }
      throw new ServiceError("UNKNOWN", error instanceof Error ? error.message : String(error));
    }
  } else {
    result = await directRequest(method, path, body, query);
  }

  const payload = parsePayload(result.body);
  if (result.status < 200 || result.status >= 300) {
    const failure = asErrorBody(payload);
    const code = typeof failure?.code === "string" ? failure.code : `HTTP_${result.status}`;
    const detail = typeof failure?.error === "string" ? failure.error : `本地服务返回 ${result.status}`;
    // 旧服务认不出新接口：给出「怎么重启」而不是「未知接口」
    if (code === "NOT_FOUND" && detail.startsWith(UNKNOWN_ROUTE_PREFIX)) {
      throw new ServiceError("SERVICE_OUT_OF_DATE", `${OUT_OF_DATE_TEXT}（缺少接口 ${method} ${path}）`);
    }
    throw new ServiceError(code, detail);
  }
  return payload as T;
}

/** 服务端错误体结构：错误码 + 面向用户的说明。 */
type ServiceErrorBody = { code?: unknown; error?: unknown };

function asErrorBody(value: unknown): ServiceErrorBody | null {
  return typeof value === "object" && value !== null ? (value as ServiceErrorBody) : null;
}

function parsePayload(body: string): unknown {
  if (!body) return null;
  try {
    return JSON.parse(body) as unknown;
  } catch {
    throw new ServiceError("BAD_RESPONSE", "本地服务返回了无法解析的响应");
  }
}

/** 把任意异常转成可直接展示的一句话。 */
export function describeServiceError(error: unknown): string {
  if (error instanceof ServiceError) return error.message;
  if (error instanceof HostRequestError) return HOST_CODE_TEXT[error.code] ?? error.message;
  return error instanceof Error && error.message ? error.message : String(error);
}

/** 本地服务为什么不可用：给出用户可以执行的下一步，而不是只说「失败」。 */
export async function describeServiceUnavailable(): Promise<string> {
  const status = await localServiceStatus();
  if (status === null) {
    if (probe?.authorized) {
      // 服务在跑且已放行本机页面，但这次请求没成功：多半是服务刚重启。
      return `本地服务（${probe.base}）暂时不可用，请稍后重试`;
    }
    if (probe) {
      return `检测到本地服务（${probe.base}），但当前页面未获授权：请在 OpenChamber「设置 → 本地数据库」里打开「允许本机网页直接访问数据库」，或复制「接入参数」拼到本页地址后打开一次`;
    }
    return "当前页面没有连上本地服务：可在 OpenChamber「设置 → 本地数据库」打开托管地址，或启用「允许本机网页直接访问数据库」后刷新本页";
  }
  if (status === "failed") return "本地服务启动失败，请查看扩展日志后重试";
  if (status === "stopped" || status === "starting") return "本地服务尚未就绪，请稍后重试";
  return "请在 设置 → 扩展 中允许「会议」使用本地服务";
}
