import { isServiceUsable, serviceRequest } from "../openchamber/service";
import { base64ToBytes } from "../utils/audio";
import { blobToBase64 } from "../utils/download";
import type {
  MeetingDetail,
  MeetingListItem,
  MeetingPatch,
  MeetingRecord,
  ParticipantPatch,
  ParticipantRecord,
  ProcessingRunRecord,
  RecordingRecord,
  SegmentPatch,
  SegmentRecord,
  ServiceStatusRecord,
  TodoPatch,
  TodoRecord,
} from "../types/persistence";

/**
 * 业务数据仓库：面板访问本地数据库与文件系统的唯一入口。
 *
 * 页面与流水线只调用这里的函数，不直接拼接口路径、不关心分片与分页；
 * 需要分批的地方（逐字记录、音频文件）在这里完成，并对上层反馈真实进度。
 */

/** 单批逐字记录条数：受宿主请求体上限（约 64k 字符）约束。 */
export const SEGMENT_BATCH_SIZE = 150;

export const serviceReady = (): boolean => isServiceUsable();

/* ---------------- 状态 ---------------- */

export const loadServiceStatus = (): Promise<ServiceStatusRecord> =>
  serviceRequest<ServiceStatusRecord>("GET", "/status");

/**
 * 独立访问信息。
 *
 * `panelUrl` 是由本地服务托管的页面地址：浏览器直接打开它，
 * 既能拿到麦克风，也能同源读写本地数据库。
 */
export type AccessInfo = {
  port: number;
  origin: string;
  panelUrl: string;
  dataDir: string;
  dbPath: string;
  sqliteAvailable: boolean;
  /** 用自建 web 服务托管面板时，拼在面板地址后面的接入参数。 */
  attachQuery: string;
  /** 固定端口上的面板地址（长期可用、可收藏）。 */
  localPanelUrl: string;
  localPortBound: boolean;
};

export const loadAccessInfo = (): Promise<AccessInfo> => serviceRequest<AccessInfo>("GET", "/access");

/**
 * 纪要模型来源。
 *
 * - `openchamber`：复用 OpenChamber「设置 → 服务商」里配好的服务商与密钥（首选）；
 * - `host`：用 OpenChamber 宿主的 Small Model（面板调 `host.generate`，无需密钥）；
 * - `custom`：面板里手填的 OpenAI 兼容端点。
 */
export const LLM_SOURCES = ["openchamber", "host", "custom"] as const;
export type LlmSource = (typeof LLM_SOURCES)[number];

/** 纪要整理模型（后台配置；默认优先用 OpenChamber 自己体系的服务商）。 */
export type LlmServiceSettings = {
  /** 模型来源。 */
  source: LlmSource;
  /** OpenChamber 服务商 id（`source` 为 openchamber 时使用）。 */
  providerId: string;
  /** 自定义端点的接口根地址，形如 `http://192.168.71.70:11434/v1`。 */
  baseUrl: string;
  /** 模型名称；OpenChamber 服务商以 `/models` 或配置里声明的 id 为准。 */
  model: string;
  /** 自定义端点的密钥：本机 Ollama 通常留空。 */
  apiKey: string;
  temperature: number;
  maxOutputTokens: number;
  timeoutMs: number;
};

/** OpenChamber 里的一个服务商（密钥本体不出服务，只给「有没有」）。 */
export type LlmProviderRecord = {
  id: string;
  name: string;
  baseUrl: string;
  protocol: "openai" | "anthropic";
  hasKey: boolean;
  /** 配置里声明的模型 id（可能为空，靠「检测模型」在线拉取）。 */
  models: string[];
  keyFrom: "config" | "env" | "auth" | "";
};

export type LlmProviderList = {
  providers: LlmProviderRecord[];
  /** config 里的默认模型，形如 `provider/model`。 */
  defaultModel: string;
  configPath: string;
  authPath: string;
  notes: string[];
};

/** 一段提示词的「系统提示词 + 用户提示词」。 */
export type PromptPair = { system: string; user: string };

/** 提示词分段：识别到会人员 / 摘要、过程与结论 / 会议过程 / 待办事项。 */
export type PromptKind = "participants" | "minutes" | "process" | "todos";
export type MinutesPrompts = Record<PromptKind, PromptPair>;

export const PROMPT_KINDS: readonly PromptKind[] = ["participants", "minutes", "process", "todos"];

export const PROMPT_KIND_LABELS: Record<PromptKind, string> = {
  participants: "识别到会人员",
  minutes: "摘要、过程与结论",
  // 会议过程单独一段：摘要那一段里模型常把它省掉，缺了再用这段补一次
  process: "会议过程",
  todos: "待办事项",
};

/** 送进提示词模板的事实变量：模板渲染在服务侧完成。 */
export type MinutesVariables = {
  /** 逐字转写正文（过长时按上限保留首尾）。 */
  transcript: string;
  title: string;
  date: string;
  location: string;
  /** 已知参会人（不含录音识别的占位名）。 */
  participants: string[];
  /** 待办人的可选范围；不传则与参会人一致。 */
  ownerNames?: string[];
  /** 这场会议是否已做声纹分离。 */
  separated: boolean;
};

/** 服务自身配置：本机网页免令牌访问、本地采集参数，以及纪要模型与提示词。 */
export type ServiceSettingsRecord = {
  allowLocalOrigins: boolean;
  /** 录音程序：留空自动探测；可填后端名（ffmpeg / sox / arecord）或可执行文件路径。 */
  micRecorder: string;
  /** 采集设备：留空用系统默认输入。 */
  micDevice: string;
  /** 纪要整理模型（后台配置）。 */
  llm: LlmServiceSettings;
  /** 纪要整理的提示词模板（后台配置）。 */
  prompts: MinutesPrompts;
  /** 会议材料的去向：投递到 PIC（收件箱目录与上次投递结果）。 */
  pic: PicStatusRecord;
  /** 固定监听端口：面板由自建 web 服务托管时用它自动找到服务。 */
  localPort: number;
  localPortBound: boolean;
  localPanelUrl: string;
};

export const loadServiceSettings = (): Promise<ServiceSettingsRecord> =>
  serviceRequest<ServiceSettingsRecord>("GET", "/settings");

/** 按字段局部更新服务配置：未提供的字段保持原值。 */
export const saveServiceSettings = (patch: {
  allowLocalOrigins?: boolean;
  micRecorder?: string;
  micDevice?: string;
  llm?: Partial<LlmServiceSettings>;
  prompts?: Partial<Record<PromptKind, Partial<PromptPair>>>;
  pic?: Partial<{ autoDeliver: boolean; repoDir: string }>;
}): Promise<ServiceSettingsRecord> => serviceRequest<ServiceSettingsRecord>("PUT", "/settings", patch);

/* ---------------- 纪要模型 ---------------- */

/** 按后台配置的提示词模板生成一段纪要内容，返回模型原始文本。 */
export const generateMinutesText = (
  kind: PromptKind,
  variables: MinutesVariables,
): Promise<{ kind: PromptKind; model: string; text: string }> =>
  serviceRequest<{ kind: PromptKind; model: string; text: string }>("POST", "/minutes/generate", { kind, variables });

/**
 * 渲染一次提示词，返回 system / user。
 *
 * 模型来源是「OpenChamber 内置模型」时，面板拿它去调宿主的 Small Model，
 * 提示词的拼装仍由服务侧统一完成。
 */
export const renderMinutesPrompt = (
  kind: PromptKind,
  variables: MinutesVariables,
): Promise<{ kind: PromptKind; system: string; user: string }> =>
  serviceRequest<{ kind: PromptKind; system: string; user: string }>("POST", "/minutes/render", { kind, variables });

/** 读取 OpenChamber 里的服务商清单（读 OpenCode 的 config / auth）。 */
export const loadLlmProviders = (refresh = false): Promise<LlmProviderList> =>
  serviceRequest<LlmProviderList>("GET", "/llm/providers", undefined, refresh ? { refresh: "1" } : undefined);

/** 读取服务商的模型 id 列表，供「检测模型」下拉选择；不带服务商时读自定义端点。 */
export const loadLlmModels = (
  providerId?: string,
): Promise<{ providerId: string; baseUrl: string; models: string[] }> =>
  serviceRequest<{ providerId: string; baseUrl: string; models: string[] }>(
    "GET",
    "/llm/models",
    undefined,
    providerId ? { provider: providerId } : undefined,
  );

/** 连通性自检：确认来源、模型名与密钥可用。 */
export const testLlm = (): Promise<{
  model: string;
  baseUrl: string;
  source: LlmSource;
  label: string;
  reply: string;
  elapsedMs: number;
}> =>
  serviceRequest<{ model: string; baseUrl: string; source: LlmSource; label: string; reply: string; elapsedMs: number }>(
    "POST",
    "/llm/test",
  );

/* ---------------- 会议纪要模板 ---------------- */

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PDF_MIME = "application/pdf";

/** 一份会议纪要模板。 */
export type MinutesTemplateRecord = {
  id: string;
  /** 面板上显示的名字，默认取上传时的文件名。 */
  name: string;
  sizeBytes: number;
  createdAt: string;
  /** 首次启动时内置的初始化模板（可以删除）。 */
  builtin?: boolean;
  /** 是不是当前启用中的那一份。 */
  active: boolean;
  /** 模板里出现的占位符（服务侧按段落把 run 拼起来后解析出来的）。 */
  placeholders: string[];
  /** 正文预览（纯文本，按段落换行）。 */
  preview: string;
};

export type MinutesTemplateList = { activeId: string; templates: MinutesTemplateRecord[] };

export const listMinutesTemplates = (): Promise<MinutesTemplateList> =>
  serviceRequest<MinutesTemplateList>("GET", "/minutes/templates");

/**
 * 上传一份模板：先建会话，再按服务返回的分片大小逐片送内容。
 *
 * 分片是为了避开宿主单次请求体的字符上限（与导出下载、录音上传同一口径）；
 * 收尾时服务会校验它确实是 docx，并把新上传的这份直接设为启用。
 */
export async function uploadMinutesTemplate(file: File): Promise<MinutesTemplateList> {
  const start = await serviceRequest<{ id: string; chunkBytes: number }>("POST", "/minutes/templates", {
    name: file.name,
    size: file.size,
  });
  const chunkBytes = Math.max(1, start.chunkBytes);
  let seq = 0;
  for (let offset = 0; offset < file.size; offset += chunkBytes) {
    const data = await blobToBase64(file.slice(offset, offset + chunkBytes));
    await serviceRequest<{ received: number; nextSeq: number }>(
      "PUT",
      `/minutes/templates/${encodeURIComponent(start.id)}/chunks`,
      { seq, data },
    );
    seq += 1;
  }
  return serviceRequest<MinutesTemplateList>("POST", `/minutes/templates/${encodeURIComponent(start.id)}/finish`);
}

export const activateMinutesTemplate = (id: string): Promise<MinutesTemplateList> =>
  serviceRequest<MinutesTemplateList>("PUT", `/minutes/templates/${encodeURIComponent(id)}/active`);

export const deleteMinutesTemplate = (id: string): Promise<MinutesTemplateList> =>
  serviceRequest<MinutesTemplateList>("DELETE", `/minutes/templates/${encodeURIComponent(id)}`);

/** 取回模板本体：登记一次性下载地址，用户可以在 Word 里接着改。 */
export const exportMinutesTemplate = (id: string): Promise<{ url: string }> =>
  serviceRequest<{ url: string }>("POST", `/minutes/templates/${encodeURIComponent(id)}/export`);

export type MinutesRenderResult = {
  /** 模板渲染出来的 docx 本体。 */
  blob: Blob;
  /** 服务端按同一份模板排好的 PDF；画不出来时为 null（面板回退内置排版）。 */
  pdf: Blob | null;
};

/**
 * 用当前启用中的模板渲染会议纪要。
 *
 * 返回 null 表示没有启用任何模板（调用方回退到内置排版）；
 * 服务不可用或渲染失败会抛出异常，由调用方决定是提示还是静默回退。
 *
 * docx 与 PDF 出自同一次渲染：PDF 由服务端自己按模板版式排版（不依赖本机的
 * Word），所以两份文件的字体、页边距、表格与页眉页脚完全一致。
 */
export async function renderMinutesDocx(values: Record<string, string>): Promise<MinutesRenderResult | null> {
  const payload = await serviceRequest<{
    rendered: { base64: string; sizeBytes: number; pdfBase64: string | null } | null;
  }>("POST", "/minutes/templates/render", { values });
  const rendered = payload?.rendered;
  if (!rendered?.base64) return null;
  return {
    blob: new Blob([base64ToBytes(rendered.base64)], { type: DOCX_MIME }),
    pdf: rendered.pdfBase64 ? new Blob([base64ToBytes(rendered.pdfBase64)], { type: PDF_MIME }) : null,
  };
}

/* ---------------- 会议 ---------------- */

export async function listMeetings(limit = 20): Promise<MeetingListItem[]> {
  const payload = await serviceRequest<{ meetings: MeetingListItem[] }>("GET", "/meetings", undefined, {
    limit: String(limit),
  });
  return payload.meetings ?? [];
}

export const loadMeeting = (id: string): Promise<MeetingDetail> =>
  serviceRequest<MeetingDetail>("GET", `/meetings/${encodeURIComponent(id)}`);

export async function saveMeeting(id: string, patch: MeetingPatch): Promise<MeetingRecord> {
  const payload = await serviceRequest<{ meeting: MeetingRecord }>(
    "PUT",
    `/meetings/${encodeURIComponent(id)}`,
    patch,
  );
  return payload.meeting;
}

export const deleteMeeting = async (id: string): Promise<void> => {
  await serviceRequest<{ deleted: boolean }>("DELETE", `/meetings/${encodeURIComponent(id)}`);
};

/* ---------------- 到会名单 ---------------- */

export async function saveParticipants(
  meetingId: string,
  participants: readonly ParticipantPatch[],
): Promise<ParticipantRecord[]> {
  const payload = await serviceRequest<{ participants: ParticipantRecord[] }>(
    "PUT",
    `/meetings/${encodeURIComponent(meetingId)}/participants`,
    { participants },
  );
  return payload.participants ?? [];
}

/**
 * 读取到会名单。
 *
 * 声纹自动匹配会在服务侧新建「发言人 N」或把识别到的人挂进名单，
 * 这一步之后要把最新名单读回来，界面才看得到新出现的人。
 */
export async function loadParticipants(meetingId: string): Promise<ParticipantRecord[]> {
  const payload = await serviceRequest<{ participants: ParticipantRecord[] }>(
    "GET",
    `/meetings/${encodeURIComponent(meetingId)}/participants`,
  );
  return payload.participants ?? [];
}

/* ---------------- 逐字记录 ---------------- */

/**
 * 全量替换逐字记录：先清空，再分批写入。
 *
 * 批次数与已写入条数都通过 onProgress 回报真实进度，
 * 长会议（上千段）不会撞上单次请求体上限。
 */
export async function replaceSegments(
  meetingId: string,
  segments: readonly SegmentPatch[],
  onProgress?: (written: number, total: number) => void,
): Promise<number> {
  const path = `/meetings/${encodeURIComponent(meetingId)}/segments`;
  await serviceRequest<{ removed: number }>("DELETE", path);
  let written = 0;
  for (let offset = 0; offset < segments.length; offset += SEGMENT_BATCH_SIZE) {
    const batch = segments.slice(offset, offset + SEGMENT_BATCH_SIZE);
    const payload = await serviceRequest<{ inserted: number; total: number }>("POST", path, {
      startSeq: offset,
      segments: batch,
    });
    written += payload.inserted;
    onProgress?.(written, segments.length);
  }
  onProgress?.(written, segments.length);
  return written;
}

/* ---------------- 发言人（声纹） ---------------- */

/** 一场会议里识别出的发言人：声纹向量留在服务侧，这里只有能渲染的资料。 */
export type MeetingSpeakerRecord = {
  id: string;
  label: string;
  displayName: string;
  participantId: string | null;
  /** 与声纹库最佳匹配的余弦相似度；没有声纹时为 null。 */
  similarity: number | null;
  matchedBy: "auto" | "manual" | "none";
  model: string;
  dim: number;
  hasEmbedding: boolean;
  segmentCount: number;
  durationMs: number;
  createdAt: string;
  updatedAt: string;
};

/** 声纹库条目。 */
export type VoiceprintRecord = {
  id: string;
  participantId: string | null;
  name: string;
  model: string;
  dim: number;
  samples: number;
  sourceMeetingId: string | null;
  createdAt: string;
  updatedAt: string;
};

/** 写入发言人时提交的字段：声纹向量可以不带（服务侧从分离结果里取）。 */
export type SpeakerPatch = {
  label: string;
  displayName?: string;
  participantId?: string | null;
  similarity?: number | null;
  matchedBy?: "auto" | "manual" | "none";
  model?: string;
  segmentCount?: number;
  durationMs?: number;
};

export const loadMeetingSpeakers = async (meetingId: string): Promise<MeetingSpeakerRecord[]> => {
  const payload = await serviceRequest<{ speakers: MeetingSpeakerRecord[] }>(
    "GET",
    `/meetings/${encodeURIComponent(meetingId)}/speakers`,
  );
  return payload.speakers ?? [];
};

/**
 * 写入发言人识别结果：`fromDiarization` 表示取服务侧最近一次分离的声纹。
 *
 * `threshold` / `possible` 是服务侧「认人」的两级阈值（配置里的声纹规范值 / 可能值）：
 * 过了规范值算高置信「已匹配」；只过可能值的默认也认下「最像的人」，界面标成「待确认」。
 * 阈值属于模型口径，由面板下发，服务侧不写死。
 */
export async function saveMeetingSpeakers(
  meetingId: string,
  input: {
    fromDiarization?: boolean;
    model?: string;
    threshold?: number;
    possible?: number;
    speakers?: SpeakerPatch[];
  },
): Promise<{ speakers: MeetingSpeakerRecord[]; matched: number }> {
  const payload = await serviceRequest<{ speakers: MeetingSpeakerRecord[]; matched: number }>(
    "PUT",
    `/meetings/${encodeURIComponent(meetingId)}/speakers`,
    input,
  );
  return { speakers: payload.speakers ?? [], matched: payload.matched ?? 0 };
}

/** 用声纹库重新认一遍（学完新声纹后用）；两级阈值同样由面板下发。 */
export async function rematchMeetingSpeakers(
  meetingId: string,
  threshold: number,
  possible: number,
): Promise<{ speakers: MeetingSpeakerRecord[]; matched: number; withVoiceprint: number; threshold: number }> {
  const payload = await serviceRequest<{
    speakers: MeetingSpeakerRecord[];
    matched: number;
    withVoiceprint: number;
    /** 服务侧实际生效的阈值：拿它与配置对照，能立刻看出差异。 */
    threshold?: number;
  }>("POST", `/meetings/${encodeURIComponent(meetingId)}/speakers/match`, { threshold, possible });
  return {
    speakers: payload.speakers ?? [],
    matched: payload.matched ?? 0,
    withVoiceprint: payload.withVoiceprint ?? 0,
    threshold: payload.threshold ?? threshold,
  };
}

export const loadVoiceprints = async (): Promise<VoiceprintRecord[]> => {
  const payload = await serviceRequest<{ voiceprints: VoiceprintRecord[] }>("GET", "/speakers/voiceprints");
  return payload.voiceprints ?? [];
};

/** 把某位发言人的声纹录进库（同一个人多段样本会加权合并）。 */
export async function learnVoiceprint(input: {
  speakerId: string;
  participantId: string;
  name?: string;
  model?: string;
}): Promise<{ voiceprint: VoiceprintRecord; samples: number }> {
  return serviceRequest<{ voiceprint: VoiceprintRecord; samples: number }>("POST", "/speakers/voiceprints", input);
}

export const deleteVoiceprint = async (id: string): Promise<void> => {
  await serviceRequest<{ deleted: boolean }>("DELETE", `/speakers/voiceprints/${encodeURIComponent(id)}`);
};

/* ---------------- 说话人分离（HTTP 转写端口） ---------------- */

export type DiarizedSegmentRecord = { startMs: number; durationMs: number; text: string; speaker: string };

export type DiarizedSpeakerRecord = {
  label: string;
  segmentCount: number;
  durationMs: number;
  /** 服务侧是否拿到了声纹向量（向量本身不下发）。 */
  hasVoiceprint?: boolean;
};

export type DiarizationStatusRecord = {
  state: "idle" | "running" | "done" | "failed" | "cancelled";
  progress: number;
  detail: string;
  error: string;
  meetingId: string;
  /** 转写/分离请求里用的模型名（识别服务的）。 */
  model: string;
  /** 向量化服务给出的声纹模型名；没走向量化服务时为空，声纹退回识别服务的模型名。 */
  embedModel: string;
  durationMs: number;
  /** 识别服务返回了哪些字段：用来排查「为什么没有声纹」。 */
  shape: string;
  segments: DiarizedSegmentRecord[];
  speakers: Array<{ label: string; embedding: number[] | null; segmentCount: number; durationMs: number }>;
};

export function startDiarization(input: {
  meetingId: string;
  endpoint: string;
  /** 声纹向量化接口；留空时用识别服务自带的声纹与说话人标签。 */
  embedEndpoint?: string;
  /**
   * 本地声纹聚类的门限（余弦相似度）；不传就用服务端兜底值。
   *
   * 配了向量化接口时说话人由服务侧自己聚类切分（识别服务的 `speaker` 字段不可靠），
   * 这里的门限就是「多像才算同一个人」，面板把「声纹规范值」原样下发。
   */
  threshold?: number;
  model?: string;
  language?: string;
  recordingIds: readonly string[];
}): Promise<{ diarization: DiarizationStatusRecord }> {
  return serviceRequest<{ diarization: DiarizationStatusRecord }>("POST", "/diarize", {
    meetingId: input.meetingId,
    endpoint: input.endpoint,
    embedEndpoint: input.embedEndpoint ?? "",
    model: input.model ?? "",
    language: input.language ?? "",
    ...(input.threshold === undefined ? {} : { threshold: input.threshold }),
    recordings: input.recordingIds.map((recordingId) => ({ recordingId })),
  });
}

export const loadDiarization = (): Promise<{ diarization: DiarizationStatusRecord }> =>
  serviceRequest<{ diarization: DiarizationStatusRecord }>("GET", "/diarize");

export const cancelDiarization = (): Promise<{ diarization: DiarizationStatusRecord }> =>
  serviceRequest<{ diarization: DiarizationStatusRecord }>("POST", "/diarize/cancel");

/** 分页读取逐字记录，供载入历史会议使用。 */
export async function loadSegments(
  meetingId: string,
  offset: number,
  limit: number,
): Promise<{ total: number; segments: SegmentRecord[] }> {
  const payload = await serviceRequest<{ total: number; segments: SegmentRecord[] }>(
    "GET",
    `/meetings/${encodeURIComponent(meetingId)}/segments`,
    undefined,
    { offset: String(offset), limit: String(limit) },
  );
  return { total: payload.total ?? 0, segments: payload.segments ?? [] };
}

/* ---------------- 待办事项 ---------------- */

export async function saveTodos(meetingId: string, todos: readonly TodoPatch[]): Promise<TodoRecord[]> {
  const payload = await serviceRequest<{ todos: TodoRecord[] }>(
    "PUT",
    `/meetings/${encodeURIComponent(meetingId)}/todos`,
    { todos },
  );
  return payload.todos ?? [];
}

/* ---------------- AI 预处理记录 ---------------- */

export async function saveProcessingRun(
  meetingId: string,
  run: {
    runId: string;
    status: string;
    engine: string;
    elapsedMs: number;
    startedAt: string;
    finishedAt: string | null;
    steps: {
      stepId: string;
      title: string;
      status: string;
      progress: number | null;
      elapsedMs: number;
      output: string;
      result: string;
    }[];
  },
): Promise<ProcessingRunRecord | null> {
  const payload = await serviceRequest<{ run: ProcessingRunRecord | null }>(
    "POST",
    `/meetings/${encodeURIComponent(meetingId)}/processing-runs`,
    run,
  );
  return payload.run;
}

/* ---------------- 录音文件 ---------------- */

/** Uint8Array → base64；分段拼接避免超长参数列表。 */
function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += step) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + step));
  }
  return btoa(binary);
}

export type ArchiveInput = {
  recordingId: string;
  name: string;
  kind: "recorded" | "uploaded";
  durationMs: number;
  blob: Blob;
};

/**
 * 归档一段录音：建立记录 → 分片上传 → 落盘。
 *
 * 中途失败会主动中止会话（服务端清理临时文件），并如实抛出错误；
 * onProgress 汇报的是真实已上传字节数。
 */
export async function archiveRecording(
  meetingId: string,
  input: ArchiveInput,
  onProgress?: (uploaded: number, total: number) => void,
): Promise<RecordingRecord> {
  const start = await serviceRequest<{
    recording: RecordingRecord;
    upload: { uploadId: string; chunkBytes: number };
  }>("POST", `/meetings/${encodeURIComponent(meetingId)}/recordings`, {
    recordingId: input.recordingId,
    name: input.name,
    kind: input.kind,
    mimeType: input.blob.type || "audio/webm",
    durationMs: input.durationMs,
    sizeBytes: input.blob.size,
  });

  const uploadId = start.upload.uploadId;
  const chunkBytes = start.upload.chunkBytes;
  const total = input.blob.size;
  let uploaded = 0;
  try {
    const buffer = new Uint8Array(await input.blob.arrayBuffer());
    let seq = 0;
    for (let offset = 0; offset < buffer.length; offset += chunkBytes) {
      const slice = buffer.subarray(offset, Math.min(buffer.length, offset + chunkBytes));
      await serviceRequest<{ received: number; nextSeq: number }>(
        "PUT",
        `/uploads/${encodeURIComponent(uploadId)}`,
        { seq, data: toBase64(slice) },
      );
      seq += 1;
      uploaded = offset + slice.length;
      onProgress?.(uploaded, total);
    }
    const done = await serviceRequest<{ recording: RecordingRecord }>(
      "POST",
      `/uploads/${encodeURIComponent(uploadId)}/finish`,
    );
    onProgress?.(total, total);
    return done.recording;
  } catch (error) {
    // 失败后不留半截文件：中止会话让服务端清理临时文件。
    await serviceRequest<{ aborted: boolean }>("DELETE", `/uploads/${encodeURIComponent(uploadId)}`, {
      reason: "上传中断",
    }).catch(() => undefined);
    throw error;
  }
}

export const deleteStoredRecording = async (recordingId: string): Promise<void> => {
  await serviceRequest<{ deleted: boolean }>("DELETE", `/recordings/${encodeURIComponent(recordingId)}`);
};

/* ---------------- 投递到 PIC ---------------- */

/**
 * 投递目标：PIC 的仓库目录、收件箱目录与可用性。
 *
 * `repoDir` 是解析后的实际目录（配置留空时按「扩展目录上两级 / pic」推导），
 * `origin` 说明这个位置是推导出来的还是用户填的——两者出问题时该改哪里不一样。
 */
export type PicTargetRecord = {
  repoDir: string;
  /** 会议材料实际落进去的目录（`<repoDir>/inbox/conversations`）。 */
  inboxDir: string;
  ready: boolean;
  /** 不可用的原因，可直接展示给用户；`ready` 为真时为空串。 */
  reason: string;
  origin: "default" | "configured";
};

/** 一次投递的结果。 */
export type PicDeliveryRecord = {
  /** 投递时刻（ISO8601）。 */
  at: string;
  meetingId: string;
  /** 收件箱里的文件名。 */
  name: string;
  /** 收件箱里的完整路径。 */
  path: string;
  /** false 表示内容与已在收件箱里的那份一致，没有改动文件。 */
  written: boolean;
  bytes: number;
};

export type PicStatusRecord = {
  autoDeliver: boolean;
  /** 配置里填的 PIC 目录（空表示按默认位置推导）。 */
  repoDir: string;
  resolved: PicTargetRecord;
  /** 上一次投递的结果；本次服务启动后还没投递过时为 null。 */
  last: PicDeliveryRecord | null;
};

/** 投递目标与上次投递的结果。 */
export const loadPicStatus = (): Promise<PicStatusRecord> => serviceRequest<PicStatusRecord>("GET", "/pic");

/**
 * 把面板生成的会议材料投递到 PIC 的收件箱。
 *
 * 与导出下载共用同一套分片通道：宿主的单次请求体有字符上限，逐字记录长的会议
 * 一次送不完。内容由 `services/meeting-text` 生成，与「会议纪要」「转写全文」
 * 的导出是同一份文本。
 */
export async function deliverToPic(input: { name: string; meetingId: string; content: Blob }): Promise<PicDeliveryRecord> {
  const start = await serviceRequest<{ id: string; chunkBytes: number }>("POST", "/pic/deliver", {
    name: input.name,
    meetingId: input.meetingId,
  });
  const chunkBytes = Math.max(1, start.chunkBytes);
  let seq = 0;
  for (let offset = 0; offset < input.content.size; offset += chunkBytes) {
    const data = await blobToBase64(input.content.slice(offset, offset + chunkBytes));
    await serviceRequest<{ received: number; nextSeq: number }>(
      "PUT",
      `/pic/deliver/${encodeURIComponent(start.id)}/chunks`,
      { seq, data },
    );
    seq += 1;
  }
  return serviceRequest<PicDeliveryRecord>("POST", `/pic/deliver/${encodeURIComponent(start.id)}/finish`);
}

/* ---------------- 导出下载 ---------------- */

/**
 * 登记一份导出件，返回一个系统浏览器可直接下载的一次性地址。
 *
 * 面板跑在宿主的 sandbox iframe 里（没有 allow-downloads），浏览器不让它自己
 * 触发下载；内容分片送到本地服务落盘后，由宿主用系统浏览器打开这个地址完成下载。
 * 分片是为了避开宿主单次请求体的字符上限（与录音上传同一口径）。
 */
export async function createExportDownload(name: string, mime: string, content: Blob): Promise<{ url: string }> {
  const start = await serviceRequest<{ id: string; chunkBytes: number }>("POST", "/exports", { name, mime });
  const chunkBytes = Math.max(1, start.chunkBytes);
  let seq = 0;
  for (let offset = 0; offset < content.size; offset += chunkBytes) {
    const data = await blobToBase64(content.slice(offset, offset + chunkBytes));
    await serviceRequest<{ received: number; nextSeq: number }>(
      "PUT",
      `/exports/${encodeURIComponent(start.id)}/chunks`,
      { seq, data },
    );
    seq += 1;
  }
  return serviceRequest<{ url: string }>("POST", `/exports/${encodeURIComponent(start.id)}/finish`);
}

/** 录音本体已经在数据目录里：登记一个指向它的下载地址，不必把音频再传一遍。 */
export const createRecordingDownload = (recordingId: string, name: string): Promise<{ url: string }> =>
  serviceRequest<{ url: string }>("POST", `/recordings/${encodeURIComponent(recordingId)}/export`, { name });

/* ---------------- 麦克风采集（面板 iframe 拿不到麦克风，由本地服务采集） ---------------- */

/** 候选录音后端：`found` 为假表示这台机器上还没装。 */
export type CaptureCandidate = {
  id: string;
  label: string;
  bin: string;
  found: boolean;
  hint: string;
};

/** 本机录音环境：能不能录、用哪个后端、有哪些麦克风。 */
export type CaptureEnvironment = {
  platform: string;
  available: boolean;
  reason: string;
  hint: string;
  backend: { id: string; label: string; bin: string; command: string; hint: string } | null;
  microphones: string[];
  candidates: CaptureCandidate[];
};

/** 采集会话状态。 */
export type CaptureSnapshot = {
  state: "idle" | "recording" | "paused" | "failed";
  meetingId: string | null;
  recordingId: string | null;
  name: string;
  /** 已采到的 PCM 字节数，供界面展示与排错。 */
  pcmBytes: number;
  elapsedMs: number;
  level: number;
  /** 最近的电平采样（每 50ms 一个，最旧在前）：面板按帧回放成连续波形。 */
  levels: number[];
  /** 已采样的电平点总数：面板据此判断 `levels` 里哪些是新的。 */
  levelSeq: number;
  /** 已跳过的静音时长（毫秒）：这部分音频没有送给识别服务。 */
  silenceMs: number;
  /** 最近的静音底噪（0-100）：值越高说明采集到的环境噪声越大。 */
  noiseFloor: number;
  error: string;
  recorder: { id: string; label: string; bin: string; command: string; hint: string } | null;
};

/** 实时转写状态：识别长连接由本地服务持有，面板只读状态。 */
export type AsrLiveSnapshot = {
  state: "off" | "connecting" | "live" | "error" | "closed";
  detail: string;
  /** 已送入识别服务的音频时长（毫秒）。 */
  pushedMs: number;
  /** 已返回完整结果的音频时长（毫秒）。 */
  finalizedMs: number;
  /** 当前这一轮在源时间轴上已经走过多长（毫秒）。 */
  turnMs: number;
  /** 采集到的音频总时长（毫秒）：静音跳过与限量都不影响它。 */
  sourceMs: number;
  /** 因静音门限而没送进识别服务的音频时长（毫秒）。 */
  silenceMs: number;
  /** 已提交但还没返回结果的轮数：≥2 说明识别服务跟不上实时音频。 */
  pendingTurns: number;
  /** 服务端上报的上一次实时率（处理耗时 / 音频时长）。 */
  realtimeFactor: number;
  /** 最后一轮「提交 → 完成」的实测耗时（毫秒）。 */
  turnCostMs: number;
  /** 每秒收到的原始 PCM 块数。 */
  chunksPerSecond: number;
  /** 每秒真正发往识别服务的帧数。 */
  framesPerSecond: number;
  /** 正在限量：积压到顶后暂停送音频，等识别服务追上。 */
  held: boolean;
  /** 因限量而没送进识别服务的音频时长（毫秒）：第二步会补做转写。 */
  skippedMs: number;
};

/**
 * 增量文本事件。
 *
 * `state` 与识别连接一一对应：面板据此把「连接中 / 已连接 / 已断开」画在界面上。
 */
export type TranscriptEvent =
  | { seq: number; kind: "delta"; text: string }
  | { seq: number; kind: "turn"; text: string; audioMs: number; realtimeFactor: number }
  | { seq: number; kind: "state"; state: AsrLiveSnapshot["state"]; detail: string };

export type CaptureStatus = {
  capture: CaptureSnapshot;
  asr: AsrLiveSnapshot;
  environment: CaptureEnvironment;
};

/** 一次轮询的结果；`cursor` 原样作为下一次的 `after` 传回。 */
export type CapturePoll = {
  capture: CaptureSnapshot;
  asr: AsrLiveSnapshot;
  transcript: { events: TranscriptEvent[]; cursor: number; dropped: boolean };
};

/** 已落盘录音的一个分块。 */
export type StoredAudioChunk = {
  recordingId: string;
  mimeType: string;
  offset: number;
  total: number;
  next: number;
  eof: boolean;
  data: string;
};

/** 离线转写结果与进度。 */
export type TranscriptionStatus = {
  state: "idle" | "running" | "done" | "failed" | "cancelled";
  progress: number;
  detail: string;
  segments: { atMs: number; durationMs: number; text: string }[];
  processedMs: number;
  totalMs: number;
  realtimeFactor: number;
  error: string;
};

export const loadCaptureStatus = (): Promise<CaptureStatus> => serviceRequest<CaptureStatus>("GET", "/capture");

/** 识别来源：OpenChamber 系统语音录入，或面板里手填的服务地址。 */
export type AsrSource = "system" | "custom";

/** 实时识别配置：`system` 时只带模型名，地址由服务从系统配置里读。 */
export type LiveAsrInput = {
  source: AsrSource;
  endpoint: string;
  modelName: string;
  language: string;
};

/** 系统语音录入的可选模型。 */
export type SystemSttModel = {
  id: string;
  label: string;
  installed: boolean;
  downloading: boolean;
  description: string;
};

/** 系统语音录入的配置快照（不含密钥）。 */
export type SystemSttSnapshot = {
  available: boolean;
  baseUrl: string;
  wsUrl: string;
  settingsPath: string;
  provider: "local" | "openai-compatible";
  dictationEnabled: boolean;
  model: string;
  localModel: string;
  serverUrl: string;
  endpointPath: string;
  language: string;
  correct: boolean;
  models: SystemSttModel[];
  notes: string[];
};

/** 读取 OpenChamber 系统语音录入配置；`refresh` 用于用户刚改完系统设置时。 */
export const loadSystemAsr = (refresh = false): Promise<{ stt: SystemSttSnapshot }> =>
  serviceRequest<{ stt: SystemSttSnapshot }>("GET", "/asr/system", undefined, refresh ? { refresh: "1" } : undefined);

export const startHostCapture = (input: {
  meetingId: string;
  recordingId: string;
  name: string;
  asr: LiveAsrInput | null;
}): Promise<{ capture: CaptureSnapshot; asr: AsrLiveSnapshot }> =>
  serviceRequest<{ capture: CaptureSnapshot; asr: AsrLiveSnapshot }>("POST", "/capture/start", input);

/** 轮询采集状态与增量文本；`wait` 内没有新文本时请求会先挂起。 */
export const pollHostCapture = (after: number, waitMs: number): Promise<CapturePoll> =>
  serviceRequest<CapturePoll>("GET", "/capture/poll", undefined, {
    after: String(after),
    wait: String(waitMs),
  });

export const pauseHostCapture = (): Promise<{ capture: CaptureSnapshot; asr: AsrLiveSnapshot }> =>
  serviceRequest<{ capture: CaptureSnapshot; asr: AsrLiveSnapshot }>("POST", "/capture/pause");

export const resumeHostCapture = (): Promise<{ capture: CaptureSnapshot; asr: AsrLiveSnapshot }> =>
  serviceRequest<{ capture: CaptureSnapshot; asr: AsrLiveSnapshot }>("POST", "/capture/resume");

export const stopHostCapture = (): Promise<{
  capture: CaptureSnapshot;
  recording: RecordingRecord | null;
  asr: AsrLiveSnapshot;
}> =>
  serviceRequest<{ capture: CaptureSnapshot; recording: RecordingRecord | null; asr: AsrLiveSnapshot }>(
    "POST",
    "/capture/stop",
  );

/** 结束实时转写：服务提交最后一轮并等结果，随后轮询里会看到 `closed`。 */
export const stopLiveAsr = (): Promise<{ stopped: boolean }> =>
  serviceRequest<{ stopped: boolean }>("POST", "/asr/stop");

/** 开始离线转写：整段音频由服务读取并推送识别服务。 */
export const startTranscription = (
  target: Pick<LiveAsrInput, "source" | "endpoint" | "modelName" | "language">,
  recordingIds: readonly string[],
): Promise<{ transcription: TranscriptionStatus }> =>
  serviceRequest<{ transcription: TranscriptionStatus }>("POST", "/transcribe", {
    ...target,
    recordings: recordingIds.map((recordingId) => ({ recordingId })),
  });

export const loadTranscription = (): Promise<{ transcription: TranscriptionStatus }> =>
  serviceRequest<{ transcription: TranscriptionStatus }>("GET", "/transcribe");

export const cancelTranscription = (): Promise<{ transcription: TranscriptionStatus }> =>
  serviceRequest<{ transcription: TranscriptionStatus }>("POST", "/transcribe/cancel");

/** 分块取回已落盘的录音：播放与音频分析都从这里读。 */
export const fetchRecordingAudioChunk = (
  recordingId: string,
  offset: number,
  length: number,
): Promise<StoredAudioChunk> =>
  serviceRequest<StoredAudioChunk>(
    "GET",
    `/recordings/${encodeURIComponent(recordingId)}/audio`,
    undefined,
    { offset: String(offset), length: String(length) },
  );
