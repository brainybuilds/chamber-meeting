import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * OpenChamber / OpenCode 的服务商与模型发现。
 *
 * OpenChamber 的「设置 → 服务商」把 provider 配置写进 **OpenCode 的 config**，
 * 密钥写进 **OpenCode 的 auth**，与 OpenCode CLI 共享。扩展的本地服务是宿主机上的
 * 一个普通 Node 进程，可以直接读这两个文件，从而列出「有哪些服务商、各有哪些模型、
 * 密钥在哪」，让纪要模型能直接复用用户在 OpenChamber 里配好的服务商。
 *
 * 这里只做「读」：不修改 OpenCode 的任何文件，也不把密钥送回面板
 * （面板只拿到 `hasKey`，真正的密钥留在服务侧参与调用）。
 *
 * 目录按 OpenCode 的默认规则探测（XDG 为主，Windows 上兼顾 %APPDATA% / %LOCALAPPDATA%），
 * 也支持 `OPENCODE_CONFIG` 显式指定配置文件。
 */

/** 调用协议：OpenAI 兼容的 `/chat/completions`，或 Anthropic 的 `/v1/messages`。 */
export type LlmProtocol = "openai" | "anthropic";

/** 一个可用于纪要整理的服务商（不含密钥本体）。 */
export type DiscoveredProvider = {
  id: string;
  name: string;
  /** 接口根地址；空串表示没能确定地址（不可调用）。 */
  baseUrl: string;
  protocol: LlmProtocol;
  /** 是否拿到了可用密钥。 */
  hasKey: boolean;
  /** 配置里声明的模型 id 列表（可能为空，此时用 `/models` 在线检测）。 */
  models: string[];
  /** 密钥来源：config（写死在配置里）/ env（环境变量引用）/ auth（OpenCode 登录凭据）。 */
  keyFrom: "config" | "env" | "auth" | "";
};

export type ProviderDiscovery = {
  providers: DiscoveredProvider[];
  /** config 里的默认模型，形如 `provider/model`。 */
  defaultModel: string;
  /** 实际读到的配置文件路径（空串表示没找到）。 */
  configPath: string;
  /** 实际读到的鉴权文件路径（空串表示没找到）。 */
  authPath: string;
  /** 给用户看的探测结论。 */
  notes: string[];
};

/** 内置服务商的默认接口地址：config 里只有 `{}` 时用它补齐。 */
const BUILTIN: Record<string, { name: string; baseUrl: string; protocol: LlmProtocol }> = {
  openai: { name: "OpenAI", baseUrl: "https://api.openai.com/v1", protocol: "openai" },
  anthropic: { name: "Anthropic", baseUrl: "https://api.anthropic.com", protocol: "anthropic" },
  openrouter: { name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", protocol: "openai" },
  deepseek: { name: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", protocol: "openai" },
  groq: { name: "Groq", baseUrl: "https://api.groq.com/openai/v1", protocol: "openai" },
  mistral: { name: "Mistral", baseUrl: "https://api.mistral.ai/v1", protocol: "openai" },
  xai: { name: "xAI", baseUrl: "https://api.x.ai/v1", protocol: "openai" },
  cerebras: { name: "Cerebras", baseUrl: "https://api.cerebras.ai/v1", protocol: "openai" },
  ollama: { name: "Ollama", baseUrl: "http://127.0.0.1:11434/v1", protocol: "openai" },
  lmstudio: { name: "LM Studio", baseUrl: "http://127.0.0.1:1234/v1", protocol: "openai" },
};

/** Anthropic 风格的地址需要去掉结尾的 `/v1`，调用时再补回。 */
export const anthropicBase = (raw: string): string => raw.trim().replace(/\/+$/, "").replace(/\/v1$/, "");

/* ---------------- 路径探测 ---------------- */

const envPath = (name: string): string => process.env[name]?.trim() ?? "";

/** OpenCode 配置文件候选（按优先级）。 */
function configCandidates(): string[] {
  const list: string[] = [];
  const explicit = envPath("OPENCODE_CONFIG");
  if (explicit) list.push(explicit);
  const dirs: string[] = [];
  const explicitDir = envPath("OPENCODE_CONFIG_DIR");
  if (explicitDir) dirs.push(explicitDir);
  const xdg = envPath("XDG_CONFIG_HOME");
  if (xdg) dirs.push(join(xdg, "opencode"));
  dirs.push(join(homedir(), ".config", "opencode"), join(homedir(), ".opencode"));
  for (const name of ["APPDATA", "LOCALAPPDATA"]) {
    const base = envPath(name);
    if (base) dirs.push(join(base, "opencode"));
  }
  for (const dir of dirs) {
    list.push(join(dir, "opencode.json"), join(dir, "opencode.jsonc"), join(dir, "config.json"));
  }
  return list;
}

/** OpenCode 鉴权文件候选（按优先级）。 */
function authCandidates(): string[] {
  const list: string[] = [];
  const dirs: string[] = [];
  const xdg = envPath("XDG_DATA_HOME");
  if (xdg) dirs.push(join(xdg, "opencode"));
  dirs.push(join(homedir(), ".local", "share", "opencode"));
  for (const name of ["APPDATA", "LOCALAPPDATA"]) {
    const base = envPath(name);
    if (base) dirs.push(join(base, "opencode"));
  }
  for (const dir of dirs) list.push(join(dir, "auth.json"));
  return list;
}

const firstExisting = (candidates: readonly string[]): string => candidates.find((path) => existsSync(path)) ?? "";

/* ---------------- 解析 ---------------- */

/** 去掉 JSONC 的行/块注释；字符串内的 `//`（如 URL）不动。 */
function stripComments(text: string): string {
  let out = "";
  let inString = false;
  let inLine = false;
  let inBlock = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];
    if (inLine) {
      if (char === "\n") {
        inLine = false;
        out += char;
      }
      continue;
    }
    if (inBlock) {
      if (char === "*" && next === "/") {
        inBlock = false;
        index += 1;
      }
      continue;
    }
    if (inString) {
      out += char;
      if (char === "\\") {
        out += next ?? "";
        index += 1;
        continue;
      }
      if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    if (char === "/" && next === "/") {
      inLine = true;
      index += 1;
      continue;
    }
    if (char === "/" && next === "*") {
      inBlock = true;
      index += 1;
      continue;
    }
    out += char;
  }
  return out;
}

/** 读一个 JSON / JSONC 文件；失败时返回 null（配置坏了不该让服务起不来）。 */
function readJsonFile(path: string): Record<string, unknown> | null {
  if (!path) return null;
  try {
    const text = readFileSync(path, "utf8");
    try {
      return JSON.parse(text) as Record<string, unknown>;
    } catch {
      return JSON.parse(stripComments(text).replace(/,(\s*[}\]])/g, "$1")) as Record<string, unknown>;
    }
  } catch {
    return null;
  }
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

const asText = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** `{env:VAR}` 引用 → 环境变量值；不是引用或变量为空时返回 null。 */
function resolveEnvRef(value: string): string | null {
  const matched = /^\{env:([A-Za-z_][A-Za-z0-9_]*)\}$/.exec(value.trim());
  if (!matched) return null;
  return envPath(matched[1]) || null;
}

/** auth.json 里一个服务商的凭据：支持字符串与 `{type,key}` / `{access}` 两种写法。 */
function authKey(entry: unknown): string {
  if (typeof entry === "string") return entry.trim();
  const record = asRecord(entry);
  if (!record) return "";
  for (const key of ["key", "access", "apiKey", "token"]) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

/** 从 provider 配置推断调用协议。 */
function protocolOf(id: string, pkg: string): LlmProtocol {
  const lower = pkg.toLowerCase();
  if (lower.includes("anthropic") || lower.includes("claude")) return "anthropic";
  if (lower.includes("openai-compatible") || lower.includes("openai")) return "openai";
  if (id.toLowerCase().includes("anthropic") || id.toLowerCase().includes("claude")) return "anthropic";
  return "openai";
}

/**
 * provider 配置里的模型 id。
 *
 * 三种写法都收：`models: { "id": {...} }`、`models: [{ modelID | id | name }]`、
 * `models: ["id"]`；对象形式优先取 `modelID` / `id`，没有就用键名。
 */
function modelsOf(entry: Record<string, unknown>): string[] {
  const value = entry.models;
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        const record = asRecord(item);
        return typeof item === "string" ? item.trim() : asText(record?.modelID) || asText(record?.id) || asText(record?.name);
      })
      .filter(Boolean);
  }
  const record = asRecord(value);
  if (!record) return [];
  const ids: string[] = [];
  for (const [key, item] of Object.entries(record)) {
    const itemRecord = asRecord(item);
    const id = asText(itemRecord?.modelID) || asText(itemRecord?.id) || key.trim();
    if (id) ids.push(id);
  }
  return ids;
}

/** 取服务商的接口地址：`settings` / `options` / 顶层三种位置都认，去掉结尾斜杠。 */
function baseUrlOf(entry: Record<string, unknown>, options: Record<string, unknown>): string {
  const raw =
    asText(options.baseURL) ||
    asText(options.baseUrl) ||
    asText(options.base_url) ||
    asText(entry.baseURL) ||
    asText(entry.baseUrl) ||
    asText(entry.base_url);
  return raw.replace(/\/+$/, "");
}

/**
 * 取服务商配置里的密钥写法。
 *
 * 返回 `{ key, from }`：`from` 为 `env`（`{env:VAR}` 引用）或 `config`（字面量）；
 * 是别的 `{...}` 占位（如 `{file:...}`）时视为「配置里有引用但本服务读不到」。
 */
function configuredKey(options: Record<string, unknown>, entry: Record<string, unknown>): { key: string; from: DiscoveredProvider["keyFrom"] } {
  const raw = asText(options.apiKey) || asText(options.apikey) || asText(entry.apiKey) || asText(entry.apikey);
  if (!raw) return { key: "", from: "" };
  const fromEnv = resolveEnvRef(raw);
  if (fromEnv) return { key: fromEnv, from: "env" };
  if (raw.startsWith("{")) return { key: "", from: "" };
  return { key: raw, from: "config" };
}

/* ---------------- 缓存 ---------------- */

/** 缓存里同时留着密钥：清单对外只给「有没有」，调用时再取本体。 */
type Snapshot = { discovery: ProviderDiscovery; keys: Map<string, string> };

let cache: { at: number; value: Snapshot } | null = null;
const CACHE_MS = 3_000;

function snapshot(force = false): Snapshot {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const value = readSnapshot();
  cache = { at: Date.now(), value };
  return value;
}

/** 读取并缓存一份服务商清单（面板与调用都从这里取，避免频繁读盘）。 */
export function discoverProviders(force = false): ProviderDiscovery {
  return snapshot(force).discovery;
}

/** 清空缓存：配置改动（如面板点「重新检测」）后强制重读。 */
export const invalidateProviders = (): void => {
  cache = null;
};

/** 把新旧两套配置写法合成一份 provider 表：`providers`（复数）与 `provider`（单数）都认。 */
function providerTable(config: Record<string, unknown> | null): Record<string, unknown> {
  return { ...(asRecord(config?.providers) ?? {}), ...(asRecord(config?.provider) ?? {}) };
}

function readSnapshot(): Snapshot {
  const configPath = firstExisting(configCandidates());
  const authPath = firstExisting(authCandidates());
  const config = readJsonFile(configPath);
  const auth = readJsonFile(authPath);
  const notes: string[] = [];
  if (!configPath && !authPath) {
    notes.push("没有找到 OpenCode 的配置或鉴权文件：请先在 OpenChamber 的「设置 → 服务商」里添加服务商。");
  }

  const providerConfig = providerTable(config);
  const authMap = auth ?? {};
  const ids = new Set([...Object.keys(providerConfig), ...Object.keys(authMap)]);
  const providers: DiscoveredProvider[] = [];
  const keys = new Map<string, string>();

  for (const id of ids) {
    const entry = asRecord(providerConfig[id]) ?? {};
    // 新版 OpenCode 写 `options`，OpenChamber / 旧版写 `settings`，两个都认
    const options = asRecord(entry.settings) ?? asRecord(entry.options) ?? {};
    const pkg = asText(entry.npm) || asText(entry.package);
    const builtin = BUILTIN[id];
    const protocol = protocolOf(id, pkg);
    // 认不出协议的（如 Google / Azure）不列出来：面板选中后也调不通，不如不显示
    if (protocol !== "openai" && protocol !== "anthropic") {
      notes.push(`服务商「${asText(entry.name) || id}」的协议暂不支持（${pkg || "未知"}），已跳过。`);
      continue;
    }

    const baseUrl = baseUrlOf(entry, options) || (builtin?.protocol === protocol ? builtin.baseUrl : "");
    const name = asText(entry.name) || builtin?.name || id;

    // 密钥优先级：provider 配置里的 apiKey（字面量或 {env:VAR}）→ auth.json
    const direct = configuredKey(options, entry);
    let key = direct.key;
    let keyFrom = direct.from;
    if (!key && keyFrom !== "env") {
      const fromAuth = authKey(authMap[id]);
      if (fromAuth) {
        key = fromAuth;
        keyFrom = "auth";
      }
    }

    // 没有地址才真的没法调；本机端点（Ollama / LM Studio）本来就不需要密钥
    if (!baseUrl) {
      notes.push(`服务商「${name}」没有可用的接口地址，已跳过。`);
      continue;
    }
    if (key) keys.set(id, key);
    providers.push({
      id,
      name,
      baseUrl,
      protocol,
      hasKey: Boolean(key),
      models: modelsOf(entry),
      keyFrom,
    });
  }

  // 有密钥、模型多的排在前面，方便默认选中
  providers.sort((left, right) => {
    if (left.hasKey !== right.hasKey) return left.hasKey ? -1 : 1;
    if (left.models.length !== right.models.length) return right.models.length - left.models.length;
    return left.name.localeCompare(right.name);
  });

  if (configPath && ids.size === 0) {
    notes.push("OpenCode 配置里还没有任何服务商：请先在 OpenChamber 的「设置 → 服务商」里添加。");
  }

  const defaultModel = asText(config?.model) || asText(config?.small_model);
  return { discovery: { providers, defaultModel, configPath, authPath, notes }, keys };
}

/** 服务商调用所需的端点信息（含密钥，只在服务侧使用）。 */
export type ProviderEndpoint = {
  name: string;
  baseUrl: string;
  apiKey: string;
  protocol: LlmProtocol;
};

/** 解析某个服务商的调用端点；服务商不存在时返回 null。 */
export function resolveProviderEndpoint(id: string): ProviderEndpoint | null {
  const target = id.trim();
  if (!target) return null;
  // 这里必须用最新快照：用户刚在 OpenChamber 里改了密钥就该立刻生效
  const current = snapshot(true);
  const provider = current.discovery.providers.find((item) => item.id === target);
  if (!provider) return null;
  return {
    name: provider.name,
    baseUrl: provider.baseUrl,
    apiKey: current.keys.get(target) ?? "",
    protocol: provider.protocol,
  };
}

/** 已知模型 id（配置里声明的），用于在线检测失败时兜底。 */
export function declaredModels(id: string): string[] {
  const { providers } = discoverProviders();
  return providers.find((item) => item.id === id.trim())?.models ?? [];
}
