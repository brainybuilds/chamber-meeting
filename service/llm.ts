import { HttpError } from "./http";
import { anthropicBase, declaredModels, resolveProviderEndpoint, type LlmProtocol } from "./openchamber-providers";
import type { LlmServiceConfig } from "./settings";

/**
 * 纪要模型客户端：OpenAI 兼容的 `/chat/completions` 与 Anthropic 的 `/v1/messages`。
 *
 * 面板不直接访问模型服务（sandbox iframe 里也访问不到本机地址），一律经本地服务转发，
 * 这样地址、密钥与超时都留在后台配置里。模型可以来自两处：
 * - OpenChamber 服务商：复用用户在 OpenChamber「设置 → 服务商」里配好的服务商与密钥
 *   （实际存在 OpenCode 的 config / auth 里，见 openchamber-providers.ts）；
 * - 自定义端点：面板里手填的 OpenAI 兼容地址与密钥。
 */

/** 单条消息。 */
export type ChatMessage = { role: "system" | "user"; content: string };

/** 一次调用所需的全部端点信息（已解析出地址与密钥）。 */
export type LlmEndpoint = {
  /** 面向界面的来源说明，如 `OpenChamber · 校内网关`。 */
  label: string;
  baseUrl: string;
  apiKey: string;
  protocol: LlmProtocol;
  model: string;
  temperature: number;
  maxOutputTokens: number;
  timeoutMs: number;
};

/**
 * 把用户填的地址规范化成接口根。
 *
 * 三种常见填法都要能用：`http://host:11434`、`http://host:11434/v1`、
 * 以及直接粘贴 `http://host:11434/v1/models` 或 `.../chat/completions`。
 */
export function normalizeBaseUrl(raw: string): string {
  return raw
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/chat\/completions$/, "")
    .replace(/\/models$/, "")
    .replace(/\/+$/, "");
}

/**
 * 配置 → 可调用端点。
 *
 * 未配置或服务商不可用时抛出可直接展示的错误，而不是等请求发出去才失败。
 * `source === "host"` 由面板直接调用宿主（host.generate），不该走到这里。
 */
export function resolveEndpoint(llm: LlmServiceConfig): LlmEndpoint {
  if (llm.source === "host") {
    throw HttpError.badRequest("当前纪要模型来源是 OpenChamber 内置模型，由面板直接请求宿主，不经本地服务");
  }

  if (llm.source === "openchamber") {
    const providerId = llm.providerId.trim();
    if (!providerId) throw HttpError.badRequest("还没有选择 OpenChamber 服务商，请在「纪要整理设置」里选择");
    const provider = resolveProviderEndpoint(providerId);
    if (!provider) {
      throw HttpError.badRequest(
        `OpenChamber 服务商「${providerId}」不可用：请确认已在 OpenChamber 的「设置 → 服务商」里配置好地址与密钥`,
      );
    }
    // 本机端点（Ollama / LM Studio）与部分网关本来就不需要密钥，这里不拦
    const model = llm.model.trim();
    if (!model) throw HttpError.badRequest(`还没有为服务商「${provider.name}」选择模型`);
    return {
      label: `OpenChamber · ${provider.name}`,
      baseUrl: provider.baseUrl,
      apiKey: provider.apiKey,
      protocol: provider.protocol,
      model,
      temperature: llm.temperature,
      maxOutputTokens: llm.maxOutputTokens,
      timeoutMs: llm.timeoutMs,
    };
  }

  const baseUrl = normalizeBaseUrl(llm.baseUrl);
  if (!baseUrl) throw HttpError.badRequest("还没有配置纪要模型的接口地址");
  const model = llm.model.trim();
  if (!model) throw HttpError.badRequest("还没有配置纪要模型的名称");
  return {
    label: "自定义端点",
    baseUrl,
    apiKey: llm.apiKey.trim(),
    protocol: "openai",
    model,
    temperature: llm.temperature,
    maxOutputTokens: llm.maxOutputTokens,
    timeoutMs: llm.timeoutMs,
  };
}

/** 按协议给出调用地址。 */
const chatUrl = (endpoint: LlmEndpoint): string =>
  endpoint.protocol === "anthropic"
    ? `${anthropicBase(endpoint.baseUrl)}/v1/messages`
    : `${endpoint.baseUrl}/chat/completions`;

/** 按协议给出模型列表地址。 */
const modelsUrl = (endpoint: LlmEndpoint): string =>
  endpoint.protocol === "anthropic" ? `${anthropicBase(endpoint.baseUrl)}/v1/models` : `${endpoint.baseUrl}/models`;

/** 请求头：只有填了密钥才带鉴权，避免本地服务收到无意义的空令牌。 */
function headers(endpoint: LlmEndpoint): Record<string, string> {
  const result: Record<string, string> = { "content-type": "application/json" };
  const key = endpoint.apiKey.trim();
  if (!key) return result;
  if (endpoint.protocol === "anthropic") {
    // Anthropic 用 x-api-key，并强制要求 api-version
    result["x-api-key"] = key;
    result["anthropic-version"] = "2023-06-01";
    return result;
  }
  result.authorization = `Bearer ${key}`;
  return result;
}

/** 发起一次请求并把响应解析成 JSON；失败时给出可直接展示的原因。 */
async function request(endpoint: LlmEndpoint, url: string, init: RequestInit, label: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: { ...headers(endpoint), ...(init.headers as Record<string, string> | undefined) },
      signal: AbortSignal.timeout(Math.min(600_000, Math.max(5_000, endpoint.timeoutMs))),
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new HttpError(502, "LLM_UNREACHABLE", `${label}失败：连不上 ${url}（${detail}）`);
  }
  const text = await response.text();
  if (!response.ok) {
    const detail = text.replace(/\s+/g, " ").trim().slice(0, 300);
    throw new HttpError(502, "LLM_HTTP_ERROR", `${label}失败：${url} 返回 ${response.status}${detail ? ` · ${detail}` : ""}`);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new HttpError(502, "LLM_BAD_RESPONSE", `${label}失败：${url} 返回了无法解析的响应`);
  }
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;

/** 从 Anthropic 的响应里取正文：`content` 数组里拼接所有 text 块。 */
function anthropicText(payload: unknown): string {
  const content = asRecord(payload)?.content;
  if (!Array.isArray(content)) return "";
  return content
    .map((block) => {
      const record = asRecord(block);
      return record && record.type === "text" && typeof record.text === "string" ? record.text : "";
    })
    .join("")
    .trim();
}

/** 取回复正文；空回复按失败处理，否则上层只会得到一句含糊的「模型没返回」。 */
export async function chat(
  endpoint: LlmEndpoint,
  messages: ChatMessage[],
  maxOutputTokens?: number,
): Promise<string> {
  const maxTokens = maxOutputTokens ?? endpoint.maxOutputTokens;

  if (endpoint.protocol === "anthropic") {
    const system = messages.filter((item) => item.role === "system").map((item) => item.content).join("\n\n");
    const turns = messages.filter((item) => item.role !== "system").map((item) => ({ role: "user", content: item.content }));
    if (!turns.length) turns.push({ role: "user", content: " " });
    const payload = await request(
      endpoint,
      chatUrl(endpoint),
      {
        method: "POST",
        body: JSON.stringify({
          model: endpoint.model,
          system: system || undefined,
          messages: turns,
          temperature: endpoint.temperature,
          max_tokens: maxTokens,
        }),
      },
      "调用纪要模型",
    );
    const text = anthropicText(payload);
    if (!text) throw new HttpError(502, "LLM_EMPTY", "纪要模型返回了空内容");
    return text;
  }

  const payload = await request(
    endpoint,
    chatUrl(endpoint),
    {
      method: "POST",
      body: JSON.stringify({
        model: endpoint.model,
        messages,
        temperature: endpoint.temperature,
        max_tokens: maxTokens,
        stream: false,
      }),
    },
    "调用纪要模型",
  );
  const choices = asRecord(payload)?.choices;
  if (!Array.isArray(choices) || !choices.length) {
    throw new HttpError(502, "LLM_EMPTY", "纪要模型没有返回任何候选结果");
  }
  const content = asRecord(asRecord(choices[0])?.message)?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new HttpError(502, "LLM_EMPTY", "纪要模型返回了空内容");
  }
  return content.trim();
}

/** 在线列出端点上的模型 id；不支持或失败时由调用方决定是否回退到配置里声明的模型。 */
export async function listEndpointModels(endpoint: LlmEndpoint): Promise<string[]> {
  const payload = await request(endpoint, modelsUrl(endpoint), { method: "GET" }, "读取模型列表");
  const data = (asRecord(payload)?.data ?? asRecord(payload)?.models) as unknown;
  if (!Array.isArray(data)) return [];
  return data
    .map((item) => {
      const record = asRecord(item);
      const id = typeof item === "string" ? item : record?.id ?? record?.name;
      return typeof id === "string" ? id.trim() : "";
    })
    .filter(Boolean);
}

/** OpenChamber 服务商：在线检测模型，失败时回退到配置里声明的模型。 */
export async function listProviderModels(providerId: string): Promise<string[]> {
  const provider = resolveProviderEndpoint(providerId);
  if (!provider) return [];
  const endpoint: LlmEndpoint = {
    label: `OpenChamber · ${provider.name}`,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    protocol: provider.protocol,
    model: "",
    temperature: 0,
    maxOutputTokens: 128,
    timeoutMs: 20_000,
  };
  try {
    const models = await listEndpointModels(endpoint);
    if (models.length) return models;
  } catch {
    /* 部分服务商没有 /models：回退到配置里声明的模型 */
  }
  return declaredModels(providerId);
}
