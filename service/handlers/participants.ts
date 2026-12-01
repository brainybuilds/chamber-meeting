import type { ServiceContext } from "../context";
import { requireDb } from "../context";
import { listParticipants, replaceParticipants } from "../store";
import { asArray, asRecord, assertId } from "../values";
import { readParticipantInput, toParticipant } from "../types";
import { meetingOr404, writableMeeting } from "./common";

/** 到会名单（第二步「确认参与人」的数据）。 */
export function getParticipantsHandler(ctx: ServiceContext, rawId: string): unknown {
  const db = requireDb(ctx);
  const id = assertId(rawId, "会议 id");
  meetingOr404(db, id);
  return { participants: listParticipants(db, id).map(toParticipant) };
}

/**
 * 全量替换到会名单。
 *
 * 面板每次保存都提交完整的名单：角色、来源与确认状态都在这里落地，
 * 人员目录按姓名复用，同一场会议不会出现两条同名记录。
 */
export function putParticipantsHandler(ctx: ServiceContext, rawId: string, body: unknown): unknown {
  const db = requireDb(ctx);
  const id = assertId(rawId, "会议 id");
  writableMeeting(db, id);
  const list = asArray(asRecord(body)?.participants);
  const inputs: { input: NonNullable<ReturnType<typeof readParticipantInput>>; seq: number }[] = [];
  list.forEach((item, index) => {
    const input = readParticipantInput(item);
    if (input) inputs.push({ input, seq: index });
  });
  return { participants: replaceParticipants(db, id, inputs).map(toParticipant) };
}
