import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { decodeRecording } from "./asr";
import { type LocalDiarization, diarizeLocally } from "./diarize-local";
import { type PcmSpan, concatPcm, embeddingUrl, requestEmbedding, wrapWav } from "./embed";
import { HttpError } from "./http";
import type { ServiceEnv } from "./runtime";
import { normalizeEmbedding } from "./voiceprint";

/**
 * 说话人分离（diarization）与声纹提取。
 *
 * 两条路，配了声纹向量化服务就走**本地那条**（`diarize-local.ts`）：
 *
 * 1. **本地声纹聚类**（默认）：识别服务（HTTP 端口，OpenAI 兼容的
 *    `POST /v1/audio/transcriptions`，多部件表单，字段 `file`）只负责把字写出来；
 *    「谁在说」由我们用 CAM++（crispasrembed）的窗口向量自己聚类，然后把每一轮
 *    单独送去转写。识别服务的 `speaker` 字段实测不可用（一段 22 秒的两人对话只给
 *    一个标签，同一个人的两段录音标签还会乱跳），照单全收就是「所有人都算成一个人」；
 * 2. **识别服务标签**（没配向量化服务时）：沿用它的 `speaker` 标签分簇，
 *    声纹取它自带的（服务端带 `--diarize-speakers --diarize-embedder`）。
 *    各家实现给字段起名不完全一样（`speaker` / `speaker_id`、`speakers[].embedding`
 *    还是 `speaker_embeddings`），因此解析是**宽松**的：按已知的几个候选名逐个找，
 *    找不到就如实把「没识别到声纹字段」写进结果，并把原始响应落到
 *    `data/tmp/diarize-sample.json` 供排查——绝不假装拿到了声纹。
 *
 * 走本地那条时，识别服务自带的声纹一律不使用：两边的模型不同，混着入库会让
 * 声纹库里的条目互相匹配不上。
 */

/** 单次请求的上限：整段音频要一次上传，慢一点可以等，但不能无限等。 */
const REQUEST_TIMEOUT_MS = 30 * 60_000;
/** 原始响应落盘时最多保留多少字符。 */
const SAMPLE_LIMIT = 200_000;
/** 每个发言人的声纹最多取多少个向量（防止把整段音频的逐帧向量都收进来）。 */
const MAX_EMBEDDINGS_PER_SPEAKER = 8;
/** 算一位发言人的向量最多用几段语音：够稳，又不至于把长会议拖成几分钟。 */
const MAX_SPEECH_SPANS = 24;
/**
 * 算一位发言人的向量最多用多少语音（毫秒）。
 *
 * 向量的稳定性对时长并不敏感，但对耗时不敏感是不可能的：向量化服务会把这段音频
 * 切成 20 秒一段逐段推理，120 秒已经是 6 段，再长只是白等。
 */
const MAX_SPEECH_MS = 120_000;
/** 逐位发言人算向量的整体预算：超时就中止这一步，分离结果照旧保留。 */
const EMBED_BUDGET_MS = 20 * 60_000;

export type DiarizedSegment = {
  startMs: number;
  durationMs: number;
  text: string;
  /** 识别服务给出的说话人标签，如 SPEAKER_00；没有分离能力时为空字符串。 */
  speaker: string;
};

export type DiarizedSpeaker = {
  label: string;
  /** 声纹向量（多个样本时取平均，单位化）；没有声纹能力时为 null。 */
  embedding: number[] | null;
  segmentCount: number;
  durationMs: number;
};

export type DiarizationResult = {
  segments: DiarizedSegment[];
  speakers: DiarizedSpeaker[];
  /** 识别服务返回的顶层字段名与用到的字段名，写进流水线结论供排错。 */
  shape: string;
  durationMs: number;
};

export type DiarizationInput = {
  /** 这次分离属于哪场会议：结果写回发言人与逐轮记录时用来核对。 */
  meetingId: string;
  endpoint: string;
  /** 声纹向量化服务地址；为空时退回识别服务自带的声纹与说话人标签。 */
  embedEndpoint: string;
  /**
   * 本地声纹聚类的门限（余弦相似度）：两段声音像到这个程度才算同一个人。
   *
   * 面板把「声纹规范值」原样下发——它本来就是为这个向量模型标定的，
   * 认人与切分说话人不该有第二个标准。
   */
  clusterThreshold: number;
  model: string;
  language: string;
  /** ffmpeg 覆盖值（服务配置里的「录音程序」）：解码上传的非 WAV 音频要用。 */
  ffmpeg: string;
  recordings: { recordingId: string; name: string; path: string; durationMs: number }[];
};

/** 一位发言人语音里的一小段：落在哪段录音、录音内的起止（毫秒）。 */
type ClipSpan = PcmSpan & { recordingIndex: number };

/* ---------------- 地址与请求 ---------------- */

/** 把配置里的地址补成转写接口地址：`host:8080` / `http://host:8080` 都接受。 */
export function transcriptionUrl(endpoint: string): string {
  const raw = endpoint.trim();
  if (!raw) return "";
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
  try {
    const url = new URL(withScheme);
    if (!url.pathname || url.pathname === "/") url.pathname = "/v1/audio/transcriptions";
    return url.toString();
  } catch {
    return "";
  }
}

type FetchLike = typeof fetch;

/** 发起一次转写请求（多部件表单）。 */
async function requestTranscription(
  url: string,
  input: { model: string; language: string; file: Buffer; filename: string },
  signal: AbortSignal,
): Promise<{ payload: unknown; text: string; elapsedMs: number }> {
  const send = async (withModel: boolean): Promise<Response> => {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(input.file)], { type: "audio/wav" }), input.filename);
    form.append("response_format", "verbose_json");
    if (input.language) form.append("language", input.language);
    if (withModel && input.model) form.append("model", input.model);
    return (fetch as FetchLike)(url, { method: "POST", body: form, signal });
  };

  const started = Date.now();
  let response = await send(true);
  // 模型名不被接受时再试一次不带 model：识别服务对模型名的要求各家不同，
  // 不能因为一个可选参数把整段音频卡住
  if (response.status === 400 && input.model) {
    const detail = await response.text();
    if (/model/i.test(detail)) response = await send(false);
  }
  const text = await response.text();
  if (!response.ok) {
    // 404/405 最常见的原因是端口填串了：8090 那类是声纹向量化服务，上面没有转写接口
    const hint =
      response.status === 404 || response.status === 405
        ? "；这个地址上没有转写接口，确认它不是「声纹向量化接口」（形如 :8090），而是分离/转写服务的地址"
        : "";
    throw new HttpError(
      502,
      "DIARIZE_FAILED",
      `说话人分离请求失败（HTTP ${response.status}）：${text.slice(0, 300) || "识别服务没有返回内容"}${hint}`,
    );
  }
  let payload: unknown;
  try {
    payload = JSON.parse(text) as unknown;
  } catch {
    throw new HttpError(502, "DIARIZE_BAD_RESPONSE", `说话人分离返回的不是 JSON：${text.slice(0, 200)}`);
  }
  return { payload, text, elapsedMs: Date.now() - started };
}

/* ---------------- 响应解析（宽松） ---------------- */

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const asText = (value: unknown): string => (typeof value === "string" ? value : "");

const asNumber = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
  }
  return null;
};

/** 从一堆候选字段里取第一个存在的值。 */
function pickField(record: Record<string, unknown>, keys: readonly string[]): unknown {
  for (const key of keys) {
    if (record[key] !== undefined && record[key] !== null) return record[key];
  }
  return undefined;
}

/** 说话人标签统一成字符串：数字聚簇编号补成 SPEAKER_00 这样的形式。 */
function speakerLabel(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) return `SPEAKER_${String(value).padStart(2, "0")}`;
  const text = asText(value).trim();
  return text;
}

/** 向量：只接受纯数字数组（或对象里的 values 字段）。 */
function embeddingVector(value: unknown): number[] | null {
  const list = Array.isArray(value) ? value : Array.isArray(asRecord(value)?.values) ? (asRecord(value)?.values as unknown[]) : null;
  if (!list || !list.length) return null;
  const vector: number[] = [];
  for (const item of list) {
    const num = asNumber(item);
    if (num === null) return null;
    vector.push(num);
  }
  return vector;
}

/** 说话人标签的候选字段名（各家实现不一）。 */
const SPEAKER_KEYS = ["speaker", "speaker_id", "speakerId", "speaker_label", "speakerLabel", "spk", "label"];
/** 声纹向量的候选字段名。 */
const EMBEDDING_KEYS = ["embedding", "speaker_embedding", "speakerEmbedding", "voiceprint", "vector", "embedding_values"];
/** 声纹容器的候选字段名。 */
const SPEAKER_CONTAINER_KEYS = ["speakers", "speaker_embeddings", "speakerEmbeddings", "diarization", "voiceprints"];

export function parseDiarization(payload: unknown, fallbackDurationMs: number): DiarizationResult {
  const root = asRecord(payload);
  if (!root) throw new HttpError(502, "DIARIZE_BAD_RESPONSE", "说话人分离返回的结构无法识别");
  const topKeys = Object.keys(root);
  const rawSegments = asArray(pickField(root, ["segments", "results", "chunks"]));
  const used: string[] = [];

  type RawSegment = {
    record: Record<string, unknown>;
    startMs: number;
    endMs: number;
    text: string;
    speaker: string;
    embedding: number[] | null;
  };

  const segments: RawSegment[] = [];
  let maxEnd = 0;
  let msLike = false;
  for (const item of rawSegments) {
    const record = asRecord(item);
    if (!record) continue;
    // 毫秒还是秒：带 *_ms 后缀的按毫秒，其余按 OpenAI 约定当秒（后面再校准一次）
    const startMsRaw = asNumber(pickField(record, ["start_ms", "startMs"]));
    const endMsRaw = asNumber(pickField(record, ["end_ms", "endMs"]));
    const start = asNumber(pickField(record, ["start", "start_s", "start_seconds"])) ?? 0;
    const end = asNumber(pickField(record, ["end", "end_s", "end_seconds"])) ?? start;
    const isMs = startMsRaw !== null || endMsRaw !== null;
    if (isMs) msLike = true;
    const startMs = startMsRaw ?? start * 1000;
    const endMs = endMsRaw ?? end * 1000;
    maxEnd = Math.max(maxEnd, endMs);
    const speaker = speakerLabel(pickField(record, SPEAKER_KEYS));
    if (speaker) used.push("segments[].speaker");
    const embedding = embeddingVector(pickField(record, EMBEDDING_KEYS));
    if (embedding) used.push("segments[].embedding");
    segments.push({
      record,
      startMs: Math.max(0, startMs),
      endMs: Math.max(0, endMs),
      text: asText(pickField(record, ["text", "content", "transcript"])).trim(),
      speaker,
      embedding,
    });
  }

  // 秒/毫秒校准：按秒解释出来的结束位置远超音频时长时，改用毫秒量纲
  const durationMs = fallbackDurationMs > 0 ? fallbackDurationMs : maxEnd;
  if (!msLike && fallbackDurationMs > 0 && maxEnd > fallbackDurationMs * 1.5 + 3000) {
    for (const segment of segments) {
      segment.startMs /= 1000;
      segment.endMs /= 1000;
    }
    used.push("时间轴按毫秒校准");
  }

  // 声纹：先看顶层容器（说话人 → 向量），再看逐段向量
  const byLabel = new Map<string, { vectors: number[][]; segmentCount: number; durationMs: number }>();
  const ensure = (label: string) => {
    const found = byLabel.get(label);
    if (found) return found;
    const created = { vectors: [] as number[][], segmentCount: 0, durationMs: 0 };
    byLabel.set(label, created);
    return created;
  };

  for (const key of SPEAKER_CONTAINER_KEYS) {
    const list = asArray(root[key]);
    if (!list.length) continue;
    for (const item of list) {
      const record = asRecord(item);
      if (!record) continue;
      const label = speakerLabel(pickField(record, ["speaker", "id", "label", "name", ...SPEAKER_KEYS]));
      if (!label) continue;
      const vector = embeddingVector(pickField(record, EMBEDDING_KEYS));
      if (vector) {
        const entry = ensure(label);
        if (entry.vectors.length < MAX_EMBEDDINGS_PER_SPEAKER) entry.vectors.push(vector);
        used.push(`${key}[].embedding`);
      }
    }
  }

  for (const segment of segments) {
    const label = segment.speaker || (byLabel.size === 1 ? [...byLabel.keys()][0] : "");
    if (!label) continue;
    const entry = ensure(label);
    entry.segmentCount += 1;
    entry.durationMs += Math.max(0, segment.endMs - segment.startMs);
    if (segment.embedding && entry.vectors.length < MAX_EMBEDDINGS_PER_SPEAKER) {
      entry.vectors.push(segment.embedding);
    }
  }

  const speakers: DiarizedSpeaker[] = [...byLabel.entries()].map(([label, entry]) => ({
    label,
    embedding: average(entry.vectors),
    segmentCount: entry.segmentCount,
    durationMs: Math.round(entry.durationMs),
  }));

  const shape = [
    `响应字段：${topKeys.join(" / ") || "空"}`,
    used.length ? `识别到：${[...new Set(used)].join("、")}` : "未识别到说话人/声纹字段",
  ].join(" · ");

  return {
    durationMs: Math.round(durationMs),
    shape,
    segments: segments.map((segment) => ({
      startMs: Math.round(segment.startMs),
      durationMs: Math.max(0, Math.round(segment.endMs - segment.startMs)),
      text: segment.text,
      speaker: segment.speaker,
    })),
    speakers,
  };
}

/** 多个向量取平均后单位化（与 voiceprint.ts 同一套口径，这里避免循环依赖）。 */
function average(vectors: readonly number[][]): number[] | null {
  const usable = vectors.filter((vector) => vector.length > 0);
  if (!usable.length) return null;
  const dim = usable[0].length;
  const sum = new Array<number>(dim).fill(0);
  let counted = 0;
  for (const vector of usable) {
    if (vector.length !== dim) continue;
    for (let index = 0; index < dim; index += 1) sum[index] += vector[index];
    counted += 1;
  }
  if (!counted) return null;
  let norm = 0;
  for (let index = 0; index < dim; index += 1) {
    sum[index] /= counted;
    norm += sum[index] * sum[index];
  }
  norm = Math.sqrt(norm);
  if (!(norm > 0)) return null;
  return sum.map((value) => value / norm);
}

/* ---------------- 任务（长任务：一次请求整段音频） ---------------- */

export type DiarizationState = "idle" | "running" | "done" | "failed" | "cancelled";

export type DiarizationStatus = DiarizationResult & {
  state: DiarizationState;
  progress: number;
  detail: string;
  error: string;
  /** 本次任务属于哪场会议：把结果写回发言人与逐字记录时用它核对。 */
  meetingId: string;
  /** 转写/分离请求里用的模型名（识别服务的）。 */
  model: string;
  /**
   * 向量化服务给出的声纹模型名（如 iic/speech_campplus_sv_zh-cn_16k-common）。
   *
   * 声纹库按模型名归档：入库的就是它，没走向量化服务时为空字符串
   * （此时发言人的模型退回识别服务的模型名）。
   */
  embedModel: string;
};

type Job = DiarizationStatus & { cancelled: boolean; controller: AbortController | null };

let job: Job | null = null;

const idleJob = (): Job => ({
  state: "idle",
  progress: 0,
  detail: "",
  error: "",
  meetingId: "",
  model: "",
  embedModel: "",
  segments: [],
  speakers: [],
  shape: "",
  durationMs: 0,
  cancelled: false,
  controller: null,
});

export function diarizationStatus(): DiarizationStatus {
  if (!job) return idleJob();
  const { cancelled: _cancelled, controller: _controller, ...status } = job;
  return status;
}

export function cancelDiarization(): DiarizationStatus {
  if (job && job.state === "running") {
    job.cancelled = true;
    job.detail = "正在中止…";
    job.controller?.abort();
  }
  return diarizationStatus();
}

/** 开始一次说话人分离：逐段录音请求识别服务，合并成一份带说话人的转写。 */
export function startDiarization(input: DiarizationInput, env: ServiceEnv): DiarizationStatus {
  if (job && job.state === "running") {
    throw HttpError.conflict("已有一个说话人分离任务在进行中，请先等它结束或中止它", "DIARIZE_BUSY");
  }
  const url = transcriptionUrl(input.endpoint);
  if (!url) throw HttpError.badRequest("说话人分离接口地址不正确，请填写形如 http://host:8080 的地址", "DIARIZE_BAD_ENDPOINT");
  // 地址写错时立刻报出来，而不是等分离跑完才发现一位发言人都没有向量
  if (input.embedEndpoint.trim() && !embeddingUrl(input.embedEndpoint)) {
    throw HttpError.badRequest("声纹向量化接口地址不正确，请填写形如 http://host:8090 的地址", "EMBED_BAD_ENDPOINT");
  }
  if (!input.recordings.length) throw HttpError.badRequest("没有可分离说话人的音频文件");

  job = {
    ...idleJob(),
    state: "running",
    detail: "正在读取音频",
    meetingId: input.meetingId,
    model: input.model,
  };
  const current = job;
  void run(current, input, env, url);
  return diarizationStatus();
}

/**
 * 分离任务分两条路走，配了向量化服务就走本地那条。
 *
 * - **本地声纹聚类**（`diarize-local.ts`）：识别服务只回答「说了什么」，说话人由我们用
 *   CAM++ 向量自己切。实测识别服务的 `speaker` 字段不可用——一段 22 秒的两人对话只给
 *   一个标签，同一个人的两段录音标签还会乱跳，照单全收的结果就是所有人都算成一个人；
 * - **识别服务标签**（老路径）：没有向量化服务时保留原行为：用它的 `speaker` 标签分簇、
 *   用它自带的声纹（服务端带 `--diarize-embedder`）。
 */
async function run(current: Job, input: DiarizationInput, env: ServiceEnv, url: string): Promise<void> {
  if (embeddingUrl(input.embedEndpoint)) {
    await runLocal(current, input, url);
    return;
  }
  await runAsrLabels(current, input, env, url);
}

async function runAsrLabels(current: Job, input: DiarizationInput, env: ServiceEnv, url: string): Promise<void> {
  const segments: DiarizedSegment[] = [];
  const speakers = new Map<string, DiarizedSpeaker>();
  /** 每位发言人说过的时间段：向量化时按它们从录音里剪出这个人的语音。 */
  const clips = new Map<string, ClipSpan[]>();
  const sourceBytes = input.recordings.reduce((sum, item) => sum + (item.durationMs || 0), 0);
  let doneMs = 0;
  // 多段录音合并成一条时间轴：识别服务对每段都从 0 开始报时间，
  // 必须按录音顺序累加偏移，否则第二段起的时间戳与整段音频完全对不上
  // （面板会拿这些时间戳去算「实时转写覆盖了多少」并直接展示在逐字记录里）。
  let offsetMs = 0;
  try {
    for (const [recordingIndex, recording] of input.recordings.entries()) {
      if (current.cancelled) break;
      current.detail = `正在分离说话人 · ${recording.name}（${Math.round(doneMs / 1000)} / ${Math.round(sourceBytes / 1000)} 秒）`;
      current.controller = new AbortController();
      const timeout = setTimeout(() => current.controller?.abort(), REQUEST_TIMEOUT_MS);
      let parsed: DiarizationResult;
      try {
        const file = readFileSync(recording.path);
        // 用实际文件时长校准时间轴（识别服务按秒报时间，缺 *_ms 时要换算）
        const fileDurationMs = Math.round((file.length - 44) / (32 / 1000) / 1000);
        const response = await requestTranscription(
          url,
          { model: input.model, language: input.language, file, filename: recording.name || "audio.wav" },
          current.controller.signal,
        );
        parsed = parseDiarization(response.payload, fileDurationMs || recording.durationMs);
        dumpSample(env, recording.name, response.text, parsed.shape);
      } catch (error) {
        if (current.cancelled) break;
        throw error;
      } finally {
        clearTimeout(timeout);
        current.controller = null;
      }
      current.shape = parsed.shape;
      current.durationMs = Math.round(current.durationMs + parsed.durationMs);
      for (const segment of parsed.segments) {
        segments.push({ ...segment, startMs: segment.startMs + offsetMs });
        // 同时记下这段音频在录音里的位置：向量化服务按它剪出这位发言人的语音
        if (!segment.speaker) continue;
        const list = clips.get(segment.speaker) ?? [];
        list.push({ recordingIndex, startMs: segment.startMs, endMs: segment.startMs + segment.durationMs });
        clips.set(segment.speaker, list);
      }
      for (const speaker of parsed.speakers) {
        const existing = speakers.get(speaker.label);
        if (!existing) {
          speakers.set(speaker.label, { ...speaker });
          continue;
        }
        existing.segmentCount += speaker.segmentCount;
        existing.durationMs += speaker.durationMs;
        if (!existing.embedding) existing.embedding = speaker.embedding;
      }
      // 偏移按「面板记录的分段时长」推进：面板的 totalDuration 用的是同一个值，
      // 只有两边口径一致，覆盖度判断才对得上
      const spanMs = recording.durationMs || parsed.durationMs;
      offsetMs += spanMs;
      doneMs += spanMs;
      current.progress = sourceBytes > 0 ? Math.min(1, doneMs / sourceBytes) : 0;
      current.segments = segments;
      current.speakers = [...speakers.values()];
    }

    if (current.cancelled) {
      current.state = "cancelled";
      current.detail = "已中止（已识别的内容保留）";
      current.error = "";
      return;
    }
    // 声纹向量：交给独立的向量化服务算（配了才走这条）。
    // 失败不抛错：标签与时间轴已经拿到了，没有向量的发言人退回人工指定。
    const embedded = await attachEmbeddings(input, current, speakers, clips);
    current.embedModel = embedded.model;
    if (embedded.note) current.shape = current.shape ? `${current.shape} · ${embedded.note}` : embedded.note;

    current.progress = 1;
    current.segments = segments;
    current.speakers = [...speakers.values()].sort((a, b) => b.durationMs - a.durationMs);

    // 中止发生在算向量的过程中：标签、时间轴与已经拿到的向量都保留
    if (current.cancelled) {
      current.state = "cancelled";
      current.detail = "已中止（已识别的发言人保留）";
      current.error = "";
      return;
    }

    const withVoiceprint = current.speakers.filter((item) => item.embedding).length;
    const missing = current.speakers.length - withVoiceprint;
    current.state = "done";
    current.detail = `识别到 ${current.speakers.length} 位发言人（${withVoiceprint} 位带声纹）${
      missing ? ` · ${missing} 位没有向量` : ""
    }`;
    current.error = withVoiceprint
      ? ""
      : embedded.reason
        ? `声纹向量化没有拿到向量：${embedded.reason}；自动匹配无法进行，可先人工指定`
        : "识别服务没有返回声纹向量：自动匹配无法进行，可先人工指定";
  } catch (error) {
    if (current.cancelled) {
      current.state = "cancelled";
      current.detail = "已中止";
      return;
    }
    current.state = "failed";
    current.error = error instanceof Error ? error.message : String(error);
    current.detail = current.error;
  } finally {
    current.controller = null;
  }
}

/* ---------------- 本地声纹聚类（配了向量化服务时走这条） ---------------- */

/** 本地分离的整体预算：逐轮转写比「一次整段」多不少往返，时间给足。 */
const LOCAL_BUDGET_MS = 90 * 60_000;
/** 单轮转写的上限。 */
const TURN_TIMEOUT_MS = 3 * 60_000;

/**
 * 本地声纹分离 + 逐轮转写。
 *
 * 识别服务只负责把字写出来；「哪一段是谁」由我们用 CAM++ 向量自己判（见
 * `diarize-local.ts`）。好处是文字天生带着发言人：每一轮都是单独送出去转写的，
 * 不会出现「一段文字里混着两个人」这种事后拆不开的情况。
 */
async function runLocal(current: Job, input: DiarizationInput, url: string): Promise<void> {
  const segments: DiarizedSegment[] = [];
  const speakers = new Map<string, DiarizedSpeaker>();
  const sourceBytes = input.recordings.reduce((sum, item) => sum + (item.durationMs || 0), 0);
  let doneMs = 0;
  let offsetMs = 0;
  let windows = 0;
  let failedTurns = 0;
  try {
    for (const [recordingIndex, recording] of input.recordings.entries()) {
      if (current.cancelled) break;
      current.detail = `正在解码 ${recording.name}（声纹分离）`;
      const clip = await decodeRecording(recording, input.ffmpeg);
      // 多段录音时给标签加前缀：每段录音的「发言人 1」是各数各的，不加前缀会撞名
      const prefix = input.recordings.length > 1 ? `${recordingIndex + 1}-` : "";
      current.controller = new AbortController();
      const timeout = setTimeout(() => current.controller?.abort(), LOCAL_BUDGET_MS);
      let result: LocalDiarization;
      try {
        result = await diarizeLocally({
          pcm: clip.pcm,
          embedEndpoint: input.embedEndpoint,
          threshold: input.clusterThreshold,
          signal: current.controller.signal,
          onProgress: (detail) => {
            current.detail = detail;
          },
          transcribe: (pcm, name) => transcribeTurn(url, input, pcm, name),
        });
      } finally {
        clearTimeout(timeout);
        current.controller = null;
      }
      if (current.cancelled) break;
      if (result.model) current.embedModel = result.model;
      windows += result.windowCount;
      failedTurns += result.failedTurns;
      for (const turn of result.turns) {
        // 转写失败的轮次也写进去（文字为空）：这一轮的发言人归属与时间轴是真的，
        // 「确认参与人」要靠它给这位发言人一段试听音频；丢掉的话，这个人就只剩一个
        // 名字、听不到声音，也就无从判断该改成谁。失败轮数另外在结论里说明。
        segments.push({
          startMs: turn.startMs + offsetMs,
          durationMs: turn.endMs - turn.startMs,
          text: turn.text,
          speaker: `${prefix}${turn.label}`,
        });
      }
      for (const speaker of result.speakers) {
        if (!speaker.embedding.length) continue;
        const label = `${prefix}${speaker.label}`;
        const existing = speakers.get(label);
        if (!existing) {
          speakers.set(label, {
            label,
            embedding: speaker.embedding,
            segmentCount: speaker.segmentCount,
            durationMs: speaker.durationMs,
          });
          continue;
        }
        existing.segmentCount += speaker.segmentCount;
        existing.durationMs += speaker.durationMs;
        // 同一个人跨录音出现：两份向量取平均，比只留第一份更稳
        existing.embedding =
          existing.embedding && speaker.embedding
            ? average([existing.embedding, speaker.embedding])
            : existing.embedding ?? speaker.embedding;
      }
      const spanMs = recording.durationMs || Math.round(clip.durationMs);
      offsetMs += spanMs;
      doneMs += spanMs;
      current.durationMs = Math.round(current.durationMs + clip.durationMs);
      current.progress = sourceBytes > 0 ? Math.min(1, doneMs / sourceBytes) : 0;
      current.segments = segments;
      current.speakers = [...speakers.values()].sort((a, b) => b.durationMs - a.durationMs);
    }

    if (current.cancelled) {
      current.state = "cancelled";
      current.detail = "已中止（已识别的发言人保留）";
      current.error = "";
      return;
    }
    if (!current.speakers.length) {
      current.state = "failed";
      current.error = "本地声纹分离没有得到任何发言人：这段音频可能没有可用的语音";
      current.detail = current.error;
      return;
    }
    if (!segments.length) {
      // 说话人切出来了、文字一句没拿到：这一步的产出不完整，如实报错而不是装作成功
      current.state = "failed";
      current.error = "逐轮转写没有拿到任何文字：确认识别服务的转写接口可用";
      current.detail = current.error;
      return;
    }
    current.progress = 1;
    current.state = "done";
    current.error = "";
    current.speakers = [...speakers.values()].sort((a, b) => b.durationMs - a.durationMs);
    current.detail = `本地声纹分离：${current.speakers.length} 位发言人 · ${segments.length} 轮发言`;
    current.shape = [
      `本地声纹聚类（CAM++）：${windows} 个窗口 → ${current.speakers.length} 位发言人`,
      `门限 ${input.clusterThreshold.toFixed(2)}`,
      failedTurns ? `${failedTurns} 轮转写失败` : "",
    ]
      .filter(Boolean)
      .join(" · ");
  } catch (error) {
    if (current.cancelled) {
      current.state = "cancelled";
      current.detail = "已中止";
      return;
    }
    current.state = "failed";
    current.error = error instanceof Error ? error.message : String(error);
    current.detail = current.error;
  } finally {
    current.controller = null;
  }
}

/** 把一轮发言送去识别服务转写：只要文字（时间轴我们自己在上面定好了）。 */
async function transcribeTurn(url: string, input: DiarizationInput, pcm: Buffer, filename: string): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TURN_TIMEOUT_MS);
  try {
    const response = await requestTranscription(
      url,
      { model: input.model, language: input.language, file: wrapWav(pcm), filename },
      controller.signal,
    );
    return transcriptText(response.payload);
  } finally {
    clearTimeout(timeout);
  }
}

/** 从转写响应里取纯文字：先看顶层 `text`，没有就拼 `segments[].text`。 */
function transcriptText(payload: unknown): string {
  const root = asRecord(payload);
  if (!root) return "";
  const text = asText(pickField(root, ["text", "transcript"]));
  if (text.trim()) return text;
  return asArray(pickField(root, ["segments", "results", "chunks"]))
    .map((item) => asText(pickField(asRecord(item) ?? {}, ["text", "content", "transcript"])))
    .join("");
}

/** 把原始响应落盘一份：字段名和我们的猜测不一致时，直接看它就行。 */
function dumpSample(env: ServiceEnv, name: string, text: string, shape: string): void {
  try {
    const target = join(env.tmpDir, "diarize-sample.json");
    writeFileSync(target, `${shape}\n${text.slice(0, SAMPLE_LIMIT)}`, "utf8");
  } catch {
    /* 落盘失败不影响识别：结论里已经写明用到了哪些字段 */
  }
}

/* ---------------- 声纹向量化 ---------------- */

/**
 * 给每位发言人补上声纹向量。
 *
 * 按「这位发言人说过的时间段」从录音里剪出音频、拼成一段 WAV，交给向量化服务
 * （crispasrembed / CAM++）算一个单位化向量。片段之间的静音顺势被去掉，
 * 服务侧再按 VAD 切短、按时长加权平均，回来的就是整簇声音的声纹。
 *
 * 只裁剪、只上传「这个人说过的话」：整段录音动辄上百兆，逐位发言人重传一遍
 * 既慢又没必要。录音只解码一次，所有发言人复用同一份 PCM。
 */
async function attachEmbeddings(
  input: DiarizationInput,
  current: Job,
  speakers: Map<string, DiarizedSpeaker>,
  clips: Map<string, ClipSpan[]>,
): Promise<{ model: string; note: string; reason: string }> {
  const url = embeddingUrl(input.embedEndpoint);
  if (!url) return { model: "", note: "", reason: "" };

  // 换了向量模型，识别服务自带的声纹就一律作废：两边的向量不可比，
  // 同一个标签下更不能一半 CAM++ 一半 titanet——那会以「同一个模型」的名义存进声纹库。
  for (const speaker of speakers.values()) speaker.embedding = null;

  /** 解码结果缓存：解码失败用空 Buffer 记住，避免每位发言人都重试一遍。 */
  const decoded = new Map<number, Buffer>();
  const failures: string[] = [];
  let model = "";
  let attached = 0;
  let index = 0;

  current.controller = new AbortController();
  const timeout = setTimeout(() => current.controller?.abort(), EMBED_BUDGET_MS);
  const signal = current.controller.signal;
  try {
    const pcmOf = async (recordingIndex: number): Promise<Buffer> => {
      const cached = decoded.get(recordingIndex);
      if (cached) return cached;
      const recording = input.recordings[recordingIndex];
      if (!recording) return Buffer.alloc(0);
      current.detail = `正在解码 ${recording.name} 用于声纹提取`;
      try {
        const clip = await decodeRecording(recording, input.ffmpeg);
        decoded.set(recordingIndex, clip.pcm);
        return clip.pcm;
      } catch (error) {
        push(failures, `${recording.name} 解码失败：${messageOf(error)}`);
        decoded.set(recordingIndex, Buffer.alloc(0));
        return Buffer.alloc(0);
      }
    };

    for (const [label, speaker] of speakers) {
      if (current.cancelled) break;
      index += 1;
      const spans = pickSpans(clips.get(label) ?? []);
      if (!spans.length) continue;
      current.detail = `正在计算声纹向量 · ${index} / ${speakers.size}`;
      try {
        // 片段按录音分组：同一段录音只解一次，再按时间顺序拼接
        const byRecording = new Map<number, PcmSpan[]>();
        for (const span of spans) {
          const list = byRecording.get(span.recordingIndex) ?? [];
          list.push({ startMs: span.startMs, endMs: span.endMs });
          byRecording.set(span.recordingIndex, list);
        }
        const parts: Buffer[] = [];
        for (const [recordingIndex, ranges] of byRecording) {
          const pcm = await pcmOf(recordingIndex);
          if (!pcm.length) continue;
          const piece = concatPcm(pcm, ranges);
          if (piece.length) parts.push(piece);
        }
        if (!parts.length) continue;

        const merged = Buffer.concat(parts);
        const result = await requestEmbedding(url, { file: wrapWav(merged), filename: `${label}.wav` }, signal);
        // 单位化后再入库：库里的条目与探针同一口径，余弦相似度退化成点积
        const unit = normalizeEmbedding(result.embedding);
        if (!unit) {
          push(failures, `${label}：返回的向量不可用`);
          continue;
        }
        speaker.embedding = [...unit];
        if (!model) model = result.model;
        attached += 1;
      } catch (error) {
        if (current.cancelled) break;
        push(failures, `${label}：${messageOf(error)}`);
      }
    }
  } finally {
    clearTimeout(timeout);
    current.controller = null;
  }

  const note = model
    ? `声纹：向量化服务 ${model}（${attached} 位）`
    : `声纹：向量化服务没有返回向量（${failures[0] ?? "原因未知"}）`;
  return { model, note, reason: attached ? "" : failures[0] ?? "" };
}

/** 挑出用来算向量的片段：按时间轴均匀取（别只看开头），总时长超上限就停。 */
function pickSpans(spans: readonly ClipSpan[]): ClipSpan[] {
  if (!spans.length) return [];
  const step = Math.max(1, Math.ceil(spans.length / MAX_SPEECH_SPANS));
  const picked: ClipSpan[] = [];
  let total = 0;
  for (let index = 0; index < spans.length; index += step) {
    const span = spans[index];
    const width = Math.max(0, span.endMs - span.startMs);
    // 第一段无论多长都留着：极端情况下总得有个片段可算
    if (picked.length && total + width > MAX_SPEECH_MS) break;
    picked.push(span);
    total += width;
  }
  return picked;
}

/** 失败原因只留头几条：结论里显示不下，也不该被同一句话刷屏。 */
function push(list: string[], message: string): void {
  if (list.length >= 3 || list.includes(message)) return;
  list.push(message);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
