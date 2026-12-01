import { isHostReady } from "../openchamber/host";
import {
  LLM_SOURCES,
  loadServiceSettings,
  saveServiceSettings,
  type LlmServiceSettings,
  type LlmSource,
  type MinutesPrompts,
  type PromptKind,
  type PromptPair,
} from "../services/repository";

/**
 * 纪要模型与提示词（后台配置在面板侧的只读快照）。
 *
 * 配置本体存在本地服务的数据目录（service-config.json），
 * 与 `state/model-config`（录音与声纹配置的宿主扩展存储）各管一段：
 * 语音转文字仍在宿主的扩展存储里，纪要整理则跟着本地服务走，
 * 因为它由服务执行模型调用。
 *
 * 默认值必须与 `service/settings.ts` 保持一致：面板在读到服务配置之前
 * 也要能显示「未配置 / 已配置」，并且用户没改过时不至于把默认值覆盖掉。
 */

export const DEFAULT_LLM_SETTINGS: LlmServiceSettings = {
  // 默认优先用 OpenChamber 自己体系的服务商：用户在 OpenChamber 里配好就无需再填一份
  source: "openchamber",
  providerId: "",
  baseUrl: "http://192.168.71.70:11434/v1",
  model: "frob/qwen3.5-instruct:9b",
  apiKey: "",
  temperature: 0.2,
  maxOutputTokens: 2000,
  timeoutMs: 120000,
};

export const DEFAULT_PROMPTS: MinutesPrompts = {
  participants: {
    system: "你是会议纪要助手，只依据给定转写输出严格 JSON，不输出任何解释。",
    user: [
      "下面是一场会议的逐字转写。请只依据转写里真实出现的信息，整理出可以确认真实在场的发言人。",
      "{{context}}",
      "",
      "规则：",
      "1. 只输出转写中能确认出现的人，禁止编造姓名。",
      "2. {{speakerRule}}",
      "3. role 只能是：主持人、记录员、参与者、客户 之一；无法判断时填「参与者」。",
      "4. title 是职位或所属，转写里没有提到就填空字符串。",
      '5. 只输出 JSON：{"speakers":[{"name":"","title":"","role":""}]}',
      "",
      "逐字转写：",
      "{{transcript}}",
    ].join("\n"),
  },
  minutes: {
    system: "你是专业的会议纪要助手，只输出严格 JSON，不输出任何解释。",
    user: [
      "根据下面的会议逐字转写，整理这场会议的基本信息。",
      "{{context}}",
      "",
      "只输出 JSON：",
      '{"title":"20 字以内的会议标题","summary":"150 字以内的会议摘要，说明讨论了什么、得出什么结论","process":"会议过程：按时间先后分成 3~7 个大的过程步骤，一行一步，写成「1. 环节说明」，每步 40 字以内","conclusion":"关键结论，一行一条，最多 4 条；必须是字符串，不要用数组"}',
      "",
      "要求：内容必须来自转写；不确定的不要编造；使用简体中文；四个字段都必须是字符串。",
      // 会议过程是纪要的骨架：明确要求必须写出来，模型才不会省略这一项
      "summary 与 process 必须写出来；关键结论确实没有内容时填空字符串，不要编造。",
      "",
      "逐字转写：",
      "{{transcript}}",
    ].join("\n"),
  },
  process: {
    system: "你是专业的会议纪要助手，只输出严格 JSON，不输出任何解释。",
    user: [
      "根据下面的会议逐字转写，按时间先后把这场会议分成 3~7 个大的过程步骤。",
      "{{context}}",
      "",
      "只输出 JSON：",
      '{"process":"会议过程：一行一步，写成「1. 环节说明」，3~7 步，每步 40 字以内"}',
      "",
      "要求：步骤要覆盖整场会议从头到尾的时间先后顺序；内容必须来自转写，不要编造；使用简体中文。",
      "有转写内容时 process 不能为空。",
      "",
      "逐字转写：",
      "{{transcript}}",
    ].join("\n"),
  },
  todos: {
    system: "你是会议纪要助手，只依据给定转写输出严格 JSON，不输出任何解释。",
    user: [
      "根据下面的会议逐字转写，列出会上需要后续处理的事项（待办）。",
      "{{context}}",
      "",
      "只输出 JSON：",
      '{"todos":[{"title":"待办事项内容","owner":"待办人姓名，未提到则填空字符串","dueAt":"预期完成时间，未提到则填空字符串"}]}',
      "",
      "要求：最多 8 条；owner 无法确定就留空；dueAt 用转写里的说法（如「本周五」「下周一」），没提到就留空；使用简体中文。",
      "{{ownerRule}}",
      "",
      "逐字转写：",
      "{{transcript}}",
    ].join("\n"),
  },
};

const clonePrompts = (prompts: MinutesPrompts): MinutesPrompts => ({
  participants: { ...prompts.participants },
  minutes: { ...prompts.minutes },
  process: { ...prompts.process },
  todos: { ...prompts.todos },
});

const text = (value: unknown, fallback: string): string => (typeof value === "string" ? value : fallback);
const num = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

/**
 * 服务响应 → 合法模型配置。
 *
 * 旧版服务（扩展更新但进程没重启）返回的配置里没有 `llm` / `prompts`，
 * 缺字段就补默认值，别让界面拿到 `undefined` 后崩在 `.trim()` 上。
 */
function normalizeLlm(raw: unknown): LlmServiceSettings {
  const source = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const rawSource = source.source;
  return {
    source:
      typeof rawSource === "string" && (LLM_SOURCES as readonly string[]).includes(rawSource)
        ? (rawSource as LlmSource)
        : DEFAULT_LLM_SETTINGS.source,
    providerId: text(source.providerId, ""),
    baseUrl: text(source.baseUrl, DEFAULT_LLM_SETTINGS.baseUrl),
    model: text(source.model, DEFAULT_LLM_SETTINGS.model),
    apiKey: text(source.apiKey, ""),
    temperature: num(source.temperature, DEFAULT_LLM_SETTINGS.temperature),
    maxOutputTokens: num(source.maxOutputTokens, DEFAULT_LLM_SETTINGS.maxOutputTokens),
    timeoutMs: num(source.timeoutMs, DEFAULT_LLM_SETTINGS.timeoutMs),
  };
}

/**
 * 这份「摘要、过程与结论」提示词是不是旧版内置的。
 *
 * `process`（会议过程）是后来才加进结果里的字段：旧版提示词里没有它，模型也就不会
 * 输出这一项，纪要里会一直缺「会议过程」。这份提示词只要没提到 process / 过程，
 * 就当它是旧版留下的、按当前默认值显示（服务侧读配置时用的是同一条判断）。
 */
const isLegacyMinutesPrompt = (user: string): boolean => user.trim().length > 0 && !/process|过程/i.test(user);

function normalizePrompts(raw: unknown): MinutesPrompts {
  const source = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const pick = (kind: PromptKind) => {
    const entry = (typeof source[kind] === "object" && source[kind] !== null ? source[kind] : {}) as Record<string, unknown>;
    const fallback = DEFAULT_PROMPTS[kind];
    const user = text(entry.user, fallback.user);
    return {
      system: text(entry.system, fallback.system),
      user: kind === "minutes" && isLegacyMinutesPrompt(user) ? fallback.user : user,
    };
  };
  return { participants: pick("participants"), minutes: pick("minutes"), process: pick("process"), todos: pick("todos") };
}

let llm: LlmServiceSettings = { ...DEFAULT_LLM_SETTINGS };
let prompts: MinutesPrompts = clonePrompts(DEFAULT_PROMPTS);
const listeners = new Set<() => void>();

/** 当前纪要模型配置快照（只读副本）。 */
export const minutesLlm = (): LlmServiceSettings => ({ ...llm });
/** 当前提示词模板快照（只读副本）。 */
export const minutesPrompts = (): MinutesPrompts => clonePrompts(prompts);

export function subscribeMinutesConfig(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  for (const listener of listeners) listener();
}

/**
 * 纪要模型是否可用：按来源各看各的必填项。
 *
 * 「OpenChamber 服务商」还没选好时，生成会退回宿主的内置模型，
 * 因此宿主可用也算就绪——界面上的结论与真正跑的那条路保持一致。
 */
export const minutesLlmReady = (): boolean => {
  if (llm.source === "openchamber") {
    if (llm.providerId.trim() && llm.model.trim()) return true;
    return isHostReady();
  }
  if (llm.source === "host") return isHostReady();
  return Boolean(llm.baseUrl.trim() && llm.model.trim());
};

/** 录音页与预处理页展示用的摘要：`模型 · 来源`。 */
export const minutesLlmSummary = (): string => {
  if (llm.source === "host") return "OpenChamber 内置模型";
  if (llm.source === "openchamber") {
    const provider = llm.providerId.trim();
    return provider ? `${llm.model.trim() || "未选模型"} · ${provider}` : "";
  }
  return llm.model.trim() ? `${llm.model} · ${llm.baseUrl}` : "";
};

/** 读取服务侧配置；服务不可用时保留默认值（界面据此提示去启用本地服务）。 */
export async function loadMinutesConfig(): Promise<boolean> {
  try {
    const settings = await loadServiceSettings();
    llm = normalizeLlm(settings.llm);
    prompts = normalizePrompts(settings.prompts);
    notify();
    return true;
  } catch {
    return false;
  }
}

/** 写回服务侧配置；返回是否成功，并在成功后用服务端归一化结果刷新快照。 */
export async function saveMinutesConfig(patch: {
  llm?: Partial<LlmServiceSettings>;
  prompts?: Partial<Record<PromptKind, Partial<PromptPair>>>;
}): Promise<{ ok: true } | { ok: false; reason: unknown }> {
  try {
    const settings = await saveServiceSettings(patch);
    llm = normalizeLlm(settings.llm);
    prompts = normalizePrompts(settings.prompts);
    notify();
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: error };
  }
}
