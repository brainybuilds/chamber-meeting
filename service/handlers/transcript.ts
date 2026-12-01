import type { ServiceContext } from "../context";
import { requireDb } from "../context";
import { HttpError } from "../http";
import { countSegments, deleteSegments, insertSegments, listSegments } from "../store";
import { asArray, asBool, asInt, asRecord, assertId } from "../values";
import { readSegmentInput, toSegment } from "../types";
import { meetingOr404, writableMeeting } from "./common";

/** 单批上限：宿主单次请求体约 64k 字符，逐字记录必须分批写入。 */
export const SEGMENT_BATCH_MAX = 200;

/** 分页读取逐字记录：正文可能很长，不随会议详情一起返回。 */
export function getSegmentsHandler(ctx: ServiceContext, rawId: string, query: URLSearchParams): unknown {
  const db = requireDb(ctx);
  const id = assertId(rawId, "会议 id");
  meetingOr404(db, id);
  const offset = Math.max(0, asInt(query.get("offset"), 0));
  const limit = Math.max(1, Math.min(500, asInt(query.get("limit"), 200)));
  return {
    total: countSegments(db, id),
    offset,
    limit,
    segments: listSegments(db, id, offset, limit).map(toSegment),
  };
}

/** 清空逐字记录：重跑 AI 预处理时先清再写，避免新旧段落混在一起。 */
export function deleteSegmentsHandler(ctx: ServiceContext, rawId: string): unknown {
  const db = requireDb(ctx);
  const id = assertId(rawId, "会议 id");
  writableMeeting(db, id);
  return { removed: deleteSegments(db, id) };
}

/** 追加一批逐字记录；`reset` 为真时先清空。 */
export function postSegmentsHandler(ctx: ServiceContext, rawId: string, body: unknown): unknown {
  const db = requireDb(ctx);
  const id = assertId(rawId, "会议 id");
  writableMeeting(db, id);
  const record = asRecord(body) ?? {};
  const list = asArray(record.segments);
  if (list.length > SEGMENT_BATCH_MAX) {
    throw HttpError.badRequest(`单批最多 ${SEGMENT_BATCH_MAX} 段，请分批提交`, "BATCH_TOO_LARGE");
  }
  if (asBool(record.reset)) deleteSegments(db, id);
  const inputs = list.map(readSegmentInput).filter((input) => input !== null);
  const startSeq = Math.max(0, asInt(record.startSeq, 0));
  return { inserted: inputs.length, total: insertSegments(db, id, inputs, startSeq) };
}
