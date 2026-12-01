import type { ServiceContext } from "../context";
import { HttpError } from "../http";
import { chat, listEndpointModels, listProviderModels, resolveEndpoint } from "../llm";
import { discoverProviders } from "../openchamber-providers";
import { readVariables, renderMessages, runPrompt } from "../minutes";
import { PROMPT_KINDS, type PromptKind } from "../settings";

/**
 * 纪要模型相关接口。
 *
 * 面板只送事实（逐字转写与会议背景），提示词与模型来源都取自后台配置，
 * 因此「换模型」「改提示词」都不需要动界面代码。模型来源有三种：
 * OpenChamber 服务商（复用 OpenCode 配置）、OpenChamber 内置模型（面板自己调宿主）、
 * 以及自定义 OpenAI 兼容端点。
 */

const isPromptKind = (value: string): value is PromptKind =>
  (PROMPT_KINDS as readonly string[]).includes(value);

function readKind(kind: string): PromptKind {
  if (!isPromptKind(kind)) throw HttpError.badRequest(`kind 只能是 ${PROMPT_KINDS.join(" / ")} 之一`);
  return kind;
}

/**
 * OpenChamber 里的服务商清单。
 *
 * 面板用它渲染「服务商」下拉：只有 id / 名称 / 地址 / 有没有密钥，密钥本体不出服务。
 */
export function getLlmProviders(query: URLSearchParams): unknown {
  const discovery = discoverProviders(query.get("refresh") === "1");
  return {
    ok: true,
    providers: discovery.providers,
    defaultModel: discovery.defaultModel,
    configPath: discovery.configPath,
    authPath: discovery.authPath,
    notes: discovery.notes,
  };
}

/** 按指定分段生成纪要内容：返回模型原始文本，JSON 解析由面板负责。 */
export async function postMinutesGenerate(ctx: ServiceContext, body: unknown): Promise<unknown> {
  const record = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const kind = readKind(typeof record.kind === "string" ? record.kind : "");
  const variables = readVariables(record.variables);
  const config = ctx.settings.llm;
  const text = await runPrompt(config, ctx.settings.prompts, kind, variables);
  return { ok: true, kind, model: config.model, source: config.source, text };
}

/**
 * 渲染一次提示词，返回 system / user。
 *
 * 面板要自己调用宿主 Small Model（`host.generate`）时先来这里取渲染结果，
 * 保证提示词拼装逻辑只有服务侧一套。
 */
export function postMinutesRender(ctx: ServiceContext, body: unknown): unknown {
  const record = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const kind = readKind(typeof record.kind === "string" ? record.kind : "");
  const variables = readVariables(record.variables);
  const messages = renderMessages(ctx.settings.prompts, kind, variables);
  return { ok: true, kind, ...messages };
}

/**
 * 模型 id 列表。
 *
 * 带 `provider` 参数时列 OpenChamber 服务商的模型（在线检测，失败回退配置里声明的）；
 * 不带时列后台配置的自定义端点。
 */
export async function getLlmModels(ctx: ServiceContext, query: URLSearchParams): Promise<unknown> {
  const providerId = (query.get("provider") ?? "").trim();
  if (providerId) {
    const models = await listProviderModels(providerId);
    return { ok: true, providerId, baseUrl: "", models };
  }
  const endpoint = resolveEndpoint(ctx.settings.llm);
  const models = await listEndpointModels(endpoint);
  return { ok: true, providerId: "", baseUrl: endpoint.baseUrl, models };
}

/** 连通性自检：发一句最小请求，确认来源、模型名与密钥都能用。 */
export async function postLlmTest(ctx: ServiceContext): Promise<unknown> {
  const endpoint = resolveEndpoint(ctx.settings.llm);
  const started = Date.now();
  const reply = await chat(endpoint, [{ role: "user", content: "请只回复：OK" }], 16);
  return {
    ok: true,
    model: endpoint.model,
    baseUrl: endpoint.baseUrl,
    source: ctx.settings.llm.source,
    label: endpoint.label,
    reply: reply.slice(0, 120),
    elapsedMs: Date.now() - started,
  };
}
