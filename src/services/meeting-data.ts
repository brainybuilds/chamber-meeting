import { applyMeetingDefaults, isRole, nameOf, state } from "../state/meeting";
import { HISTORY_STEP_LABELS, isStepId } from "../types";
import type { HistoryMeeting, HistoryStatus, Participant, Recording, Segment, TodoItem } from "../types";
import type {
  MeetingDetail,
  MeetingListItem,
  MeetingPatch,
  ParticipantPatch,
  ParticipantRecord,
  RecordingRecord,
  SegmentPatch,
  SegmentRecord,
  TodoPatch,
  TodoRecord,
} from "../types/persistence";
import { pad2 } from "../utils/format";

/**
 * 界面状态 ↔ 持久化数据 的转换。
 *
 * 页面对象、接口字段与数据库列三者写法不同，转换只发生在这里：
 * 写入时把界面对象翻译成接口补丁，读回时把接口记录翻译成界面对象。
 */

/* ---------------- 写入：界面 → 接口 ---------------- */

export const toParticipantPatches = (): ParticipantPatch[] =>
  // 还没填姓名的行不入库：服务端按姓名建人，空名字只会造出一条无名记录
  state.participants
    .filter((person) => person.name.trim().length > 0)
    .map((person) => ({
    participantId: person.id,
    name: person.name,
    title: person.title,
    email: person.email,
    role: person.role,
    source: person.source,
    confirmed: person.confirmed,
  }));

export const toTodoPatches = (source: "ai" | "manual"): TodoPatch[] =>
  state.todos
    .filter((item) => item.title.trim().length > 0)
    .map((item) => ({
      title: item.title,
      ownerName: nameOf(item.ownerId) === "待定" ? "" : nameOf(item.ownerId),
      dueAt: item.dueAt,
      confirmed: item.confirmed,
      source,
    }));

export const toSegmentPatches = (): SegmentPatch[] =>
  state.segments
    // 实时录音里还没写出文字的草稿不入库；但已经归属到某位发言人的段落要留着——
    // 哪怕这一轮没转写出文字，它也是「谁在什么时候说过话」的证据，
    // 「确认参与人」页就靠它给每位发言人一段可试听的音频
    .filter((segment) => segment.text.trim().length > 0 || segment.speakerId)
    .map((segment) => ({
      id: segment.id,
      startMs: segment.at,
      durationMs: segment.durationMs ?? 0,
      speakerId: segment.speakerId || null,
      text: segment.text,
      source: state.transcriptSource === "none" ? "asr" : state.transcriptSource,
    }));

/**
 * 会议信息补丁。
 *
 * `processedAt` 是「整条流水线走完并写入记录库」的时间戳，只有「AI生成文件」阶段
 * 才带上它（`storedStageCompletion` 以它作为三个阶段都跑过的信号）。归档音频、
 * 整理完纪要这些中途保存都传空，否则重开会议会把没跑过的阶段当成已完成。
 */
export const toMeetingPatch = (processedAt: string | null = null): MeetingPatch => ({
  title: state.title,
  titleConfirmed: state.titleConfirmed,
  location: state.location,
  meetingDate: state.date,
  progressStep: state.progress,
  durationMs: state.recordings.reduce((sum, item) => sum + item.durationMs, 0),
  status: state.processed ? "review" : "draft",
  transcriptSource: state.transcriptSource,
  summary: state.summary,
  process: state.process,
  conclusion: state.conclusion,
  processedAt,
});

/* ---------------- 读取：接口 → 界面 ---------------- */

const toSource = (value: string): Participant["source"] =>
  value === "录音识别" || value === "手动添加" || value === "邀请" ? value : "邀请";

export const participantFromRecord = (record: ParticipantRecord): Participant => ({
  id: record.participantId,
  name: record.name,
  title: record.title || "未识别",
  email: record.email,
  role: isRole(record.role) ? record.role : "参与者",
  confirmed: record.confirmed,
  source: toSource(record.source),
});

const todoFromRecord = (record: TodoRecord): TodoItem => ({
  id: record.id,
  title: record.title,
  confirmed: record.confirmed,
  ownerId: record.ownerParticipantId ?? "",
  dueAt: record.dueAt,
});

const segmentFromRecord = (record: SegmentRecord): Segment => ({
  id: record.id,
  at: record.startMs,
  speakerId: record.speakerId ?? "",
  text: record.text,
  durationMs: record.durationMs,
});

const recordingFromRecord = (record: RecordingRecord): Recording => ({
  // 音频本体在文件系统里，界面这一侧没有可播放的本地地址
  id: record.id,
  name: record.name,
  durationMs: record.durationMs,
  sizeBytes: record.sizeBytes,
  createdAt: Date.parse(record.createdAt) || Date.now(),
  url: null,
  kind: record.kind,
  archived: record.status === "ready",
});

/**
 * 用户点过「下一步」时，这场会议停在哪个确认步骤。
 *
 * 进度记的是「已经走过的那一步」，会议就停在它后面那一个确认步骤上
 * （中间的后台步骤没有自己的文案，见 app/steps 的向导顺序）：
 * 与从会议列表打开这场会议时的落点保持一致（见 app/status 的 resumeStep）。
 */
const stepAfterProgress = (progress: string): HistoryStatus | null => {
  switch (progress) {
    case "record":
      return HISTORY_STEP_LABELS.people;
    case "people":
      return HISTORY_STEP_LABELS.content;
    case "content":
    case "files":
      return HISTORY_STEP_LABELS.files;
    default:
      return null;
  }
};

/**
 * 进行中会议停在哪一步。
 *
 * 用户点过「下一步」时以向导进度为准；没点过（早期的记录，或还没确认过任何一步）
 * 时退回按库里已有的资料从后往前推断。
 */
const currentStep = (item: MeetingListItem): HistoryStatus => {
  const fromProgress = stepAfterProgress(item.progressStep);
  if (fromProgress) return fromProgress;
  if (item.recordingCount === 0) return HISTORY_STEP_LABELS.record;
  if (item.participantCount === 0) return HISTORY_STEP_LABELS.people;
  if (item.todoCount === 0) return HISTORY_STEP_LABELS.content;
  return HISTORY_STEP_LABELS.files;
};

/** 数据库状态 → 落地页展示用的状态文案；进行中的会议直接给出当前步骤。 */
const historyStatus = (item: MeetingListItem): HistoryStatus => {
  if (item.status === "archived") return "已归档";
  if (item.status === "confirmed") return "已完成";
  if (item.status === "review") return "待确认";
  return currentStep(item);
};

/** 「9月28日 23:12」：会议日期去掉星期，时分取会议保存的日期或创建时刻。 */
function historyDate(item: MeetingListItem): string {
  const created = new Date(item.createdAt);
  const hasCreated = !Number.isNaN(created.getTime());
  const day =
    item.meetingDate.match(/\d{1,2}月\d{1,2}日/)?.[0] ??
    (hasCreated ? `${created.getMonth() + 1}月${created.getDate()}日` : item.meetingDate);
  const clock =
    item.meetingDate.match(/\d{1,2}:\d{2}/)?.[0] ??
    (hasCreated ? `${pad2(created.getHours())}:${pad2(created.getMinutes())}` : "");
  return clock ? `${day} ${clock}` : day;
}

export const toHistoryEntry = (item: MeetingListItem): HistoryMeeting => ({
  id: item.id,
  title: item.title || "未命名会议",
  date: historyDate(item),
  location: item.location || "未填写",
  durationMs: item.durationMs,
  participantCount: item.participantCount,
  todoCount: item.todoCount,
  status: historyStatus(item),
});

/* ---------------- 写回界面状态 ---------------- */

/**
 * 用服务端返回的名单替换本地名单。
 *
 * 服务端会按姓名去重并分配正式的 participantId，界面必须跟着它走，
 * 否则后续保存会因为 id 不同而重复建人；待办人按姓名重新挂钩。
 *
 * 同一姓名的对象保持原引用并就地更新字段：页面上正在编辑的那一行
 * （角色下拉、确认开关）持有的是对象引用，换新对象会让后续修改写丢。
 */
export function applyParticipantRecords(records: readonly ParticipantRecord[]): void {
  const previous = state.participants;
  const nameOfOldId = new Map(previous.map((person) => [person.id, person.name]));
  const byName = new Map(previous.map((person) => [person.name, person]));
  state.participants = records.map((record) => {
    const existing = byName.get(record.name);
    if (!existing) return participantFromRecord(record);
    const next = participantFromRecord(record);
    existing.id = next.id;
    existing.name = next.name;
    existing.title = next.title;
    existing.email = next.email;
    existing.role = next.role;
    existing.confirmed = next.confirmed;
    existing.source = next.source;
    return existing;
  });
  const idByName = new Map(state.participants.map((person) => [person.name, person.id]));
  for (const item of state.todos) {
    const ownerName = nameOfOldId.get(item.ownerId);
    item.ownerId = (ownerName ? idByName.get(ownerName) : undefined) ?? "";
  }
  // 刚加进来还没填姓名的那几行（服务端不认识）保留在列表里，等用户录入
  state.participants.push(...previous.filter((person) => !person.name.trim()));
}

export function applyTodoRecords(records: readonly TodoRecord[]): void {
  state.todos = records.map(todoFromRecord);
}

/** 载入历史会议：把数据库记录写回界面状态（逐字记录单独分页加载）。 */
export function applyMeetingDetail(
  detail: MeetingDetail,
  segments: readonly SegmentRecord[],
): void {
  const { meeting } = detail;
  state.id = meeting.id;
  state.title = meeting.title;
  state.titleConfirmed = meeting.titleConfirmed;
  // 有逐字记录就说明声音处理过：完成时间戳只在整条流水线走完时才有
  state.processed = meeting.processedAt !== null || segments.length > 0;
  // 「获取会议文件」这一步的完成信号：库里已经有完整处理结果（整条流水线走完并写入
  // 记录库）才算做过；只是录了音、没处理完的会议不能被当成已完成。
  state.saved = meeting.processedAt !== null;
  state.date = meeting.meetingDate;
  // 库里已经有会议时间的，视为当初确认过：之后再加录音也不会把时间改回录音时间窗
  state.dateConfirmed = meeting.meetingDate.trim().length > 0;
  state.location = meeting.location;
  state.summary = meeting.summary;
  state.process = meeting.process;
  state.conclusion = meeting.conclusion;
  state.participants = detail.participants.map(participantFromRecord);
  state.todos = detail.todos.map(todoFromRecord);
  state.recordings = detail.recordings.map(recordingFromRecord);
  state.segments = segments.map(segmentFromRecord);
  state.transcriptSource = meeting.transcriptSource;
  // 用户点过「下一步」的人工步骤：库里的值决定这场会议停在哪一步（见 resumeStep）
  state.progress = isStepId(meeting.progressStep) ? meeting.progressStep : "";
  // 从数据库载入的是真实会议，不再是界面演示数据
  state.demo = false;
  state.anomalies = [];
  // 会议时间与地点是默认值（录音时间窗 / 网络会议）：库里还是空的时候按默认值补上，
  // 免得导出的会议纪要里出现「会议时间（未填写）」；人工改过的值不会被覆盖
  applyMeetingDefaults();
}
