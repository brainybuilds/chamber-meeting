import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * 服务自身的配置。
 *
 * - `allowLocalOrigins`：是否允许「本机网页」在不出示令牌的情况下直接访问数据库。
 *   面板由用户自己的 web 服务（如 `python -m http.server 8000`）托管时，
 *   页面拿不到令牌，这个开关就是让那条路径零配置可用的开关。默认关闭。
 * - `micRecorder` / `micDevice`：录音由本地服务执行（见 recorder.ts），
 *   这里保存用户对「用哪个录音程序」与「用哪个麦克风」的覆盖值。
 *   留空表示自动探测 / 系统默认输入；面板 iframe 拿不到麦克风，设备选择只能在这里配。
 * - `llm`：纪要整理用的大语言模型。服务按 OpenAI 兼容协议调用
 *   `${baseUrl}/chat/completions`，本机 Ollama（`http://host:11434/v1`）开箱可用。
 *   这里是「后台初始化参数」：默认值即指向本地 Ollama，面板只做可视化调整。
 * - `prompts`：AI 整理会议纪要的四段提示词（系统 + 用户），
 *   用户提示词支持 `{{transcript}}` 等占位符，全部可在面板里改。
 */

/* ---------------- 纪要模型 ---------------- */

/**
 * 纪要模型的来源。
 *
 * - `openchamber`：复用 OpenChamber「设置 → 服务商」里配好的服务商与密钥（首选）；
 * - `host`：用 OpenChamber 宿主的 Small Model（由面板调 `host.generate`，无需密钥）；
 * - `custom`：面板里手填的 OpenAI 兼容端点。
 */
export const LLM_SOURCES = ["openchamber", "host", "custom"] as const;
export type LlmSource = (typeof LLM_SOURCES)[number];

/** 纪要对话模型配置。前三个字段决定「用谁」：来源、服务商、模型。 */
export type LlmServiceConfig = {
  /** 模型来源：OpenChamber 服务商 / OpenChamber 内置模型 / 自定义端点。 */
  source: LlmSource;
  /** OpenChamber 服务商 id（`source` 为 openchamber 时使用）。 */
  providerId: string;
  /** 接口根地址，形如 `http://192.168.71.70:11434/v1`；填到 `/chat/completions` 也能被纠正。 */
  baseUrl: string;
  /** 模型名称；OpenChamber 服务商以 `/models` 或配置里声明的 id 为准。 */
  model: string;
  /** 访问密钥：自定义端点才用，本机 Ollama 通常留空。 */
  apiKey: string;
  /** 采样温度，0 - 2，越低越稳定。 */
  temperature: number;
  /** 单次生成的最大输出 token。 */
  maxOutputTokens: number;
  /** 单次请求超时（毫秒）。本地模型首包可能较慢，默认给足。 */
  timeoutMs: number;
};

/** 提示词分段：识别到会人员 / 摘要、过程与结论 / 会议过程 / 待办事项。 */
export const PROMPT_KINDS = ["participants", "minutes", "process", "todos"] as const;
export type PromptKind = (typeof PROMPT_KINDS)[number];

/** 一段提示词的「系统提示词 + 用户提示词」。 */
export type PromptPair = { system: string; user: string };

export type MinutesPrompts = Record<PromptKind, PromptPair>;

/** 用户提示词里可用的占位符，面板据此给出说明。 */
export const PROMPT_VARIABLES: Array<{ token: string; label: string }> = [
  { token: "{{context}}", label: "会议时间、地点与已知参会人" },
  { token: "{{transcript}}", label: "逐字转写正文（过长时保留首尾）" },
  { token: "{{title}}", label: "当前会议标题" },
  { token: "{{date}}", label: "会议时间" },
  { token: "{{location}}", label: "会议地点" },
  { token: "{{participants}}", label: "已知参会人姓名（顿号分隔）" },
  { token: "{{speakerRule}}", label: "发言人占位名规则（随是否做声纹分离变化）" },
  { token: "{{ownerRule}}", label: "待办人的可选范围" },
];

/**
 * 默认纪要模型来源：优先 OpenChamber 自己体系的服务商（用户在 OpenChamber 里配好就直接可用），
 * 拿不到时面板会退回宿主的 Small Model；自定义端点是最后一道兜底。
 */
export const DEFAULT_LLM_CONFIG: LlmServiceConfig = {
  source: "openchamber",
  providerId: "",
  baseUrl: "http://192.168.71.70:11434/v1",
  model: "frob/qwen3.5-instruct:9b",
  apiKey: "",
  temperature: 0.2,
  maxOutputTokens: 2000,
  timeoutMs: 120000,
};

/** 默认提示词：与旧版面板内置的提示词一致，只是把可变部分换成了占位符。 */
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
      // 示例里给带说明的占位值而不是空字符串：小模型会照抄示例，
      // 空字符串会让它交回一份「有字段没内容」的结果，等于没识别
      '5. 只输出 JSON：{"speakers":[{"name":"姓名","title":"职位或所属，未提到就填空字符串","role":"主持人/记录员/参与者/客户"}]}',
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
      // 待办本来就可能一条都没有：明确允许空数组，模型才不会为了凑数编造事项
      "会上没有需要后续处理的事项时，todos 直接返回空数组：{\"todos\":[]}",
      "{{ownerRule}}",
      "",
      "逐字转写：",
      "{{transcript}}",
    ].join("\n"),
  },
};

/* ---------------- 投递到 PIC ---------------- */

/**
 * 会议材料的去向：把整理好的会议记录投递到 PIC 的收件箱。
 *
 * PIC（个人智能管家，`D:\brainybuilds\pic`）把 `inbox/` 下的材料转成带来源的
 * 证据与知识。会议产物是「对话材料」，因此落到 `inbox/conversations/`——
 * PIC 自己的 `pic-scan` / `pic-watcher` 按目录名分派，这个目录下的文件按
 * conversation 处理。投递只是往 PIC 的输入目录放一份文件，入队与处理仍由 PIC
 * 按自己的节奏完成，两边不互相依赖。
 */
export type PicServiceConfig = {
  /** 会议内容确认、会议文件生成后，是否自动投递一份到 PIC 收件箱。 */
  autoDeliver: boolean;
  /**
   * PIC 仓库目录。
   *
   * 留空按默认位置推导：扩展住在工作区的 `extensions/` 下、PIC 与它并列，
   * 于是默认就是 `<工作区根>/pic`，不用写死绝对路径。填了就以它为准，
   * 可以填绝对路径，也可以填相对工作区根目录的路径。
   */
  repoDir: string;
};

export const DEFAULT_PIC_CONFIG: PicServiceConfig = {
  autoDeliver: true,
  repoDir: "",
};

export type ServiceSettings = {
  /** 允许本机来源（localhost / 127.0.0.1 / ::1）免令牌访问。 */
  allowLocalOrigins: boolean;
  /** 录音程序：留空自动探测；可填后端名（ffmpeg / sox / arecord）或可执行文件路径。 */
  micRecorder: string;
  /** 采集设备：Windows 填 dshow 设备名，macOS 填音频设备序号，Linux 填 pulse / alsa 设备名。 */
  micDevice: string;
  /** 纪要整理模型（后台初始化参数，默认指向本机 Ollama）。 */
  llm: LlmServiceConfig;
  /** 纪要整理的提示词模板。 */
  prompts: MinutesPrompts;
  /** 会议材料的去向（投递到 PIC）。 */
  pic: PicServiceConfig;
};

const DEFAULT_SETTINGS: ServiceSettings = {
  allowLocalOrigins: false,
  micRecorder: "",
  micDevice: "",
  llm: DEFAULT_LLM_CONFIG,
  prompts: DEFAULT_PROMPTS,
  pic: DEFAULT_PIC_CONFIG,
};

/** 配置文件放在数据目录里，跟着数据库一起走。 */
export const settingsPath = (dataDir: string): string => join(dataDir, "service-config.json");

/** 读取一个字符串字段：类型不符时回退到默认值。 */
const readText = (value: unknown, fallback: string): string => (typeof value === "string" ? value.trim() : fallback);

/** 读取一个数值字段：非法值回落默认，越界夹回区间。 */
const readNumber = (value: unknown, fallback: number, min: number, max: number): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

/** 外部数据 → 合法纪要模型配置。 */
function readLlm(raw: unknown): LlmServiceConfig {
  const source = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const llmSource = source.source;
  return {
    source:
      typeof llmSource === "string" && (LLM_SOURCES as readonly string[]).includes(llmSource)
        ? (llmSource as LlmSource)
        : DEFAULT_LLM_CONFIG.source,
    providerId: readText(source.providerId, DEFAULT_LLM_CONFIG.providerId),
    baseUrl: readText(source.baseUrl, DEFAULT_LLM_CONFIG.baseUrl),
    model: readText(source.model, DEFAULT_LLM_CONFIG.model),
    apiKey: readText(source.apiKey, DEFAULT_LLM_CONFIG.apiKey),
    temperature: readNumber(source.temperature, DEFAULT_LLM_CONFIG.temperature, 0, 2),
    maxOutputTokens: Math.round(readNumber(source.maxOutputTokens, DEFAULT_LLM_CONFIG.maxOutputTokens, 1, 32_000)),
    timeoutMs: Math.round(readNumber(source.timeoutMs, DEFAULT_LLM_CONFIG.timeoutMs, 1_000, 600_000)),
  };
}

/** 外部数据 → 合法 PIC 投递配置。 */
function readPic(raw: unknown): PicServiceConfig {
  const source = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  return {
    // 默认开启：目标目录不存在时服务会如实报错，而不是安静地什么都不做
    autoDeliver: source.autoDeliver !== false,
    repoDir: readText(source.repoDir, DEFAULT_PIC_CONFIG.repoDir).slice(0, 500),
  };
}

/**
 * 这份「摘要、过程与结论」提示词是不是旧版内置的。
 *
 * `process`（会议过程）是后来才加进结果里的字段：旧版提示词里根本没有它，模型也就
 * 不会输出这一项，纪要里会一直缺「会议过程」。因此只要这份提示词从头到尾都没提到
 * process / 过程，就说明它产不出会议过程，按当前默认值覆盖；用户自己写过过程的
 * 提示词一律原样保留。
 */
const isLegacyMinutesPrompt = (user: string): boolean => user.trim().length > 0 && !/process|过程/i.test(user);

/** 外部数据 → 合法提示词模板：缺哪段补哪段，绝不把整份配置判死。 */
function readPrompts(raw: unknown): MinutesPrompts {
  const source = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const pick = (kind: PromptKind): PromptPair => {
    const pair = source[kind];
    const entry = (typeof pair === "object" && pair !== null ? pair : {}) as Record<string, unknown>;
    const fallback = DEFAULT_PROMPTS[kind];
    // 空字符串是合法输入（用户主动清空），因此只在字段类型不对时才回落
    const user = typeof entry.user === "string" ? entry.user : fallback.user;
    return {
      system: typeof entry.system === "string" ? entry.system : fallback.system,
      user: kind === "minutes" && isLegacyMinutesPrompt(user) ? fallback.user : user,
    };
  };
  return {
    participants: pick("participants"),
    minutes: pick("minutes"),
    process: pick("process"),
    todos: pick("todos"),
  };
}

/** 读取配置；文件缺失或损坏时回到默认值，不让服务起不来。 */
export function readSettings(dataDir: string): ServiceSettings {
  const path = settingsPath(dataDir);
  if (!existsSync(path)) {
    return {
      ...DEFAULT_SETTINGS,
      llm: { ...DEFAULT_LLM_CONFIG },
      prompts: { ...DEFAULT_PROMPTS },
      pic: { ...DEFAULT_PIC_CONFIG },
    };
  }
  try {
    const raw = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
    return {
      allowLocalOrigins: raw?.allowLocalOrigins === true,
      micRecorder: readText(raw?.micRecorder, ""),
      micDevice: readText(raw?.micDevice, ""),
      llm: readLlm(raw?.llm),
      prompts: readPrompts(raw?.prompts),
      pic: readPic(raw?.pic),
    };
  } catch {
    return {
      ...DEFAULT_SETTINGS,
      llm: { ...DEFAULT_LLM_CONFIG },
      prompts: { ...DEFAULT_PROMPTS },
      pic: { ...DEFAULT_PIC_CONFIG },
    };
  }
}

/** 写入配置；失败时抛出，由调用方转成响应。 */
export function writeSettings(dataDir: string, settings: ServiceSettings): void {
  writeFileSync(settingsPath(dataDir), `${JSON.stringify(settings, null, 2)}\n`, "utf8");
}
