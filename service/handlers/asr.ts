import {
  cancelTranscription,
  startTranscription,
  stopLiveAsr,
  transcriptionStatus,
} from "../asr";
import type { ServiceContext } from "../context";
import { requireDb } from "../context";
import { asArray, asRecord, asString, assertId } from "../values";
import { requireStoredAudio, resolveAsrTarget } from "./capture";

/**
 * 识别服务接口：实时转写的收尾与离线转写任务。
 *
 * 面板只说「用哪个地址、转写哪几段录音」，音频读取与推送都在服务侧完成；
 * 离线转写是长任务，因此按「任务 + 轮询」建模，避免一次请求挂几分钟。
 */

/**
 * 结束实时转写：提交最后一轮并等结果回来，然后断开。
 *
 * 服务在后台收尾（不阻塞这次响应），面板随后继续轮询，
 * 直到看到 `closed` 与最后一段转写。
 */
export function asrStopHandler(ctx: ServiceContext): unknown {
  requireDb(ctx);
  stopLiveAsr();
  return { stopped: true };
}

/**
 * 开始离线转写：把指定录音整段送进识别服务。
 *
 * 与实时转写同一套来源：`system` 用 OpenChamber 系统语音录入，
 * `custom` 用面板里填的 vLLM Realtime 地址。
 */
export async function transcribeStartHandler(ctx: ServiceContext, body: unknown): Promise<unknown> {
  const db = requireDb(ctx);
  const record = asRecord(body) ?? {};
  const target = (await resolveAsrTarget(record)) ?? "";
  const recordings = asArray(record.recordings).map((item) => {
    const id = assertId(asString(asRecord(item)?.recordingId), "录音 id");
    const audio = requireStoredAudio(ctx, db, id);
    return { recordingId: audio.id, name: audio.name, path: audio.path };
  });
  return { transcription: startTranscription({ recordings, target }, ctx.settings.micRecorder) };
}

/** 离线转写进度与结果。 */
export function transcribeStatusHandler(): unknown {
  return { transcription: transcriptionStatus() };
}

/** 中止离线转写：已转写出来的段落保留。 */
export function transcribeCancelHandler(): unknown {
  return { transcription: cancelTranscription() };
}
