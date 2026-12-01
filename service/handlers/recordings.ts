import type { ServiceContext } from "../context";
import { requireDb } from "../context";
import { HttpError } from "../http";
import { createRecording, deleteRecording, listRecordings, updateRecording } from "../store";
import { RECORDING_KIND, toRecording } from "../types";
import { asInt, asRecord, asString, assertId, pick } from "../values";
import { MAX_CHUNK_BYTES, abortSession, appendChunk, createSession, finishSession, getSession, removeStoredFile } from "../uploads";
import { meetingOr404, recordingOr404, writableMeeting } from "./common";

/** 录音列表：音频本体在文件系统，这里返回元数据与文件引用。 */
export function listRecordingsHandler(ctx: ServiceContext, rawId: string): unknown {
  const db = requireDb(ctx);
  const id = assertId(rawId, "会议 id");
  meetingOr404(db, id);
  return { recordings: listRecordings(db, id).map(toRecording) };
}

/**
 * 开始一次录音归档：建立录音记录并返回分片上传会话。
 *
 * 面板随后按 seq 顺序上传分片，全部完成后调用 finish 落盘。
 */
export function startRecordingHandler(ctx: ServiceContext, rawId: string, body: unknown): unknown {
  const db = requireDb(ctx);
  const meetingId = assertId(rawId, "会议 id");
  writableMeeting(db, meetingId);
  const record = asRecord(body) ?? {};
  const recordingId = assertId(asString(record.recordingId).trim(), "录音 id");
  const name = asString(record.name).trim() || "会议录音";
  const input = {
    id: recordingId,
    name: name.slice(0, 200),
    kind: pick(record.kind, RECORDING_KIND, "recorded"),
    mimeType: asString(record.mimeType).trim() || "audio/webm",
    durationMs: Math.max(0, asInt(record.durationMs, 0)),
    sizeBytes: Math.max(0, asInt(record.sizeBytes, 0)),
  };
  createRecording(db, meetingId, input);
  const session = createSession(ctx.env, {
    meetingId,
    recordingId,
    mimeType: input.mimeType,
    name: input.name,
  });
  return {
    recording: toRecording(recordingOr404(db, recordingId)),
    upload: { uploadId: session.id, chunkBytes: MAX_CHUNK_BYTES, nextSeq: session.nextSeq },
  };
}

/** 追加一片音频。 */
export function putChunkHandler(ctx: ServiceContext, rawUploadId: string, body: unknown): unknown {
  requireDb(ctx);
  const uploadId = assertId(rawUploadId, "上传 id");
  const record = asRecord(body) ?? {};
  const seq = asInt(record.seq, -1);
  if (seq < 0) throw HttpError.badRequest("缺少分片序号 seq");
  const data = asString(record.data);
  if (!data) throw HttpError.badRequest("缺少分片内容 data");
  const session = appendChunk(getSession(uploadId), seq, data);
  return { received: session.received, nextSeq: session.nextSeq };
}

/** 收尾：把临时文件移到最终路径并更新录音记录。 */
export function finishUploadHandler(ctx: ServiceContext, rawUploadId: string): unknown {
  const db = requireDb(ctx);
  const uploadId = assertId(rawUploadId, "上传 id");
  const session = getSession(uploadId);
  const bytes = finishSession(session);
  updateRecording(db, session.recordingId, {
    filePath: session.relativePath,
    sizeBytes: bytes,
    status: "ready",
    error: "",
  });
  return { recording: toRecording(recordingOr404(db, session.recordingId)) };
}

/** 中止上传：清掉临时文件，并把录音记录标记为失败。 */
export function abortUploadHandler(ctx: ServiceContext, rawUploadId: string, body: unknown): unknown {
  const db = requireDb(ctx);
  const uploadId = assertId(rawUploadId, "上传 id");
  const session = getSession(uploadId);
  abortSession(session);
  const record = asRecord(body) ?? {};
  updateRecording(db, session.recordingId, {
    status: "failed",
    error: asString(record.reason).trim() || "上传已中止",
  });
  return { aborted: true };
}

/** 删除录音：先删文件再删记录，避免留下孤立文件。 */
export function deleteRecordingHandler(ctx: ServiceContext, rawRecordingId: string): unknown {
  const db = requireDb(ctx);
  const recordingId = assertId(rawRecordingId, "录音 id");
  const recording = recordingOr404(db, recordingId);
  if (recording.file_path) removeStoredFile(ctx.env, recording.file_path);
  deleteRecording(db, recordingId);
  return { deleted: true };
}
