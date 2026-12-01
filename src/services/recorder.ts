import { AsrStream, realtimeUrl } from "./asr-stream";
import type { AsrState } from "./asr-stream";
import { openMicPcm } from "./mic-pcm";
import type { MicPcmSession } from "./mic-pcm";
import { adoptHostCapture, openHostCapture } from "./host-capture";
import type { HostCapture } from "./host-capture";
import { loadCaptureStatus } from "./repository";
import type { LiveAsrInput } from "./repository";
import { applyRecordingTimeDefault, meetingTitle, setMeetingTitle, state } from "../state/meeting";
import { MODEL_CONFIG_LOCATION, asrModeLabel, asrReady, recordingModelConfig } from "../state/model-config";
import type { RecordingModelConfig } from "../state/model-config";
import { notify } from "../openchamber/host";
import { describeServiceError } from "../openchamber/service";
import { markMicBlocked, micAdvice, runtimeInfo } from "../openchamber/environment";
import { uid } from "../utils/dom";
import type { Recording } from "../types";
import { resetPipeline } from "./ai-pipeline";

/**
 * 录音资源（长生命周期）。
 *
 * 录音不绑定页面实例：页面只订阅状态，切换视图不会中断录音。
 *
 * 采集有两条路，业务代码只需看 `recorder.micSource`：
 *
 * - `browser`：独立访问（顶层文档、安全上下文）时用面板自己的麦克风，
 *   音频降采样为 16kHz 单声道，同时喂给 MediaRecorder 与识别服务。
 * - `host`：扩展方式下面板跑在宿主 sandbox iframe 里，浏览器不会给麦克风；
 *   录音改由本地服务执行（见 host-capture.ts），面板按字节游标取回 16kHz PCM。
 *
 * 转写走流式识别服务（`ws://…/v1/realtime`）：音频以 base64 增量上传，
 * 服务端逐字返回 delta；每约 5 秒自动提交一轮，保证跟手。
 * 未配置识别服务或连接失败时，回落到内置演示文本，保证界面在预览模式下可用。
 */
export type RecState = "idle" | "recording" | "paused";

/** 本次录音的采集来源。 */
export type MicSource = "browser" | "host";

/** 演示文本：未接入识别服务时用于填充实时记录。 */
const LIVE_LINES = [
  "这一块我补充一点，接口的幂等设计要一起评审，避免重复提交。",
  "从埋点看，首屏耗时主要卡在索引加载，优化后还能再降三百毫秒左右。",
  "灰度期间安排每天一次回滚演练，确保异常时五分钟内可以切回。",
  "文档我今天下班前补齐，包括调用示例和错误码说明。",
  "如果风险偏高，可以先在内部环境跑一周再决定是否全量。",
  "那我们把这一项记成待办，下周例会前给出结论。",
];

export const recorder = {
  state: "idle" as RecState,
  accumulated: 0,
  resumedAt: 0,
  ticker: null as number | null,
  media: null as MediaRecorder | null,
  chunks: [] as Blob[],
  /** 浏览器麦克风采集会话：同时提供电平分析与 16kHz PCM。 */
  mic: null as MicPcmSession | null,
  /** 本地服务采集会话（扩展方式）：面板 iframe 拿不到麦克风时走这条路。 */
  host: null as HostCapture | null,
  /** 本次采集的来源；未录音时为空。 */
  micSource: "" as MicSource | "",
  /** 本地服务使用的录音后端名，界面直接展示。 */
  captureLabel: "",
  /** 流式识别连接（仅浏览器采集这条路径用；本地服务采集时连接在服务侧）。 */
  asr: null as AsrStream | null,
  /** 识别服务状态；`off` 表示本次录音未接入识别服务。 */
  asrState: "off" as AsrState | "off",
  asrDetail: "",
  /** 是否使用演示文本（未配置或连接失败）。 */
  demo: false,
  /** 当前正在增量写入的转写段落。 */
  liveSegmentId: null as string | null,
  /** 已送入识别服务的音频时长（毫秒）。 */
  pushedMs: 0,
  /** 已返回完整结果的音频时长（毫秒）。 */
  finalizedMs: 0,
  /** 推给识别服务的 PCM 块数（诊断用：块越碎，服务端每秒的开销越大）。 */
  pcmChunks: 0,
  /** 服务端上报的上一次实时率（处理耗时 / 音频时长）。 */
  realtimeFactor: 0,
  /** 段落通知的合并帧。 */
  frame: null as number | null,
  lastSegmentAt: 0,
  /** 本次录音的开始时刻，录音页按它显示「… 开始录音」。 */
  startedAt: 0,
  baseMs: 0,
  lineIndex: 0,
  listeners: new Set<() => void>(),
  segmentListeners: new Set<() => void>(),
};

export function elapsedMs(): number {
  return recorder.accumulated + (recorder.state === "recording" ? performance.now() - recorder.resumedAt : 0);
}

/** 识别进度快照，供录音页展示真实状态与延迟。 */
export type AsrSnapshot = {
  state: AsrState | "off";
  detail: string;
  pushedMs: number;
  finalizedMs: number;
  /** 已提交但还没返回结果的轮数：≥2 说明识别服务已经跟不上实时音频。 */
  pendingTurns: number;
  /** 服务端上报的上一次实时率（处理耗时 / 音频时长，越小越快）。 */
  realtimeFactor: number;
  /** 每秒发往识别服务的音频帧数，以及每秒收到的原始 PCM 块数。 */
  framesPerSecond: number;
  chunksPerSecond: number;
  /** 正在限量送音频（积压到顶），以及已被跳过的音频时长。 */
  held: boolean;
  skippedMs: number;
  /** 采集到的音频总时长与其中被跳过的静音时长（毫秒）。 */
  sourceMs: number;
  silenceMs: number;
};

/**
 * 识别进度快照。
 *
 * 两条采集路径的进度来源不同：浏览器采集由面板自己统计，本地服务采集
 * 直接取服务侧的推送/完成时长，界面因此看到的都是真实值。
 */
export const asrSnapshot = (): AsrSnapshot => {
  const host = recorder.host;
  if (host) {
    return {
      state: host.asr.state,
      detail: host.asr.detail,
      pushedMs: host.asr.pushedMs,
      finalizedMs: host.asr.finalizedMs,
      pendingTurns: host.asr.pendingTurns,
      realtimeFactor: host.asr.realtimeFactor,
      framesPerSecond: host.asr.framesPerSecond,
      chunksPerSecond: host.asr.chunksPerSecond,
      held: host.asr.held,
      skippedMs: host.asr.skippedMs,
      sourceMs: host.asr.sourceMs,
      silenceMs: host.asr.silenceMs,
    };
  }
  const seconds = Math.max(0.5, elapsedMs() / 1000);
  const rate = (count: number): number => Math.round((count / seconds) * 10) / 10;
  return {
    state: recorder.asrState,
    detail: recorder.asrDetail,
    pushedMs: recorder.pushedMs,
    finalizedMs: recorder.finalizedMs,
    pendingTurns: recorder.asr?.pendingTurns ?? 0,
    realtimeFactor: recorder.realtimeFactor,
    // 面板侧不做批量发送：送进去多少块就是多少帧；音频也不经过服务端门限
    framesPerSecond: rate(recorder.pcmChunks),
    chunksPerSecond: rate(recorder.pcmChunks),
    held: false,
    skippedMs: 0,
    sourceMs: recorder.pushedMs,
    silenceMs: 0,
  };
};

function notifyRecorder(): void {
  for (const listener of recorder.listeners) listener();
}

function notifySegments(): void {
  for (const listener of recorder.segmentListeners) listener();
}

/** 增量文本可能每秒到达多次，这里合并到一帧内，避免反复重建时间轴。 */
function scheduleSegments(): void {
  if (recorder.frame !== null) return;
  if (typeof document !== "undefined" && document.hidden) {
    notifySegments();
    return;
  }
  recorder.frame = window.requestAnimationFrame(() => {
    recorder.frame = null;
    notifySegments();
  });
}

/** 订阅录音状态变化，返回退订函数。 */
export function subscribeRecorder(listener: () => void): () => void {
  recorder.listeners.add(listener);
  return () => {
    recorder.listeners.delete(listener);
  };
}

/** 订阅转写段落变化，返回退订函数。 */
export function subscribeSegments(listener: () => void): () => void {
  recorder.segmentListeners.add(listener);
  return () => {
    recorder.segmentListeners.delete(listener);
  };
}

function startTicker(): void {
  if (recorder.ticker !== null) return;
  recorder.ticker = window.setInterval(() => {
    // 演示模式才按固定节奏补段落；接入识别服务后文本由服务端推送。
    if (recorder.demo && recorder.state === "recording" && elapsedMs() - recorder.lastSegmentAt >= 5200) {
      recorder.lastSegmentAt = elapsedMs();
      appendDemoSegment();
    }
    notifyRecorder();
  }, 200);
}

function stopTicker(): void {
  if (recorder.ticker === null) return;
  window.clearInterval(recorder.ticker);
  recorder.ticker = null;
}

/** 演示段落：未接入识别服务时的界面演示文本。 */
function appendDemoSegment(): void {
  state.transcriptSource = "demo";
  state.segments.push({
    id: uid("s"),
    at: recorder.baseMs + Math.max(0, elapsedMs() - 2000),
    speakerId: "",
    text: LIVE_LINES[recorder.lineIndex % LIVE_LINES.length],
  });
  recorder.lineIndex += 1;
  scheduleSegments();
}

/**
 * 新增一个正在增量写入的段落，时间轴对齐到本轮说话开始的位置。
 *
 * 说话人不在这里指派：识别服务只给文本，说话人归属由第二步的
 * 「识别到会人员」按真实转写内容判断，避免用名单顺序硬编造发言人。
 */
function openLiveSegment(): void {
  // 本轮已经说了多久：浏览器采集看识别连接，本地服务采集看服务侧计数
  const spokenMs = recorder.host?.turnAudioMs ?? recorder.asr?.turnAudioMs ?? 0;
  const segment = {
    id: uid("s"),
    at: recorder.baseMs + Math.max(0, elapsedMs() - spokenMs),
    speakerId: "",
    text: "",
  };
  recorder.liveSegmentId = segment.id;
  state.segments.push(segment);
}

function appendDelta(delta: string): void {
  if (recorder.liveSegmentId === null) openLiveSegment();
  const segment = state.segments.find((entry) => entry.id === recorder.liveSegmentId);
  if (!segment) return;
  segment.text += delta;
  state.transcriptSource = "asr";
  scheduleSegments();
}

/** 一轮结束：用服务端的完整转写覆盖增量拼接结果。 */
function finishTurn(text: string, audioMs: number, realtimeFactor = 0): void {
  if (realtimeFactor > 0) recorder.realtimeFactor = realtimeFactor;
  const segment = state.segments.find((entry) => entry.id === recorder.liveSegmentId);
  if (segment && text) segment.text = text;
  // 服务端返回的该轮音频时长：落库时作为这一段的真实时长
  if (segment && audioMs > 0) segment.durationMs = audioMs;
  if (text.trim()) state.transcriptSource = "asr";
  recorder.liveSegmentId = null;
  recorder.finalizedMs += audioMs;
  notifySegments();
}

/** 记录一条异常提示（去重后追加）。 */
function pushAnomaly(title: string, body: string): void {
  state.anomalies = [{ id: uid("an"), title, body }, ...state.anomalies.filter((item) => item.title !== title)];
}

/**
 * 本次录音的识别方案：能解析出 WebSocket 端点就走真实流式识别，
 * 否则给出「为什么只能用演示文本」的具体原因。
 */
function streamingPlan(config: RecordingModelConfig): { asr: LiveAsrInput | null; reason: string } {
  // 系统语音录入：模型与服务地址都由 OpenChamber 配置提供，面板不再解析地址
  if (config.asr.source === "system") {
    return {
      asr: {
        source: "system",
        endpoint: "",
        modelName: config.asr.modelName,
        language: config.asr.language,
      },
      reason: "",
    };
  }
  const endpoint = realtimeUrl(config.asr.endpoint);
  if (!endpoint) {
    return {
      asr: null,
      reason: asrReady(config) ? "识别服务地址无法解析成 WebSocket 端点" : "语音转文字尚未配置",
    };
  }
  // 「实时增量（Whisper）」还没接入实现：地址是 http(s) 时不能当流式端点用。
  if (config.asr.mode !== "streaming" && /^https?:\/\//i.test(config.asr.endpoint)) {
    return {
      asr: null,
      reason: `当前转写模式为「${asrModeLabel(config.asr.mode)}」，该模式尚未接入`,
    };
  }
  return {
    asr: { source: "custom", endpoint, modelName: config.asr.modelName, language: config.asr.language },
    reason: "",
  };
}

/** 连接失败时回落到演示文本。 */
function fallbackToDemo(detail: string): void {
  recorder.demo = true;
  recorder.asrState = "error";
  recorder.asrDetail = detail;
  recorder.asr?.dispose();
  recorder.asr = null;
  notify("info", `${detail}，已切换为界面演示转写`);
  pushAnomaly("语音识别未接入", `${detail}。当前记录内容为演示文本。`);
  notifyRecorder();
}

/** 建立流式识别连接。 */
async function connectAsr(endpoint: string): Promise<void> {
  const stream = new AsrStream({
    endpoint,
    handlers: {
      onDelta: (delta) => appendDelta(delta),
      onTurnDone: (text, info) => finishTurn(text, info.audioMs, info.realtimeFactor),
      onState: (asrState, detail) => {
        // 收尾阶段的迟到状态不再回写，避免覆盖「已停止」的界面状态。
        if (recorder.asr !== stream) return;
        recorder.asrState = asrState;
        recorder.asrDetail = detail;
        notifyRecorder();
      },
    },
  });
  recorder.asr = stream;
  try {
    await stream.open();
  } catch {
    if (recorder.asr === stream) fallbackToDemo(stream.detail || "无法连接识别服务");
  }
}

/** 释放采集资源（录音结束时调用）。 */
function releaseCapture(): void {
  recorder.mic?.dispose();
  recorder.mic = null;
}

/**
 * 收尾当前识别会话：提交最后一轮并等待结果，然后断开。
 *
 * 保留 `liveSegmentId`：最后一轮的 delta 仍会写回同一个段落，
 * 由随后的 `completed` 覆盖成完整文本。
 */
function finalizeAsr(graceMs: number): void {
  const stream = recorder.asr;
  recorder.asr = null;
  if (!stream) return;
  void stream.close(graceMs);
}

/** 采集到的 16kHz PCM：一路送识别服务，保证「边说边出字」。 */
function pushPcm(pcm: Int16Array): void {
  if (recorder.state !== "recording") return;
  recorder.pcmChunks += 1;
  recorder.pushedMs += pcm.length / 16;
  recorder.asr?.append(pcm);
}

/** 用面板自己的麦克风采集（独立访问）。成功返回 null，失败返回原因。 */
async function openBrowserCapture(): Promise<string | null> {
  try {
    recorder.mic = await openMicPcm(pushPcm);
    recorder.media = new MediaRecorder(recorder.mic.stream);
    recorder.media.addEventListener("dataavailable", (event) => {
      if (event.data.size > 0) recorder.chunks.push(event.data);
    });
    recorder.media.start(1000);
    recorder.micSource = "browser";
    recorder.captureLabel = "浏览器麦克风";
    return null;
  } catch (error) {
    recorder.media = null;
    recorder.mic = null;
    return error instanceof Error && error.message ? error.message : "麦克风不可用";
  }
}

/**
 * 用本地服务采集（扩展方式）。成功返回 null，失败返回原因。
 *
 * 麦克风与识别服务都由服务进程直连：面板 iframe 既拿不到麦克风，也不直连内网。
 * 服务不可用、机器上没有录音程序、或识别服务连不上时如实报错，绝不假装在录。
 */
async function openHostCaptureSession(asr: LiveAsrInput | null): Promise<string | null> {
  const name = `${meetingTitle()} · 录音 ${state.recordings.length + 1}`;
  try {
    const session = await openHostCapture({
      meetingId: state.id,
      recordingId: uid("r"),
      name,
      // 没配识别服务时只录音：转写回落到演示文本，界面上会写清原因
      asr,
      handlers: {
        onDelta: appendDelta,
        onTurn: (text, audioMs) => finishTurn(text, audioMs),
        onAsrState: (asrState, detail) => {
          recorder.asrState = asrState;
          recorder.asrDetail = detail;
          notifyRecorder();
        },
        onFailure: (reason) => {
          // 采集中断只影响这一段：已录到的内容仍可结束保存，异常提示写清楚下一步
          pushAnomaly("本地录音中断", `${reason}。可点「结束会议」保存已录到的部分，再重新开始录音。`);
          notify("error", `录音中断 · ${reason}`);
          notifyRecorder();
        },
      },
    });
    recorder.host = session;
    recorder.micSource = "host";
    recorder.captureLabel = session.label;
    notify("info", `麦克风由本地服务采集（${session.label}）`);
    return null;
  } catch (error) {
    return describeServiceError(error);
  }
}

/**
 * 采集起不来：如实提示并回落到演示文本，不静默失败。
 *
 * `title` 要说清是哪条路失败——「麦克风不可用」和「本地录音不可用」的处置
 * 完全不同，混成一句会让用户找不到下一步。
 */
function noCaptureAvailable(title: string, body: string): false {
  markMicBlocked();
  recorder.demo = true;
  notify("error", `${title}：${body}`);
  pushAnomaly(title, body);
  notifyRecorder();
  return false;
}

/**
 * 打开采集：扩展方式优先本地服务（iframe 拿不到麦克风），
 * 独立访问用浏览器麦克风；首选路径失败时再试另一条，都失败才回落到演示文本。
 *
 * `endpoint` 为识别服务地址：本地服务采集时它会一起下发给服务，
 * 由服务把 PCM 直接送进识别长连接；浏览器采集时面板自己连。
 * 返回值是真正用上的采集路径，调用方据此决定识别连接建在哪一侧。
 */
async function openCapture(asr: LiveAsrInput | null): Promise<MicSource | "none"> {
  const info = runtimeInfo();
  const hostFirst = info.mode === "extension" && info.hostCapture;

  if (hostFirst) {
    const hostReason = await openHostCaptureSession(asr);
    // 本地服务的失败说明已经包含「缺什么 / 怎么装 / 怎么重启」，不再叠麦克风建议
    if (hostReason === null) return "host";
    noCaptureAvailable("本地录音不可用", hostReason);
    return "none";
  }

  const browserReason = await openBrowserCapture();
  if (browserReason === null) return "browser";
  if (info.hostCapture) {
    const hostReason = await openHostCaptureSession(asr);
    if (hostReason === null) return "host";
    noCaptureAvailable("录音不可用", `${browserReason}；本地服务采集也失败：${hostReason}`);
    return "none";
  }
  noCaptureAvailable("麦克风不可用", micAdvice(browserReason));
  return "none";
}

export async function startRecording(): Promise<void> {
  if (recorder.state !== "idle") return;
  recorder.state = "recording";
  recorder.accumulated = 0;
  recorder.resumedAt = performance.now();
  recorder.lastSegmentAt = 0;
  // 一次录音 = 一条新的时间轴：时间戳从 0 开始，标题待识别，转写与异常提示清空。
  recorder.startedAt = Date.now();
  recorder.baseMs = 0;
  setMeetingTitle("");
  state.segments = [];
  state.transcriptSource = "none";
  // 一旦真的开始录音，这场会议就不再是界面演示数据
  state.demo = false;
  state.anomalies = [];
  recorder.chunks = [];
  recorder.demo = false;
  recorder.asrState = "off";
  recorder.asrDetail = "";
  recorder.liveSegmentId = null;
  recorder.pushedMs = 0;
  recorder.finalizedMs = 0;
  recorder.pcmChunks = 0;
  recorder.realtimeFactor = 0;
  recorder.lineIndex = 0;
  recorder.host = null;
  recorder.micSource = "";
  recorder.captureLabel = "";
  startTicker();
  notifyRecorder();
  notifySegments();

  const plan = streamingPlan(recordingModelConfig());
  if (!plan.asr) {
    recorder.demo = true;
    recorder.asrDetail = plan.reason;
    notify("info", `${plan.reason}，转写暂用演示数据 · 配置入口：${MODEL_CONFIG_LOCATION}`);
    pushAnomaly(
      "实时转写未启用",
      `${plan.reason}。当前记录内容为演示文本；请在「后台管理 → 录音设置」里选择「OpenChamber 系统语音录入」，或切到「自定义识别服务」填写地址（${MODEL_CONFIG_LOCATION}）。`,
    );
  }

  const source = await openCapture(plan.asr);

  // 浏览器采集时识别连接在面板这侧；本地服务采集时服务已经在推流，无需再连
  if (source === "browser" && plan.asr) {
    if (plan.asr.source === "system") {
      fallbackToDemo("系统语音录入只能在 OpenChamber 扩展方式下使用");
    } else if (plan.asr.endpoint) {
      void connectAsr(plan.asr.endpoint);
    }
  }
}

/**
 * 接管一次已经在跑的本地服务采集。
 *
 * 面板重新加载后录音仍在服务里继续（资源不随页面销毁），
 * 这里把它接回界面，避免出现「服务在录、界面说没在录」的错位。
 * 返回是否真的接管到了采集。
 */
export async function adoptActiveCapture(): Promise<boolean> {
  if (recorder.state !== "idle") return false;
  const info = runtimeInfo();
  if (info.mode !== "extension" || !info.hostCapture) return false;
  let status;
  try {
    status = await loadCaptureStatus();
  } catch {
    return false;
  }
  const snapshot = status.capture;
  if (snapshot.state !== "recording" && snapshot.state !== "paused") return false;
  if (!snapshot.recordingId) return false;

  recorder.state = snapshot.state === "paused" ? "paused" : "recording";
  recorder.accumulated = Math.max(0, snapshot.elapsedMs);
  recorder.resumedAt = performance.now();
  recorder.startedAt = Date.now() - recorder.accumulated;
  recorder.baseMs = 0;
  recorder.demo = false;
  // 重载前的时间轴已经不在内存里：清掉旧段落，按服务端保留的事件重建
  state.segments = [];
  state.transcriptSource = "none";
  state.demo = false;
  state.anomalies = [];
  recorder.liveSegmentId = null;
  recorder.host = adoptHostCapture(snapshot, status.asr, {
    recordingId: snapshot.recordingId,
    name: snapshot.name,
    handlers: {
      onDelta: appendDelta,
      onTurn: (text, audioMs) => finishTurn(text, audioMs),
      onAsrState: (asrState, detail) => {
        recorder.asrState = asrState;
        recorder.asrDetail = detail;
        notifyRecorder();
      },
      onFailure: (reason) => {
        pushAnomaly("本地录音中断", `${reason}。可点「结束会议」保存已录到的部分，再重新开始录音。`);
        notifyRecorder();
      },
    },
  });
  recorder.micSource = "host";
  recorder.captureLabel = snapshot.recorder?.label ?? "本地服务";
  if (recorder.state === "recording") startTicker();
  pushAnomaly(
    "已接回进行中的录音",
    `页面重新载入时本地服务仍在录音（${recorder.captureLabel}），已接回并重新开始实时转写。`,
  );
  notify("info", "已接回本地服务正在进行的录音");
  notifyRecorder();
  return true;
}

export function pauseRecording(): void {
  if (recorder.state === "recording") {
    recorder.accumulated += performance.now() - recorder.resumedAt;
    recorder.state = "paused";
    stopTicker();
    if (recorder.media?.state === "recording") recorder.media.pause();
    recorder.host?.pause();
    // 暂停即提交当前轮，避免这段音频要等到结束才出结果。
    recorder.asr?.commit();
  } else if (recorder.state === "paused") {
    recorder.state = "recording";
    recorder.resumedAt = performance.now();
    startTicker();
    if (recorder.media?.state === "paused") recorder.media.resume();
    recorder.host?.resume();
  }
  notifyRecorder();
}

/**
 * 结束录音并落一条录音记录。
 *
 * 本地服务采集时音频已经由服务写进数据目录、记录也已经入库（`archived`），
 * 面板只需要收尾并把可播放地址补上；浏览器采集时仍按原路径落内存 Blob，
 * 等第二步的 AI 预处理再归档。
 */
export async function stopRecording(): Promise<void> {
  if (recorder.state === "idle") return;
  const duration = Math.max(1000, elapsedMs());
  if (recorder.state === "recording") recorder.accumulated += performance.now() - recorder.resumedAt;
  stopTicker();

  try {
    recorder.media?.stop();
  } catch {
    /* already stopped */
  }

  const host = recorder.host;
  // 这次录音里被跳过的音频（识别服务追不上时跳的）：记在录音上，
  // 第二步据此判断逐字记录是否完整（见 ai-pipeline 的 liveTranscriptCoversAudio）
  const liveGapMs = asrSnapshot().skippedMs;
  const browserMime = recorder.media?.mimeType || "audio/webm";
  let browserUrl: string | null = null;
  if (recorder.chunks.length) {
    browserUrl = URL.createObjectURL(new Blob(recorder.chunks, { type: browserMime }));
  }
  const name = `${meetingTitle()} · 录音 ${state.recordings.length + 1}`;
  recorder.media = null;
  recorder.chunks = [];
  recorder.host = null;
  recorder.micSource = "";
  recorder.captureLabel = "";
  releaseCapture();
  // 先收尾识别：提交最后一轮，结果返回后仍会写入时间轴。
  finalizeAsr(6000);

  // 界面先回到「空闲」：本地服务的收尾（杀进程、回写 WAV 头）不该让按钮一直转
  recorder.state = "idle";
  recorder.asrState = "off";
  recorder.asrDetail = "";
  recorder.demo = false;
  notifyRecorder();

  let entry: Recording;
  if (host) {
    const result = await host.stop();
    entry = {
      id: result.id,
      name: result.name || name,
      durationMs: result.durationMs || duration,
      sizeBytes: result.sizeBytes,
      createdAt: Date.now(),
      // 音频在数据目录里，播放与音频分析需要时按分块读回（见 ensureStoredAudioUrl）
      url: null,
      kind: "recorded",
      // 服务端已经落盘；只有它明确失败时才需要第二步重新归档
      archived: !result.failed,
      liveGapMs,
    };
    if (result.failed) {
      pushAnomaly(
        "录音只保存了部分内容",
        `${result.error || "本地服务未能完成这次录音"}。已保存的音频仍可播放；如需完整音频请重新录音。`,
      );
    }
  } else {
    entry = {
      id: uid("r"),
      name,
      durationMs: duration,
      sizeBytes: Math.round((duration / 1000) * 16 * 1024),
      createdAt: Date.now(),
      url: browserUrl,
      kind: "recorded",
      archived: false,
      // 面板直采时音频全部实时送入识别服务，不存在被跳过的部分
      liveGapMs: 0,
    };
  }

  state.recordings = [entry, ...state.recordings];
  // 会议时间默认取这次录音的时间窗（用户改过就不再覆盖）
  applyRecordingTimeDefault();

  // 新录音产生后，第二步的 AI 预处理需要重新执行
  resetPipeline();
  state.processed = false;
  // 音频变了，之前「完成并保存」的那份资料已经过时
  state.saved = false;

  recorder.accumulated = 0;
  notifyRecorder();
  notifySegments();
  const { asr } = recordingModelConfig();
  notify(
    "success",
    asr.modelName ? `录音已保存 · ${asrModeLabel(asr.mode)} · ${asr.modelName}` : "录音已保存，转写已完成",
  );
}

/** 麦克风电平（0-100），无真实采集时使用演示波形。 */
export function meterLevel(): number {
  if (recorder.state === "paused") return 0;
  const analyser = recorder.mic?.analyser;
  const frequency = recorder.mic?.frequency;
  if (analyser && frequency) {
    analyser.getByteFrequencyData(frequency as unknown as Parameters<AnalyserNode["getByteFrequencyData"]>[0]);
    let sum = 0;
    for (const value of frequency) sum += value;
    return Math.min(100, Math.round((sum / frequency.length / 255) * 260));
  }
  if (recorder.host) return recorder.host.level();
  const t = performance.now();
  return Math.min(100, Math.round((0.44 + 0.28 * Math.sin(t / 420) + 0.16 * Math.sin(t / 137)) * 100));
}

/** 释放麦克风、识别连接与定时器（页面关闭时调用；不停止本地服务的录音）。 */
export function disposeRecorder(): void {
  stopTicker();
  if (recorder.frame !== null) {
    window.cancelAnimationFrame(recorder.frame);
    recorder.frame = null;
  }
  finalizeAsr(1500);
  releaseCapture();
  recorder.host?.dispose();
}
