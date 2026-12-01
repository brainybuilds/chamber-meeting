import { HostRequestError } from "@openchamber/sdk";
import { host, isHostReady } from "../openchamber/host";
import { describeServiceError, isServiceUsable } from "../openchamber/service";
import { MODEL_CONFIG_LOCATION } from "../state/model-config";
import { minutesLlm } from "../state/minutes-config";
import { state } from "../state/meeting";
import {
  generateMinutesText,
  loadLlmProviders,
  renderMinutesPrompt,
  type LlmProviderRecord,
  type LlmServiceSettings,
  type MinutesVariables,
  type PromptKind,
} from "./repository";

/**
 * 纪要相关的模型调用。
 *
 * 全部输入都来自本次会议真实的逐字记录；模型来源、服务商与提示词模板都存在本地服务的
 * 配置里（见 `service/settings.ts` 与 `service/minutes.ts`）。这里负责：
 * 从会议状态里取出「事实变量」→ 选定调用路径 → 把模型回复解析成业务对象。
 *
 * 调用路径按「模型来源」决定，优先用 OpenChamber 自己体系的服务商：
 * 1. OpenChamber 服务商（配置里选定的服务商有地址有密钥）→ 交本地服务直连；
 * 2. 拿不到服务商（或来源显式选成内置模型）→ 面板调宿主的 Small Model（`host.generate`）；
 * 3. 都没有 → 本地服务里的自定义端点。
 */

/** 送给模型的转写上限：太长会拖慢生成，也没必要。 */
const MAX_PROMPT_CHARS = 12_000;

export type IdentifiedPerson = { name: string; title: string; role: string };
export type MeetingMinutes = { title: string; summary: string; process: string; conclusion: string };
/** AI 抽取出的待办：事项内容、待办人与预期时间；认不出的一律留空。 */
export type IdentifiedTodo = { title: string; owner: string; dueAt: string };

/** 逐字记录正文；超过上限时保留开头与结尾，中间省略。 */
export function transcriptText(maxChars = MAX_PROMPT_CHARS): string {
  const text = state.segments
    .map((segment) => segment.text.trim())
    .filter(Boolean)
    .join("\n");
  if (text.length <= maxChars) return text;
  const head = Math.floor(maxChars * 0.6);
  const tail = maxChars - head;
  return `${text.slice(0, head)}\n……（中间省略）……\n${text.slice(-tail)}`;
}

/**
 * 模型能力是否可用；不可用时返回可直接展示给用户的原因。
 *
 * 拆成两步判断，避免把「没配模型」和「没开本地服务」混成一句含糊的失败。
 */
export function modelUnavailableReason(): string | null {
  const llm = minutesLlm();
  const serviceOk = isServiceUsable();

  /**
   * 宿主 Small Model 那条路的可用性。
   *
   * 提示词统一由本地服务渲染（模板只有一份实现），所以这条路同时要求本地服务在线。
   */
  const hostReason = (): string | null => {
    if (!isHostReady()) return "还没有连接 OpenChamber 宿主，内置模型不可用";
    if (!serviceOk) return "内置模型的提示词由本地服务渲染，请先在「设置 → 扩展」里允许「会议」使用本地服务";
    return null;
  };

  if (llm.source === "host") return hostReason();

  // 首选 OpenChamber 服务商：配好了就走服务商；还没配就退回宿主内置模型
  if (llm.source === "openchamber") {
    if (llm.providerId.trim() && llm.model.trim()) {
      return serviceOk ? null : "未连接本地服务，纪要模型不可用：请先在「设置 → 扩展」里允许「会议」使用本地服务";
    }
    if (!hostReason()) return null;
    return `还没有选择 OpenChamber 服务商与模型 · 配置入口：${MODEL_CONFIG_LOCATION}`;
  }

  if (!serviceOk) return "未连接本地服务，纪要模型不可用：请先在「设置 → 扩展」里允许「会议」使用本地服务";
  if (!llm.baseUrl.trim() || !llm.model.trim()) return `未配置纪要模型 · 配置入口：${MODEL_CONFIG_LOCATION}`;
  return null;
}

/** 逐字记录的真实字数。 */
export const transcriptChars = (): number => state.segments.reduce((sum, segment) => sum + segment.text.trim().length, 0);

/* ---------------- 调用路径：OpenChamber 服务商 / 宿主 Small Model / 自定义端点 ---------------- */

/**
 * OpenChamber 服务商清单的进程内缓存。
 *
 * 「模型来源 = OpenChamber」时要先知道服务商配没配好，才能决定走服务商还是退回宿主内置模型；
 * 这一步不该拖慢每次生成，因此在首次需要时读一次，之后复用（设置页会主动刷新）。
 */
let providersCache: Promise<LlmProviderRecord[]> | null = null;

function openchamberProviders(): Promise<LlmProviderRecord[]> {
  if (!providersCache) {
    providersCache = loadLlmProviders().then(
      (list) => list.providers,
      () => [] as LlmProviderRecord[],
    );
  }
  return providersCache;
}

/** 面板已经改过模型来源：清掉缓存，让下一次生成重新判断。 */
export const resetProviderCache = (): void => {
  providersCache = null;
};

/**
 * 配置里选定的服务商现在是否真的可用。
 *
 * 只要求「存在且有地址」：本机端点（Ollama / LM Studio）与部分网关不需要密钥，
 * 有没有密钥由服务侧真正调用时再判断。
 */
async function selectedProviderUsable(llm: LlmServiceSettings): Promise<boolean> {
  const id = llm.providerId.trim();
  if (!id || !llm.model.trim()) return false;
  const providers = await openchamberProviders();
  return providers.some((provider) => provider.id === id && Boolean(provider.baseUrl));
}

/** 这一次生成是否该交给宿主 Small Model。 */
async function prefersHost(llm: LlmServiceSettings): Promise<boolean> {
  // 独立访问（无宿主）时只能用本地服务
  if (!isHostReady()) return false;
  if (llm.source === "host") return true;
  if (llm.source === "custom") return false;
  // OpenChamber 服务商能用就用它，拿不到再退回宿主的 Small Model
  return !(await selectedProviderUsable(llm));
}

/** 宿主 Small Model 的输出上限（见 SDK：GUEST_GENERATE_OUTPUT_TOKENS_MAX）。 */
const HOST_MAX_OUTPUT_TOKENS = 4_000;

/** 经宿主 Small Model 生成一次内容；提示词仍由服务侧统一渲染。 */
async function generateViaHost(llm: LlmServiceSettings, kind: PromptKind, vars: MinutesVariables): Promise<string> {
  if (!host) throw new Error("未连接 OpenChamber 宿主");
  const rendered = await renderMinutesPrompt(kind, vars);
  const result = await host.generate({
    prompt: rendered.user,
    system: rendered.system || undefined,
    maxOutputTokens: Math.min(HOST_MAX_OUTPUT_TOKENS, Math.max(1, Math.round(llm.maxOutputTokens || 2_000))),
  });
  return result?.text ?? "";
}

/** 把宿主调用失败翻成可展示的一句话。 */
function describeHostError(error: unknown): string {
  if (error instanceof HostRequestError) {
    if (error.code === "NO_MODEL") {
      return "OpenChamber 还没有可用的 Small Model：请在 OpenChamber 设置里配置，或把模型来源改成 OpenChamber 服务商 / 自定义端点";
    }
    if (error.code === "MODEL_FAILED") return "OpenChamber 内置模型调用失败，可稍后重试或换用服务商";
    return `${error.code}: ${error.message}`;
  }
  return error instanceof Error && error.message ? error.message : String(error);
}

/** 交给本地服务生成（服务内部再按来源解析成 OpenChamber 服务商或自定义端点）。 */
async function generateViaService(kind: PromptKind, vars: MinutesVariables): Promise<string> {
  const result = await generateMinutesText(kind, vars);
  return result?.text ?? "";
}

/* ---------------- 与模型交互 ---------------- */

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

const asText = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/**
 * 多行字段：提示词要求返回字符串，但小模型偶尔给数组。
 * 两种都收下并统一成「一行一条」，避免整段结论被当成空值丢掉。
 */
const asLines = (value: unknown): string =>
  Array.isArray(value) ? value.map(asText).filter(Boolean).join("\n") : asText(value);

/**
 * 模型回复 → JSON 对象或数组。
 *
 * 不能简单地「取第一个括号到最后一个反括号」：小模型常在 JSON 前后写解释，
 * 解释里又带一个不成对的括号，那样截出来的片段根本没法解析。
 * 这里逐个找括号配对并真正解析一次，取第一段能解析成对象/数组的内容。
 */
function parseJsonReply(text: string): unknown | null {
  let best: unknown = null;
  let bestLength = 0;
  for (let start = 0; start < text.length; start += 1) {
    const open = text[start];
    if (open !== "{" && open !== "[") continue;
    const end = matchBracket(text, start);
    if (end < 0) continue;
    const slice = text.slice(start, end + 1);
    // 思考过程里常出现 `[1]`「第 {2} 步」这类能解析的碎片，取最长的一段，
    // 真正的结果总比这些碎片长
    if (slice.length <= bestLength) continue;
    try {
      const value = JSON.parse(slice) as unknown;
      if (typeof value === "object" && value !== null) {
        best = value;
        bestLength = slice.length;
      }
    } catch {
      // 这一段不是合法 JSON（例如正文里的括号）：继续往后找
    }
  }
  return best;
}

/** 找到 `start` 处括号配对的收尾位置；字符串内容里的括号不算数。 */
function matchBracket(text: string, start: number): number {
  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === "{" || char === "[") {
      stack.push(char);
      continue;
    }
    if (char !== "}" && char !== "]") continue;
    stack.pop();
    if (!stack.length) return index;
  }
  return -1;
}

/** 已知参会人：不含录音识别的占位名，避免提示词里混进「发言人 1」。 */
const knownParticipants = (): string[] =>
  state.participants.filter((person) => person.source !== "录音识别").map((person) => person.name).filter(Boolean);

/** 会议背景事实，交给服务按模板拼进提示词。 */
function variables(ownerNames: string[] = []): MinutesVariables {
  return {
    transcript: transcriptText(),
    title: state.title,
    date: state.date,
    location: state.location,
    participants: knownParticipants(),
    ownerNames,
    separated: state.speakers.length > 0,
  };
}

/**
 * 让后台配置的模型按模板生成并解析 JSON。
 *
 * 调用失败（服务没起来、地址不通、模型报错）直接抛出可展示的原因，
 * 不再折叠成一句「没有返回」——那会让用户无法判断该修哪一处。
 */
async function generateJson(kind: PromptKind, vars: MinutesVariables): Promise<unknown> {
  const llm = minutesLlm();
  const useHost = await prefersHost(llm);
  let text = "";
  try {
    text = useHost ? await generateViaHost(llm, kind, vars) : await generateViaService(kind, vars);
  } catch (error) {
    // 退回顺序：宿主内置模型拿不到 → 服务商 → 自定义端点。
    // 显式把来源选成「内置模型」时不做退回，按其结果如实报错。
    const canFallback = useHost && llm.source !== "host" && isServiceUsable();
    if (!canFallback) {
      throw new Error(`纪要模型调用失败：${useHost ? describeHostError(error) : describeServiceError(error)}`);
    }
    try {
      text = await generateViaService(kind, vars);
    } catch (fallbackError) {
      throw new Error(
        `纪要模型调用失败：${describeHostError(error)}；退回本地服务也失败：${describeServiceError(fallbackError)}`,
      );
    }
  }
  const payload = parseJsonReply(text);
  if (payload === null) {
    // 把模型原文带出来：用户一眼能分清是「压根没输出 JSON」还是「输出了别的格式」
    const hint = /[{[]/.test(text)
      ? "纪要模型返回的内容里没有可解析的 JSON，可在设置里把提示词的要求写得更明确后重试"
      : "纪要模型没有按 JSON 返回内容";
    throw new Error(`${hint}：${text.slice(0, 120) || "（空回复）"}`);
  }
  return payload;
}

/**
 * 从模型回复里取列表。
 *
 * 只认一个字段名太脆：小模型把 `speakers` 写成 `participants`、或直接甩出一个数组，
 * 都会让整段回复被当成「没返回可用的内容」而白跑一次。这里把常见写法都收下。
 */
function listFrom(payload: unknown, keys: readonly string[]): unknown[] | null {
  if (Array.isArray(payload)) return payload;
  const record = asRecord(payload);
  if (!record) return null;
  for (const key of keys) {
    const value = record[key];
    if (Array.isArray(value)) return value;
  }
  return null;
}

/** 发言人列表可能出现的字段名。 */
const SPEAKER_KEYS = ["speakers", "participants", "people", "attendees", "members", "list"] as const;
/** 待办列表可能出现的字段名。 */
const TODO_KEYS = ["todos", "items", "list"] as const;

/* ---------------- 识别到会人员 ---------------- */

/**
 * 只依据真实转写识别发言人。
 *
 * 返回值有三种含义：`null` 表示没有可识别的转写；空数组表示模型按格式返回了、
 * 但没从转写里认出可确认的姓名（这是合法结论，不是失败）；其余是识别到的人。
 * 模型连格式都没对上时抛错，并带上它实际返回的内容，方便判断该改提示词还是换模型。
 */
export async function extractParticipants(): Promise<IdentifiedPerson[] | null> {
  const vars = variables();
  if (!vars.transcript) return null;
  const payload = await generateJson("participants", vars);

  const list = listFrom(payload, SPEAKER_KEYS);
  if (!list) {
    throw new Error(`纪要模型没有按约定返回发言人列表：${JSON.stringify(payload).slice(0, 120)}`);
  }
  const people: IdentifiedPerson[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const person = asPerson(item);
    // 同一个人被模型写两遍时只留一条，名单里也就不会出现重名
    if (!person || seen.has(person.name)) continue;
    seen.add(person.name);
    people.push(person);
  }
  return people;
}

/** 列表里的一项 → 发言人；认不出姓名（例如模型照抄了空模板）时返回 null。 */
function asPerson(item: unknown): IdentifiedPerson | null {
  // 模型偶尔只给字符串数组：["张三", "李四"]
  if (typeof item === "string") {
    const name = item.trim();
    return name ? { name, title: "", role: "" } : null;
  }
  const entry = asRecord(item);
  if (!entry) return null;
  const name = asText(entry.name) || asText(entry.speaker) || asText(entry.person);
  if (!name) return null;
  return { name, title: asText(entry.title), role: asText(entry.role) };
}

/* ---------------- 摘要、过程与结论 ---------------- */

/**
 * 摘要、过程与结论。
 *
 * 只有模型什么都没给（四个字段全空）才算拿不到结果：关键结论本来就可能一条都没有，
 * 只要有标题、摘要或过程，这一步就算跑通了。
 *
 * 会议过程是纪要的骨架（有内容就该有过程），模型把它压缩掉或整段漏掉时，
 * 用专门那段提示词再要一次（见 generateProcess）。
 */
export async function generateMinutes(): Promise<MeetingMinutes | null> {
  const vars = variables();
  if (!vars.transcript) return null;
  const payload = await generateJson("minutes", vars);

  const record = asRecord(payload);
  if (!record) return null;
  const title = asText(record.title);
  const summary = asText(record.summary);
  // 过程与结论都可能被模型写成数组（一行一步 / 一条）：两种写法都收下，
  // 否则整段过程会被当成空值丢掉
  let process = asLines(record.process);
  const conclusion = asLines(record.conclusion);
  if (!title && !summary && !process && !conclusion) return null;
  if (!process) process = await generateProcess(vars).catch(() => "");
  return { title, summary, process, conclusion };
}

/**
 * 单独要一次会议过程：按时间先后分成 3~7 个大的过程步骤。
 *
 * 摘要、过程与结论挤在同一条提示词里时，小模型经常把过程压成一句话、甚至整段丢掉。
 * 这一段只问过程，拿到的内容更稳；补不上也只是少这一段，不影响摘要与结论。
 */
async function generateProcess(vars: MinutesVariables): Promise<string> {
  const payload = await generateJson("process", vars);
  const record = asRecord(payload);
  return record ? asLines(record.process) : "";
}

/* ---------------- 待办事项 ---------------- */

/**
 * 抽取待办事项。
 *
 * 待办是可以为空的：会议本来就可能没有需要后续跟进的事项，模型返回空列表
 * （或没给出这个字段）都算合法结论，只有拿不到转写时才返回 `null`。
 */
export async function extractTodos(): Promise<IdentifiedTodo[] | null> {
  // 待办人可以从全体名单里选（含录音识别补进来的人）
  const names = state.participants.map((person) => person.name).filter(Boolean);
  const vars = variables(names);
  if (!vars.transcript) return null;
  const payload = await generateJson("todos", vars);

  const todos: IdentifiedTodo[] = [];
  for (const item of listFrom(payload, TODO_KEYS) ?? []) {
    // 模型偶尔只给字符串数组：["周五前给出报价"]
    if (typeof item === "string") {
      const title = item.trim();
      if (title) todos.push({ title, owner: "", dueAt: "" });
      continue;
    }
    const entry = asRecord(item);
    if (!entry) continue;
    const title = asText(entry.title);
    if (!title) continue;
    // 待办人与预期时间认不出来就留空，由人工补充
    todos.push({ title, owner: asText(entry.owner), dueAt: asText(entry.dueAt) });
  }
  return todos;
}
