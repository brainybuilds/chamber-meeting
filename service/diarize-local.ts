import { embeddingUrl, parseEmbedding, slicePcm, wrapWav } from "./embed";
import { HttpError } from "./http";
import { PCM_BYTES_PER_SAMPLE, PCM_SAMPLE_RATE } from "./recorder";
import { cosineSimilarity, normalizeEmbedding } from "./voiceprint";

/**
 * 本地说话人分离：不再依赖识别服务的 `speaker` 字段，用声纹向量化服务（CAM++）自己聚类。
 *
 * 为什么需要它：识别服务的「说话人分离」在真实部署里给不出可用的轮次——实测一段
 * 22 秒、两个人来回说话的录音，它只返回**一段、一个**说话人标签，而且同一个人的两段
 * 录音标签还会前后不一致（A / B 乱跳）。服务侧要是照单全收，结果就是「所有人都算成
 * 同一个人」：那一簇声纹是两个人的混合平均，拿它去声纹库认人，只能匹配到 60% 上下。
 *
 * 说话人到底有几个只能靠声音本身判断，因此这里自己做三件事：
 *
 * 1. **滑窗取向量**：按 4 秒 / 步进 2 秒切窗，先按能量丢掉整窗静音，再把窗口分批交给
 *    向量化服务换成单位向量（批量接口一次带一批，避免上千次 HTTP 往返）；
 * 2. **聚类**：按时间顺序做「领头聚类」发现说话人，再用簇心重分配两遍消掉先来后到的
 *    偏差；门限就是配置里的「声纹规范值」——它本来就是为这个模型标定的值；
 * 3. **成轮次**：连续同簇的窗口并成一轮，边界吸附到能量最低点（否则会把字切一半），
 *    再逐轮送去转写——文字因此天然带着发言人归属，不必猜哪句话是谁说的。
 *
 * 全程只用「单位化向量 + 余弦相似度」，与声纹库、认人那套完全同一口径。
 */

/* ---------------- 参数 ---------------- */

/**
 * 滑窗长度与步进（毫秒）。
 *
 * 4 秒是 CAM++ 的甜点：2 秒窗口的向量抖得厉害，同一个人相邻窗口都能掉到 0.5 以下，
 * 聚类会被噪声牵着走；再长（8 秒以上）又会把邻座的话卷进同一个向量里。
 */
const WINDOW_MS = 4000;
const HOP_MS = 2000;
/** 一个窗口里至少要有这么多语音：整窗静音（说话之间的停顿）算出来的向量是噪声。 */
const MIN_SPEECH_IN_WINDOW_MS = 800;
/** 一次向量请求带多少个窗口：太小 HTTP 开销占比高，太大则单个请求要等很久。 */
const WINDOWS_PER_REQUEST = 32;
/** 每位发言人至少要说的时长（毫秒）：更短的簇并进最像的簇，别让一声咳嗽单独成一个人。 */
const MIN_SPEAKER_MS = 3000;
/** 一场会议最多认几个说话人：再多通常不是「人声不同」，而是噪声把同一个人切碎了。 */
const MAX_SPEAKERS = 8;
/** 轮次边界吸附半径（毫秒）：边界落在音节中间会把字切掉。 */
const SNAP_MS = 600;
/** 参与聚类的窗口数上限：超长会议按 stride 抽稀，向量与聚类都不至于撑爆内存。 */
const MAX_CLUSTER_WINDOWS = 2400;
/** 能量 VAD 的帧长（毫秒）。 */
const FRAME_MS = 20;
/** 语音判定门槛下限与「整段静音」判定线：与面板侧 VAD 同一套口径。 */
const MIN_RMS = 0.005;
const SILENCE_RMS = 0.004;

/* ---------------- 类型 ---------------- */

/** 一轮发言：时间区间 + 归属的说话人标签 + 这一轮的文字（转写失败时为空串）。 */
export type LocalTurn = { startMs: number; endMs: number; label: string; text: string };

/** 一位发言人：标签、声纹向量、轮数与总时长。 */
export type LocalSpeaker = { label: string; embedding: number[]; segmentCount: number; durationMs: number };

export type LocalDiarization = {
  turns: LocalTurn[];
  speakers: LocalSpeaker[];
  /** 参与聚类的语音窗口数。 */
  windowCount: number;
  /** 实际使用的聚类阈值。 */
  threshold: number;
  /** 转写失败的轮数：文字缺失，但发言人与时间轴仍然成立。 */
  failedTurns: number;
  /** 向量化服务给出的声纹模型名。 */
  model: string;
};

export type LocalDiarizationInput = {
  /** 16kHz 单声道 PCM16。 */
  pcm: Buffer;
  embedEndpoint: string;
  /** 聚类阈值（余弦相似度）：达到它才认为是同一个人。 */
  threshold: number;
  signal: AbortSignal;
  onProgress: (detail: string) => void;
  /** 把一轮语音送去转写并返回文字；用哪台服务由调用方决定。 */
  transcribe: (pcm: Buffer, filename: string) => Promise<string>;
};

/** 一个滑窗（时间区间 + 窗内语音时长）。 */
type Window = { startMs: number; endMs: number; speechMs: number };

/** 连续的同一簇窗口 → 一轮发言。 */
type Run = { startMs: number; endMs: number; cluster: number };

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

const safeUnit = (vector: Float32Array): Float32Array => normalizeEmbedding(vector) ?? vector;

const durationMsOf = (pcm: Buffer): number => Math.round(pcm.length / PCM_BYTES_PER_SAMPLE / (PCM_SAMPLE_RATE / 1000));

/* ---------------- 入口 ---------------- */

export async function diarizeLocally(input: LocalDiarizationInput): Promise<LocalDiarization> {
  const durationMs = durationMsOf(input.pcm);
  const nothing: LocalDiarization = {
    turns: [],
    speakers: [],
    windowCount: 0,
    threshold: input.threshold,
    failedTurns: 0,
    model: "",
  };
  if (durationMs < WINDOW_MS) return nothing;

  const energies = frameEnergies(input.pcm);
  const gate = speechGate(energies);
  if (!Number.isFinite(gate)) return nothing;

  const windows: Window[] = [];
  for (let start = 0; start + WINDOW_MS <= durationMs; start += HOP_MS) {
    windows.push({ startMs: start, endMs: start + WINDOW_MS, speechMs: speechMsOf(energies, gate, start, start + WINDOW_MS) });
  }
  const voiced = windows.map((_window, index) => index).filter((index) => windows[index].speechMs >= MIN_SPEECH_IN_WINDOW_MS);
  if (!voiced.length) return nothing;
  // 超长会议按等间隔抽稀：标签的时间分辨率随之变粗，但聚类不会退化成 O(n²) 的灾难
  const stride = Math.max(1, Math.ceil(voiced.length / MAX_CLUSTER_WINDOWS));
  const sampled = voiced.filter((_index, position) => position % stride === 0);

  input.onProgress(`正在计算声纹向量 · ${sampled.length} 个窗口`);
  const embedded = await embedWindows(
    input.embedEndpoint,
    sampled.map((index) => windows[index]),
    input.pcm,
    input.signal,
    input.onProgress,
  );
  if (input.signal.aborted) throw new HttpError(499, "DIARIZE_CANCELLED", "说话人分离已中止");

  const usable = embedded.vectors
    .map((vector, position) => ({ windowIndex: sampled[position], vector }))
    .filter((item): item is { windowIndex: number; vector: Float32Array } => item.vector !== null)
    .map((item) => ({ windowIndex: item.windowIndex, vector: safeUnit(item.vector) }));
  if (!usable.length) throw new HttpError(502, "DIARIZE_NO_EMBEDDING", "声纹向量化服务没有返回可用的向量");

  input.onProgress("正在按声纹聚类…");
  const clustered = mergeSmallGroups(
    clusterWindows(usable.map((item) => item.vector), input.threshold, MAX_SPEAKERS),
    usable.map((item) => item.vector),
  );
  const sampledLabels = new Map<number, number>();
  usable.forEach((item, position) => sampledLabels.set(item.windowIndex, clustered[position]));

  // 标签铺回全部窗口：说话中间的静音窗、被抽稀掉的窗口，都跟时间上最近的有标签窗口同一位
  const labels = fillLabels(windows.length, sampledLabels);
  if (!labels.length) return nothing;
  smooth(labels);

  const runs = snapRuns(energies, buildRuns(windows, labels), durationMs);
  const names = nameSpeakers(runs);
  const turns: LocalTurn[] = [];
  let failedTurns = 0;
  for (const [position, run] of runs.entries()) {
    if (input.signal.aborted) throw new HttpError(499, "DIARIZE_CANCELLED", "说话人分离已中止");
    input.onProgress(`正在转写第 ${position + 1} / ${runs.length} 轮发言…`);
    let text = "";
    try {
      text = (await input.transcribe(slicePcm(input.pcm, run.startMs, run.endMs), `turn-${position + 1}.wav`)).trim();
    } catch (error) {
      failedTurns += 1;
      input.onProgress(`第 ${position + 1} 轮转写失败：${error instanceof Error ? error.message : String(error)}`);
    }
    turns.push({ startMs: run.startMs, endMs: run.endMs, label: names.get(run.cluster) ?? "发言人 1", text });
  }

  return {
    turns,
    speakers: summarize(turns, runs, usable, clustered, names),
    windowCount: sampled.length,
    threshold: input.threshold,
    failedTurns,
    model: embedded.model,
  };
}

/* ---------------- 能量与小工具 ---------------- */

/** 每帧的均方根（0~1）：既用来挑语音窗，也用来找「最像停顿」的轮次边界。 */
function frameEnergies(pcm: Buffer): Float32Array {
  const samplesPerFrame = Math.round((PCM_SAMPLE_RATE * FRAME_MS) / 1000);
  const frames = Math.floor(pcm.length / PCM_BYTES_PER_SAMPLE / samplesPerFrame);
  const energies = new Float32Array(Math.max(0, frames));
  for (let frame = 0; frame < frames; frame += 1) {
    const base = frame * samplesPerFrame * PCM_BYTES_PER_SAMPLE;
    let sum = 0;
    for (let index = 0; index < samplesPerFrame; index += 1) {
      const sample = pcm.readInt16LE(base + index * PCM_BYTES_PER_SAMPLE) / 32768;
      sum += sample * sample;
    }
    energies[frame] = Math.sqrt(sum / samplesPerFrame);
  }
  return energies;
}

/**
 * 语音门槛：噪声底与整体电平取大者，再夹在最大帧电平之下。
 *
 * 连续说话时没有安静片段，噪声底会逼近人声电平，必须靠上限兜住，
 * 否则整段真实语音都会被判成静音。
 */
function speechGate(energies: Float32Array): number {
  if (!energies.length) return Number.POSITIVE_INFINITY;
  const sorted = Float32Array.from(energies).sort();
  const noiseFloor = sorted[Math.floor(sorted.length * 0.2)] ?? 0;
  const loudest = sorted[sorted.length - 1] ?? 0;
  if (loudest < SILENCE_RMS) return Number.POSITIVE_INFINITY;
  let sum = 0;
  for (const value of energies) sum += value * value;
  const mean = Math.sqrt(sum / energies.length);
  return clamp(Math.max(noiseFloor * 3, mean * 0.25, MIN_RMS), 0, loudest * 0.6);
}

/** 某个时间区间里被判为语音的时长（毫秒）。 */
function speechMsOf(energies: Float32Array, gate: number, startMs: number, endMs: number): number {
  const from = Math.max(0, Math.floor(startMs / FRAME_MS));
  const to = Math.min(energies.length, Math.floor(endMs / FRAME_MS));
  let frames = 0;
  for (let frame = from; frame < to; frame += 1) if (energies[frame] >= gate) frames += 1;
  return frames * FRAME_MS;
}

/* ---------------- 向量化 ---------------- */

/** 批量接口地址：单文件地址后面加 `/batch`（老版本服务没有它，会退回逐个请求）。 */
const batchUrl = (endpoint: string): string => `${embeddingUrl(endpoint)}/batch`;

/**
 * 分批取窗口向量。
 *
 * 一个窗口一个请求的话，一场一小时会议就是上千次 HTTP 往返；批量接口一次能带几十个
 * 窗口（每个窗口只有 4 秒的 WAV，约 128KB），往返次数降两个数量级。
 * 批量接口不可用（404/405）时退回逐个请求，功能不受影响。
 */
async function embedWindows(
  endpoint: string,
  windows: readonly Window[],
  pcm: Buffer,
  signal: AbortSignal,
  onProgress: (detail: string) => void,
): Promise<{ vectors: Array<Float32Array | null>; model: string }> {
  const vectors: Array<Float32Array | null> = new Array(windows.length).fill(null);
  const single = embeddingUrl(endpoint);
  let model = "";
  let batch = true;
  for (let from = 0; from < windows.length; from += WINDOWS_PER_REQUEST) {
    if (signal.aborted) break;
    const slice = windows.slice(from, from + WINDOWS_PER_REQUEST);
    onProgress(`正在计算声纹向量 · ${Math.min(windows.length, from + slice.length)} / ${windows.length} 个窗口`);
    const files = slice.map((window, offset) => ({
      name: `window-${from + offset}.wav`,
      wav: wrapWav(slicePcm(pcm, window.startMs, window.endMs)),
    }));
    let payloads: Array<unknown | null>;
    if (batch) {
      try {
        payloads = await requestBatch(batchUrl(endpoint), files, signal);
      } catch (error) {
        // 服务版本较老、没有批量接口：整批退回逐个请求，从这一批重新来
        if (error instanceof HttpError && (error.status === 404 || error.status === 405)) {
          batch = false;
          from -= WINDOWS_PER_REQUEST;
          continue;
        }
        throw error;
      }
    } else {
      payloads = [];
      for (const file of files) payloads.push(await requestSingle(single, file, signal));
    }
    payloads.forEach((payload, offset) => {
      if (!payload) return;
      try {
        const parsed = parseEmbedding(payload);
        vectors[from + offset] = Float32Array.from(parsed.embedding);
        if (!model) model = parsed.model;
      } catch {
        /* 单个窗口的向量不可用：交给后面的「按最近窗口补齐」处理 */
      }
    });
  }
  return { vectors, model };
}

/** 批量向量化：一次请求带多个 wav，返回与入参一一对应的响应体（失败项为 null）。 */
async function requestBatch(
  url: string,
  files: readonly { name: string; wav: Buffer }[],
  signal: AbortSignal,
): Promise<Array<unknown | null>> {
  const form = new FormData();
  for (const file of files) form.append("files", new Blob([new Uint8Array(file.wav)], { type: "audio/wav" }), file.name);
  // 窗口已经切好且都含语音：跳过 VAD，整窗算一个向量
  form.append("vad", "false");
  const response = await fetch(url, { method: "POST", body: form, signal });
  const text = await response.text();
  if (!response.ok) {
    throw new HttpError(
      502,
      "EMBED_FAILED",
      `声纹向量化请求失败（HTTP ${response.status}）：${text.slice(0, 200) || "服务没有返回内容"}`,
    );
  }
  const payload = parseJson(text, "声纹向量化");
  const root = typeof payload === "object" && payload !== null ? (payload as Record<string, unknown>) : {};
  const data = Array.isArray(root.data) ? root.data : [];
  const out: Array<unknown | null> = files.map(() => null);
  for (const item of data) {
    const entry = typeof item === "object" && item !== null ? (item as Record<string, unknown>) : {};
    const index = Number(entry.index);
    if (!Number.isInteger(index) || index < 0 || index >= out.length) continue;
    if (entry.error) continue;
    out[index] = entry;
  }
  return out;
}

/** 单个窗口的向量化（批量接口不可用时的退路）。 */
async function requestSingle(
  url: string,
  file: { name: string; wav: Buffer },
  signal: AbortSignal,
): Promise<unknown | null> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(file.wav)], { type: "audio/wav" }), file.name);
  form.append("vad", "false");
  const response = await fetch(url, { method: "POST", body: form, signal });
  const text = await response.text();
  if (!response.ok) {
    throw new HttpError(
      502,
      "EMBED_FAILED",
      `声纹向量化请求失败（HTTP ${response.status}）：${text.slice(0, 200) || "服务没有返回内容"}`,
    );
  }
  return parseJson(text, "声纹向量化");
}

function parseJson(text: string, what: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new HttpError(502, "EMBED_BAD_RESPONSE", `${what}返回的不是 JSON：${text.slice(0, 200)}`);
  }
}

/* ---------------- 聚类 ---------------- */

/** 单位化向量里最像的簇心。 */
function nearest(vector: Float32Array, centroids: readonly Float32Array[]): { index: number; similarity: number } {
  let index = -1;
  let similarity = -Number.MAX_VALUE;
  centroids.forEach((centroid, position) => {
    const score = cosineSimilarity(vector, centroid);
    if (score > similarity) {
      similarity = score;
      index = position;
    }
  });
  return { index, similarity };
}

/** 一组向量的平均向量（再单位化）。 */
function centroidOf(members: readonly Float32Array[]): Float32Array {
  const dim = members[0]?.length ?? 0;
  if (!dim || !members.length) return new Float32Array(0);
  const sum = new Float32Array(dim);
  let counted = 0;
  for (const vector of members) {
    if (vector.length !== dim) continue;
    for (let index = 0; index < dim; index += 1) sum[index] += vector[index];
    counted += 1;
  }
  if (!counted) return new Float32Array(0);
  for (let index = 0; index < dim; index += 1) sum[index] /= counted;
  return safeUnit(sum);
}

/**
 * 聚类窗口 → 每窗一个簇编号。
 *
 * 两遍：
 * 1. 领头聚类——按时间顺序看每个窗口，与已有簇心够像就并进去，否则（且没到说话人上限）
 *    新开一簇；
 * 2. 簇心重分配——用稳定的簇心把所有窗口重新归到最像的簇，跑两遍消掉先来后到的偏差。
 *
 * 阈值用「声纹规范值」：它和认人是同一个模型、同一套口径，不该有第二个标准。
 */
function clusterWindows(vectors: readonly Float32Array[], threshold: number, maxSpeakers: number): number[] {
  const groups: number[][] = [];
  let centroids: Float32Array[] = [];
  vectors.forEach((vector, position) => {
    const unit = safeUnit(vector);
    if (!groups.length) {
      groups.push([position]);
      centroids = [unit];
      return;
    }
    const best = nearest(unit, centroids);
    if (best.similarity >= threshold || groups.length >= maxSpeakers) {
      groups[best.index].push(position);
      centroids[best.index] = centroidOf(groups[best.index].map((member) => vectors[member]));
    } else {
      groups.push([position]);
      centroids.push(unit);
    }
  });

  let labels = assignAll(vectors, centroids);
  for (let pass = 0; pass < 2; pass += 1) {
    const next = centroidsOf(labels, vectors);
    if (next.length <= 1) break;
    labels = assignAll(vectors, next);
  }
  return labels;
}

/** 每个窗口归到最像的簇（窗口总要属于某个人，因此这里不设阈值）。 */
function assignAll(vectors: readonly Float32Array[], centroids: readonly Float32Array[]): number[] {
  if (!centroids.length) return vectors.map(() => 0);
  return vectors.map((vector) => nearest(safeUnit(vector), centroids).index);
}

/** 按当前归属重算簇心，丢掉空簇（编号随之重排）。 */
function centroidsOf(labels: readonly number[], vectors: readonly Float32Array[]): Float32Array[] {
  const groups = groupBy(labels);
  return [...groups.keys()].sort((a, b) => a - b).map((label) => centroidOf((groups.get(label) ?? []).map((member) => vectors[member])));
}

/** 簇编号 → 成员下标。 */
function groupBy(labels: readonly number[]): Map<number, number[]> {
  const groups = new Map<number, number[]>();
  labels.forEach((label, position) => {
    const members = groups.get(label) ?? [];
    members.push(position);
    groups.set(label, members);
  });
  return groups;
}

/**
 * 把「说得太少」的簇并进最像的簇。
 *
 * 门槛按 3 秒卡：低于它的簇更可能是一声咳嗽或一阵噪声；真只说了两句的人
 * 由时长本身兜住（3 秒以上就保留）。
 */
function mergeSmallGroups(labels: readonly number[], vectors: readonly Float32Array[]): number[] {
  let current = [...labels];
  for (let round = 0; round < MAX_SPEAKERS; round += 1) {
    const groups = groupBy(current);
    if (groups.size <= 1) break;
    const keys = [...groups.keys()];
    const small = keys.find((key) => (groups.get(key) ?? []).length * HOP_MS < MIN_SPEAKER_MS);
    if (small === undefined) break;
    const centroids = keys.map((key) => centroidOf((groups.get(key) ?? []).map((member) => vectors[member])));
    const mine = keys.indexOf(small);
    let into = small;
    let best = -Number.MAX_VALUE;
    centroids.forEach((centroid, index) => {
      if (index === mine) return;
      const score = cosineSimilarity(centroids[mine], centroid);
      if (score > best) {
        best = score;
        into = keys[index];
      }
    });
    if (into === small) break;
    current = current.map((label) => (label === small ? into : label));
  }
  return renumber(current);
}

/** 按「说得多的排前面」重排编号：编号稳定，界面上的「发言人 N」才不会乱跳。 */
function renumber(labels: readonly number[]): number[] {
  const groups = groupBy(labels);
  const order = [...groups.keys()].sort(
    (a, b) => (groups.get(b) ?? []).length - (groups.get(a) ?? []).length || a - b,
  );
  const remap = new Map(order.map((label, index) => [label, index] as const));
  return labels.map((label) => remap.get(label) ?? 0);
}

/** 把有标签的窗口铺满全部窗口：静音窗、抽稀掉的窗口都跟时间上最近的有标签窗口同一位。 */
function fillLabels(total: number, sampled: ReadonlyMap<number, number>): number[] {
  if (!sampled.size) return [];
  const labels: number[] = new Array(total).fill(-1);
  for (const [index, label] of sampled) labels[index] = label;
  let previous = -1;
  for (let index = 0; index < total; index += 1) {
    if (labels[index] >= 0) previous = labels[index];
    else labels[index] = previous;
  }
  // 开头那段前面没有标签：往前复制第一个已知标签
  const first = labels.find((label) => label >= 0) ?? 0;
  for (let index = 0; index < total && labels[index] < 0; index += 1) labels[index] = first;
  return labels.map((label) => (label < 0 ? 0 : label));
}

/** 中值滤波：单个窗口被判成另一个人，多半是噪声，跟前后窗保持一致。 */
function smooth(labels: number[]): void {
  for (let index = 1; index < labels.length - 1; index += 1) {
    if (labels[index - 1] === labels[index + 1] && labels[index] !== labels[index - 1]) {
      labels[index] = labels[index - 1];
    }
  }
}

/**
 * 连续同簇的窗口并成一轮。
 *
 * 窗口之间有一半重叠，因此一轮的右边界取「下一轮第一个窗口的起点」——
 * 那正是标签发生变化的位置，剩下的偏差交给吸附处理。
 */
function buildRuns(windows: readonly Window[], labels: readonly number[]): Run[] {
  const runs: Run[] = [];
  labels.forEach((label, index) => {
    const { startMs, endMs } = windows[index];
    const previous = runs[runs.length - 1];
    if (previous && previous.cluster === label) {
      previous.endMs = endMs;
      return;
    }
    // 换人：上一轮的右边界落在本轮第一个窗口的起点上，之后由吸附再微调
    if (previous) previous.endMs = startMs;
    runs.push({ startMs, endMs, cluster: label });
  });
  return runs.filter((run) => run.endMs - run.startMs > 0);
}

/**
 * 把每轮边界吸附到能量最低的一帧，并首尾对齐到整段音频。
 *
 * 边界落在音节中间会把字切一半——转写出来就是缺字，声纹也会混进邻座的声音。
 * 吸附之后再统一首尾：第一轮从 0 开始、最后一轮到音频结束（零头不算在聚类里）。
 */
function snapRuns(energies: Float32Array, runs: readonly Run[], durationMs: number): Run[] {
  if (!runs.length) return [];
  const bounds: number[] = [0];
  for (let index = 1; index < runs.length; index += 1) {
    const target = runs[index].startMs;
    const snapped = quietestFrame(energies, target);
    bounds.push(clamp(snapped, bounds[index - 1] + FRAME_MS, target));
  }
  // 末轮一直走到音频结束：最后一句话的零头（不足一个窗口）也该有归属
  bounds.push(durationMs);
  const out: Run[] = [];
  for (let index = 0; index < runs.length; index += 1) {
    const startMs = bounds[index];
    const endMs = Math.max(startMs, Math.min(durationMs, bounds[index + 1]));
    if (endMs - startMs > 0) out.push({ startMs, endMs, cluster: runs[index].cluster });
  }
  return out;
}

/** 在目标点两侧找能量最低的一帧，返回它的起点（毫秒）。 */
function quietestFrame(energies: Float32Array, targetMs: number): number {
  const radius = Math.max(1, Math.round(SNAP_MS / FRAME_MS));
  const center = Math.round(targetMs / FRAME_MS);
  const from = Math.max(0, center - radius);
  const to = Math.min(energies.length - 1, center + radius);
  let bestFrame = center;
  let bestValue = Number.MAX_VALUE;
  for (let frame = from; frame <= to; frame += 1) {
    if (energies[frame] < bestValue) {
      bestValue = energies[frame];
      bestFrame = frame;
    }
  }
  return bestFrame * FRAME_MS;
}

/** 簇 → 「发言人 N」：按总发言时长排序，说得多的排前面。 */
function nameSpeakers(runs: readonly Run[]): Map<number, string> {
  const totals = new Map<number, number>();
  for (const run of runs) totals.set(run.cluster, (totals.get(run.cluster) ?? 0) + (run.endMs - run.startMs));
  const order = [...totals.keys()].sort((a, b) => (totals.get(b) ?? 0) - (totals.get(a) ?? 0) || a - b);
  return new Map(order.map((cluster, index) => [cluster, `发言人 ${index + 1}`] as const));
}

/** 每位发言人：用该簇窗口的向量平均出声纹，轮数与时长按吸附后的轮次统计。 */
function summarize(
  turns: readonly LocalTurn[],
  runs: readonly Run[],
  usable: readonly { windowIndex: number; vector: Float32Array }[],
  clustered: readonly number[],
  names: ReadonlyMap<number, string>,
): LocalSpeaker[] {
  const byCluster = new Map<number, Float32Array[]>();
  usable.forEach((item, position) => {
    const cluster = clustered[position];
    const list = byCluster.get(cluster) ?? [];
    list.push(item.vector);
    byCluster.set(cluster, list);
  });
  return [...names.entries()].map(([cluster, label]) => {
    const mine = turns.filter((turn, position) => runs[position]?.cluster === cluster);
    return {
      label,
      embedding: Array.from(centroidOf(byCluster.get(cluster) ?? [])),
      segmentCount: mine.length,
      durationMs: mine.reduce((sum, turn) => sum + (turn.endMs - turn.startMs), 0),
    };
  });
}
