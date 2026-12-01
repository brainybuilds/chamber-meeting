import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * OpenChamber「系统语音录入」配置发现。
 *
 * 扩展不再要求用户手填识别服务地址：OpenChamber 本身就有语音录入（听写）能力，
 * 用户在「设置 → 语音」里选好模型后，配置落在 OpenChamber 的 settings.json 里，
 * 听写服务则由宿主的 `/api/dictation/ws` 提供。本地服务与宿主在同一台机器上，
 * 可以直接读配置、并连上那个 WebSocket，把会议音频交给系统选定的模型。
 *
 * 这里只做「读」与「探活」：不修改 OpenChamber 的任何配置，也不把服务密钥送回面板。
 * 探测顺序：显式环境变量 → OpenChamber 数据目录（XDG / ~/.config / %APPDATA%）→
 * 读 desktopLocalPort 得到本机服务地址。
 */

/** 系统语音录入的提供方：本地模型，或任意 OpenAI 兼容转写服务。 */
export type SystemSttProvider = "local" | "openai-compatible";

/** 系统语音录入可选的模型。 */
export type SystemSttModel = {
  id: string;
  label: string;
  /** 本地模型是否已经下载完成；服务端模型恒为 true。 */
  installed: boolean;
  downloading: boolean;
  description: string;
};

/** 面板与调用侧看到的系统语音录入配置（不含密钥）。 */
export type SystemSttSnapshot = {
  /** 是否读到了 OpenChamber 配置并连上了它的听写服务。 */
  available: boolean;
  /** 由配置推导出的 OpenChamber 本机地址，如 `http://127.0.0.1:57123`。 */
  baseUrl: string;
  /** 听写 WebSocket 地址。 */
  wsUrl: string;
  /** 实际读到的 settings.json（空串表示没找到）。 */
  settingsPath: string;
  provider: SystemSttProvider;
  /** OpenChamber 是否启用了语音录入。 */
  dictationEnabled: boolean;
  /** 当前选中的模型（本地模型 id 或服务端模型名）。 */
  model: string;
  localModel: string;
  /** OpenAI 兼容服务的根地址（provider 为 openai-compatible 时有效）。 */
  serverUrl: string;
  /** 转写路径覆盖（默认 `/audio/transcriptions`）。 */
  endpointPath: string;
  language: string;
  /** 是否让 OpenChamber 用宿主小模型纠正转写结果。 */
  correct: boolean;
  models: SystemSttModel[];
  notes: string[];
};

/** 交给听写协议的调用参数。 */
export type DictationTarget = {
  wsUrl: string;
  provider: SystemSttProvider;
  /** 本地模型 id / 服务端模型名。 */
  model: string;
  localModel: string;
  serverUrl: string;
  endpointPath: string;
  language: string;
  correct: boolean;
};

/* ---------------- 路径与地址探测 ---------------- */

const envText = (name: string): string => process.env[name]?.trim() ?? "";

/** OpenChamber 设置文件候选（按优先级）。 */
function settingsCandidates(): string[] {
  const list: string[] = [];
  const explicit = envText("OPENCHAMBER_SETTINGS");
  if (explicit) list.push(explicit);
  const dirs: string[] = [];
  for (const name of ["OPENCHAMBER_HOME", "OPENCHAMBER_CONFIG_DIR"]) {
    const dir = envText(name);
    if (dir) dirs.push(dir);
  }
  const xdg = envText("XDG_CONFIG_HOME");
  if (xdg) dirs.push(join(xdg, "openchamber"));
  dirs.push(join(homedir(), ".config", "openchamber"));
  for (const name of ["APPDATA", "LOCALAPPDATA"]) {
    const base = envText(name);
    if (base) dirs.push(join(base, "openchamber"), join(base, "OpenChamber"));
  }
  for (const dir of dirs) list.push(join(dir, "settings.json"));
  return [...new Set(list)];
}

const firstExisting = (candidates: readonly string[]): string => candidates.find((path) => existsSync(path)) ?? "";

/** 读 OpenChamber 设置文件；坏文件不影响服务启动。 */
function readSettingsFile(path: string): Record<string, unknown> | null {
  if (!path) return null;
  try {
    // Windows 编辑器可能带 BOM：JSON.parse 不认它
    const raw = readFileSync(path, "utf8").replace(/^\uFEFF/, "");
    const parsed = JSON.parse(raw) as unknown;
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** 把配置里的 `desktopLocalPort` 变成可访问的本机地址。 */
function baseUrlFromSettings(settings: Record<string, unknown> | null): string {
  const explicit = envText("OPENCHAMBER_BASE_URL") || envText("OPENCHAMBER_URL");
  if (explicit) return normalizeBase(explicit);
  const port = Number(settings?.desktopLocalPort ?? envText("OPENCHAMBER_PORT"));
  if (Number.isInteger(port) && port > 0 && port < 65_536) return `http://127.0.0.1:${port}`;
  return "";
}

const normalizeBase = (raw: string): string => {
  const text = raw.trim();
  if (!text) return "";
  const withScheme = /^https?:\/\//i.test(text) ? text : `http://${text}`;
  return withScheme.replace(/\/+$/, "");
};

/** HTTP 地址 → WebSocket 地址。 */
const wsUrlOf = (baseUrl: string, path: string): string => {
  if (!baseUrl) return "";
  const scheme = baseUrl.replace(/^http/i, "ws");
  return `${scheme}${path}`;
};

/* ---------------- HTTP 读取（带超时，失败即回落） ---------------- */

async function fetchJson<T>(url: string, timeoutMs: number): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const asText = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

/** 旧版 `server` / `browser` / `wasm` 写法统一到当前两种提供方。 */
function providerOf(raw: unknown): SystemSttProvider {
  const text = asText(raw).toLowerCase();
  if (text === "openai-compatible" || text === "server") return "openai-compatible";
  return "local";
}

type DictationStatus = {
  provider?: unknown;
  available?: unknown;
  activeModel?: unknown;
  models?: unknown;
};

/** 听写状态里的本地模型清单。 */
function localModelsOf(status: DictationStatus | null): SystemSttModel[] {
  const list = Array.isArray(status?.models) ? status?.models : [];
  const models: SystemSttModel[] = [];
  for (const item of list) {
    const record = asRecord(item);
    const id = asText(record?.id);
    if (!id) continue;
    const installed = record?.installed === true;
    models.push({
      id,
      // 模型 id 才是用户要选的东西；说明文字放到 hint 里，不拿它冒充名称
      label: id,
      installed,
      downloading: record?.downloading === true,
      description: asText(record?.description),
    });
  }
  return models;
}

/** OpenAI 兼容服务的模型清单：先问 `/models`，问不到就退回配置里的那个。 */
async function serverModels(serverUrl: string, configured: string): Promise<SystemSttModel[]> {
  const base = normalizeBase(serverUrl);
  if (!base) return configured ? [{ id: configured, label: configured, installed: true, downloading: false, description: "" }] : [];
  const candidates = [`${base}/models`, `${base}/v1/models`];
  for (const url of candidates) {
    const payload = await fetchJson<{ data?: unknown }>(url, 2000);
    const list = Array.isArray(payload?.data) ? payload?.data : [];
    const models: SystemSttModel[] = [];
    for (const item of list) {
      const record = asRecord(item);
      const id = asText(record?.id);
      if (id) models.push({ id, label: id, installed: true, downloading: false, description: "" });
    }
    if (models.length) {
      if (configured && !models.some((model) => model.id === configured)) {
        models.unshift({ id: configured, label: configured, installed: true, downloading: false, description: "" });
      }
      return models;
    }
  }
  return configured ? [{ id: configured, label: configured, installed: true, downloading: false, description: "" }] : [];
}

/* ---------------- 快照与缓存 ---------------- */

let cache: { at: number; value: SystemSttSnapshot } | null = null;
const CACHE_MS = 2_000;

async function readSnapshot(): Promise<SystemSttSnapshot> {
  const settingsPath = firstExisting(settingsCandidates());
  const fileSettings = readSettingsFile(settingsPath);
  const baseUrl = baseUrlFromSettings(fileSettings);
  const notes: string[] = [];

  if (!settingsPath) {
    notes.push("没有找到 OpenChamber 的 settings.json：请先在 OpenChamber 的「设置 → 语音」里启用语音录入。");
  }

  // 设置以运行时接口为准：用户在 OpenChamber 里改完立刻生效；
  // 接口不可用时退回刚读到的磁盘配置。
  const remote = baseUrl ? await fetchJson<Record<string, unknown>>(`${baseUrl}/api/config/settings`, 2000) : null;
  const settings = remote ?? fileSettings;
  if (baseUrl && !remote) notes.push("读取 OpenChamber 运行时设置失败，已退回磁盘配置。");

  const rawProvider = asText(settings?.sttProvider).toLowerCase();
  const provider = providerOf(settings?.sttProvider);
  // 浏览器端模型只存在于 OpenChamber 的渲染进程里，扩展（本地服务）拿不到
  const browserOnly = rawProvider === "browser" || rawProvider === "wasm";
  const serverUrl = asText(settings?.sttServerUrl) || "http://localhost:8001/v1";
  const endpointPath = asText(settings?.sttEndpointPath);
  const configuredModel = asText(settings?.sttModel) || "deepdml/faster-whisper-large-v3-turbo-ct2";
  const localModelSetting = asText(settings?.sttLocalModel);
  const language = asText(settings?.sttLanguage);
  const correct = settings?.sttCorrectTranscript === true;
  const dictationEnabled = settings?.dictationEnabled !== false;

  const status = baseUrl
    ? await fetchJson<DictationStatus>(`${baseUrl}/api/dictation/status?provider=${encodeURIComponent(provider)}`, 2500)
    : null;
  const statusModels = localModelsOf(status);
  const activeModel = asText(status?.activeModel);

  const localModel = localModelSetting || activeModel || statusModels.find((model) => model.installed)?.id || "";
  const models =
    provider === "openai-compatible" && baseUrl
      ? await serverModels(serverUrl, configuredModel)
      : provider === "openai-compatible"
        ? [{ id: configuredModel, label: configuredModel, installed: true, downloading: false, description: "" }]
        : statusModels;

  const model = provider === "openai-compatible" ? configuredModel : localModel;
  // 真正可用 = 读到配置 + 听写服务在响应；只读到文件不算，否则 OpenChamber 没开
  // 时面板会显示「已就绪」，录音一开始就失败
  const available = Boolean(baseUrl) && Boolean(settings) && status !== null && !browserOnly;
  const wsUrl = wsUrlOf(baseUrl, "/api/dictation/ws");

  if (!dictationEnabled) notes.push("OpenChamber 的语音录入当前是关闭状态：请先在系统「设置 → 语音」里打开，否则通话可能拿不到转写。");
  if (browserOnly) {
    notes.push("OpenChamber 当前用的是浏览器端语音模型：扩展的录音在本地服务里，调用不到它；请在「设置 → 语音」里改用本地模型或 OpenAI 兼容服务。");
  }
  if (!baseUrl) notes.push("没有读到 OpenChamber 的本机服务端口：请在桌面版里打开一次，或设置 OPENCHAMBER_BASE_URL。");
  if (available && !status) notes.push("听写服务没有响应：请确认 OpenChamber 正在运行（语音录入可用）。");
  if (status && provider === "local" && !models.length) {
    notes.push("本地语音模型清单为空：请先在 OpenChamber 的「设置 → 语音」里下载一个模型。");
  }
  if (provider === "local" && model && models.length && !models.some((item) => item.id === model)) {
    notes.push(`当前本地模型「${model}」不在可选清单里，通话时可能退回首轮可用模型。`);
  }

  return {
    available,
    baseUrl,
    wsUrl,
    settingsPath,
    provider,
    dictationEnabled,
    model,
    localModel,
    serverUrl: provider === "openai-compatible" ? serverUrl : "",
    endpointPath,
    language,
    correct,
    models,
    notes,
  };
}

/** 读取一份系统语音录入配置；面板与调用侧都从这里取。 */
export async function systemSttSnapshot(force = false): Promise<SystemSttSnapshot> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const value = await readSnapshot();
  cache = { at: Date.now(), value };
  return value;
}

/** 清空缓存：面板点「重新检测」或用户刚改完系统设置时使用。 */
export const invalidateSystemStt = (): void => {
  cache = null;
};

/**
 * 把系统快照转成听写协议参数。
 *
 * `model` 为空时用系统当前选中的模型；模型不在清单里也照发——
 * OpenChamber 侧会按自己的规则兜底，比这里静默改模型更可预期。
 */
export function dictationTargetOf(
  snapshot: SystemSttSnapshot,
  model = "",
  language = "",
): DictationTarget | null {
  if (!snapshot.available || !snapshot.wsUrl) return null;
  const picked = model.trim() || snapshot.model;
  return {
    wsUrl: snapshot.wsUrl,
    provider: snapshot.provider,
    model: picked,
    localModel: snapshot.provider === "local" ? picked || snapshot.localModel : snapshot.localModel,
    serverUrl: snapshot.serverUrl,
    endpointPath: snapshot.endpointPath,
    language: language.trim() || snapshot.language,
    correct: snapshot.correct,
  };
}
