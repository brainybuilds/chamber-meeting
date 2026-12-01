/**
 * 声纹向量工具：编解码、单位化、相似度与匹配。
 *
 * 向量由声纹向量化服务（crispasrembed / CAM++）给出，服务侧只做两件事：
 *   1. 把它按 Float32 小端存进 SQLite（BLOB）；
 *   2. 用余弦相似度判断「这段声音像不像库里已有的人」。
 *
 * 余弦相似度前统一单位化，比较退化成点积，跨维度也能直接算（但不同模型之间不可比）。
 */

/**
 * 兜底的自动匹配下限：面板没有传阈值时用它。
 *
 * 真正生效的阈值来自面板的「声纹规范值」（录音大模型配置 → 声纹识别）：阈值是模型口径，
 * 换向量模型必须重新标定，写死在服务侧只会造出「面板算已匹配、服务端却不认人」的矛盾。
 * 这里的兜底值按 CAM++ 给。
 */
export const VOICEPRINT_MATCH_THRESHOLD = 0.5;

/**
 * 兜底的「可能值」下限：面板没有传时用它。
 *
 * 相似度过了可能值、却不到规范值的算「待确认」：服务侧默认仍按「最像的人」认下，
 * 由用户在「确认参与人」页复核（见 handlers/speakers.ts 的 decideSpeaker）。
 * 只有低于可能值才留成「发言人 N」等人点名。
 */
export const VOICEPRINT_POSSIBLE_THRESHOLD = 0.25;

/** 取匹配阈值（规范值）：面板给的值合法就用它，缺失或非数字回落兜底值，越界夹回 0 - 1。 */
export function matchThreshold(value: unknown): number {
  return clampRatio(value, VOICEPRINT_MATCH_THRESHOLD);
}

/** 取可能值：面板给的值合法就用它，缺失或非数字回落兜底值，越界夹回 0 - 1。 */
export function matchPossible(value: unknown): number {
  return clampRatio(value, VOICEPRINT_POSSIBLE_THRESHOLD);
}

/** 0 - 1 之间的比例：非法值回落兜底值。 */
function clampRatio(value: unknown, fallback: number): number {
  const parsed =
    typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(1, Math.max(0, parsed));
}

/** 浮点数组 → Float32 小端字节（SQLite BLOB）。 */
export function encodeEmbedding(values: readonly number[]): Buffer {
  const vector = new Float32Array(values);
  return Buffer.from(vector.buffer, vector.byteOffset, vector.byteLength);
}

/** Float32 小端字节 → 浮点数组；维度不符或为空时返回 null。 */
export function decodeEmbedding(blob: Buffer | Uint8Array | null, dim: number): Float32Array | null {
  if (!blob || blob.byteLength === 0 || blob.byteLength % 4 !== 0) return null;
  const length = blob.byteLength / 4;
  if (dim > 0 && length !== dim) return null;
  const copy = Buffer.from(blob as Uint8Array);
  const vector = new Float32Array(copy.buffer, copy.byteOffset, length);
  return vector.some((value) => Number.isFinite(value) && value !== 0) ? vector : null;
}

/** 单位化（零向量返回 null）：余弦相似度可以直接用点积。 */
export function normalizeEmbedding(values: Float32Array | readonly number[]): Float32Array | null {
  let sum = 0;
  for (const value of values) sum += value * value;
  const norm = Math.sqrt(sum);
  if (!Number.isFinite(norm) || norm <= 0) return null;
  const result = new Float32Array(values.length);
  for (let index = 0; index < values.length; index += 1) result[index] = values[index] / norm;
  return result;
}

/** 余弦相似度：输入需为单位向量。 */
export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  const length = Math.min(a.length, b.length);
  let sum = 0;
  for (let index = 0; index < length; index += 1) sum += a[index] * b[index];
  return Number.isFinite(sum) ? sum : 0;
}

/** 多个样本取平均后单位化：把同一人的多段声纹合成一份更稳的模板。 */
export function averageEmbeddings(samples: readonly Float32Array[]): Float32Array | null {
  const usable = samples.filter((sample) => sample.length > 0);
  if (!usable.length) return null;
  const dim = usable[0].length;
  const sum = new Float32Array(dim);
  let counted = 0;
  for (const sample of usable) {
    if (sample.length !== dim) continue;
    for (let index = 0; index < dim; index += 1) sum[index] += sample[index];
    counted += 1;
  }
  if (!counted) return null;
  for (let index = 0; index < dim; index += 1) sum[index] /= counted;
  return normalizeEmbedding(sum);
}

/**
 * 把新样本并进已有模板：按样本数加权。
 *
 * 一个人的声纹越攒越多时，旧模板的权重应当高于单个新样本，
 * 否则一次噪声大的录音就会把模板带偏。
 */
export function mergeEmbedding(
  base: Float32Array | null,
  baseSamples: number,
  sample: Float32Array,
): Float32Array | null {
  const usable = normalizeEmbedding(sample);
  if (!usable) return base;
  if (!base || base.length !== usable.length || baseSamples <= 0) return usable;
  const weight = baseSamples;
  const merged = new Float32Array(usable.length);
  for (let index = 0; index < usable.length; index += 1) {
    merged[index] = (base[index] * weight + usable[index]) / (weight + 1);
  }
  return normalizeEmbedding(merged);
}

export type VoiceprintCandidate = {
  id: string;
  participantId: string | null;
  name: string;
  model: string;
  embedding: Float32Array;
};

export type VoiceprintMatch = {
  /** 命中的声纹库条目；没有达到阈值时为 null。 */
  voiceprint: VoiceprintCandidate | null;
  /** 最佳相似度（即使低于阈值也返回，界面用来展示「最像谁」）。 */
  similarity: number;
  /** 相似度最高的几条候选（含未达阈值的），供界面参考。 */
  alternatives: Array<{ voiceprint: VoiceprintCandidate; similarity: number }>;
};

/**
 * 在声纹库里找最像的人。
 *
 * `probe` 需为单位向量；库里的条目按模型过滤后再比（不同模型不可比）。
 */
export function matchVoiceprint(
  probe: Float32Array,
  library: readonly VoiceprintCandidate[],
  threshold = VOICEPRINT_MATCH_THRESHOLD,
  limit = 3,
): VoiceprintMatch {
  const scored: Array<{ voiceprint: VoiceprintCandidate; similarity: number }> = [];
  for (const candidate of library) {
    if (candidate.embedding.length !== probe.length) continue;
    scored.push({ voiceprint: candidate, similarity: cosineSimilarity(probe, candidate.embedding) });
  }
  scored.sort((a, b) => b.similarity - a.similarity);
  const best = scored[0] ?? null;
  return {
    voiceprint: best && best.similarity >= threshold ? best.voiceprint : null,
    similarity: best ? best.similarity : 0,
    alternatives: scored.slice(0, Math.max(1, limit)),
  };
}
