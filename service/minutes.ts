import { HttpError } from "./http";
import { chat, resolveEndpoint } from "./llm";
import type { LlmServiceConfig, MinutesPrompts, PromptKind } from "./settings";

/**
 * AI 整理会议纪要：模板渲染 + 模型调用。
 *
 * 提示词模板存在后台配置里（`settings.prompts`），面板只把「事实」送过来
 * （逐字转写、会议时间地点、已知参会人…），由这里拼成最终的 system / user 消息。
 * 这样调整提示词不需要改代码，改坏模板也不会把事实送错。
 */

/** 面板送来的事实变量。 */
export type MinutesVariables = {
  transcript: string;
  title: string;
  date: string;
  location: string;
  /** 已知参会人（名单里的人，不含录音识别的占位名）。 */
  participants: string[];
  /** 可选负责人范围：默认与已知参会人一致。 */
  ownerNames: string[];
  /** 这场会议是否已经做过声纹分离。 */
  separated: boolean;
};

const asText = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const asList = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(asText).filter(Boolean) : [];

/** 请求体 → 事实变量；字段缺失按空处理，转写为空直接拒绝。 */
export function readVariables(raw: unknown): MinutesVariables {
  const source = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const transcript = asText(source.transcript);
  if (!transcript) throw HttpError.badRequest("没有可用的逐字记录，无法整理纪要");
  const participants = asList(source.participants);
  return {
    transcript,
    title: asText(source.title),
    date: asText(source.date),
    location: asText(source.location),
    participants,
    ownerNames: asList(source.ownerNames).length ? asList(source.ownerNames) : participants,
    separated: source.separated === true,
  };
}

/** 会议背景信息：附在提示词里帮助模型对齐人名与待办。 */
function contextLines(variables: MinutesVariables): string {
  const lines = [`会议时间：${variables.date || "未知"}`];
  if (variables.location) lines.push(`会议地点：${variables.location}`);
  if (variables.participants.length) lines.push(`已知参会人：${variables.participants.join("、")}`);
  return lines.join("\n");
}

/** 发言人占位名规则：做过声纹分离时发言人由声纹负责，避免两套占位名撞车。 */
const speakerRule = (variables: MinutesVariables): string =>
  variables.separated
    ? "这场会议已经做了声纹分离（发言人由声纹标识），请只输出能确认姓名的人，不要输出「发言人 N」这类占位名。"
    : "听到有人说话但无法确定姓名时，用「发言人 1」「发言人 2」这样的占位名。";

/** 待办人的可选范围。 */
const ownerRule = (variables: MinutesVariables): string =>
  variables.ownerNames.length
    ? `可选负责人：${variables.ownerNames.join("、")}`
    : "当前没有已知参会人，owner 一律留空。";

/** 模板占位符 → 实际内容；未知占位符原样保留，方便用户看出自己写错了哪个。 */
export function renderPrompt(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g, (match, key: string) =>
    key in values ? values[key] : match,
  );
}

/** 把事实变量摊成占位符字典。 */
export function templateValues(variables: MinutesVariables): Record<string, string> {
  return {
    context: contextLines(variables),
    transcript: variables.transcript,
    title: variables.title || "未命名会议",
    date: variables.date,
    location: variables.location,
    participants: variables.participants.join("、"),
    speakerRule: speakerRule(variables),
    ownerRule: ownerRule(variables),
  };
}

/**
 * 按配置的模板渲染一对消息（system + user）。
 *
 * 面板要自己调用宿主 Small Model（`host.generate`）时用它取渲染结果，
 * 这样「提示词怎么拼」始终只有服务侧一套实现。
 */
export function renderMessages(
  prompts: MinutesPrompts,
  kind: PromptKind,
  variables: MinutesVariables,
): { system: string; user: string } {
  const pair = prompts[kind];
  if (!pair.user.trim()) throw HttpError.badRequest(`「${kind}」的用户提示词为空，请先在设置里补全`);
  return { system: pair.system, user: renderPrompt(pair.user, templateValues(variables)) };
}

/** 按配置的模板生成一次纪要内容，返回模型原始文本（JSON 解析交给调用方）。 */
export async function runPrompt(
  config: LlmServiceConfig,
  prompts: MinutesPrompts,
  kind: PromptKind,
  variables: MinutesVariables,
): Promise<string> {
  const endpoint = resolveEndpoint(config);
  const messages = renderMessages(prompts, kind, variables);
  return chat(endpoint, [
    { role: "system", content: messages.system },
    { role: "user", content: messages.user },
  ]);
}
