import { appendFileSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { HttpError } from "./http";
import { assertInside, type ServiceEnv } from "./runtime";
import { assertId, newId } from "./values";

/**
 * 录音文件上传会话。
 *
 * 面板与宿主之间的单次请求体有上限（字符级 64k，base64 后约 47KB 原文），
 * 因此音频必须分片上传：先建会话，再按 seq 顺序追加，最后落盘改名。
 * 临时文件放在数据目录的 tmp 下，服务重启时会被清理，不会留下孤立文件。
 */

/** 每片原始字节数：base64 后约 53KB，留在宿主请求体上限之内。 */
export const MAX_CHUNK_BYTES = 40_000;

export type UploadSession = {
  id: string;
  meetingId: string;
  recordingId: string;
  tmpPath: string;
  finalPath: string;
  relativePath: string;
  received: number;
  nextSeq: number;
  startedAt: number;
};

const sessions = new Map<string, UploadSession>();

/** 由 MIME 或文件名推断扩展名；识别不了时用 .bin，不猜格式。 */
export function fileExtension(mimeType: string, name: string): string {
  const byMime: Record<string, string> = {
    "audio/webm": ".webm",
    "audio/ogg": ".ogg",
    "audio/wav": ".wav",
    "audio/wave": ".wav",
    "audio/x-wav": ".wav",
    "audio/mpeg": ".mp3",
    "audio/mp4": ".m4a",
    "audio/aac": ".aac",
    "audio/flac": ".flac",
  };
  // 浏览器给的 MIME 可能带参数（audio/webm;codecs=opus），先取主类型
  const fromMime = byMime[mimeType.split(";")[0].trim().toLowerCase()];
  if (fromMime) return fromMime;
  const fromName = extname(name).toLowerCase();
  if (/^\.[a-z0-9]{1,5}$/.test(fromName)) return fromName;
  return ".bin";
}

export function createSession(
  env: ServiceEnv,
  input: { meetingId: string; recordingId: string; mimeType: string; name: string },
): UploadSession {
  const meetingId = assertId(input.meetingId, "会议 id");
  const recordingId = assertId(input.recordingId, "录音 id");
  const id = newId("up");
  const extension = fileExtension(input.mimeType, input.name);
  // 数据库里统一存正斜杠，路径与平台无关，界面直接展示也不会出现反斜杠
  const relativePath = ["data", "audio", meetingId, `${recordingId}${extension}`].join("/");
  const finalPath = assertInside(env.dataDir, join(env.dataDir, relativePath));
  const tmpPath = assertInside(env.tmpDir, join(env.tmpDir, `${id}.part`));
  const session: UploadSession = {
    id,
    meetingId,
    recordingId,
    tmpPath,
    finalPath,
    relativePath,
    received: 0,
    nextSeq: 0,
    startedAt: Date.now(),
  };
  sessions.set(id, session);
  return session;
}

export function getSession(id: string): UploadSession {
  const session = sessions.get(id);
  if (!session) throw HttpError.notFound("上传会话不存在或已结束，请重新开始上传", "UPLOAD_NOT_FOUND");
  return session;
}

/** 追加一片；分片必须按 seq 严格递增，缺片直接报错而不是写出损坏文件。 */
export function appendChunk(session: UploadSession, seq: number, base64: string): UploadSession {
  if (seq !== session.nextSeq) {
    throw HttpError.conflict(`分片顺序不正确：期望 ${session.nextSeq}，收到 ${seq}`, "SEQ_MISMATCH");
  }
  const data = Buffer.from(base64, "base64");
  if (data.length === 0) throw HttpError.badRequest("分片内容为空");
  if (data.length > MAX_CHUNK_BYTES) {
    throw HttpError.badRequest(`分片超过上限 ${MAX_CHUNK_BYTES} 字节`, "CHUNK_TOO_LARGE");
  }
  mkdirSync(dirname(session.tmpPath), { recursive: true });
  appendFileSync(session.tmpPath, data);
  session.received += data.length;
  session.nextSeq += 1;
  return session;
}

/** 收尾：把临时文件移到最终路径，返回实际落盘字节数。 */
export function finishSession(session: UploadSession): number {
  mkdirSync(dirname(session.finalPath), { recursive: true });
  renameSync(session.tmpPath, session.finalPath);
  sessions.delete(session.id);
  return session.received;
}

export function abortSession(session: UploadSession): void {
  sessions.delete(session.id);
  try {
    rmSync(session.tmpPath, { force: true });
  } catch {
    /* 临时文件已被清理 */
  }
}

export const activeUploads = (): number => sessions.size;

/** 删除已落盘的录音文件；找不到文件不算错误（可能已被手工清理）。 */
export function removeStoredFile(env: ServiceEnv, relativePath: string): boolean {
  const target = assertInside(env.dataDir, join(env.dataDir, relativePath));
  try {
    rmSync(target, { force: true });
    return true;
  } catch {
    return false;
  }
}
