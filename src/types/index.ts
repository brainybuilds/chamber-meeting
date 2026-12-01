/** 人工确认步骤固定四步：录音 → 确认参与人 → 确认会议内容 → 获取会议文件。 */
export type StepId = "record" | "people" | "content" | "files";

/** 人工确认步骤的 id 顺序：向导进度按它前后比较（见 app/status）。 */
export const STEP_IDS = ["record", "people", "content", "files"] as const satisfies readonly StepId[];

/** 是不是人工确认步骤的 id：校验从记录库读回的进度值。 */
export const isStepId = (value: unknown): value is StepId =>
  typeof value === "string" && (STEP_IDS as readonly string[]).includes(value);

/**
 * 后台服务步骤（AI 处理）：穿插在四个确认步骤之间，各自是一页可查看的
 * AI 处理结果页，处理完成后自动进入它后面那个确认步骤。
 *
 * `audio` 在录音之后、确认参与人之前，`minutes` 在确认参与人之后、
 * 确认会议内容之前，`output` 在确认会议内容之后、获取会议文件之前。
 */
export type AiStageId = "audio" | "minutes" | "output";

/** 后台服务步骤文案：步骤条、AI 处理页与提示共用同一套措辞。 */
export const AI_STAGE_LABELS = {
  audio: "AI处理声音",
  minutes: "AI整理纪要",
  output: "AI生成文件",
} as const satisfies Record<AiStageId, string>;

export type AiStageLabel = (typeof AI_STAGE_LABELS)[AiStageId];

/** 后台服务步骤的执行顺序：与向导里的插入顺序一致。 */
export const AI_STAGE_ORDER: readonly AiStageId[] = ["audio", "minutes", "output"];

/** 向导里的一步：人工确认步骤，或后台 AI 服务步骤。 */
export type WizardStepId = StepId | AiStageId;

/**
 * 应用当前展示的视图：落地页 + 七个向导步骤（四步确认 + 三个 AI 服务步骤）
 * + 全部会议页 + 配置页。`meetings` 与 `settings` 由顶栏进入，不属于向导。
 */
export type ViewId = "start" | WizardStepId | "meetings" | "settings";

export type Role = "主持人" | "记录员" | "参与者" | "客户";

/** 参与人的来源，用于展示与筛选。 */
export type Source = "录音识别" | "手动添加" | "邀请";

export type Participant = {
  id: string;
  name: string;
  title: string;
  email: string;
  role: Role;
  confirmed: boolean;
  source: Source;
};

export type Recording = {
  id: string;
  name: string;
  durationMs: number;
  sizeBytes: number;
  createdAt: number;
  /** 演示模式下为 null，真实录音为 Blob URL。 */
  url: string | null;
  /** 现场录音还是上传的音频；归档时写入数据库。 */
  kind?: "recorded" | "uploaded";
  /** 音频是否已经写入本地数据目录。 */
  archived?: boolean;
  /**
   * 录音期间因识别服务追不上而跳过的音频时长（毫秒）。
   *
   * 大于 0 说明这次实时转写里有话音被跳过，逐字记录不完整，
   * 第二步必须按录音补做整段转写（见 ai-pipeline 的覆盖判断）。
   */
  liveGapMs?: number;
};

/** 待办事项：会上需要后续处理的一件事，含待办人与预期时间。 */
export type TodoItem = {
  id: string;
  title: string;
  confirmed: boolean;
  /** 待办人（人员目录 id）；AI 未能识别时留空。 */
  ownerId: string;
  /** 预期完成时间，保留自然语言写法（如「本周五」）；AI 未提到时留空。 */
  dueAt: string;
};

export type Segment = {
  id: string;
  at: number;
  speakerId: string;
  text: string;
  /** 该段对应的音频时长；实时识别按轮次记录，未知时省略。 */
  durationMs?: number;
};

/**
 * 逐字记录的来源，决定后续处理是否可信：
 * - `asr`：录音过程中由识别服务实时转写；
 * - `offline`：音频导入后由识别服务补转写；
 * - `demo`：未接入识别服务时的界面演示文本；
 * - `none`：还没有任何转写内容。
 */
export type TranscriptSource = "none" | "asr" | "offline" | "demo";

export type Anomaly = {
  id: string;
  title: string;
  body: string;
};

/** 当前会议的运行时状态，与页面生命周期无关。 */
export type MeetingState = {
  /** 会议 id：数据库主键，开机即固定，用于后续所有持久化写入。 */
  id: string;
  title: string;
  /** 会议标题是否已由 AI 识别或人工确认；未确认时展示为「标题：未确认」。 */
  titleConfirmed: boolean;
  /** 当前音频是否已由 AI 处理（逐字记录、摘要与结论已生成）。 */
  processed: boolean;
  /** 本次会议是否已保存到会议记录库（「完成并保存」）：步骤四的业务完成信号。 */
  saved: boolean;
  /**
   * 用户点过「下一步」的最后一个人工确认步骤；一次都没点过时为空。
   *
   * 人工步骤的内容齐了只说明「可以往下走」，用户没确认就不算走过去
   * （见 app/status 的 wizardStepPassed）：从「会议列表」打开这场会议时要停在
   * 还没点过「下一步」的那一步，而不是按会议资料直接跳到后面。它随会议一起落库。
   */
  progress: StepId | "";
  date: string;
  /** 会议时间是否已由人工确认：改过之后不再用录音时间窗覆盖这个默认值。 */
  dateConfirmed: boolean;
  location: string;
  summary: string;
  /** 会议过程：AI 归纳的整场会议经过，与摘要、结论并列。 */
  process: string;
  conclusion: string;
  participants: Participant[];
  todos: TodoItem[];
  recordings: Recording[];
  segments: Segment[];
  /** 逐字记录的来源，用于区分真实识别与演示文本。 */
  transcriptSource: TranscriptSource;
  /** 说话人分离识别出的发言人（含声纹匹配结果）；未做分离时为空。 */
  speakers: MeetingSpeaker[];
  /** 是否是界面演示数据：演示数据的任何改动都不写入本地数据库。 */
  demo: boolean;
  anomalies: Anomaly[];
};

/**
 * 进行中会议的「当前步骤」文案：与向导步骤条共用同一套措辞，
 * 历史记录用它替代笼统的「待处理」，直接说明这场会议停在哪一步。
 */
export const HISTORY_STEP_LABELS = {
  record: "录音",
  people: "确认参与人",
  content: "确认会议内容",
  files: "获取会议文件",
} as const satisfies Record<StepId, string>;

export type HistoryStepLabel = (typeof HISTORY_STEP_LABELS)[StepId];

export type HistoryStatus = "已完成" | "待确认" | "已归档" | HistoryStepLabel;

/** 发言人是怎么定下来的：声纹自动匹配 / 人工指定 / 尚未确定。 */
export type SpeakerMatch = "auto" | "manual" | "none";

/**
 * 会议发言人：说话人分离（diarization）给出的聚类，以及声纹库匹配的结果。
 *
 * 声纹向量本身留在本地服务里（面板只拿到维度与「有没有声纹」），
 * 匹配也由服务侧完成：这里展示的是「这段声音是谁、有多像、算不算定了」。
 */
export type MeetingSpeaker = {
  id: string;
  /** 识别服务给出的聚类标签，如 SPEAKER_00。 */
  label: string;
  /** 展示名：匹配到的姓名，或「发言人 1」。 */
  displayName: string;
  /** 归属到的人员目录 id（服务侧自动匹配或人工指定）。 */
  participantId: string | null;
  /** 与声纹库最佳匹配的余弦相似度；没有声纹时为 null。 */
  similarity: number | null;
  matchedBy: SpeakerMatch;
  /** 声纹模型标识（向量化服务给出的模型名）与维度。 */
  model: string;
  dim: number;
  /** 识别服务是否给出了声纹向量。 */
  hasEmbedding: boolean;
  /** 该发言人占用的逐字记录段数与累计说话时长。 */
  segmentCount: number;
  durationMs: number;
};

/** 声纹库条目：跨会议复用，按人归档。 */
export type Voiceprint = {
  id: string;
  participantId: string | null;
  name: string;
  model: string;
  dim: number;
  /** 累计学习到的样本数。 */
  samples: number;
  updatedAt: string;
};

/** 落地页「最近历史会议」条目。 */
export type HistoryMeeting = {
  id: string;
  title: string;
  /** 展示用会议时间：月日 + 时分（如「9月28日 23:12」），不带星期。 */
  date: string;
  location: string;
  durationMs: number;
  participantCount: number;
  todoCount: number;
  status: HistoryStatus;
};

/** Shell 传给页面的最小上下文：页面只负责展示与交互。 */
export type ViewContext = {
  /** 页面挂载容器，由 Shell 创建并在切换视图时清空。 */
  workspace: HTMLElement;
  /** 请求 Shell 切换到目标视图。 */
  go: (view: ViewId) => void;
  /** 会议标题变化后请求 Shell 重绘顶栏（名称与确认状态由 Shell 按业务状态渲染）。 */
  refreshTitle: () => void;
  /** 页面状态影响外壳（顶栏、步骤条、底部操作区）时，请求 Shell 重绘。 */
  refreshChrome: () => void;
};

export type ViewMount = (ctx: ViewContext) => void;
