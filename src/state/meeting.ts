import type { MeetingSpeaker, MeetingState, Participant, Recording, Role } from "../types";
import { uid } from "../utils/dom";
import { dateLine, formatWindow } from "../utils/format";

/** 参与人可选角色。 */
export const ROLES: readonly Role[] = ["主持人", "记录员", "参与者", "客户"];

/** 是否为合法的参与人角色。 */
export const isRole = (value: unknown): value is Role =>
  typeof value === "string" && (ROLES as readonly string[]).includes(value);

/** AI 尚未识别确认会议标题时使用的会议名称，顶栏以红色提示。 */
export const UNTITLED_TITLE = "未命名会议";

/** 会议地点的默认值：线上会是常态，线下会由用户改成具体地点。 */
export const DEFAULT_LOCATION = "网络会议";

/** 头像配色数量。 */
const TINTS = 5;

/**
 * 空白会议：应用启动时的初始状态。
 *
 * 摘要、过程、结论、待办、逐字记录都从空开始——界面上一开始不该有任何
 * 「看起来已经处理过」的内容，否则真假来源分不清。
 */
function blankState(): MeetingState {
  return {
    // 新会议带一个独立的数据库主键，避免把上一场的记录继续写在一起
    id: uid("m"),
    title: "",
    titleConfirmed: false,
    processed: false,
    saved: false,
    // 还没点过「下一步」：向导位置从录音这一步开始
    progress: "",
    // 还没录音时先按今天占位；录完音会用真实录音时间窗覆盖（见 applyRecordingTimeDefault）
    date: dateLine(),
    dateConfirmed: false,
    transcriptSource: "none",
    demo: false,
    // 地点默认「网络会议」：线上会是常态，线下会由用户改成具体地点
    location: DEFAULT_LOCATION,
    summary: "",
    process: "",
    conclusion: "",
    participants: [],
    todos: [],
    recordings: [],
    segments: [],
    speakers: [],
    anomalies: [],
  };
}

export const state: MeetingState = blankState();

/**
 * 开启新会议：清空当前会议资料，标题等待 AI 识别或人工确认。
 *
 * 与 `blankState` 同源，避免手写清空时漏掉字段、把上一场的内容带进新会议。
 */
export function startNewMeeting(): void {
  Object.assign(state, blankState());
}

/**
 * 占位名：「发言人 1」「说话人 2」这类由说话人分离给出的聚类标签，不是真实姓名。
 *
 * 识别没认出是谁时，聚类会带着这种名字进入名单等人点名（见 service/diarize-local.ts）。
 * 它们不该出现在「选择人员」的候选里——候选是「要认成谁」，不是「当前叫什么」。
 */
const PLACEHOLDER_NAME = /^(发言人|说话人|speaker|spk)[\s_-]*\d+$/i;

export const isPlaceholderSpeakerName = (name: string): boolean => PLACEHOLDER_NAME.test(name.trim());

/** 会议标题是否仍待确认（AI 未识别、人工也未填写）。 */
export const isTitlePending = (): boolean => !state.titleConfirmed || !state.title.trim();

/** 会议名称：标题未确认时统一按「未命名会议标题」展示。 */
export const meetingTitle = (): string => (isTitlePending() ? UNTITLED_TITLE : state.title.trim());

/** 写入会议标题；人工或 AI 给出的非空标题视为已确认。 */
export function setMeetingTitle(title: string): void {
  state.title = title;
  state.titleConfirmed = title.trim().length > 0;
}

/** 职务占位名：AI 没认出职务时写入的标记，它不是一个真实职务。 */
export const UNKNOWN_TITLE = "未识别";

/**
 * 展示用职务：占位名（「未识别」）与空值一样处理，都当「没有职务」。
 *
 * 占位名是给「确认参与人」页上看的识别结果，不该原样写进会议纪要、逐字记录这类
 * 对外文件里——「刘洋（未识别 · 参与者）」会被读成信息缺失。
 */
export const titleOf = (person: Participant): string => {
  const title = person.title.trim();
  return title && title !== UNKNOWN_TITLE ? title : "";
};

/** 参会人的一行文字：姓名（职务 · 角色）；职务未知时只留角色。 */
export const participantLine = (person: Participant): string => {
  const title = titleOf(person);
  return `${person.name}（${title ? `${title} · ${person.role}` : person.role}）`;
};

export const nameOf = (id: string): string => state.participants.find((p) => p.id === id)?.name ?? "待定";
export const participantOf = (id: string): Participant | undefined => state.participants.find((p) => p.id === id);
export const totalDuration = (): number => state.recordings.reduce((sum, r) => sum + r.durationMs, 0);

/** 现场录音的时间窗：整场会议的最早开始与最晚结束时刻。 */
export type RecordingWindow = { startMs: number; endMs: number };

/**
 * 现场录音的时间窗；没有现场录音时为 null。
 *
 * 只认「现场录音」：上传的音频文件只知道自己多长，不知道会议是什么时候开的，
 * 拿上传时刻当会议时间反而是错的。录音记录里保存的时刻是**结束**，
 * 所以开始时刻由它减去录音时长得到；多段录音取最早开始与最晚结束。
 */
export function recordingWindow(): RecordingWindow | null {
  const recorded = state.recordings.filter((item) => item.kind === "recorded");
  if (!recorded.length) return null;
  let startMs = Number.POSITIVE_INFINITY;
  let endMs = 0;
  for (const item of recorded) {
    const end = item.createdAt;
    const start = end - item.durationMs;
    if (start < startMs) startMs = start;
    if (end > endMs) endMs = end;
  }
  return { startMs, endMs };
}

/**
 * 把会议时间填成录音时间窗（「2026年10月3日 14:30 到 15:42」）。
 *
 * 这是会议时间的**默认值**：人工改过（`dateConfirmed`）之后就不再覆盖；
 * 从记录库载入的会议也带着当初保存的时间，不会被这里改掉。
 * 每录完一段就重算一次，多段录音合起来仍是一整场会议的时间窗。
 */
export function applyRecordingTimeDefault(): void {
  if (state.dateConfirmed) return;
  const span = recordingWindow();
  if (!span) return;
  state.date = formatWindow(span.startMs, span.endMs);
}

/**
 * 会议时间与地点的兜底默认值。
 *
 * 打开「确认会议内容」时调用，从记录库载入一场会议时也调用（见 applyMeetingDetail）：
 * 会议时间是空的（或还是占位值）时写入录音时间窗；会议地点没识别出来时按
 * 「网络会议」。人工确认过、或记录库里本来就有值的都不会被覆盖。
 *
 * 导出的会议纪要直接取这两项：缺了就会在成品里留下「会议时间（未填写）」，
 * 所以它们必须在生成文件之前就补好。
 */
export function applyMeetingDefaults(): void {
  applyRecordingTimeDefault();
  if (!state.location.trim()) state.location = DEFAULT_LOCATION;
}

/* ---------------- 发言人（声纹识别） ---------------- */

/** 段落归属的发言人：逐字记录里存的是参与人 id。 */
export const speakerOf = (participantId: string): MeetingSpeaker | undefined =>
  state.speakers.find((item) => item.participantId === participantId);

/**
 * 发言人展示名；没有分离结果时返回空串，界面据此决定是否显示发言人栏。
 *
 * 以名单里的姓名为准：用户在「确认参与人」改正姓名后，逐字记录里的发言人也要跟着改。
 */
export const speakerNameOf = (participantId: string): string => {
  const name = state.participants.find((person) => person.id === participantId)?.name.trim();
  return name || speakerOf(participantId)?.displayName || "";
};

/** 是否做过说话人分离（决定「确认参与人」页是否显示发言人区块）。 */
export const hasSpeakers = (): boolean => state.speakers.length > 0;

/** 发言人概览：几位、几位已归属、几位带声纹、合计说话多久。 */
export const speakerStats = (): { total: number; assigned: number; withVoiceprint: number; speakingMs: number } => ({
  total: state.speakers.length,
  assigned: state.speakers.filter((item) => item.participantId).length,
  withVoiceprint: state.speakers.filter((item) => item.hasEmbedding).length,
  speakingMs: state.speakers.reduce((sum, item) => sum + item.durationMs, 0),
});

/** 新增一条录音；上传的音频文件与现场录音共用同一份列表。 */
export function addRecording(input: {
  name: string;
  durationMs: number;
  sizeBytes: number;
  url: string | null;
}): Recording {
  const recording: Recording = { id: uid("r"), createdAt: Date.now(), kind: "uploaded", archived: false, ...input };
  state.recordings = [recording, ...state.recordings];
  // 新音频需要重新走一遍 AI 处理
  state.processed = false;
  // 音频集合变了，之前保存的会议资料已经过时
  state.saved = false;
  // 已有的逐字记录只覆盖此前的音频：音频集合变了就清空，交给 AI 预处理按全部音频重新转写
  if (state.transcriptSource === "asr" || state.transcriptSource === "offline") {
    state.segments = [];
    state.transcriptSource = "none";
  }
  return recording;
}
export const confirmedCount = (): number => state.participants.filter((p) => p.confirmed).length;

/** 由录音识别出的参与人（已过滤空名并去重）。 */
export type IdentifiedPerson = { name: string; title?: string; role?: string };

/**
 * 合并录音识别出的参与人。
 *
 * 同名视为同一个人：已在名单里的不再重复添加，也不会覆盖人工维护的信息；
 * 新增的按「录音识别」来源加入，等待用户在第二步确认。返回新增人数。
 */
export function mergeIdentifiedParticipants(people: readonly IdentifiedPerson[]): number {
  const known = new Set(state.participants.map((person) => person.name.trim()));
  let added = 0;
  for (const person of people) {
    const name = person.name.trim();
    if (!name || known.has(name)) continue;
    known.add(name);
    state.participants.push({
      id: uid("p"),
      name,
      title: (person.title ?? "").trim() || "未识别",
      email: "",
      role: isRole(person.role) ? person.role : "参与者",
      confirmed: false,
      source: "录音识别",
    });
    added += 1;
  }
  return added;
}

/** 由录音识别出的参与人数量。 */
export const identifiedCount = (): number => state.participants.filter((p) => p.source === "录音识别").length;

export function tintOf(id: string): number {
  const index = state.participants.findIndex((p) => p.id === id);
  return (index < 0 ? 0 : index) % TINTS;
}

export function avatarChar(person: Participant | undefined): string {
  if (!person) return "?";
  if (person.role === "主持人") return "主";
  const name = person.name.trim();
  if (!name) return "?";
  return /[\u3400-\u9fff]/.test(name) ? name[0] : name[0].toUpperCase();
}

export function speakerLabel(person: Participant | undefined): { name: string; role: string } {
  if (!person) return { name: "未知发言人", role: "" };
  if (person.role === "主持人") return { name: "主持人", role: "" };
  return { name: person.name, role: titleOf(person) };
}
