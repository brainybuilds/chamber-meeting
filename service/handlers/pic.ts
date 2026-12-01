import type { ServiceContext } from "../context";
import { appendUploadChunk, finishPicDelivery, startPicDelivery } from "../exports";
import { HttpError } from "../http";
import { picStatus } from "../pic";
import { asInt, asRecord, asString, assertId } from "../values";

/**
 * 投递到 PIC 接口。
 *
 * 面板把这份会议材料按分片送上来（与导出下载同一套通道），收尾时服务把它写进
 * PIC 的 `inbox/conversations/`。材料本身由面板生成——它与「会议纪要」「转写
 * 全文」的导出是同一份文本，服务不再自己排一遍，免得两处排版各写一遍再慢慢走样。
 */

/** 投递目标（解析后的目录与可用性）与上一次投递的结果。 */
export function getPicHandler(ctx: ServiceContext): unknown {
  return picStatus(ctx);
}

/** 开始一次投递：先约定文件名与来源会议，再按分片送内容。 */
export function postPicDeliverHandler(ctx: ServiceContext, body: unknown): unknown {
  const record = asRecord(body) ?? {};
  const name = asString(record.name).trim();
  if (!name) throw HttpError.badRequest("缺少文件名");
  const rawMeetingId = asString(record.meetingId).trim();
  return startPicDelivery(ctx, name, rawMeetingId ? assertId(rawMeetingId, "会议 id") : "");
}

/** 追加一片投递内容。 */
export function putPicChunkHandler(_ctx: ServiceContext, rawId: string, body: unknown): unknown {
  const id = assertId(rawId, "投递 id");
  const record = asRecord(body) ?? {};
  const seq = asInt(record.seq, -1);
  if (seq < 0) throw HttpError.badRequest("缺少分片序号 seq");
  const data = asString(record.data);
  if (!data) throw HttpError.badRequest("缺少分片内容 data");
  return appendUploadChunk(id, seq, data);
}

/** 收尾：写进 PIC 收件箱，返回实际落点。 */
export function postPicFinishHandler(ctx: ServiceContext, rawId: string): unknown {
  return finishPicDelivery(ctx, assertId(rawId, "投递 id"));
}
