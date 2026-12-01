import { recordingModelConfig } from "../state/model-config";
import { isPlaceholderSpeakerName, participantOf, state } from "../state/meeting";
import type { MeetingSpeaker, Voiceprint } from "../types";
import { uid } from "../utils/dom";
import { applyParticipantRecords } from "./meeting-data";
import {
  deleteVoiceprint,
  learnVoiceprint,
  loadMeetingSpeakers,
  loadParticipants,
  loadVoiceprints,
  rematchMeetingSpeakers,
  saveMeetingSpeakers,
} from "./repository";
import type {
  DiarizedSegmentRecord,
  MeetingSpeakerRecord,
  VoiceprintRecord,
} from "./repository";

/**
 * 发言人（声纹）数据流。
 *
 * 服务侧负责「认人」：把每簇声纹拿去声纹库里比（余弦相似度 ≥ 阈值即认定同一个人，
 * 阈值就是配置里的「声纹规范值」，随请求下发，服务侧不写死），
 * 认出来的挂到该人名下，认不出的按「发言人 N」进名单。面板这边只做三件事：
 *   1. 把聚类标签映射到逐字记录（`segment.speakerId` = 参与人 id）；
 *   2. 把服务侧新建/匹配到的人并进参会名单（等用户确认）；
 *   3. 提供「录入声纹」「重新匹配」这些按钮要用的调用。
 */

export const toSpeaker = (record: MeetingSpeakerRecord): MeetingSpeaker => ({
  id: record.id,
  label: record.label,
  displayName: record.displayName,
  participantId: record.participantId,
  similarity: record.similarity,
  matchedBy: record.matchedBy,
  model: record.model,
  dim: record.dim,
  hasEmbedding: record.hasEmbedding,
  segmentCount: record.segmentCount,
  durationMs: record.durationMs,
});

export const toVoiceprint = (record: VoiceprintRecord): Voiceprint => ({
  id: record.id,
  participantId: record.participantId,
  name: record.name,
  model: record.model,
  dim: record.dim,
  samples: record.samples,
  updatedAt: record.updatedAt,
});

/* ---------------- 声纹分档（确认参与人页的筛选项） ---------------- */

/** 声纹判定出的三档：已匹配 / 待确认 / 未识别。 */
export type SpeakerLevel = "matched" | "pending" | "unknown";

/** 当前配置里的两档阈值（后台管理 → 声纹库管理）。 */
export const speakerThresholds = (): { accept: number; possible: number } => {
  const { asr } = recordingModelConfig();
  return { accept: asr.voiceprintAccept, possible: asr.voiceprintPossible };
};

/**
 * 按声纹相似度给发言人分档：
 *
 * - `matched` 已匹配：相似度达到规范值；
 * - `pending` 待确认：不到规范值、但超过可能值——服务侧已默认按「最像的人」认下这一行
 *   （默认就是勾选状态），这个标记只是提醒用户复核；
 * - `unknown` 未识别：低于可能值（含识别服务没有给出声纹的情况），要人工点名。
 *
 * 只看识别结果本身的相似度，不看人工改名：分档是「AI 认出多少」的结论，
 * 用户改姓名不该让这几个数字跟着变。
 */
export function speakerLevel(speaker: MeetingSpeaker): SpeakerLevel {
  const { accept, possible } = speakerThresholds();
  const score = speaker.similarity ?? 0;
  if (score >= accept) return "matched";
  if (score >= possible) return "pending";
  return "unknown";
}

/** 发言人分档统计：总计、已匹配、待确认、未识别。 */
export function speakerLevelCounts(): { total: number; matched: number; pending: number; unknown: number } {
  const counts = { total: state.speakers.length, matched: 0, pending: 0, unknown: 0 };
  for (const speaker of state.speakers) counts[speakerLevel(speaker)] += 1;
  return counts;
}

/** 载入一场会议已保存的发言人（打开历史会议时调用）。 */
export async function loadMeetingSpeakerList(meetingId: string): Promise<MeetingSpeaker[]> {
  const speakers = (await loadMeetingSpeakers(meetingId)).map(toSpeaker);
  state.speakers = speakers;
  return speakers;
}

/** 把服务侧返回的发言人写进状态，并按标签把逐字记录挂到对应的人身上。 */
function applySpeakers(
  saved: readonly MeetingSpeakerRecord[],
  segments: readonly DiarizedSegmentRecord[] | null,
): { matched: number; unmapped: number } {
  // 重认时要用「原来的参与人 → 标签」把已有段落重新指向，先记下来
  const previous = new Map(state.speakers.map((item) => [item.participantId ?? "", item.label] as const));
  state.speakers = saved.map(toSpeaker);
  const byLabel = new Map(state.speakers.map((item) => [item.label, item] as const));
  const matched = state.speakers.filter((item) => item.matchedBy === "auto").length;
  let unmapped = 0;

  if (segments) {
    // 换了转写：整段重建，逐字记录按识别结果的顺序写入
    state.segments = segments.map((segment) => {
      const speaker = segment.speaker ? byLabel.get(segment.speaker) : undefined;
      if (segment.speaker && !speaker) unmapped += 1;
      return {
        id: uid("s"),
        at: segment.startMs,
        durationMs: segment.durationMs,
        speakerId: speaker?.participantId ?? "",
        text: segment.text,
      };
    });
    return { matched, unmapped };
  }

  // 只重认、不换转写：把已有段落按「原参与人 → 标签 → 新参与人」重新指向
  for (const segment of state.segments) {
    const label = previous.get(segment.speakerId);
    const speaker = label ? byLabel.get(label) : undefined;
    if (speaker?.participantId) segment.speakerId = speaker.participantId;
  }
  return { matched, unmapped };
}

/**
 * 落库并应用一次说话人分离的结果。
 *
 * 顺序很重要：先让服务侧按声纹库认人（这一步会新建「发言人 N」与自动匹配到的人），
 * 再把新名单读回来，最后才把聚类标签映射到逐字记录上。
 */
export async function applyDiarization(input: {
  meetingId: string;
  segments: readonly DiarizedSegmentRecord[];
  model: string;
}): Promise<{ speakers: MeetingSpeaker[]; matched: number; unmapped: number }> {
  const saved = await saveMeetingSpeakers(input.meetingId, {
    fromDiarization: true,
    model: input.model,
    threshold: speakerThresholds().accept,
    possible: speakerThresholds().possible,
  });
  const participants = await loadParticipants(input.meetingId);
  applyParticipantRecords(participants);
  const { matched, unmapped } = applySpeakers(saved.speakers, input.segments);
  state.transcriptSource = "offline";
  return { speakers: state.speakers, matched, unmapped };
}

/** 用声纹库重新认一遍（录入新声纹之后用）：不重新转写，只更新归属。 */
export async function rematchSpeakers(meetingId: string): Promise<{
  speakers: MeetingSpeaker[];
  matched: number;
  withVoiceprint: number;
  /** 服务侧实际使用的认人阈值（= 配置里的规范值）。 */
  threshold: number;
}> {
  const result = await rematchMeetingSpeakers(
    meetingId,
    speakerThresholds().accept,
    speakerThresholds().possible,
  );
  const participants = await loadParticipants(meetingId);
  applyParticipantRecords(participants);
  applySpeakers(result.speakers, null);
  return {
    speakers: state.speakers,
    matched: result.matched,
    withVoiceprint: result.withVoiceprint,
    threshold: result.threshold,
  };
}

/** 人工把某位发言人指给某个人（服务侧会记成「人工指定」，重认时不再覆盖）。 */
export async function assignSpeaker(
  meetingId: string,
  speaker: MeetingSpeaker,
  next: { participantId: string | null; displayName: string },
): Promise<MeetingSpeaker[]> {
  await saveMeetingSpeakers(meetingId, {
    threshold: speakerThresholds().accept,
    possible: speakerThresholds().possible,
    speakers: [
      {
        label: speaker.label,
        participantId: next.participantId,
        displayName: next.displayName,
        matchedBy: next.participantId ? "manual" : "none",
        // 相似度、段数与时长是识别结果：改名时原样带回去，否则写一次姓名就把
        // 分档分数和「几段 / 多久」抹掉了
        similarity: speaker.similarity,
        model: speaker.model,
        segmentCount: speaker.segmentCount,
        durationMs: speaker.durationMs,
      },
    ],
  });
  // 接口只回传刚写进去的这一条：其余发言人要整份读回来，否则改一次名字，
  // 界面上其他发言人会跟着一起消失
  applySpeakers(await loadMeetingSpeakers(meetingId), null);
  return state.speakers;
}

/**
 * 按姓名修复「发言人 ↔ 参会人」的绑定。
 *
 * 服务端按姓名认人：把某个发言人改成名单里已有的人时，那条人员记录会被并到同名的人身上，
 * 而发言人这里可能还留着旧的人员 id——那一行既匹配不到参会人（从名单里消失），
 * 逐字记录也挂不上音频。
 *
 * 这里只在名字完全相同、且不是「发言人 N」这类占位名时才重新对上，并把逐字记录的
 * 归属一起改过来；改过的绑定会随下一次改名/重认一起落库。
 */
export function repairSpeakerLinks(): void {
  for (const speaker of state.speakers) {
    if (speaker.participantId && participantOf(speaker.participantId)) continue;
    const name = speaker.displayName.trim();
    if (!name || isPlaceholderSpeakerName(name)) continue;
    const person = state.participants.find((entry) => entry.name.trim() === name);
    if (!person) continue;
    const stale = speaker.participantId;
    speaker.participantId = person.id;
    if (!stale || stale === person.id) continue;
    for (const segment of state.segments) {
      if (segment.speakerId === stale) segment.speakerId = person.id;
    }
  }
}

/** 把这段声纹录进声纹库（越用越准：同一个人多段样本加权合并）。 */
export async function learnSpeakerVoiceprint(
  speaker: MeetingSpeaker,
  participantId: string,
  name: string,
): Promise<{ samples: number; merged: boolean }> {
  const result = await learnVoiceprint({
    speakerId: speaker.id,
    participantId,
    name,
    model: speaker.model,
  });
  return { samples: result.samples, merged: result.samples > 1 };
}

export const loadVoiceprintLibrary = async (): Promise<Voiceprint[]> =>
  (await loadVoiceprints()).map(toVoiceprint);

export const removeVoiceprint = async (id: string): Promise<void> => {
  await deleteVoiceprint(id);
};
