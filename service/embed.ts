import { HttpError } from "./http";
import { PCM_BYTES_PER_SAMPLE, PCM_CHANNELS, PCM_SAMPLE_RATE, SAMPLES_PER_MS } from "./recorder";

/**
 * 声纹向量化服务客户端（crispasrembed，FunASR CAM++）。
 *
 * 分工：识别服务只负责转写文字；向量交给独立部署的向量化服务算，服务侧既用它切分
 * 说话人（`diarize-local.ts`：按窗口取向量后聚类），也用它给每位发言人算声纹——
 * 把某位发言人说过的语音从录音里剪出来拼成一段 WAV，一次请求换一个单位化向量。
 * 向量只留在服务里，面板拿到的仍然是匹配结果。
 *
 * 协议（见 `crispasrembed/README.md`）：
 *
 * ```
 * POST {endpoint}/v1/audio/embeddings    multipart：file（wav 最省事）
 *   → { model, dim, embedding: [...单位化...], duration_ms, speech_ms, segment_count, elapsed_ms }
 * ```
 *
 * 这里只做「给一段音频、拿一个向量」，匹配与入库仍在 handlers/speakers.ts 里。
 */

/** 单个请求的上限：一次只算一位发言人的语音，慢一点可以等，但不能无限等。 */
const REQUEST_TIMEOUT_MS = 5 * 60_000;

/** WAV 头长度：标准 44 字节 PCM，与 `service/capture.ts` 写录音时一致。 */
const WAV_HEADER_BYTES = 44;

export type EmbeddingResult = {
  /** 单位化向量（服务侧已经单位化，这里再兜一次）。 */
  embedding: number[];
  /** 出向量的模型名：声纹库按它归档，换模型后不会和旧条目混着比。 */
  model: string;
  dim: number;
  durationMs: number;
  /** 被判定为语音的时长：太短说明这段音频没有可用语音。 */
  speechMs: number;
  segmentCount: number;
  elapsedMs: number;
};

/** 一位发言人语音里的一小段：落在哪段录音、录音内的起止（毫秒）。 */
export type PcmSpan = { startMs: number; endMs: number };

/* ---------------- 地址 ---------------- */

/** 把配置里的地址补成向量化接口地址：`host:8090` / `http://host:8090` 都接受。 */
export function embeddingUrl(endpoint: string): string {
  const raw = endpoint.trim();
  if (!raw) return "";
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
  try {
    const url = new URL(withScheme);
    if (!url.pathname || url.pathname === "/") url.pathname = "/v1/audio/embeddings";
    return url.toString();
  } catch {
    return "";
  }
}

/* ---------------- 请求 ---------------- */

type FetchLike = typeof fetch;

export async function requestEmbedding(
  url: string,
  input: { file: Buffer; filename: string },
  signal: AbortSignal,
): Promise<EmbeddingResult> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(input.file)], { type: "audio/wav" }), input.filename);

  const started = Date.now();
  const response = await (fetch as FetchLike)(url, { method: "POST", body: form, signal });
  const text = await response.text();
  if (!response.ok) {
    throw new HttpError(
      502,
      "EMBED_FAILED",
      `声纹向量化请求失败（HTTP ${response.status}）：${detailOf(text) || "服务没有返回内容"}`,
    );
  }
  let payload: unknown;
  try {
    payload = JSON.parse(text) as unknown;
  } catch {
    throw new HttpError(502, "EMBED_BAD_RESPONSE", `声纹向量化返回的不是 JSON：${text.slice(0, 200)}`);
  }
  const result = parseEmbedding(payload);
  return { ...result, elapsedMs: result.elapsedMs || Date.now() - started };
}

/** 请求超时用：给整段「逐位发言人算向量」的过程设一个上限。 */
export function embeddingTimeoutMs(): number {
  return REQUEST_TIMEOUT_MS;
}

/* ---------------- 响应解析 ---------------- */

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

const asText = (value: unknown): string => (typeof value === "string" ? value : "");

const asNumber = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
  }
  return null;
};

/** 向量：只接受纯数字数组（或对象里的 values 字段）。 */
function vectorOf(value: unknown): number[] | null {
  const list = Array.isArray(value)
    ? value
    : Array.isArray(asRecord(value)?.values)
      ? (asRecord(value)?.values as unknown[])
      : null;
  if (!list || !list.length) return null;
  const vector: number[] = [];
  for (const item of list) {
    const num = asNumber(item);
    if (num === null) return null;
    vector.push(num);
  }
  return vector;
}

/** 宽松解析：`embedding` 是唯一的硬要求，其余字段缺了也能用（维度退回向量长度）。 */
export function parseEmbedding(payload: unknown): EmbeddingResult {
  const root = asRecord(payload);
  if (!root) throw new HttpError(502, "EMBED_BAD_RESPONSE", "声纹向量化返回的结构无法识别");
  const vector = vectorOf(root.embedding ?? root.embedding_values ?? root.vector);
  if (!vector) {
    throw new HttpError(
      502,
      "EMBED_NO_VECTOR",
      `声纹向量化服务没有返回向量${Object.keys(root).length ? `（返回字段：${Object.keys(root).join(" / ")}）` : ""}`,
    );
  }
  return {
    embedding: vector,
    model: asText(root.model).trim(),
    dim: asNumber(root.dim) ?? vector.length,
    durationMs: Math.round(asNumber(root.duration_ms) ?? 0),
    speechMs: Math.round(asNumber(root.speech_ms) ?? 0),
    segmentCount: Math.round(asNumber(root.segment_count) ?? 0),
    elapsedMs: Math.round(asNumber(root.elapsed_ms) ?? 0),
  };
}

/** 失败响应里的原因：服务侧报错都是 `{"detail": "…"}`。 */
function detailOf(text: string): string {
  try {
    const parsed = JSON.parse(text) as unknown;
    const detail = asRecord(parsed)?.detail;
    if (typeof detail === "string" && detail.trim()) return detail.trim().slice(0, 300);
  } catch {
    /* 不是 JSON：直接用原文 */
  }
  return text.trim().slice(0, 300);
}

/* ---------------- 音频拼接 ---------------- */

/**
 * 从 16kHz 单声道 PCM16 里取一段（毫秒，越界夹回）。
 *
 * 分离服务给的是逐段时间轴；把这些片段首尾相接就是「这个人说过的所有话」，
 * 片段之间的静音顺势被去掉，正好省下一次 VAD。
 */
export function slicePcm(pcm: Buffer, startMs: number, endMs: number): Buffer {
  const from = Math.max(0, Math.min(Math.round(startMs * SAMPLES_PER_MS) * PCM_BYTES_PER_SAMPLE, pcm.length));
  const to = Math.max(from, Math.min(Math.round(endMs * SAMPLES_PER_MS) * PCM_BYTES_PER_SAMPLE, pcm.length));
  return pcm.subarray(from, to);
}

/** 把一段 PCM 里的多个区间按顺序拼起来（空区间忽略）。 */
export function concatPcm(pcm: Buffer, spans: readonly PcmSpan[]): Buffer {
  const parts = spans.map((span) => slicePcm(pcm, span.startMs, span.endMs)).filter((part) => part.length > 0);
  return parts.length ? Buffer.concat(parts) : Buffer.alloc(0);
}

/** 把 PCM16 包成 WAV：向量化服务按文件读最省事，也就不必依赖上传方懂格式。 */
export function wrapWav(pcm: Buffer): Buffer {
  const header = Buffer.alloc(WAV_HEADER_BYTES);
  const byteRate = PCM_SAMPLE_RATE * PCM_CHANNELS * PCM_BYTES_PER_SAMPLE;
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(PCM_CHANNELS, 22);
  header.writeUInt32LE(PCM_SAMPLE_RATE, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(PCM_CHANNELS * PCM_BYTES_PER_SAMPLE, 32);
  header.writeUInt16LE(PCM_BYTES_PER_SAMPLE * 8, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}
