import type { ServiceContext } from "../context";
import { requireDb } from "../context";
import { cancelDiarization, diarizationStatus, startDiarization, transcriptionUrl } from "../diarize";
import { embeddingUrl } from "../embed";
import { asArray, asRecord, asString, assertId } from "../values";
import { matchThreshold } from "../voiceprint";
import { requireStoredAudio } from "./capture";
import { writableMeeting } from "./common";

/**
 * 说话人分离接口（HTTP 转写端口）+ 声纹向量化接口。
 *
 * 面板只说「用哪两个地址、分离哪几段录音」：分离地址负责把字写出来，
 * 配了向量化接口时「哪一段是谁」由服务侧用它的声纹向量自己聚类（`diarize-local.ts`），
 * 向量化地址也回答「这个人听起来像谁」。音频读取、裁剪、上传与解析都在服务侧完成，
 * 声纹向量留在服务里（面板拿到的只有标签、时长、段数与匹配结果）。
 */

function readRecordings(ctx: ServiceContext, body: Record<string, unknown>): {
  meetingId: string;
  recordingIds: string[];
} {
  const db = requireDb(ctx);
  const meetingId = assertId(asString(body.meetingId), "会议 id");
  writableMeeting(db, meetingId);
  const ids = asArray(body.recordings)
    .map((item) => {
      const record = asRecord(item);
      // 允许直接给字符串形式的 id，也允许 { recordingId }
      return assertId(asString(record?.recordingId ?? item), "录音 id");
    })
    .filter((id, index, list) => list.indexOf(id) === index);
  if (!ids.length) throw new Error("没有可分离说话人的录音");
  return { meetingId, recordingIds: ids };
}

/** 开始说话人分离。 */
export function diarizeStartHandler(ctx: ServiceContext, body: unknown): unknown {
  const record = asRecord(body) ?? {};
  const { meetingId, recordingIds } = readRecordings(ctx, record);
  const db = requireDb(ctx);
  const endpoint = asString(record.endpoint).trim();
  if (!endpoint) throw new Error("没有配置说话人分离接口地址（录音大模型配置 → 说话人分离）");
  if (!transcriptionUrl(endpoint)) throw new Error(`说话人分离接口地址不正确：${endpoint}`);
  // 向量化接口允许留空：留空时退回识别服务自带的声纹
  const embedEndpoint = asString(record.embedEndpoint).trim();
  if (embedEndpoint && !embeddingUrl(embedEndpoint)) throw new Error(`声纹向量化接口地址不正确：${embedEndpoint}`);
  const recordings = recordingIds.map((id) => {
    const audio = requireStoredAudio(ctx, db, id);
    const row = db.get<{ duration_ms: number }>("SELECT duration_ms FROM recordings WHERE id = ?", [id]);
    return { recordingId: audio.id, name: audio.name, path: audio.path, durationMs: row?.duration_ms ?? 0 };
  });
  return {
    diarization: startDiarization(
      {
        meetingId,
        endpoint,
        embedEndpoint,
        // 本地声纹聚类的门限：与认人共用「声纹规范值」，面板没传就用兜底值
        clusterThreshold: matchThreshold(record.threshold),
        model: asString(record.model).trim(),
        language: asString(record.language).trim(),
        // 非 WAV 音频要解码成 PCM 才能剪出发言人的语音，用的还是「录音程序」里那个 ffmpeg
        ffmpeg: ctx.settings.micRecorder,
        recordings,
      },
      ctx.env,
    ),
    meetingId,
  };
}

/** 说话人分离进度与结果。 */
export function diarizeStatusHandler(): unknown {
  return { diarization: diarizationStatus() };
}

/** 中止说话人分离：已识别的内容保留。 */
export function diarizeCancelHandler(): unknown {
  return { diarization: cancelDiarization() };
}
