import { storageGet, storageSet } from "../openchamber/storage";
import { minutesLlmReady, minutesLlmSummary } from "./minutes-config";

/**
 * 后台管理里的录音与声纹配置（分层）。
 *
 * ```
 * 语音转文字（ASR）
 *   ├─ 模型来源 ── OpenChamber 系统语音录入 / 自定义识别服务
 *   ├─ 模式 ── 实时增量（Whisper）/ 真流式（R2T2）
 *   ├─ 驱动 ── 随模式变化的可选项（audio.cpp / llama.cpp 等）
 *   └─ 模型地址、模型文件路径、模型名称、语言、说话人区分、说话人分离接口
 * 声纹识别（声纹库管理）
 *   ├─ 声纹向量化接口
 *   └─ 两档相似度阈值（规范值 / 可能值）
 * 大语言模型（纪要整理）
 *   └─ 地址、模型名称、温度等全部在本地服务的配置里（见 state/minutes-config），
 *      这里只留一个「自动生成纪要」的开关
 * ```
 *
 * 配置本体存在宿主的扩展存储里（跟随所连接的服务器，卸载即删除）；
 * 密钥（API Key）不进这里，由 `contributes.integration` 的 token 托管。
 */

/* ---------------- 类型 ---------------- */

export type AsrMode = "incremental" | "streaming";
export type AsrDriverId = "whisper-cpp" | "audio-cpp" | "llama-cpp" | "crispasr";

/**
 * 识别模型来源。
 *
 * `system` 直接复用 OpenChamber「设置 → 语音」里选好的模型与服务地址，
 * 面板不再要求填地址；`custom` 保留原来的手填方式。
 */
export type AsrSource = "system" | "custom";

export type AsrConfig = {
  source: AsrSource;
  mode: AsrMode;
  driver: AsrDriverId;
  /** 模型服务地址（自定义来源时使用；系统来源下留作回退）。 */
  endpoint: string;
  /** 本地驱动的模型文件或目录。 */
  modelPath: string;
  modelName: string;
  language: string;
  /** 是否启用说话人分离与声纹识别。 */
  diarization: boolean;
  /**
   * 说话人分离接口（HTTP，形如 `http://host:8080`）。
   *
   * 识别服务的实时（WebSocket）端口只给文字，转写走这个 HTTP 端口
   * （`/v1/audio/transcriptions`）：服务侧按「哪一段是谁」逐轮送音频来换文字。
   */
  diarizeEndpoint: string;
  /**
   * 声纹向量化接口（HTTP，形如 `http://host:8090`）。
   *
   * 说话人由服务侧用这台独立部署的向量化服务（crispasrembed / FunASR CAM++）
   * 自己的向量聚类切分：滑窗换向量 → 聚类 → 连续同簇并成一轮。
   * 识别服务返回的 `speaker` 标签不可靠（实测一段两人对话只给一个标签），
   * 因此配了它就完全不用那套标签。
   *
   * 留空时退回识别服务自带的声纹与说话人标签（服务端带 `--diarize-embedder`）。
   */
  embedEndpoint: string;
  /**
   * 声纹识别规范值：相似度达到它才算「已匹配」。
   *
   * 与 `voiceprintPossible` 一起把识别出的发言人分成三档，
   * 「确认参与人」页的筛选项就按这两档阈值统计；
   * 服务侧切分说话人用的也是它（两段声音像到这个程度才算同一个人）。
   *
   * 数值与向量模型有关：默认值按 CAM++ 标定，换模型需要重新量一遍
   * （用向量化服务的 `/v1/audio/embeddings/verify` 比一批同人 / 不同人的音频）。
   */
  voiceprintAccept: number;
  /**
   * 声纹识别可能值：超过它但不到规范值算「待确认」——这一档默认也按「最像的人」认下
   * （确认页里默认选中，仅提示复核），低于它算「未识别」，要人工点名。
   */
  voiceprintPossible: number;
};

export type LlmConfig = {
  /** 录音结束后是否自动生成纪要（模型地址等在本地服务的配置里）。 */
  autoMinutes: boolean;
};

export type RecordingModelConfig = { asr: AsrConfig; llm: LlmConfig };

/** 下拉选项。 */
export type Choice = { id: string; label: string; hint?: string };

/** 面板内的配置入口，用于提示文案。 */
export const MODEL_CONFIG_LOCATION = "顶栏「后台管理」按钮（录音设置 / 纪要整理设置）";
/** API Key 由宿主的集成配置托管，不在面板里填写。 */
export const MODEL_SECRET_LOCATION = "OpenChamber 设置 → 集成 → 录音转写模型密钥";

/* ---------------- 选项表（层级来源） ---------------- */

/** 模型来源：系统语音录入优先，自定义服务保留给自建端点。 */
export const ASR_SOURCES: readonly Choice[] = [
  {
    id: "system",
    label: "OpenChamber 系统语音录入",
    hint: "读取 OpenChamber「设置 → 语音」里选好的模型，无需填写模型地址",
  },
  { id: "custom", label: "自定义识别服务", hint: "手动填写 vLLM Realtime 地址与模型" },
];

export const ASR_MODES: readonly Choice[] = [
  { id: "incremental", label: "实时增量（Whisper）", hint: "边说边出字，适合实时字幕" },
  { id: "streaming", label: "真流式（WebSocket）", hint: "长连接流式识别，边说边出字" },
];

/** 驱动按模式分层：切换模式后驱动下拉的可选项随之变化。 */
export const ASR_DRIVERS: Record<AsrMode, readonly Choice[]> = {
  incremental: [
    { id: "whisper-cpp", label: "whisper.cpp", hint: "本地 ggml 模型，增量解码" },
    { id: "audio-cpp", label: "audio.cpp", hint: "本地推理，支持音频缓冲" },
  ],
  streaming: [
    { id: "crispasr", label: "crispasr（vLLM Realtime）", hint: "JSON WebSocket，二进制 PCM 走 base64" },
    { id: "llama-cpp", label: "llama.cpp", hint: "本地流式服务，低延迟" },
  ],
};

/** 需要本地模型文件的驱动：决定「模型文件路径」是否出现。 */
export const ASR_LOCAL_DRIVERS: readonly AsrDriverId[] = ["whisper-cpp", "audio-cpp", "llama-cpp"];

export const ASR_LANGUAGES: readonly Choice[] = [
  { id: "zh", label: "中文（zh）" },
  { id: "en", label: "English（en）" },
  { id: "ja", label: "日本語（ja）" },
  { id: "auto", label: "自动检测" },
];

export const asrDriverOptions = (mode: AsrMode): readonly Choice[] => ASR_DRIVERS[mode] ?? [];

export const isLocalDriver = (driver: AsrDriverId): boolean => ASR_LOCAL_DRIVERS.includes(driver);

const labelOf = (choices: readonly Choice[], id: string): string => choices.find((choice) => choice.id === id)?.label ?? id;

export const asrModeLabel = (id: AsrMode): string => labelOf(ASR_MODES, id);
export const asrDriverLabel = (mode: AsrMode, id: AsrDriverId): string => labelOf(asrDriverOptions(mode), id);
export const asrSourceLabel = (id: AsrSource): string => labelOf(ASR_SOURCES, id);

/* ---------------- 默认值与快照 ---------------- */

export const DEFAULT_MODEL_CONFIG: RecordingModelConfig = {
  asr: {
    // 新装默认跟随 OpenChamber 的系统语音录入：模型与地址都由系统配置提供
    source: "system",
    mode: "streaming",
    driver: "crispasr",
    // 系统来源下不读这里；保留默认地址让切回「自定义」时仍有参照
    endpoint: "ws://192.168.71.71:8082/v1/realtime",
    modelPath: "",
    modelName: "",
    language: "zh",
    diarization: true,
    diarizeEndpoint: "http://192.168.71.71:8080",
    embedEndpoint: "http://192.168.71.81:8090",
    // CAM++ 是另一套模型：同人通常 0.6 以上、不同人 0.1~0.3，
    // 阈值因此与 titanet 时代（0.75 / 0.3）不同，换模型务必重新标定
    voiceprintAccept: 0.5,
    voiceprintPossible: 0.25,
  },
  llm: {
    autoMinutes: true,
  },
};

export const cloneModelConfig = (config: RecordingModelConfig): RecordingModelConfig => ({
  asr: { ...config.asr },
  llm: { ...config.llm },
});

let current: RecordingModelConfig = cloneModelConfig(DEFAULT_MODEL_CONFIG);
const listeners = new Set<() => void>();

/** 当前配置快照（只读副本）。 */
export const recordingModelConfig = (): RecordingModelConfig => cloneModelConfig(current);

export function subscribeModelConfig(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  for (const listener of listeners) listener();
}

/* ---------------- 就绪判断 ---------------- */

/**
 * 语音转文字是否可用。
 *
 * 系统来源只要求 OpenChamber 在跑（模型与地址由系统配置给出）；自定义来源
 * 仍按老规矩：地址、模型名称、模型文件至少填了一项。
 */
export const asrReady = (config: RecordingModelConfig = current): boolean =>
  config.asr.source === "system"
    ? true
    : Boolean(config.asr.endpoint || config.asr.modelName || config.asr.modelPath);

/**
 * 纪要整理是否可用。
 *
 * 纪要模型的地址与名称已移到本地服务的配置里（`state/minutes-config`），
 * 这里只做转发，让调用方不必关心配置存在哪一侧。
 */
export const llmReady = (): boolean => minutesLlmReady();

/** 语音转文字与纪要整理都配好了。 */
export const modelConfigReady = (): boolean => asrReady() && llmReady();

/* ---------------- 序列化与持久化 ---------------- */

const STORAGE_KEY = "recording-model-config";

/**
 * 配置结构版本。
 *
 * v1 → v2：默认驱动由 whisper.cpp 换成 crispasr 真流式端点。
 * v2 → v3：新增「说话人分离接口」，默认启用说话人分离与声纹识别。
 * v3 → v4：新增「声纹识别」的两档阈值（规范值 0.75 / 可能值 0.3）。
 * v4 → v5：新增「声纹向量化接口」，声纹改由 CAM++ 向量化服务给出，
 *          两档阈值随之按 CAM++ 重新标定（0.5 / 0.25）。
 * v5 → v6：纪要模型（地址、模型名称、温度）迁到本地服务的配置里，
 *          这里只保留「自动生成纪要」开关，旧字段读入时直接忽略。
 * v6 → v7：新增「模型来源」。老配置里填过地址/模型的仍按自定义来源走，
 *          没填过的改用 OpenChamber 系统语音录入，避免升级后反而不能用。
 * 旧数据若从未填过任何地址/模型，说明用户没配过，直接升级到当前默认值；
 * 填过的则原样保留，避免覆盖用户的显式配置——只有那两个还是旧默认值的阈值
 * 才会被换成新默认值（用户自己调过的数值不动）。
 */
const CONFIG_VERSION = 7;

const text = (value: unknown, fallback = ""): string => (typeof value === "string" ? value.trim() : fallback);
const bool = (value: unknown, fallback: boolean): boolean => (typeof value === "boolean" ? value : fallback);
const num = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;
/** 0 - 1 之间的比值：非法值回落默认，越界夹回区间。 */
const ratio = (value: unknown, fallback: number): number =>
  Math.min(1, Math.max(0, num(value, fallback)));

function pick<T extends string>(value: unknown, choices: readonly Choice[], fallback: T): T {
  return typeof value === "string" && choices.some((choice) => choice.id === value) ? (value as T) : fallback;
}

/** 外部（存储/表单）数据 → 合法配置：非法值回落到默认值。 */
export function normalizeModelConfig(raw: unknown): RecordingModelConfig {
  const source = (raw ?? {}) as { asr?: Record<string, unknown>; llm?: Record<string, unknown> };
  const asr = source.asr ?? {};
  const llm = source.llm ?? {};
  const mode = pick<AsrMode>(asr.mode, ASR_MODES, DEFAULT_MODEL_CONFIG.asr.mode);
  const drivers = asrDriverOptions(mode);
  return {
    asr: {
      source: pick<AsrSource>(asr.source, ASR_SOURCES, DEFAULT_MODEL_CONFIG.asr.source),
      mode,
      driver: pick<AsrDriverId>(asr.driver, drivers, (drivers[0]?.id ?? DEFAULT_MODEL_CONFIG.asr.driver) as AsrDriverId),
      endpoint: text(asr.endpoint),
      modelPath: text(asr.modelPath),
      modelName: text(asr.modelName),
      language: pick(asr.language, ASR_LANGUAGES, DEFAULT_MODEL_CONFIG.asr.language),
      diarization: bool(asr.diarization, DEFAULT_MODEL_CONFIG.asr.diarization),
      // 老配置里没有这个字段：用默认地址补齐；显式清空则尊重用户的清空
      diarizeEndpoint:
        asr.diarizeEndpoint === undefined
          ? DEFAULT_MODEL_CONFIG.asr.diarizeEndpoint
          : text(asr.diarizeEndpoint),
      // 同上：老配置里没有这个字段，用默认地址补齐；显式清空则尊重用户的清空
      embedEndpoint:
        asr.embedEndpoint === undefined ? DEFAULT_MODEL_CONFIG.asr.embedEndpoint : text(asr.embedEndpoint),
      // 声纹阈值是 0 - 1 的相似度：非法值回落默认，越界夹回区间
      voiceprintAccept: ratio(asr.voiceprintAccept, DEFAULT_MODEL_CONFIG.asr.voiceprintAccept),
      voiceprintPossible: ratio(asr.voiceprintPossible, DEFAULT_MODEL_CONFIG.asr.voiceprintPossible),
    },
    llm: {
      // 旧配置里的 provider / endpoint / model / temperature 到此失效，读入时忽略
      autoMinutes: bool(llm.autoMinutes, DEFAULT_MODEL_CONFIG.llm.autoMinutes),
    },
  };
}

/** v4 及更早的默认阈值：那时声纹由识别服务（titanet）给出。 */
const LEGACY_VOICEPRINT = { accept: 0.75, possible: 0.3 };

/**
 * 旧版本数据 → 当前配置。
 *
 * 两档阈值只在这两种情况下被换成 CAM++ 口径：整个语音转文字配置没填过
 * （视为没配过），或者阈值仍是旧默认值（说明用户没动过）。
 * 用户自己量出来的数值一律保留——把阈值改掉等于把已经认对的人改错。
 */
function upgradeConfig(raw: unknown): RecordingModelConfig {
  let stored = normalizeModelConfig(raw);
  const version = num((raw as { version?: unknown } | null)?.version, 1);
  if (version >= CONFIG_VERSION) return stored;
  const untouched = !stored.asr.endpoint && !stored.asr.modelName && !stored.asr.modelPath;
  if (untouched) return cloneModelConfig(DEFAULT_MODEL_CONFIG);
  // v6 及更早没有「模型来源」：配过识别服务的老用户继续走自定义，不擅自改行为
  if (version < 7) {
    stored = {
      asr: { ...stored.asr, source: "custom" },
      llm: { ...stored.llm },
    };
  }
  const legacy =
    stored.asr.voiceprintAccept === LEGACY_VOICEPRINT.accept &&
    stored.asr.voiceprintPossible === LEGACY_VOICEPRINT.possible;
  if (!legacy) return stored;
  return {
    asr: {
      ...stored.asr,
      voiceprintAccept: DEFAULT_MODEL_CONFIG.asr.voiceprintAccept,
      voiceprintPossible: DEFAULT_MODEL_CONFIG.asr.voiceprintPossible,
    },
    llm: { ...stored.llm },
  };
}

/** 读取宿主扩展存储中的配置；没有或读取失败时回到默认值。 */
export async function loadModelConfig(): Promise<void> {
  const raw = await storageGet(STORAGE_KEY);
  current = raw === undefined ? cloneModelConfig(DEFAULT_MODEL_CONFIG) : upgradeConfig(raw);
  notify();
}

/** 写入宿主扩展存储并更新内存快照；返回是否落盘成功。 */
export async function saveModelConfig(next: RecordingModelConfig): Promise<boolean> {
  const normalized = normalizeModelConfig(next);
  const ok = await storageSet(STORAGE_KEY, { version: CONFIG_VERSION, ...normalized });
  current = normalized;
  notify();
  return ok;
}

/* ---------------- 界面展示 ---------------- */

/** 录音页卡片用的摘要行；value 为空时标记 empty。 */
export function modelConfigRows(
  config: RecordingModelConfig = current,
): Array<{ key: string; value: string; empty: boolean }> {
  const llmText = minutesLlmSummary();
  const system = config.asr.source === "system";
  const rows: Array<[string, string]> = [["模型来源", asrSourceLabel(config.asr.source)]];
  // 系统来源下模式与驱动由 OpenChamber 的语音设置决定，显示出来只会误导
  if (!system) {
    rows.push(["转写模式", asrModeLabel(config.asr.mode)], ["转写驱动", asrDriverLabel(config.asr.mode, config.asr.driver)]);
  }
  rows.push(
    ["模型名称", system ? config.asr.modelName || "跟随系统语音录入" : config.asr.modelName],
    ["服务地址", system ? "由系统语音录入提供" : config.asr.endpoint],
    [
      "说话人分离",
      config.asr.diarization ? config.asr.diarizeEndpoint || "已启用但未填地址" : "未启用",
    ],
    [
      "声纹向量化",
      config.asr.diarization
        ? config.asr.embedEndpoint || "已启用但未填地址（用识别服务自带声纹）"
        : "未启用",
    ],
    ["纪要模型", llmText],
  );
  return rows.map(([key, value]) => ({ key, value: value || "未填写", empty: !value }));
}
