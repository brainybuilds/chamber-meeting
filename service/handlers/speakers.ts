import type { ServiceContext } from "../context";
import { requireDb } from "../context";
import { diarizationStatus } from "../diarize";
import {
  attachParticipant,
  assignMeetingSpeaker,
  deleteVoiceprint,
  dropMeetingSpeakers,
  getMeetingSpeaker,
  listMeetingSpeakers,
  listVoiceprints,
  upsertMeetingSpeakers,
  upsertVoiceprint,
} from "../store";
import {
  readSpeakerInput,
  readVoiceprintInput,
  toMeetingSpeaker,
  toVoiceprint,
  type MeetingSpeakerRow,
  type SpeakerInput,
  type VoiceprintInput,
  type VoiceprintRow,
} from "../types";
import { asArray, asBool, asRecord, asString, assertId } from "../values";
import {
  VOICEPRINT_MATCH_THRESHOLD,
  VOICEPRINT_POSSIBLE_THRESHOLD,
  decodeEmbedding,
  encodeEmbedding,
  matchPossible,
  matchThreshold,
  matchVoiceprint,
  mergeEmbedding,
  normalizeEmbedding,
} from "../voiceprint";
import { meetingOr404, writableMeeting } from "./common";

/**
 * 发言人（声纹）接口。
 *
 * 分工：说话人分离只给「聚类标签 + 时间轴」，向量由向量化服务（CAM++）算出，
 * 这里的职责是：
 *   1. 拿每簇声纹去声纹库里认人（自动识别，两级阈值由面板的「声纹规范值 / 可能值」给：
 *      过了可能值就默认认下「最像的人」，界面标成「待确认」等复核）；
 *   2. 认出来的挂到该人名下，低于可能值的按「发言人 N」进名单等人工确认；
 *   3. 把结果写进会议发言人表，供第二步展示与人工改派；
 *   4. 人工确认后把这段声纹录进库（越用越准）。
 */

/**
 * 来源不明的声纹模型名。
 *
 * 面板（或向量化服务）会给出真实模型名；万一没给，就用这个中性值顶替，
 * 而不是写成某个真实模型——声纹库按模型归档，冒名会让两种向量混着比。
 */
const UNKNOWN_MODEL = "unknown";

/** 声纹库里的条目 → 匹配用的候选（同一模型才可比）。 */
function candidatesOf(rows: readonly VoiceprintRow[], model: string): Array<{
  id: string;
  participantId: string | null;
  name: string;
  model: string;
  embedding: Float32Array;
}> {
  const list: Array<{ id: string; participantId: string | null; name: string; model: string; embedding: Float32Array }> = [];
  for (const row of rows) {
    // 模型必须一致：不同模型（哪怕维度相同，比如 titanet 与 CAM++ 都是 192 维）
    // 算出来的余弦没有意义，混着比只会认错人
    if (row.model !== model) continue;
    const vector = decodeEmbedding(row.embedding, row.dim);
    const normalized = vector ? normalizeEmbedding(vector) : null;
    if (!normalized) continue;
    list.push({ id: row.id, participantId: row.participant_id, name: row.name, model: row.model, embedding: normalized });
  }
  return list;
}

/** 认人结论：含「用的是哪一档证据」，同一场会议去重时要看它。 */
type SpeakerDecision = {
  participantId: string | null;
  similarity: number | null;
  matchedBy: string;
  displayName: string;
  /** strong：相似度 ≥ 规范值；weak：≥ 可能值（待确认档）；none：没认出来。 */
  tier: "strong" | "weak" | "none";
};

/**
 * 决定一个聚类归谁：按两级阈值认人，认不出才留成「发言人 N」进名单。
 *
 * - 相似度 ≥ 规范值：高置信，直接按这个名字进名单；
 * - 可能值 ≤ 相似度 < 规范值：默认也按「最像的人」认下——这一档在界面上仍是
 *   「待确认 xx%」，提醒用户复核；只有低于可能值才真的留成「发言人 N」等人工点名。
 */
function decideSpeaker(
  ctx: ServiceContext,
  meetingId: string,
  speaker: SpeakerInput,
  index: number,
  library: ReturnType<typeof candidatesOf>,
  threshold: number,
  possible: number,
): SpeakerDecision {
  const db = requireDb(ctx);
  const vector = speaker.embedding ? normalizeEmbedding(speaker.embedding) : null;
  const placeholder = speaker.displayName.trim() || `发言人 ${index + 1}`;

  if (vector) {
    const match = matchVoiceprint(vector, library, threshold);
    // 库里一个人都没有时没有「最像谁」可言：留空而不是写 0
    const similarity = library.length ? Math.round(match.similarity * 1000) / 1000 : null;
    if (match.voiceprint) {
      // 声纹认得：直接按这个名字进名单（同一个名字在人员目录里复用）
      const person = attachParticipant(db, meetingId, {
        name: match.voiceprint.name,
        source: "录音识别",
      });
      return {
        participantId: person.participantId,
        similarity,
        matchedBy: "auto",
        displayName: match.voiceprint.name,
        tier: "strong",
      };
    }
    // 没到规范值但过了可能值：默认也认下「最像的人」，让这一行自带姓名、
    // 在「确认参与人」页默认就是勾选状态（徽标仍标「待确认」，供用户复核）。
    const near = match.alternatives[0];
    if (near && near.similarity >= possible) {
      const person = attachParticipant(db, meetingId, { name: near.voiceprint.name, source: "录音识别" });
      return {
        participantId: person.participantId,
        similarity,
        matchedBy: "auto",
        displayName: near.voiceprint.name,
        tier: "weak",
      };
    }
    // 低于可能值：仍然进名单，但写成「发言人 N」等人工确认，同时把「最像谁」的分数留给界面
    const person = attachParticipant(db, meetingId, { name: placeholder, source: "录音识别" });
    return { participantId: person.participantId, similarity, matchedBy: "none", displayName: placeholder, tier: "none" };
  }

  // 没有声纹：只能靠人工
  const person = attachParticipant(db, meetingId, { name: placeholder, source: "录音识别" });
  return { participantId: person.participantId, similarity: null, matchedBy: "none", displayName: placeholder, tier: "none" };
}

/**
 * 挑出该被降级的「待确认」簇：一位参会人在同一场会议里只占最像的那一簇。
 *
 * 「可能值」那一档只说明「有点像」：两个人都弱命中同一个人时，更可能是一个人 +
 * 另一个声音相近的陌生人。而「确认参与人」页按参会人渲染（同一个人只留说得最久的
 * 一簇），全认成同一个人只会让第二位说话人整场会议都看不见——所以这里只留下最像的
 * 一簇，其余留成「发言人 N」等人工点名。
 *
 * 强命中（≥ 规范值）不参与去重：一个人的声音被切成几簇时，每簇都该算他。
 */
function weakClaimsToDrop(decisions: ReadonlyMap<string, SpeakerDecision>): string[] {
  const taken = new Set<string>();
  for (const decision of decisions.values()) {
    if (decision.tier === "strong" && decision.participantId) taken.add(decision.participantId);
  }
  const weak = [...decisions.entries()]
    .filter(([, decision]) => decision.tier === "weak" && decision.participantId)
    .sort((a, b) => (b[1].similarity ?? 0) - (a[1].similarity ?? 0));
  const dropped: string[] = [];
  for (const [label, decision] of weak) {
    const participantId = decision.participantId as string;
    if (taken.has(participantId)) {
      dropped.push(label);
      continue;
    }
    taken.add(participantId);
  }
  return dropped;
}

/** 一场会议的发言人列表。 */
export function listSpeakersHandler(ctx: ServiceContext, rawId: string): unknown {
  const db = requireDb(ctx);
  const id = assertId(rawId, "会议 id");
  meetingOr404(db, id);
  return { speakers: listMeetingSpeakers(db, id).map(toMeetingSpeaker) };
}

/**
 * 写入发言人识别结果。
 *
 * `fromDiarization: true` 表示取最近一次说话人分离任务的结果（含声纹向量，
 * 向量不必经过面板）；也可以直接给出 speakers 数组（人工改派时用）。
 */
export function putSpeakersHandler(ctx: ServiceContext, rawId: string, body: unknown): unknown {
  const db = requireDb(ctx);
  const id = assertId(rawId, "会议 id");
  writableMeeting(db, id);
  const record = asRecord(body) ?? {};
  const fromDiarization = asBool(record.fromDiarization);
  // 兜底模型名不写具体模型：真正的模型名由面板（或向量化服务）给出，
  // 用一个真实模型名兜底会让「来源不明」的向量顶着别人的名号入库
  const model = asString(record.model).trim() || UNKNOWN_MODEL;

  let inputs: SpeakerInput[] = [];
  if (fromDiarization) {
    const status = diarizationStatus();
    if (status.meetingId && status.meetingId !== id) {
      throw new Error("说话人分离的结果不属于这场会议");
    }
    if (status.state !== "done") throw new Error("说话人分离还没有完成，稍后再试");
    // 声纹的模型名以向量化服务给出的为准：声纹库按模型归档，
    // 用识别服务的模型名会把 CAM++ 的向量和旧条目混在一起比
    const voiceprintModel = status.embedModel || status.model || model;
    inputs = status.speakers.map((speaker) => ({
      id: "",
      label: speaker.label,
      displayName: "",
      participantId: null,
      similarity: null,
      matchedBy: null,
      model: voiceprintModel,
      embedding: speaker.embedding,
      segmentCount: speaker.segmentCount,
      durationMs: speaker.durationMs,
    }));
    if (!inputs.length) throw new Error("说话人分离没有返回任何发言人");
  } else {
    inputs = asArray(record.speakers)
      .map((item) => readSpeakerInput(item))
      .filter((item): item is SpeakerInput => item !== null);
    if (!inputs.length) throw new Error("没有可写入的发言人数据");
  }

  // 自动识别：拿每簇声纹去库里找最像的人。
  // 两级阈值都由面板给（录音大模型配置 → 声纹规范值 / 可能值）：阈值是模型口径，服务侧不写死。
  const threshold = matchThreshold(record.threshold);
  const possible = matchPossible(record.possible);
  // 库按模型过滤：以这批发言人实际用的模型为准——面板可能没传，
  // 而向量化服务的模型名只有分离结果里才有
  const libraryModel = inputs.find((speaker) => speaker.model)?.model || model;
  const library = candidatesOf(listVoiceprints(db), libraryModel);
  const decisions = new Map<string, SpeakerDecision>();
  inputs.forEach((speaker, index) => {
    decisions.set(speaker.label, decideSpeaker(ctx, id, speaker, index, library, threshold, possible));
  });
  // 「待确认」那一档只留最像的一簇：否则两个人弱命中同一个人时，
  // 页面按参会人只渲染一簇，第二位说话人整场会议都看不见（见 weakClaimsToDrop）
  for (const label of weakClaimsToDrop(decisions)) {
    const index = inputs.findIndex((item) => item.label === label);
    const fallback = inputs[index]?.displayName.trim() || `发言人 ${index + 1}`;
    const person = attachParticipant(db, id, { name: fallback, source: "录音识别" });
    const dropped = decisions.get(label) as SpeakerDecision;
    decisions.set(label, {
      participantId: person.participantId,
      similarity: dropped.similarity,
      matchedBy: "none",
      displayName: fallback,
      tier: "none",
    });
  }
  const names = new Map([...decisions].map(([label, decision]) => [label, decision.displayName] as const));

  // 一次重新分离是整套结果：先把这次不再出现的旧发言人删掉，否则名单里新旧并存
  // （上一版标签是 A / SPEAKER_00，本地声纹聚类那版是「发言人 N」，两边对不上）
  if (fromDiarization) {
    dropMeetingSpeakers(
      db,
      id,
      inputs.map((speaker) => speaker.label),
    );
  }

  const rows = upsertMeetingSpeakers(
    db,
    id,
    inputs.map((speaker) => ({ ...speaker, displayName: names.get(speaker.label) ?? speaker.displayName })),
    (label) => decisions.get(label) ?? null,
  );
  const matched = rows.filter((row) => row.matched_by === "auto").length;
  return {
    speakers: rows.map(toMeetingSpeaker),
    matched,
    // 回报实际生效的阈值：面板拿它和配置里的值对照，能立刻看出「谁在认人」
    threshold,
    possible,
  };
}

/** 重新用声纹库认一遍（学完新声纹后重算）；人工指定过的行不动。 */
export function rematchSpeakersHandler(ctx: ServiceContext, rawId: string, body: unknown): unknown {
  const db = requireDb(ctx);
  const id = assertId(rawId, "会议 id");
  meetingOr404(db, id);
  const record = asRecord(body) ?? {};
  const threshold = matchThreshold(record.threshold);
  const possible = matchPossible(record.possible);
  const rows = listMeetingSpeakers(db, id);
  // 这场会议认人用的模型：以库里真实存着的为准（同一场会议只可能出自一个模型）
  const model = rows.find((row) => row.model)?.model || UNKNOWN_MODEL;
  const library = candidatesOf(listVoiceprints(db), model);
  let matched = 0;
  let withVoiceprint = 0;

  // 先算不写：认完一遍再按「同一位参会人只占最像的一簇」去重，最后统一落库
  const decisions = new Map<string, SpeakerDecision>();
  const pending: MeetingSpeakerRow[] = [];
  for (const row of rows) {
    if (row.matched_by === "manual") continue;
    const vector = row.embedding ? decodeEmbedding(row.embedding, row.dim) : null;
    const probe = vector ? normalizeEmbedding(vector) : null;
    if (!probe) continue;
    withVoiceprint += 1;
    const match = matchVoiceprint(probe, library, threshold);
    const similarity = Math.round(match.similarity * 1000) / 1000;
    // 与首次认人同一口径：≥ 规范值是强命中，≥ 可能值是待确认档
    if (match.voiceprint) {
      const person = attachParticipant(db, id, { name: match.voiceprint.name, source: "录音识别" });
      decisions.set(row.label, {
        participantId: person.participantId,
        similarity,
        matchedBy: "auto",
        displayName: match.voiceprint.name,
        tier: "strong",
      });
      pending.push(row);
      continue;
    }
    const near = match.alternatives[0];
    if (near && near.similarity >= possible) {
      const person = attachParticipant(db, id, { name: near.voiceprint.name, source: "录音识别" });
      decisions.set(row.label, {
        participantId: person.participantId,
        similarity,
        matchedBy: "auto",
        displayName: near.voiceprint.name,
        tier: "weak",
      });
      pending.push(row);
      continue;
    }
    // 仍然没认出来：保留原来的「发言人 N」归属，只更新分数
    const placeholder = row.display_name || row.label;
    const person = row.participant_id
      ? { participantId: row.participant_id }
      : attachParticipant(db, id, { name: placeholder, source: "录音识别" });
    decisions.set(row.label, {
      participantId: person.participantId,
      similarity,
      matchedBy: "none",
      displayName: placeholder,
      tier: "none",
    });
    pending.push(row);
  }

  // 待确认档去重：同一位参会人只留最像的那一簇，其余留成「发言人 N」等人工点名
  for (const label of weakClaimsToDrop(decisions)) {
    const decision = decisions.get(label) as SpeakerDecision;
    const placeholder = rows.find((row) => row.label === label)?.display_name || label;
    const person = attachParticipant(db, id, { name: placeholder, source: "录音识别" });
    decisions.set(label, {
      participantId: person.participantId,
      similarity: decision.similarity,
      matchedBy: "none",
      displayName: placeholder,
      tier: "none",
    });
  }

  for (const row of pending) {
    const decision = decisions.get(row.label);
    if (!decision) continue;
    assignMeetingSpeaker(db, row.id, {
      participantId: decision.participantId,
      displayName: decision.displayName,
      similarity: decision.similarity,
    });
    if (decision.matchedBy === "auto") matched += 1;
  }

  return {
    speakers: listMeetingSpeakers(db, id).map(toMeetingSpeaker),
    matched,
    withVoiceprint,
    threshold,
    possible,
  };
}

/* ---------------- 声纹库 ---------------- */

export function listVoiceprintsHandler(ctx: ServiceContext): unknown {
  const db = requireDb(ctx);
  return {
    voiceprints: listVoiceprints(db).map(toVoiceprint),
    /** 只是兜底值：真正认人用的阈值由面板在匹配请求里给出。 */
    fallbackThreshold: VOICEPRINT_MATCH_THRESHOLD,
    /** 兜底的可能值：过了它默认按「最像的人」认下，同样由面板下发。 */
    fallbackPossible: VOICEPRINT_POSSIBLE_THRESHOLD,
  };
}

/**
 * 把某个发言人的声纹录进声纹库。
 *
 * 只有识别服务真的给出过声纹才录得进去；同一个人的多段样本按样本数加权合并，
 * 因此越用越准。`speakerId` 是会议发言人行的 id。
 */
export function learnVoiceprintHandler(ctx: ServiceContext, body: unknown): unknown {
  const db = requireDb(ctx);
  const record = asRecord(body) ?? {};
  const speakerId = assertId(asString(record.speakerId), "发言人 id");
  const row: MeetingSpeakerRow | null = getMeetingSpeaker(db, speakerId);
  if (!row) throw new Error("找不到这个发言人");
  const vector = row.embedding ? decodeEmbedding(row.embedding, row.dim) : null;
  if (!vector) throw new Error("这条发言人没有声纹数据：识别服务未提供，或该段音频太短");

  const participantId = asString(record.participantId).trim() || row.participant_id;
  if (!participantId) throw new Error("请先把这个发言人指定给某位参会人，再录入声纹");
  const person = db.get<{ name: string }>("SELECT name FROM participants WHERE id = ?", [participantId]);
  const name = asString(record.name).trim() || person?.name || row.display_name || "未命名";
  const model = asString(record.model).trim() || row.model || UNKNOWN_MODEL;

  const existing = listVoiceprints(db).find((item) => item.participant_id === participantId && item.model === model) ?? null;
  const base = existing ? decodeEmbedding(existing.embedding, existing.dim) : null;
  const merged = mergeEmbedding(base ? normalizeEmbedding(base) : null, existing?.samples ?? 0, vector);
  if (!merged) throw new Error("声纹向量不可用（全零或维度不一致）");

  const samples = (existing?.samples ?? 0) + 1;
  const saved = upsertVoiceprint(db, {
    id: existing?.id ?? "",
    participantId,
    name,
    model,
    embedding: Array.from(merged),
    samples,
    sourceMeetingId: row.meeting_id,
  });
  return { voiceprint: toVoiceprint(saved), samples, merged: Boolean(existing) };
}

/** 删除一份声纹（人还在，只是不再自动认他/她）。 */
export function deleteVoiceprintHandler(ctx: ServiceContext, rawId: string): unknown {
  const db = requireDb(ctx);
  const id = assertId(rawId, "声纹 id");
  const removed = deleteVoiceprint(db, id);
  if (!removed) throw new Error("找不到这份声纹");
  return { deleted: true };
}

/** 给面板用的声纹诊断：库里有多少份、维度多大、阈值多少。 */
export function voiceprintStatsHandler(ctx: ServiceContext): unknown {
  const db = requireDb(ctx);
  const rows = listVoiceprints(db);
  const byModel = new Map<string, number>();
  for (const row of rows) byModel.set(row.model, (byModel.get(row.model) ?? 0) + 1);
  return {
    voiceprints: rows.map(toVoiceprint),
    fallbackThreshold: VOICEPRINT_MATCH_THRESHOLD,
    models: [...byModel.entries()].map(([model, count]) => ({ model, count })),
    /** 库里条目是否都规范：用于排查「为什么匹配不上」。 */
    normalized: rows.every((row) => {
      const vector = decodeEmbedding(row.embedding, row.dim);
      const unit = vector ? normalizeEmbedding(vector) : null;
      return Boolean(unit);
    }),
    embeddingBytes: rows.reduce((sum, row) => sum + (row.embedding?.byteLength ?? 0), 0),
    encodedProbe: encodeEmbedding([0]).byteLength,
  };
}

export type { VoiceprintInput };
