import { formatTimer } from "../utils/format";
import { TARGET_SAMPLE_RATE } from "./audio-analysis";
import { AsrStream } from "./asr-stream";
import type { AsrState } from "./asr-stream";

/**
 * 离线转写：把已经解码好的 16kHz 单声道 PCM 送进同一个流式识别服务。
 *
 * 现场录音是「边说边转写」，上传的音频没有这个过程，因此在这里补齐：
 * 按固定长度推送音频，等一轮完整结果返回后再推下一轮（背压），
 * 进度、时间戳、实时率全部来自服务端真实返回，不做演示数据。
 */

/** 每轮推送的音频长度（毫秒）。 */
const PUSH_MS = 400;
/** 等待一轮结果的上限；超时说明服务端已经跟不上。 */
const TURN_TIMEOUT_MS = 30_000;
/** 连续超时次数上限，超过即中止本次转写。 */
const MAX_TIMEOUTS = 3;
/** 收尾等待上限。 */
const DRAIN_TIMEOUT_MS = 60_000;

export type OfflineSegment = {
  /** 该段在音频中的起始位置（毫秒）。 */
  atMs: number;
  durationMs: number;
  text: string;
};

export type TranscribeResult = {
  segments: OfflineSegment[];
  /** 已返回完整结果的音频时长（毫秒）。 */
  audioMs: number;
  /** 服务端上报的平均实时率（处理耗时 / 音频时长，越小越快）。 */
  realtimeFactor: number;
  /** 失败原因；成功时为空字符串。 */
  error: string;
};

export type TranscribeOptions = {
  endpoint: string;
  turnMs?: number;
  onProgress: (ratio: number, detail: string) => void;
  onState?: (state: AsrState, detail: string) => void;
  /** 返回 true 时中止转写（例如用户重置了会议）。 */
  shouldStop?: () => boolean;
};

/** 把已解码的 PCM 送进识别服务，返回带真实时间轴的逐字记录。 */
export async function transcribePcm(pcm: Int16Array, options: TranscribeOptions): Promise<TranscribeResult> {
  const segments: OfflineSegment[] = [];
  const totalMs = pcm.length / (TARGET_SAMPLE_RATE / 1000);
  let cursorMs = 0;
  let factorSum = 0;
  let factorCount = 0;
  let error = "";

  const stream = new AsrStream({
    endpoint: options.endpoint,
    turnMs: options.turnMs,
    handlers: {
      onTurnDone: (text, info) => {
        const durationMs = info.audioMs > 0 ? info.audioMs : 0;
        const trimmed = text.trim();
        if (trimmed) segments.push({ atMs: Math.round(cursorMs), durationMs: Math.round(durationMs), text: trimmed });
        cursorMs += durationMs;
        if (info.realtimeFactor > 0) {
          factorSum += info.realtimeFactor;
          factorCount += 1;
        }
        options.onProgress(
          totalMs ? Math.min(1, cursorMs / totalMs) : 1,
          `已转写 ${formatTimer(cursorMs)} / ${formatTimer(totalMs)}`,
        );
      },
      onState: (state, detail) => {
        if (state === "error" && !error) error = detail;
        options.onState?.(state, detail);
      },
    },
  });

  try {
    await stream.open(20_000);
  } catch {
    const reason = stream.detail || error || "无法连接识别服务";
    stream.dispose();
    return { segments, audioMs: 0, realtimeFactor: 0, error: reason };
  }

  const chunkSamples = Math.round((TARGET_SAMPLE_RATE * PUSH_MS) / 1000);
  let timeouts = 0;
  for (let offset = 0; offset < pcm.length; offset += chunkSamples) {
    if (options.shouldStop?.()) break;
    while (stream.pendingTurns > 0) {
      const drained = await stream.whenIdle(TURN_TIMEOUT_MS);
      if (drained) {
        timeouts = 0;
        continue;
      }
      timeouts += 1;
      if (timeouts >= MAX_TIMEOUTS) {
        error = error || "识别服务处理超时";
        stream.dispose();
        return { segments, audioMs: Math.round(cursorMs), realtimeFactor: factorCount ? factorSum / factorCount : 0, error };
      }
    }
    if (stream.state !== "live") break;
    stream.append(pcm.subarray(offset, Math.min(pcm.length, offset + chunkSamples)));
  }

  stream.commit();
  await stream.whenIdle(DRAIN_TIMEOUT_MS);
  await stream.close(6_000);

  return {
    segments,
    audioMs: Math.round(cursorMs),
    realtimeFactor: factorCount ? factorSum / factorCount : 0,
    error,
  };
}
