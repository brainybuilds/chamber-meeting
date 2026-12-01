import type { ServiceContext } from "../context";
import { requireDb } from "../context";
import { resolveStoredPath, storedFileSize } from "../capture";
import { appendUploadChunk, finishExportUpload, registerStoredFile, startExportUpload } from "../exports";
import { HttpError } from "../http";
import { asInt, asRecord, asString, assertId } from "../values";
import { recordingOr404 } from "./common";

/**
 * 导出下载接口。
 *
 * 面板在 sandbox iframe 里下不了文件，所以它把内容分片送到这里，拿到一个一次性
 * 地址后交给宿主，在系统浏览器里完成真正的下载。
 */

/** 开始一次导出上传：先约定文件名与类型，再按分片送内容。 */
export function postExportStartHandler(ctx: ServiceContext, body: unknown): unknown {
  const record = asRecord(body) ?? {};
  const name = asString(record.name).trim();
  if (!name) throw HttpError.badRequest("缺少文件名");
  const mime = asString(record.mime).trim() || "application/octet-stream";
  return startExportUpload(ctx, name, mime);
}

/** 追加一片导出内容。 */
export function putExportChunkHandler(_ctx: ServiceContext, rawId: string, body: unknown): unknown {
  const id = assertId(rawId, "导出 id");
  const record = asRecord(body) ?? {};
  const seq = asInt(record.seq, -1);
  if (seq < 0) throw HttpError.badRequest("缺少分片序号 seq");
  const data = asString(record.data);
  if (!data) throw HttpError.badRequest("缺少分片内容 data");
  return appendUploadChunk(id, seq, data);
}

/** 收尾：返回一次性下载地址。 */
export function postExportFinishHandler(ctx: ServiceContext, rawId: string): unknown {
  const id = assertId(rawId, "导出 id");
  return finishExportUpload(ctx, id);
}

/** 录音本体：音频已经在数据目录里，直接登记原始文件，不复制也不删除。 */
export function postRecordingExportHandler(ctx: ServiceContext, rawId: string, body: unknown): unknown {
  const db = requireDb(ctx);
  const recordingId = assertId(rawId, "录音 id");
  const recording = recordingOr404(db, recordingId);
  if (!recording.file_path) {
    throw new HttpError(404, "AUDIO_MISSING", `录音「${recording.name}」还没有可下载的音频文件`);
  }
  const path = resolveStoredPath(ctx.env, recording.file_path);
  const size = storedFileSize(path);
  if (size === null) {
    throw new HttpError(404, "AUDIO_MISSING", `录音文件已不存在：${recording.file_path}`);
  }
  const name = asString((asRecord(body) ?? {}).name).trim() || recording.name || "录音";
  return registerStoredFile(ctx, name, recording.mime_type || "audio/webm", path, size);
}
