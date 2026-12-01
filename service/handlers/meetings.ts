import type { ServiceContext } from "../context";
import { requireDb } from "../context";
import { assertId, asInt } from "../values";
import {
  countSegments,
  deleteMeeting,
  getMeeting,
  latestRun,
  listMeetings,
  listParticipants,
  listRecordings,
  listTodos,
  upsertMeeting,
} from "../store";
import {
  meetingInputFromRow,
  readMeetingInput,
  toMeeting,
  toParticipant,
  toRecording,
  toRun,
  toTodo,
} from "../types";
import { meetingOr404 } from "./common";
import { removeStoredFile } from "../uploads";

/** 历史会议列表：只返回列表需要的字段与计数，正文单独分页取。 */
export function listMeetingsHandler(ctx: ServiceContext, query: URLSearchParams): unknown {
  const db = requireDb(ctx);
  const limit = Math.max(1, Math.min(200, asInt(query.get("limit"), 20)));
  return { meetings: listMeetings(db, limit) };
}

/** 会议详情：基本信息 + 到会名单 + 待办 + 录音 + 最近一次 AI 处理结果。 */
export function getMeetingHandler(ctx: ServiceContext, rawId: string): unknown {
  const db = requireDb(ctx);
  const id = assertId(rawId, "会议 id");
  const row = meetingOr404(db, id);
  const run = latestRun(db, id);
  return {
    meeting: toMeeting(row),
    participants: listParticipants(db, id).map(toParticipant),
    todos: listTodos(db, id).map(({ row: todo, ownerName }) => toTodo(todo, ownerName)),
    recordings: listRecordings(db, id).map(toRecording),
    segmentTotal: countSegments(db, id),
    latestRun: run ? toRun(run.run, run.steps) : null,
  };
}

/** 新建或局部更新会议：未提供的字段沿用库里的现值。 */
export function putMeetingHandler(ctx: ServiceContext, rawId: string, body: unknown): unknown {
  const db = requireDb(ctx);
  const id = assertId(rawId, "会议 id");
  const existing = getMeeting(db, id);
  const input = readMeetingInput(body, existing ? meetingInputFromRow(existing) : {});
  return { meeting: toMeeting(upsertMeeting(db, id, input)) };
}

/** 删除会议：级联清掉名单/录音/逐字记录/待办/处理记录，同时删掉录音文件。 */
export function deleteMeetingHandler(ctx: ServiceContext, rawId: string): unknown {
  const db = requireDb(ctx);
  const id = assertId(rawId, "会议 id");
  meetingOr404(db, id);
  const files = deleteMeeting(db, id);
  let removedFiles = 0;
  for (const relative of files) {
    if (removeStoredFile(ctx.env, relative)) removedFiles += 1;
  }
  return { deleted: true, removedFiles };
}
