import type { ServiceContext } from "../context";
import { requireDb } from "../context";
import {
  captureEnvironment,
  captureState,
  pauseCapture,
  readFileChunk,
  resolveStoredPath,
  resumeCapture,
  startCapture,
  stopCapture,
  storedFileSize,
} from "../capture";
import {
  appendLivePcm,
  commitLiveTurn,
  liveAsrSnapshot,
  pollTranscript,
  startLiveAsr,
  stopLiveAsr,
  type AsrTarget,
} from "../asr";
import { HttpError } from "../http";
import type { Database } from "../db";
import { dictationTargetOf, systemSttSnapshot } from "../openchamber-stt";
import { asInt, asRecord, asString, assertId } from "../values";
import { recordingOr404, writableMeeting } from "./common";

/**
 * 麦克风采集接口。
 *
 * 面板不碰麦克风、不碰文件、也不碰识别服务：它只报告「要录哪场会」「用哪个
 * 识别服务」，服务负责拉起录音程序、落盘，并把同一份 PCM 直接送进识别长连接。
 * 面板随后轮询状态与增量文本。
 */

/** 取音频分块的默认与上限字节数：base64 后仍留在单次请求体上限之内。 */
const AUDIO_DEFAULT_BYTES = 32 * 1024;
const AUDIO_MAX_BYTES = 96 * 1024;
/** 轮询最多挂起多久：等待期间有增量文本就立刻返回，减少空轮询。 */
const POLL_WAIT_DEFAULT_MS = 1500;
const POLL_WAIT_MAX_MS = 5000;

/** 采集状态 + 实时转写状态 + 本机录音环境。 */
export function captureStatusHandler(ctx: ServiceContext): unknown {
  return {
    capture: captureState(),
    asr: liveAsrSnapshot(),
    environment: captureEnvironment(ctx.settings),
  };
}

/**
 * 开始采集：建录音记录、拉起录音程序，并按需接上识别长连接。
 *
 * `asr` 支持两种来源：`system` 走 OpenChamber 的系统语音录入（只给模型名，
 * 地址由服务自己从系统配置里读），`custom` 走面板里填的 vLLM Realtime 地址。
 * 两者都没有（或面板根本没配置识别服务）时只录音、不转写，面板据此进入演示
 * 文本模式，两者都不会假装自己成功了。
 */
export async function startCaptureHandler(ctx: ServiceContext, body: unknown): Promise<unknown> {
  const db = requireDb(ctx);
  const record = asRecord(body) ?? {};
  const meetingId = assertId(asString(record.meetingId), "会议 id");
  // 录音挂在会议上：先补齐会议行，避免外键失败
  writableMeeting(db, meetingId);

  const asr = asRecord(record.asr);
  const target = await resolveAsrTarget(asr);

  return {
    capture: startCapture(ctx, {
      meetingId,
      recordingId: assertId(asString(record.recordingId), "录音 id"),
      name: asString(record.name),
      // 音频在服务内部直达识别服务，不再经过面板
      onPcm: target ? appendLivePcm : undefined,
    }),
    asr: target ? startLiveAsr(target) : liveAsrSnapshot(),
  };
}

/** 面板下发的识别配置 → 识别目标；系统来源读不到配置时返回 null（只录音）。 */
export async function resolveAsrTarget(asr: Record<string, unknown> | null): Promise<AsrTarget | null> {
  const source = asString(asr?.source).trim() || "custom";
  if (source === "system") {
    // 强制刷新：用户可能刚在 OpenChamber 里换了模型或服务
    const snapshot = await systemSttSnapshot(true);
    return dictationTargetOf(snapshot, asString(asr?.modelName), asString(asr?.language));
  }
  const endpoint = asString(asr?.endpoint).trim();
  return endpoint || null;
}

/**
 * 轮询采集状态与增量文本。
 *
 * `after` 是面板自己的事件游标（0 表示从头），返回的 `nextSeq` 作为下一次的游标；
 * `wait` 内没有新文本时请求会先挂起，避免每秒空跑好几次。
 */
export async function pollCaptureHandler(ctx: ServiceContext, query: URLSearchParams): Promise<unknown> {
  requireDb(ctx);
  const after = Math.max(0, asInt(query.get("after"), 0));
  const wait = Math.min(POLL_WAIT_MAX_MS, Math.max(0, asInt(query.get("wait"), POLL_WAIT_DEFAULT_MS)));
  // 先等增量文本再取快照：长轮询最多挂起 wait 毫秒，先取快照会把上一秒的
  // 电平与识别积压回给面板，波形于是永远滞后一跳
  const transcript = await pollTranscript(after, wait);
  return { capture: captureState(), asr: liveAsrSnapshot(), transcript };
}

/** 暂停采集：停录音进程；同时提交当前轮，这段音频不必等到结束才出结果。 */
export function pauseCaptureHandler(ctx: ServiceContext): unknown {
  requireDb(ctx);
  commitLiveTurn();
  return { capture: pauseCapture(), asr: liveAsrSnapshot() };
}

/** 继续采集：接着同一个文件写。 */
export function resumeCaptureHandler(ctx: ServiceContext): unknown {
  requireDb(ctx);
  return { capture: resumeCapture(), asr: liveAsrSnapshot() };
}

/**
 * 结束采集：收尾 WAV 并写回录音记录。
 *
 * 顺带开始收尾识别连接（提交最后一轮再断开，过程在后台）：面板随后仍能通过
 * 轮询取回最后一轮的转写与「已关闭」状态。面板若显式调用 `/asr/stop` 也只是重复一次。
 */
export function stopCaptureHandler(ctx: ServiceContext): unknown {
  requireDb(ctx);
  const result = stopCapture(ctx);
  stopLiveAsr();
  return { ...result, asr: liveAsrSnapshot() };
}

/** 校验录音确实有可读的音频文件，返回记录与绝对路径。 */
export function requireStoredAudio(
  ctx: ServiceContext,
  db: Database,
  rawId: string,
): { id: string; name: string; mimeType: string; path: string; size: number } {
  const recordingId = assertId(rawId, "录音 id");
  const recording = recordingOr404(db, recordingId);
  if (!recording.file_path) {
    throw new HttpError(404, "AUDIO_MISSING", `录音「${recording.name}」还没有可用的音频文件`);
  }
  const path = resolveStoredPath(ctx.env, recording.file_path);
  const size = storedFileSize(path);
  if (size === null) {
    throw new HttpError(404, "AUDIO_MISSING", `录音文件已不存在：${recording.file_path}`);
  }
  return {
    id: recordingId,
    name: recording.name,
    mimeType: recording.mime_type || "audio/wav",
    path,
    size,
  };
}

/**
 * 分块取回已落盘的录音。
 *
 * 音频本体在文件系统里，面板要播放或做音频分析时才逐块读走：
 * 一次性返回整段音频会撞上宿主单次请求体上限。
 */
export function recordingAudioHandler(ctx: ServiceContext, rawId: string, query: URLSearchParams): unknown {
  const db = requireDb(ctx);
  const audio = requireStoredAudio(ctx, db, rawId);
  const offset = Math.min(Math.max(0, asInt(query.get("offset"), 0)), audio.size);
  const length = Math.min(AUDIO_MAX_BYTES, Math.max(1, asInt(query.get("length"), AUDIO_DEFAULT_BYTES)));
  const chunk = readFileChunk(audio.path, offset, Math.min(length, audio.size - offset));
  return {
    recordingId: audio.id,
    mimeType: audio.mimeType,
    offset,
    total: audio.size,
    next: offset + chunk.length,
    eof: offset + chunk.length >= audio.size,
    data: chunk.toString("base64"),
  };
}
