import { notify } from "../openchamber/host";
import { describeServiceError, describeServiceUnavailable } from "../openchamber/service";
import { minutesLlmSummary } from "../state/minutes-config";
import { MODEL_CONFIG_LOCATION, asrModeLabel, asrReady, recordingModelConfig } from "../state/model-config";
import {
  hasSpeakers,
  identifiedCount,
  isTitlePending,
  mergeIdentifiedParticipants,
  setMeetingTitle,
  state,
  totalDuration,
} from "../state/meeting";
import { AI_STAGE_LABELS, AI_STAGE_ORDER } from "../types";
import type { AiStageId, TodoItem, TranscriptSource } from "../types";
import type { ProcessingStepRecord } from "../types/persistence";
import { uid } from "../utils/dom";
import { formatBytes, formatTimer } from "../utils/format";
import { decodeClips, detectSpeech, loadRecordings } from "./audio-analysis";
import type { LoadedClip } from "./audio-analysis";
import {
  applyParticipantRecords,
  applyTodoRecords,
  toMeetingPatch,
  toParticipantPatches,
  toSegmentPatches,
  toTodoPatches,
} from "./meeting-data";
import { extractParticipants, extractTodos, generateMinutes, modelUnavailableReason, transcriptChars } from "./minutes-ai";
import { realtimeUrl } from "./asr-stream";
import { ensureStoredAudioUrl } from "./host-capture";
import { persistMeeting } from "./meeting";
import { transcriptSourceLabel } from "./meeting-text";
import { autoDeliverToPic } from "./pic-delivery";
import {
  SEGMENT_BATCH_SIZE,
  archiveRecording,
  cancelDiarization,
  cancelTranscription,
  loadDiarization,
  loadTranscription,
  replaceSegments,
  saveMeeting,
  saveParticipants,
  saveProcessingRun,
  saveTodos,
  serviceReady,
  startDiarization,
  startTranscription,
} from "./repository";
import type { TranscriptionStatus } from "./repository";
import { applyDiarization, speakerThresholds } from "./speakers";
import { transcribePcm } from "./transcribe";

/**
 * AI 处理流水线（长生命周期）。
 *
 * 向导在四个确认步骤之间各插了一个后台服务步骤，这里按这三个阶段分别执行：
 *
 * - `audio`（AI处理声音）：读取录音、归档、解码、语音检测、转写与说话人分离，
 *   并依据逐字记录识别到会人员，供「确认参与人」使用；
 * - `minutes`（AI整理纪要）：生成摘要、会议过程与结论，并抽取待办事项（含待办人
 *   与预期时间），供「确认会议内容」校对；
 * - `output`（AI生成文件）：把会议信息、名单、逐字记录、待办与处理结果写入
 *   会议记录库，作为「获取会议文件」的数据来源。
 *
 * 每个阶段只跑属于它的任务，完成后停在已完成状态等用户查看；
 * 这里没有演示进度：每一步的进度、耗时、结论都来自真实执行结果；
 * 没有数据可处理时任务标记为「已跳过」，模型或识别服务未配置时标记为
 * 「未完成」并给出可执行的配置入口，而不是伪造成功。
 */

export type AiTaskStatus = "pending" | "running" | "done" | "skipped" | "failed";

/** 每个后台服务步骤负责的任务（任务定义见 taskDefs）。 */
export const AI_STAGE_TASKS: Record<AiStageId, readonly string[]> = {
  audio: ["collect", "archive", "decode", "vad", "asr", "diarize", "speakers"],
  minutes: ["minutes", "todos"],
  output: ["store"],
};

export type AiTask = {
  id: string;
  title: string;
  /** 任务说明；执行中会替换为当前真实状态。 */
  detail: string;
  /** 产物名（含真实产物指标）。 */
  output: string;
  status: AiTaskStatus;
  /** 真实进度 0~1；`null` 表示这一步无法量化（模型生成）。 */
  progress: number | null;
  /** 真实已用时间（毫秒）。 */
  elapsedMs: number;
  /** 真实结论。 */
  result: string;
};

export type PipelineState = "idle" | "running" | "done" | "failed";

/** 本次音频与逐字记录的真实结论。 */
export type PipelineAudioStats = {
  /** 读取到的音频段数。 */
  clipCount: number;
  /** 真实文件字节数。 */
  bytes: number;
  /** 录音元数据时长合计。 */
  durationMs: number;
  /** 解码得到的真实时长。 */
  decodedMs: number;
  /** 源文件采样率（去重）。 */
  sampleRates: number[];
  channels: number;
  speechMs: number;
  silenceMs: number;
  speechRegions: number;
  peak: number;
  rms: number;
  /** 逐字记录段数与字数。 */
  segments: number;
  chars: number;
  transcriptSource: TranscriptSource;
};

/** 由录音识别到会人员的结果。 */
export type IdentifyResult = { ok: true; found: number; added: number } | { ok: false; reason: string };

type AudioFacts = Omit<PipelineAudioStats, "segments" | "chars" | "transcriptSource">;

type Report = {
  detail: (text: string) => void;
  output: (text: string) => void;
  progress: (ratio: number | null) => void;
};

type TaskOutcome = { kind: "done" | "skipped"; result: string };

type TaskDef = {
  id: string;
  title: string;
  detail: string;
  output: string;
  /** 初始进度：`0` 表示可量化，`null` 表示无法量化。 */
  progress: number | null;
  run: (report: Report, active: () => boolean) => Promise<TaskOutcome>;
};

type Pipeline = {
  /** 三个阶段共用一份任务定义：每个阶段只执行 AI_STAGE_TASKS 里属于它的任务。 */
  defs: TaskDef[];
  tasks: AiTask[];
  /** 当前正在执行的阶段；没有阶段在跑时为 null。 */
  activeStage: AiStageId | null;
  /** 因任务失败而中断、等待用户重试的阶段；没有失败时为 null。 */
  failedStage: AiStageId | null;
  /** 已经跑完的阶段。 */
  completed: Set<AiStageId>;
  /** 当前阶段在 tasks 中的执行下标。 */
  index: number;
  runId: number;
  /** 本次运行的标识：写入数据库的处理记录用它做幂等主键。 */
  runKey: string;
  /** 当前阶段的开始时间与已用时长（毫秒）。 */
  stageStartedAt: number;
  stageElapsedMs: number;
  /** 已经跑完的阶段累计时长（毫秒）。 */
  finishedElapsedMs: number;
  /** 整场 AI 处理开始的真实时间戳（用于处理记录的 startedAt）。 */
  wallStartedAt: number;
  taskStartedAt: number;
  ticker: number | null;
  listeners: Set<() => void>;
  audio: AudioFacts;
  clips: LoadedClip[];
  pcm: Int16Array | null;
};

const emptyAudio = (): AudioFacts => ({
  clipCount: 0,
  bytes: 0,
  durationMs: 0,
  decodedMs: 0,
  sampleRates: [],
  channels: 0,
  speechMs: 0,
  silenceMs: 0,
  speechRegions: 0,
  peak: 0,
  rms: 0,
});

const pipeline: Pipeline = {
  defs: [],
  tasks: [],
  activeStage: null,
  failedStage: null,
  completed: new Set(),
  index: 0,
  runId: 0,
  runKey: "",
  stageStartedAt: 0,
  stageElapsedMs: 0,
  finishedElapsedMs: 0,
  wallStartedAt: 0,
  taskStartedAt: 0,
  ticker: null,
  listeners: new Set(),
  audio: emptyAudio(),
  clips: [],
  pcm: null,
};

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

let lastPaint = 0;

function notifyListeners(force = false): void {
  if (!force) {
    const now = performance.now();
    if (now - lastPaint < 80) return;
    lastPaint = now;
  }
  for (const listener of pipeline.listeners) listener();
}

function stopTicker(): void {
  if (pipeline.ticker === null) return;
  window.clearInterval(pipeline.ticker);
  pipeline.ticker = null;
}

/** 真实计时：只按实际流逝的时间刷新，不制造进度。 */
function startTicker(): void {
  if (pipeline.ticker !== null) return;
  pipeline.ticker = window.setInterval(() => {
    if (!pipeline.activeStage) return;
    const now = performance.now();
    pipeline.stageElapsedMs = now - pipeline.stageStartedAt;
    const task = pipeline.tasks[pipeline.index];
    if (task) task.elapsedMs = now - pipeline.taskStartedAt;
    notifyListeners(true);
  }, 200);
}

/** 释放音频内存：解码后的采样只在处理期间保留。 */
function releaseAudio(): void {
  pipeline.clips = [];
  pipeline.pcm = null;
}

/* ---------------- 离线转写（由本地服务完成） ---------------- */

/** 采纳离线转写结果：时间轴来自识别服务真实返回的音频时长。 */
function applyOfflineSegments(segments: readonly { atMs: number; text: string }[]): void {
  state.segments = segments.map((segment) => ({
    id: uid("s"),
    at: segment.atMs,
    speakerId: "",
    text: segment.text,
  }));
  state.transcriptSource = "offline";
}

/** 离线转写的轮询间隔：服务正在读盘推流，问得太密只会白跑。 */
const TRANSCRIBE_POLL_MS = 700;

/** 说话人分离的轮询间隔：服务侧在等识别服务处理整段音频，问得密也没用。 */
const DIARIZE_POLL_MS = 1500;

/**
 * 交给本地服务做离线转写：服务读盘 → 解码 → 推送识别服务，面板只取进度与结果。
 *
 * 音频因此不必再经过面板；用户中途重置会议时（`active()` 变假）主动中止任务，
 * 不让服务继续跑一份没人要的结果。
 */
async function transcribeViaService(
  target: { source: "system" | "custom"; endpoint: string; modelName: string; language: string },
  recordingIds: readonly string[],
  report: Report,
  active: () => boolean,
): Promise<TranscriptionStatus> {
  let status: TranscriptionStatus;
  try {
    status = (await startTranscription(target, recordingIds)).transcription;
  } catch (error) {
    return {
      state: "failed",
      progress: 0,
      detail: "",
      segments: [],
      processedMs: 0,
      totalMs: 0,
      realtimeFactor: 0,
      error: `离线转写无法开始 · ${describeServiceError(error)}`,
    };
  }

  while (status.state === "running") {
    if (!active()) {
      await cancelTranscription().catch(() => undefined);
      break;
    }
    report.detail(status.detail || "正在转写");
    report.progress(status.progress > 0 ? status.progress : null);
    await new Promise((resolve) => window.setTimeout(resolve, TRANSCRIBE_POLL_MS));
    try {
      status = (await loadTranscription()).transcription;
    } catch (error) {
      return { ...status, state: "failed", error: describeServiceError(error) };
    }
  }
  report.detail(status.detail || "离线转写已结束");
  report.progress(status.progress > 0 ? status.progress : null);
  return status;
}

/* ---------------- 任务定义 ---------------- */

/**
 * 实时转写覆盖了多少录音才算「完整」。
 *
 * 留 10% 余量：最后一段可能还没拿到服务端返回的时长，收尾也允许有一点误差。
 */
const TRANSCRIPT_COVERAGE = 0.9;

/** 实时逐字记录是否覆盖了整段录音（覆盖不全就必须补做离线转写）。 */
function liveTranscriptCoversAudio(): boolean {
  // 录音期间有话音被跳过（识别服务追不上时限量）：这一段没有实时文本，
  // 即使时间轴看起来连续也必须补做整段转写
  if (state.recordings.some((item) => (item.liveGapMs ?? 0) > 0)) return false;
  const total = totalDuration();
  if (total <= 0) return true;
  let covered = 0;
  for (const segment of state.segments) {
    const end = segment.at + (segment.durationMs ?? 0);
    if (end > covered) covered = end;
  }
  return covered >= total * TRANSCRIPT_COVERAGE;
}

function taskDefs(): TaskDef[] {
  const config = recordingModelConfig();
  const recordings = state.recordings;

  return [
    {
      id: "collect",
      title: "整理录音文件",
      output: "会议音频.wav",
      progress: 0,
      detail: `${recordings.length} 段录音按时间顺序汇总`,
      run: async (report) => {
        if (!recordings.length) return { kind: "skipped", result: "本次会议没有录音文件，请先在录音页完成录音或上传音频" };
        // 服务采集的录音在数据目录里、没有现成地址：这里按需读回，供解码与音频分析使用
        const sources = await Promise.all(
          recordings.map(async (item) => ({
            id: item.id,
            name: item.name,
            url: item.url ?? (item.archived ? await ensureStoredAudioUrl(item.id) : null),
            durationMs: item.durationMs,
          })),
        );
        const missing = sources.filter((source) => !source.url).length;
        const { clips, failures } = await loadRecordings(sources, (ratio, detail) => {
          report.detail(detail);
          report.progress(ratio);
        });
        pipeline.clips = clips;
        pipeline.audio.clipCount = clips.length;
        pipeline.audio.bytes = clips.reduce((sum, clip) => sum + clip.bytes, 0);
        pipeline.audio.durationMs = totalDuration();
        if (!clips.length) {
          const reason = failures.length
            ? `录音文件不可读取：${failures.join("；")}`
            : missing
              ? `已有 ${missing} 段录音没有可读取的音频文件，无法处理`
              : "没有可读取的录音文件";
          return { kind: "skipped", result: reason };
        }
        report.output(`会议音频.wav · ${formatBytes(pipeline.audio.bytes)}`);
        return {
          kind: "done",
          result: `${clips.length} 段 · ${formatBytes(pipeline.audio.bytes)} · 共 ${formatTimer(pipeline.audio.durationMs)}${
            failures.length ? ` · ${failures.length} 段读取失败` : ""
          }`,
        };
      },
    },
    {
      id: "archive",
      title: "归档录音文件",
      output: "data/audio/",
      progress: 0,
      detail: "把录音写入本地数据目录，并在数据库中登记文件信息",
      run: async (report) => {
        const pending = state.recordings.filter((item) => item.url !== null && !item.archived);
        if (!pending.length) {
          return {
            kind: "skipped",
            result: state.recordings.length
              ? "没有待归档的录音（音频已在数据目录中）"
              : "本次会议没有录音文件",
          };
        }
        if (!serviceReady()) {
          return { kind: "skipped", result: `本地数据库不可用 · ${await describeServiceUnavailable()}` };
        }
        // 录音表通过外键挂在会议上：先落会议行，再写文件与录音记录
        report.detail("登记会议信息…");
        await saveMeeting(state.id, toMeetingPatch());
        const totalBytes = Math.max(
          1,
          pending.reduce((sum, item) => sum + item.sizeBytes, 0),
        );
        let uploaded = 0;
        for (const item of pending) {
          const url = item.url;
          if (!url) continue;
          report.detail(`正在归档 ${item.name}`);
          const blob = await fetch(url).then((response) => response.blob());
          const record = await archiveRecording(
            state.id,
            {
              recordingId: item.id,
              name: item.name,
              kind: item.kind === "uploaded" ? "uploaded" : "recorded",
              durationMs: item.durationMs,
              blob,
            },
            (done) => report.progress(Math.min(1, (uploaded + done) / totalBytes)),
          );
          uploaded += record.sizeBytes || blob.size;
          item.archived = true;
          item.sizeBytes = record.sizeBytes || item.sizeBytes;
        }
        report.output(`data/audio/ · ${formatBytes(uploaded)}`);
        return {
          kind: "done",
          result: `${pending.length} 段 · ${formatBytes(uploaded)} · 已登记数据库路径`,
        };
      },
    },
    {
      id: "decode",
      title: "解码与重采样",
      output: "clean-16k.wav",
      progress: 0,
      detail: "统一解码为 16kHz 单声道，核对真实时长与采样率",
      run: async (report) => {
        if (!pipeline.clips.length) return { kind: "skipped", result: "没有可解码的音频文件" };
        const { decoded, failures, skipped } = await decodeClips(pipeline.clips, (ratio, detail) => {
          report.detail(detail);
          report.progress(ratio);
        });
        pipeline.clips = [];
        if (!decoded.length) {
          const reason = skipped.length
            ? `音频超出浏览器端解码上限：${skipped.join("；")}`
            : failures.join("；") || "音频解码失败";
          return { kind: "skipped", result: reason };
        }
        let samples = 0;
        for (const clip of decoded) samples += clip.pcm.length;
        const merged = new Int16Array(samples);
        let offset = 0;
        for (const clip of decoded) {
          merged.set(clip.pcm, offset);
          offset += clip.pcm.length;
          // 合并后立即释放单段采样，避免同时持有两份 PCM
          clip.pcm = new Int16Array(0);
        }
        pipeline.pcm = merged;
        pipeline.audio.decodedMs = decoded.reduce((sum, clip) => sum + clip.durationMs, 0);
        pipeline.audio.sampleRates = [...new Set(decoded.map((clip) => clip.sampleRate))].sort((a, b) => a - b);
        pipeline.audio.channels = decoded[0].channels;
        report.output(`clean-16k.wav · ${formatBytes(merged.byteLength)}`);
        return {
          kind: "done",
          result: `${decoded.length} 段 · ${formatTimer(pipeline.audio.decodedMs)} · 源采样率 ${pipeline.audio.sampleRates.join(
            "/",
          )}Hz · ${pipeline.audio.channels} 声道${skipped.length ? ` · 跳过 ${skipped.length} 段超长音频` : ""}`,
        };
      },
    },
    {
      id: "vad",
      title: "语音活动检测（VAD）",
      output: "segments.json",
      progress: 0,
      detail: "按能量起伏切分语音片段，核对有效语音与静音时长",
      run: async (report) => {
        const pcm = pipeline.pcm;
        if (!pcm || !pcm.length) return { kind: "skipped", result: "没有可用于检测的音频采样" };
        const stats = await detectSpeech(pcm, (ratio) => report.progress(ratio));
        pipeline.audio.speechMs = stats.speechMs;
        pipeline.audio.silenceMs = stats.silenceMs;
        pipeline.audio.speechRegions = stats.regions.length;
        pipeline.audio.peak = stats.peak;
        pipeline.audio.rms = stats.rms;
        const total = stats.speechMs + stats.silenceMs;
        const speechRatio = total ? Math.round((stats.speechMs / total) * 100) : 0;
        report.output(`segments.json · ${stats.regions.length} 个语音片段`);
        return {
          kind: "done",
          result: `有效语音 ${formatTimer(stats.speechMs)}（${speechRatio}%）· 静音 ${formatTimer(
            stats.silenceMs,
          )} · 峰值 ${Math.round(stats.peak * 100)}%`,
        };
      },
    },
    {
      id: "asr",
      title: "语音转文字",
      output: "逐字记录.txt",
      progress: 0,
      detail: "整理会议逐字记录，必要时对音频补做转写",
      run: async (report, active) => {
        // 1) 只要是真实识别结果、且覆盖了整段录音，就直接采用。
        //    覆盖不全说明当时识别服务跟不上（实时转写被限量跳过或只完成了一部分），
        //    这时必须按录音补做整段转写，否则缺失的部分永远补不回来。
        if (
          state.segments.length &&
          state.transcriptSource !== "demo" &&
          state.transcriptSource !== "none" &&
          liveTranscriptCoversAudio()
        ) {
          const segments = state.segments.length;
          const chars = transcriptChars();
          report.progress(1);
          report.output(`逐字记录.txt · ${segments} 段`);
          return {
            kind: "done",
            result: `${segments} 段 · ${chars} 字 · ${transcriptSourceLabel(state.transcriptSource)}${
              hasSpeakers() ? ` · ${state.speakers.length} 位发言人` : ""
            }`,
          };
        }

        const pcm = pipeline.pcm;
        // 系统语音录入不解析面板里的地址：服务侧直接连 OpenChamber 的听写服务
        const systemAsr = config.asr.source === "system";
        const endpoint = systemAsr ? "" : realtimeUrl(config.asr.endpoint);
        const asrTarget = {
          source: config.asr.source,
          endpoint,
          modelName: config.asr.modelName,
          language: config.asr.language,
        };
        const demo = state.transcriptSource === "demo" && state.segments.length > 0;
        // 音频已经在本机（服务录的或已归档的）时，转写交给本地服务读盘推流
        const onDisk = state.recordings.filter((item) => item.archived === true);

        // 2) 交给本地服务做离线转写：音频不必再经过面板
        if ((systemAsr || endpoint) && onDisk.length && serviceReady()) {
          report.detail(`正在连接识别服务 · ${asrModeLabel(config.asr.mode)}`);
          const status = await transcribeViaService(
            asrTarget,
            onDisk.map((item) => item.id),
            report,
            active,
          );
          if (status.segments.length) {
            applyOfflineSegments(status.segments);
            const chars = transcriptChars();
            const factor = status.realtimeFactor ? ` · 实时率 ${status.realtimeFactor.toFixed(2)}` : "";
            report.output(`逐字记录.txt · ${state.segments.length} 段`);
            return {
              kind: "done",
              result: `${state.segments.length} 段 · ${chars} 字 · 离线转写 ${formatTimer(status.totalMs)} 音频${factor}`,
            };
          }
          const reason = status.error || status.detail || "识别服务没有返回可用的转写内容";
          if (status.state !== "cancelled") {
            return { kind: "skipped", result: demo ? `${reason}；逐字记录仍为演示文本` : reason };
          }
          return { kind: "skipped", result: `${reason}（已中止，已转写的段落保留）` };
        }

        // 3) 服务不可用（或音频只在面板内存里）：退回面板直连识别服务。
        if (pcm && pcm.length && endpoint) {
          report.detail(`正在连接识别服务 · ${asrModeLabel(config.asr.mode)}`);
          const result = await transcribePcm(pcm, {
            endpoint,
            onProgress: (ratio, detail) => {
              report.detail(detail);
              report.progress(ratio);
            },
            onState: (asrState, detail) => {
              if (asrState === "connecting") report.detail(detail);
            },
            shouldStop: () => !active(),
          });
          if (result.segments.length) {
            applyOfflineSegments(result.segments);
            const chars = transcriptChars();
            const factor = result.realtimeFactor ? ` · 实时率 ${result.realtimeFactor.toFixed(2)}` : "";
            report.output(`逐字记录.txt · ${state.segments.length} 段`);
            return {
              kind: "done",
              result: `${state.segments.length} 段 · ${chars} 字 · 离线转写 ${formatTimer(result.audioMs)} 音频${factor}`,
            };
          }
          const reason = result.error || "识别服务没有返回可用的转写内容";
          return { kind: "skipped", result: demo ? `${reason}；逐字记录仍为演示文本` : reason };
        }

        if (demo) {
          return {
            kind: "skipped",
            result: "逐字记录来自界面演示文本，不是识别结果；请检查识别服务配置后重新录音或上传音频",
          };
        }
        if (!pcm || !pcm.length) return { kind: "skipped", result: "没有可转写的音频采样" };
        return {
          kind: "skipped",
          result:
            config.asr.source === "system"
              ? "系统语音录入不可用，或音频还不在本地数据目录：请确认 OpenChamber 正在运行，且「设置 → 语音」里已启用语音录入"
              : asrReady(config)
                ? "识别服务地址无法解析成 WebSocket 端点，请检查「后台管理 → 录音设置」"
                : `语音转文字尚未配置 · 配置入口：${MODEL_CONFIG_LOCATION}`,
        };
      },
    },
    {
      id: "diarize",
      // 必须排在「语音转文字」之后：这一步返回的是带发言人归属的逐轮转写，
      // 它就是逐字记录的最终形态。排在前面时，asr 的离线转写会整体重建
      // state.segments（speakerId 一律清空），刚拿到的发言人就被抹掉了。
      title: "说话人分离（声纹）",
      output: "发言人.json",
      progress: 0,
      detail: "按声纹切分说话人、逐轮转写，并对声纹库自动认人",
      run: async (report, active) => {
        const config = recordingModelConfig();
        if (!config.asr.diarization) {
          return { kind: "skipped", result: "未启用说话人分离（后台管理 → 录音设置 → 区分说话人）" };
        }
        const endpoint = config.asr.diarizeEndpoint.trim();
        if (!endpoint) {
          return { kind: "skipped", result: "没有填写说话人分离接口地址（后台管理 → 录音设置 → 说话人分离接口）" };
        }
        if (!serviceReady()) {
          return { kind: "skipped", result: "本地服务不可用：说话人分离由服务侧上传音频完成" };
        }
        // 音频要在数据目录里（服务侧按文件上传），归档步骤已经落盘
        const onDisk = state.recordings.filter((item) => item.archived === true);
        if (!onDisk.length) {
          return { kind: "skipped", result: "音频还没有落到本地数据目录，无法做说话人分离" };
        }

        const embedEndpoint = config.asr.embedEndpoint.trim();
        report.detail(
          embedEndpoint
            ? "正在按声纹切分说话人（逐窗口取向量 → 聚类 → 逐轮转写，几分钟起步）…"
            : "正在请求识别服务分离说话人（一次请求要处理整段音频，可能较慢）…",
        );
        let status = (
          await startDiarization({
            meetingId: state.id,
            endpoint,
            // 声纹向量交给独立的向量化服务；留空则用识别服务自带的声纹与说话人标签
            embedEndpoint,
            // 配了向量化服务时，说话人由服务侧按声纹自己聚类（识别服务的 speaker 不可靠），
            // 门限沿用「声纹规范值」——同一个模型、同一套口径
            threshold: speakerThresholds().accept,
            model: config.asr.modelName,
            language: config.asr.language,
            recordingIds: onDisk.map((item) => item.id),
          })
        ).diarization;

        const startedAt = Date.now();
        while (status.state === "running") {
          if (!active()) {
            await cancelDiarization().catch(() => undefined);
            break;
          }
          const waited = Math.round((Date.now() - startedAt) / 1000);
          report.detail(`${status.detail || "正在分离说话人"} · 已用 ${waited} 秒`);
          report.progress(status.progress > 0 ? status.progress : null);
          await new Promise((resolve) => window.setTimeout(resolve, DIARIZE_POLL_MS));
          status = (await loadDiarization()).diarization;
        }

        if (status.state === "failed") {
          // 不抛异常：分离失败不该让整条预处理中断，转写与纪要仍要产出
          return { kind: "skipped", result: `说话人分离失败：${status.error || "识别服务没有返回结果"}` };
        }
        if (status.state === "cancelled" && !status.segments.length) {
          return { kind: "skipped", result: "已中止说话人分离" };
        }
        if (!status.segments.length) {
          return { kind: "skipped", result: "识别服务没有返回可用的转写内容" };
        }
        // 有文字却没有说话人：走的是识别服务标签那条路（没填向量化接口），
        // 而识别服务没开分离能力（crispasr 侧要带 --diarize 与 --diarize-method 启动）。
        // 这不是「失败」，逐字记录仍保留上面 asr 转写好的结果，只把原因说清楚。
        if (!status.speakers.length) {
          return {
            kind: "skipped",
            result: `识别服务返回了转写但没有说话人字段，无法按发言人整理${
              status.shape ? `（${status.shape}）` : ""
            }；填上「声纹向量化接口」后，服务侧会改用 CAM++ 声纹自己切分说话人，不依赖识别服务的分离能力`,
          };
        }

        // 落库 + 认人：服务侧按声纹库自动匹配，认不出的进名单等人工确认
        const applied = await applyDiarization({
          meetingId: state.id,
          segments: status.segments,
          // 声纹的模型名以向量化服务为准：声纹库按模型归档，两边的向量不能混着比
          model: status.embedModel || status.model || config.asr.modelName,
        });
        const unmapped = applied.unmapped ? ` · ${applied.unmapped} 段没有对应发言人` : "";
        const vectorSource = status.embedModel
          ? `声纹 ${status.embedModel}`
          : embedEndpoint
            ? "声纹向量化没有返回向量"
            : "声纹来自识别服务";
        report.output(`发言人.json · ${applied.speakers.length} 位发言人`);
        return {
          kind: "done",
          result: `${applied.speakers.length} 位发言人 · 声纹自动匹配 ${applied.matched} 位 · ${vectorSource}${unmapped}${
            status.shape ? ` · ${status.shape}` : ""
          }`,
        };
      },
    },
    {
      id: "speakers",
      title: "识别到会人员",
      output: "说话人标注.json",
      progress: null,
      detail: "依据逐字记录判断真实到会人员，供第二步确认",
      run: async (report) => {
        if (!state.segments.length) return { kind: "skipped", result: "没有可用的逐字记录" };
        if (state.transcriptSource === "demo") return { kind: "skipped", result: "逐字记录为演示文本，不做人员识别" };
        const unavailable = modelUnavailableReason();
        if (unavailable) throw new Error(`${unavailable}，无法从录音识别参与人`);
        report.detail("正在依据逐字记录识别发言人…");
        const people = await extractParticipants();
        if (!people) throw new Error("逐字记录里没有可用的文字，无法识别到会人员");
        // 模型按格式返回但没认出姓名是合法结论：手动补充参与人即可，
        // 不该把它当成失败把整个「AI处理声音」卡在这一步
        if (!people.length) {
          return {
            kind: "done",
            result: "模型没有从逐字记录里确认出姓名，请在第二步手动补充参与人，或核对逐字记录是否完整",
          };
        }
        const added = mergeIdentifiedParticipants(people);
        report.output(`说话人标注.json · ${people.length} 位发言人`);
        return {
          kind: "done",
          result: `识别到 ${people.length} 位发言人${added ? `，新增 ${added} 位待确认` : "（名单中已存在）"}`,
        };
      },
    },
    {
      id: "minutes",
      title: "生成会议摘要与结论",
      output: "会议摘要.md",
      progress: null,
      detail: "按逐字记录归纳摘要、会议过程与关键结论，并确认会议标题",
      run: async (report) => {
        if (!state.segments.length) return { kind: "skipped", result: "没有可用的逐字记录" };
        if (state.transcriptSource === "demo") return { kind: "skipped", result: "逐字记录为演示文本，不生成真实纪要" };
        const unavailable = modelUnavailableReason();
        if (unavailable) throw new Error(`${unavailable}，无法生成摘要`);
        report.detail("正在生成摘要与结论…");
        const minutes = await generateMinutes();
        // 只有模型什么都没给才算失败：过程与关键结论都可以为空
        if (!minutes) throw new Error("模型没有返回任何可用的纪要内容，可稍后重试");
        if (minutes.summary) state.summary = minutes.summary;
        if (minutes.process) state.process = minutes.process;
        if (minutes.conclusion) state.conclusion = minutes.conclusion;
        if (minutes.title && isTitlePending()) setMeetingTitle(minutes.title);
        const conclusions = state.conclusion.split("\n").filter((line) => line.trim()).length;
        report.output(`会议摘要.md · ${state.summary.length} 字`);
        return {
          kind: "done",
          result: `摘要 ${state.summary.length} 字 · 过程 ${state.process.length} 字 · 结论 ${conclusions} 条`,
        };
      },
    },
    {
      id: "todos",
      title: "提取待办事项",
      output: "待办清单.md",
      progress: null,
      detail: "整理会上需要后续处理的事项，识别待办人与预期时间",
      run: async (report) => {
        if (!state.segments.length) return { kind: "skipped", result: "没有可用的逐字记录" };
        if (state.transcriptSource === "demo") return { kind: "skipped", result: "逐字记录为演示文本，不提取真实待办" };
        const unavailable = modelUnavailableReason();
        if (unavailable) throw new Error(`${unavailable}，无法提取待办`);
        report.detail("正在提取待办事项…");
        const todos = await extractTodos();
        if (!todos) throw new Error("逐字记录里没有可用的文字，无法提取待办");
        // 待办为空是正常结果（会上本来就没有需要后续跟进的事项）：
        // 不覆盖名单里已有的待办，也不把这一步判成失败
        if (!todos.length) {
          report.output("待办清单.md · 0 条");
          return { kind: "done", result: "模型没有从逐字记录里找出需要后续处理的事项，待办可以为空" };
        }
        state.todos = todos.map<TodoItem>((todo) => {
          // 待办人只在能对上名单时才挂钩：认不出就留空等人工确认（不默认塞第一个人）
          const owner = state.participants.find((person) => person.name === todo.owner);
          return { id: uid("t"), title: todo.title, confirmed: false, ownerId: owner?.id ?? "", dueAt: todo.dueAt };
        });
        const withOwner = state.todos.filter((item) => item.ownerId).length;
        const withDue = state.todos.filter((item) => item.dueAt.trim()).length;
        report.output(`待办清单.md · ${state.todos.length} 条`);
        return {
          kind: "done",
          result: `${state.todos.length} 条待办 · 识别到待办人 ${withOwner} 条 · 预期时间 ${withDue} 条`,
        };
      },
    },
    {
      id: "store",
      title: "写入会议记录库",
      output: "meeting.db",
      progress: 0,
      detail: "把会议信息、到会名单、逐字记录、待办与处理结果写入数据库",
      run: async (report) => {
        if (state.transcriptSource === "demo") {
          return { kind: "skipped", result: "逐字记录为演示文本，不写入会议记录库" };
        }
        // 没有任何真实内容时不必开一次写库；录音与会议信息已在上一步归档
        if (!state.segments.length && !state.participants.length && !state.summary && !state.todos.length) {
          return { kind: "skipped", result: "本次会议还没有转写、参与人或摘要，暂不写入会议记录库" };
        }
        if (!serviceReady()) {
          return { kind: "skipped", result: `本地数据库不可用 · ${await describeServiceUnavailable()}` };
        }

        const segments = toSegmentPatches();
        const batches = Math.max(1, Math.ceil(segments.length / SEGMENT_BATCH_SIZE));
        // 真实进度：会议信息 1 步 + 名单 1 步 + 逐字记录按批次 + 待办 1 步 + 处理记录 1 步
        const totalUnits = 4 + batches;
        let done = 0;
        const advance = (partial = 1): void => {
          report.progress(Math.min(1, (done + partial) / totalUnits));
        };

        report.detail("写入会议信息与摘要…");
        // 整条流水线写到这里才算处理完成：完成时间戳只在这次写入
        await saveMeeting(state.id, toMeetingPatch(new Date().toISOString()));
        done += 1;
        advance();

        report.detail(`写入到会名单（${state.participants.length} 位）…`);
        const participants = await saveParticipants(state.id, toParticipantPatches());
        // 服务端会按姓名合并人员目录并回传正式 id，界面跟着它走
        applyParticipantRecords(participants);
        done += 1;
        advance();

        report.detail(`写入逐字记录（${segments.length} 段）…`);
        const written = await replaceSegments(state.id, segments, (count) => {
          advance(segments.length ? (batches * count) / segments.length : 0);
        });
        done += batches;
        advance();

        report.detail(`写入待办（${state.todos.length} 条）…`);
        const todos = await saveTodos(state.id, toTodoPatches("ai"));
        applyTodoRecords(todos);
        done += 1;
        advance();

        report.detail("写入本次 AI 处理结果…");
        await saveProcessingRun(state.id, {
          runId: pipeline.runKey,
          status: "done",
          engine: engineLabel(config),
          elapsedMs: Math.round(pipeline.finishedElapsedMs + pipeline.stageElapsedMs),
          startedAt: new Date(pipeline.wallStartedAt).toISOString(),
          finishedAt: new Date().toISOString(),
          steps: pipeline.tasks
            .filter((task) => task.id !== "store")
            .map((task) => ({
              stepId: task.id,
              title: task.title,
              status: task.status,
              progress: task.progress,
              elapsedMs: Math.round(task.elapsedMs),
              output: task.output,
              result: task.result,
            })),
        });
        done += 1;
        advance();

        // 会议资料已经写进记录库：这一步就是「获取会议文件」的完成信号
        // （原来由底部「完成并保存」按钮标记；按钮去掉后跟着这次写入自动完成）
        await persistMeeting();

        // 会议产物同样是个人材料：整理完就顺手投递一份给 PIC（失败只提示，不影响会议本身）
        report.detail("投递到 PIC…");
        await autoDeliverToPic();

        report.output(`meeting.db · 参与人 ${participants.length} · 待办 ${todos.length}`);
        return {
          kind: "done",
          result: `${state.segments.length} 段转写已写入本地数据库（实际写入 ${written} 段）· 参与人 ${participants.length} 位 · 待办 ${todos.length} 条`,
        };
      },
    },
  ];
}

/** 识别服务与纪要模型的组合标识，作为处理记录的引擎字段。 */
function engineLabel(config: ReturnType<typeof recordingModelConfig>): string {
  const parts = [config.asr.source === "system" ? "OpenChamber 语音录入" : asrModeLabel(config.asr.mode)];
  if (config.asr.modelName) parts.push(config.asr.modelName);
  const llm = minutesLlmSummary();
  if (llm) parts.push(llm);
  return parts.join(" · ");
}



function buildTasks(defs: readonly TaskDef[]): AiTask[] {
  return defs.map((def) => ({
    id: def.id,
    title: def.title,
    detail: def.detail,
    output: def.output,
    status: "pending",
    progress: def.progress,
    elapsedMs: 0,
    result: "",
  }));
}

/* ---------------- 执行 ---------------- */

async function execute(def: TaskDef, task: AiTask, runId: number): Promise<void> {
  const active = (): boolean => pipeline.runId === runId;
  task.status = "running";
  task.elapsedMs = 0;
  pipeline.taskStartedAt = performance.now();
  notifyListeners(true);

  const report: Report = {
    detail: (text) => {
      task.detail = text;
      notifyListeners(true);
    },
    output: (text) => {
      task.output = text;
      notifyListeners(true);
    },
    progress: (ratio) => {
      task.progress = ratio;
      notifyListeners();
    },
  };

  try {
    const outcome = await def.run(report, active);
    if (!active()) return;
    task.status = outcome.kind;
    task.result = outcome.result;
    if (outcome.kind === "done") task.progress = 1;
  } catch (error) {
    if (!active()) return;
    task.status = "failed";
    task.result = error instanceof Error && error.message ? error.message : String(error);
  }
  task.elapsedMs = performance.now() - pipeline.taskStartedAt;
  notifyListeners(true);
}

/** 某个后台服务步骤在任务列表里的执行下标（按 taskDefs 的顺序）。 */
function stageIndices(stage: AiStageId): number[] {
  const ids = new Set(AI_STAGE_TASKS[stage]);
  const indices: number[] = [];
  pipeline.defs.forEach((def, index) => {
    if (ids.has(def.id)) indices.push(index);
  });
  return indices;
}

/**
 * 只执行某个后台服务步骤负责的任务。
 *
 * `from` 是重试时的起点：失败那一项之前的任务保留结果，不重复执行。
 */
async function runStage(stage: AiStageId, runId: number, from = 0): Promise<void> {
  const indices = stageIndices(stage);
  for (let i = from; i < indices.length; i += 1) {
    const index = indices[i];
    if (pipeline.runId !== runId) return;
    pipeline.index = index;
    await execute(pipeline.defs[index], pipeline.tasks[index], runId);
    if (pipeline.runId !== runId) return;
    // 任务失败（例如纪要模型连不上）时立刻停在这一步：后面的任务不再执行，
    // 阶段也不标记为完成，整体进度停在失败那一刻，等用户在页面上重试
    if (pipeline.tasks[index].status === "failed") {
      failStage(stage);
      return;
    }
  }
  if (pipeline.runId !== runId) return;
  finishStage(stage);
}

/**
 * 阶段因任务失败中断：不进入后续任务，也不写入完成状态。
 *
 * 与 `finishStage` 的区别是既不标记阶段完成、也不落库，这样重开会话时这一步
 * 仍会被当成待处理；界面据此展示失败原因与重试按钮。
 */
function failStage(stage: AiStageId): void {
  pipeline.stageElapsedMs = performance.now() - pipeline.stageStartedAt;
  pipeline.failedStage = stage;
  pipeline.activeStage = null;
  stopTicker();
  announce(stage);
  notifyListeners(true);
}

/** 阶段结束：记下完成状态，并把真实结论落到会议状态里。 */
function finishStage(stage: AiStageId): void {
  pipeline.stageElapsedMs = performance.now() - pipeline.stageStartedAt;
  pipeline.finishedElapsedMs += pipeline.stageElapsedMs;
  pipeline.completed.add(stage);
  pipeline.activeStage = null;
  pipeline.failedStage = null;
  stopTicker();
  if (stage === "audio") {
    // 解码后的音频采样只有「AI处理声音」阶段用得上，阶段结束立即释放
    releaseAudio();
    // 逐字记录随阶段完成落库：处理过的事实要持久化，重开会议才不会把音频再跑一遍
    void persistTranscript();
  }
  // 「AI整理纪要」同理：这一阶段的产物也要随完成落库，重开会议不会重新生成一遍
  if (stage === "minutes") void persistMinutes();
  // 逐字记录真正产出才算「已处理」；没有音频可处理时保持原状态，不做无根据的判断
  const transcriptTask = pipeline.tasks.find((task) => task.id === "asr");
  if (transcriptTask?.status === "done") state.processed = true;
  else if (transcriptTask?.status === "failed") state.processed = false;
  notifyListeners(true);
  announce(stage);
}

/**
 * 把「AI处理声音」的产出（逐字记录）立刻写进会议记录库。
 *
 * 「AI生成文件」阶段也会整体写一次库，但那是流水线末尾：中途离开这场会议
 * （去会议列表打开别场会议、或直接关掉面板）时逐字记录还在内存里，重开后
 * 这场会议会被当成没处理过声音，把已经转写好的音频再跑一遍。处理过的事实
 * 要随处理完成落库，打开的会议才能停在它真实的进度上。
 */
async function persistTranscript(): Promise<void> {
  if (state.transcriptSource === "demo" || !state.segments.length) return;
  if (!serviceReady()) return;
  try {
    await replaceSegments(state.id, toSegmentPatches());
  } catch {
    // 写库失败不打断处理：转写结果仍在会话里，后面的「AI生成文件」阶段还会再写一次
  }
}

/**
 * 把「AI整理纪要」的产出（摘要、会议过程、结论与待办）立刻写进会议记录库。
 *
 * 与逐字记录同理：不落库的话，重开这场会议会从「AI整理纪要」重新生成一遍，
 * 「确认会议内容」里刚定下的待办也会变回上一轮的旧结果。
 */
async function persistMinutes(): Promise<void> {
  if (state.transcriptSource === "demo") return;
  if (!state.summary.trim() && !state.process.trim() && !state.conclusion.trim() && !state.todos.length) return;
  if (!serviceReady()) return;
  try {
    await saveMeeting(state.id, toMeetingPatch());
    const todos = await saveTodos(state.id, toTodoPatches("ai"));
    applyTodoRecords(todos);
  } catch {
    // 写库失败不打断处理：后面的「AI生成文件」阶段还会整体再写一次
  }
}

function announce(stage: AiStageId): void {
  const tasks = stageTasks(stage);
  const label = AI_STAGE_LABELS[stage];
  const failed = tasks.filter((task) => task.status === "failed");
  const done = tasks.filter((task) => task.status === "done").length;
  if (failed.length) {
    // 失败要把真实原因带出来：用户据此判断是模型地址不通还是配置缺失
    const reason = failed[0].result ? `：${failed[0].result}` : "";
    notify("error", `${label}失败，已停在当前步骤${reason}（${failed.map((task) => task.title).join("、")}）`);
    return;
  }
  if (!done) {
    notify("info", `${label}没有可处理的真实数据，已跳过`);
    return;
  }
  if (stage === "audio") {
    const people = identifiedCount();
    notify(
      "success",
      `${label}完成 · 逐字记录 ${state.segments.length} 段${people ? ` · 识别到 ${people} 位参与人` : ""}`,
    );
    return;
  }
  if (stage === "minutes") {
    notify("success", `${label}完成 · 摘要 ${state.summary.length} 字 · 待办 ${state.todos.length} 条`);
    return;
  }
  const stored = tasks.some((task) => task.id === "store" && task.status === "done");
  notify("success", `${label}完成${stored ? " · 已写入本地数据库" : ""}`);
}

/**
 * 标记后台服务步骤已完成。
 *
 * 从数据库载入的会议已经有处理结果，不应该再跑一遍。只标记确实跑过的阶段：
 * 没跑过的阶段不能被当成完成，否则从会议列表打开这样的会议会直接跳过
 * 「AI处理声音」，把没处理的内容当成已处理。
 *
 * 已完成的阶段同时把这些阶段的任务还原成「已完成」：这些任务是在早前的会话里跑的，
 * 此后再点步骤条回到这个页面时，展示的应该是当时的处理结果（整体进度 100%、任务
 * 状态是「已完成」），而不是一份全新的、全部「等待中」的空任务列表。
 * `steps` 是库里最近一次处理记录：有对应条目时用它真实的产物、结论与耗时填充。
 */
export function markPipelineSatisfied(
  stages: readonly AiStageId[] = AI_STAGE_ORDER,
  steps: readonly ProcessingStepRecord[] = [],
): void {
  resetPipeline();
  if (!stages.length) {
    notifyListeners(true);
    return;
  }
  // 任务清单按当前会议构建一次：它同时供展示（历史结果）与后续真正执行使用，
  // 与第一次 `startStage` 时的构建完全一致
  if (!pipeline.defs.length) {
    pipeline.defs = taskDefs();
    pipeline.tasks = buildTasks(pipeline.defs);
  }
  const byId = new Map(steps.map((step) => [step.stepId, step]));
  for (const stage of stages) {
    pipeline.completed.add(stage);
    for (const index of stageIndices(stage)) {
      const task = pipeline.tasks[index];
      if (!task) continue;
      const step = byId.get(task.id);
      // 记录里标为「已跳过」的保持跳过（当时确实没有可处理的数据），其余按完成还原；
      // 模型类任务没有可量化的进度，完成即 100%，行内进度条才不会停滞
      task.status = step?.status === "skipped" ? "skipped" : "done";
      if (task.status === "done") task.progress = 1;
      task.elapsedMs = step?.elapsedMs ?? 0;
      task.output = step?.output || task.output;
      task.result = step?.result || "";
    }
  }
  // 「AI处理声音」的音频事实没有单独落库，用录音元数据把这一步的真实规模补回来，
  // 免得打开历史会议时「处理对象」显示成 0 段 / 0 字节
  if (pipeline.completed.has("audio")) {
    pipeline.audio.clipCount = state.recordings.length;
    pipeline.audio.bytes = state.recordings.reduce((sum, item) => sum + item.sizeBytes, 0);
    pipeline.audio.durationMs = totalDuration();
  }
  notifyListeners(true);
}

/**
 * 记录库里这场会议已经跑完的后台服务步骤。
 *
 * 处理时间戳（processedAt）是整条流水线走完、写入会议记录库时写下的，有它三个
 * 阶段就都跑过；没有它时按各自的真实产物判断：有逐字记录、或已经分离出发言人
 * （声纹）说明声音处理过，有摘要说明纪要整理过。都没有就说明这一步确实还没跑。
 */
export function storedStageCompletion(detail: {
  segmentCount: number;
  speakerCount: number;
  summary: string;
  processedAt: string | null;
}): AiStageId[] {
  if (detail.processedAt !== null) return [...AI_STAGE_ORDER];
  const done: AiStageId[] = [];
  // 分离出的发言人是「AI处理声音」的另一份产物：逐字记录没落库时它仍能说明处理过
  if (detail.segmentCount > 0 || detail.speakerCount > 0) done.push("audio");
  if (detail.summary.trim().length > 0) done.push("minutes");
  return done;
}

/* ---------------- 对外接口 ---------------- */

/**
 * 把某个阶段从 `from` 项起的任务恢复成初始状态，供重试前调用。
 *
 * 任务的说明与产物在执行中会被真实状态覆盖，所以从原始定义里取回；进度也回到
 * 定义里的初始值（可量化的任务 0，模型任务 null），失败结论与耗时一并清空。
 * `from` 之前的任务保留结果：失败原因在模型调用这类耗时步骤上，已经做完的部分
 * （例如「AI处理声音」里已经转写好的逐字记录）不该被推倒重来。
 */
function resetStageTasks(stage: AiStageId, from: number): void {
  const indices = stageIndices(stage).slice(from);
  for (const index of indices) {
    const task = pipeline.tasks[index];
    const def = pipeline.defs[index];
    if (!task || !def) continue;
    task.status = "pending";
    task.progress = def.progress;
    task.detail = def.detail;
    task.output = def.output;
    task.elapsedMs = 0;
    task.result = "";
  }
}

/**
 * 启动某个后台服务步骤；该阶段已完成、或已有阶段在跑时不重复启动。
 *
 * 三个阶段共用同一份任务定义与音频中间结果，所以定义只在第一次启动时构建。
 * 阶段失败后再次调用即为「重试」：从失败的那一项开始重跑，前面已完成的任务保留。
 */
export function startStage(stage: AiStageId): void {
  if (pipeline.completed.has(stage) || pipeline.activeStage !== null) return;
  const retry = pipeline.failedStage === stage;
  if (!pipeline.defs.length) {
    pipeline.defs = taskDefs();
    pipeline.tasks = buildTasks(pipeline.defs);
  }
  // 处理记录的运行标识：载入历史会议时任务清单已经建好，这里只补上标识，
  // 与「跑过的阶段不会重跑来污染这次运行」这件事无关
  if (!pipeline.runKey) {
    pipeline.runKey = `run_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    pipeline.wallStartedAt = Date.now();
  }
  const indices = stageIndices(stage);
  // 重试时定位到失败那一项；正常启动则从这一阶段的第一项开始
  let from = 0;
  if (retry) {
    const failed = indices.findIndex((index) => pipeline.tasks[index]?.status === "failed");
    from = failed >= 0 ? failed : 0;
    resetStageTasks(stage, from);
  }
  pipeline.failedStage = null;
  pipeline.runId += 1;
  const runId = pipeline.runId;
  pipeline.activeStage = stage;
  pipeline.index = indices[from] ?? 0;
  pipeline.stageStartedAt = performance.now();
  pipeline.stageElapsedMs = 0;
  notifyListeners(true);
  startTicker();
  void runStage(stage, runId, from);
}

/** 停止并清空流水线（重置会议、开始新会议时调用）。 */
export function resetPipeline(): void {
  pipeline.runId += 1;
  pipeline.activeStage = null;
  pipeline.failedStage = null;
  pipeline.completed = new Set();
  pipeline.defs = [];
  pipeline.tasks = [];
  pipeline.index = 0;
  pipeline.runKey = "";
  pipeline.stageStartedAt = 0;
  pipeline.stageElapsedMs = 0;
  pipeline.finishedElapsedMs = 0;
  pipeline.wallStartedAt = 0;
  pipeline.audio = emptyAudio();
  stopTicker();
  releaseAudio();
  notifyListeners(true);
}

/** 三个后台服务步骤的聚合状态（顶部会议状态用）。 */
export const pipelineState = (): PipelineState =>
  pipeline.activeStage
    ? "running"
    : AI_STAGE_ORDER.every((stage) => pipeline.completed.has(stage))
      ? "done"
      : "idle";

/** 当前正在执行的阶段。 */
export const activeStage = (): AiStageId | null => pipeline.activeStage;

/** 某个后台服务步骤的状态。 */
export function stageStatus(stage: AiStageId): PipelineState {
  if (pipeline.completed.has(stage)) return "done";
  if (pipeline.activeStage === stage) return "running";
  // 失败停在原地：既不算完成，也不再自动重跑，等用户重试
  return pipeline.failedStage === stage ? "failed" : "idle";
}

/** 某个后台服务步骤负责的任务。 */
export function stageTasks(stage: AiStageId): ReadonlyArray<AiTask> {
  const ids = new Set(AI_STAGE_TASKS[stage]);
  return pipeline.tasks.filter((task) => ids.has(task.id));
}

/** 某个后台服务步骤当前正在执行的任务。 */
export function stageRunningTask(stage: AiStageId): AiTask | undefined {
  return stageTasks(stage).find((task) => task.status === "running");
}

/** 某个后台服务步骤中失败的任务；这一步没有失败时为 undefined。 */
export function stageFailedTask(stage: AiStageId): AiTask | undefined {
  return stageTasks(stage).find((task) => task.status === "failed");
}

/** 某个后台服务步骤的已用时长（各任务真实耗时之和）。 */
export function stageElapsedMs(stage: AiStageId): number {
  return stageTasks(stage).reduce((sum, task) => sum + task.elapsedMs, 0);
}

/** 本次音频处理的真实结论。 */
export function pipelineAudio(): PipelineAudioStats {
  return {
    ...pipeline.audio,
    segments: state.segments.length,
    chars: transcriptChars(),
    transcriptSource: state.transcriptSource,
  };
}

/** 订阅任务与进度变化，返回退订函数。 */
export function subscribePipeline(listener: () => void): () => void {
  pipeline.listeners.add(listener);
  return () => {
    pipeline.listeners.delete(listener);
  };
}

/** 任务汇总：完成数、已结束数（含跳过与失败）、整体进度。 */
export type AiTaskSummary = {
  total: number;
  done: number;
  settled: number;
  running: number;
  pending: number;
  failed: number;
  percent: number;
};

function summarize(tasks: ReadonlyArray<AiTask>): AiTaskSummary {
  const total = tasks.length;
  let done = 0;
  let settled = 0;
  let running = 0;
  let failed = 0;
  let credit = 0;
  for (const task of tasks) {
    if (task.status === "done") {
      done += 1;
      settled += 1;
      credit += 1;
    } else if (task.status === "skipped") {
      // 已跳过是正常的终态：没有可处理的数据，这一步确实结束了
      settled += 1;
      credit += 1;
    } else if (task.status === "failed") {
      // 失败不算「已完成」：只计入已结束，进度按失败那一刻的真实进度算，
      // 不补成 100%，进度条因此卡在对应位置
      settled += 1;
      failed += 1;
      credit += task.progress ?? 0;
    } else if (task.status === "running") {
      running += 1;
      credit += task.progress ?? 0;
    }
  }
  return {
    total,
    done,
    settled,
    running,
    failed,
    pending: total - settled - running,
    percent: total ? clamp((credit / total) * 100, 0, 100) : 0,
  };
}

/** 某个后台服务步骤的任务汇总。 */
export function stageSummary(stage: AiStageId): AiTaskSummary {
  return summarize(stageTasks(stage));
}

/**
 * 依据当前逐字记录重新识别到会人员。
 *
 * 第二步「从录音识别」按钮与预处理任务共用这一条路径，
 * 识别结果只做新增，不会覆盖人工维护的名单。
 */
export async function identifyParticipants(): Promise<IdentifyResult> {
  if (!state.segments.length) {
    return { ok: false, reason: "还没有逐字记录，请先完成录音或音频转写" };
  }
  if (state.transcriptSource === "demo") {
    return { ok: false, reason: "当前逐字记录是界面演示文本，无法用于人员识别" };
  }
  const unavailable = modelUnavailableReason();
  if (unavailable) return { ok: false, reason: unavailable };
  let people: Awaited<ReturnType<typeof extractParticipants>>;
  try {
    people = await extractParticipants();
  } catch (error) {
    // 地址不通、模型报错这类失败要把真实原因带出来，用户才知道该改哪一处配置
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
  if (!people) return { ok: false, reason: "逐字记录里没有可用的文字，无法识别参与人" };
  if (!people.length) {
    return { ok: false, reason: "模型没有从逐字记录里确认出姓名，可核对逐字记录或手动补充参与人" };
  }
  const added = mergeIdentifiedParticipants(people);
  return { ok: true, found: people.length, added };
}

