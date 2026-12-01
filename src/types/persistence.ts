/**
 * 持久化层类型：与 Extension Service 的接口一一对应。
 *
 * 这里刻意不复用界面类型：数据库字段、接口字段与页面对象各自演进，
 * 转换发生在 repository 与 state 之间，避免页面结构渗进数据库。
 */

export type MeetingStatus = "draft" | "processing" | "review" | "confirmed" | "archived";
export type TranscriptSource = "none" | "asr" | "offline" | "demo";

export type MeetingRecord = {
  id: string;
  title: string;
  titleConfirmed: boolean;
  location: string;
  meetingDate: string;
  startedAt: string | null;
  endedAt: string | null;
  durationMs: number;
  status: MeetingStatus;
  transcriptSource: TranscriptSource;
  summary: string;
  conclusion: string;
  /** 会议过程：AI 归纳的整场会议经过。 */
  process: string;
  processedAt: string | null;
  /** 用户点过「下一步」的最后一个人工确认步骤；一次都没点过时为空。 */
  progressStep: string;
  createdAt: string;
  updatedAt: string;
};

/** 新建或更新会议时提交的字段；未提交的字段在数据库里保持原值。 */
export type MeetingPatch = Partial<{
  title: string;
  titleConfirmed: boolean;
  location: string;
  meetingDate: string;
  progressStep: string;
  startedAt: string | null;
  endedAt: string | null;
  durationMs: number;
  status: MeetingStatus;
  transcriptSource: TranscriptSource;
  summary: string;
  conclusion: string;
  process: string;
  processedAt: string | null;
}>;

export type MeetingListItem = {
  id: string;
  title: string;
  meetingDate: string;
  location: string;
  durationMs: number;
  status: MeetingStatus;
  transcriptSource: TranscriptSource;
  /** 用户点过「下一步」的最后一个人工确认步骤；未点过时为空。 */
  progressStep: string;
  participantCount: number;
  todoCount: number;
  recordingCount: number;
  /** 会议创建时刻（ISO 字符串）：列表展示月日与时分时使用。 */
  createdAt: string;
  updatedAt: string;
};

export type ParticipantRecord = {
  participantId: string;
  name: string;
  title: string;
  email: string;
  role: string;
  source: string;
  confirmed: boolean;
  seq: number;
};

export type ParticipantPatch = {
  participantId?: string;
  name: string;
  title?: string;
  email?: string;
  role: string;
  source: string;
  confirmed: boolean;
};

export type RecordingRecord = {
  id: string;
  meetingId: string;
  name: string;
  kind: "recorded" | "uploaded";
  mimeType: string;
  sizeBytes: number;
  durationMs: number;
  /** 相对数据目录的路径；上传未完成时为 null。 */
  filePath: string | null;
  status: "pending" | "uploading" | "ready" | "failed";
  error: string;
  seq: number;
  createdAt: string;
  updatedAt: string;
};

export type SegmentRecord = {
  id: string;
  meetingId: string;
  recordingId: string | null;
  seq: number;
  startMs: number;
  durationMs: number;
  speakerId: string | null;
  text: string;
  source: TranscriptSource;
  createdAt: string;
};

export type SegmentPatch = {
  id: string;
  recordingId?: string | null;
  startMs: number;
  durationMs: number;
  speakerId?: string | null;
  text: string;
  source: TranscriptSource;
};

export type TodoRecord = {
  id: string;
  meetingId: string;
  seq: number;
  title: string;
  ownerParticipantId: string | null;
  ownerName: string | null;
  /** 预期完成时间，原样保留自然语言写法。 */
  dueAt: string;
  confirmed: boolean;
  source: "ai" | "manual";
  createdAt: string;
  updatedAt: string;
};

export type TodoPatch = {
  title: string;
  ownerName: string;
  dueAt: string;
  confirmed: boolean;
  source: "ai" | "manual";
};

export type ProcessingStepRecord = {
  stepId: string;
  title: string;
  status: string;
  /** 无法量化的步骤为 null。 */
  progress: number | null;
  elapsedMs: number;
  output: string;
  result: string;
  seq: number;
};

export type ProcessingRunRecord = {
  id: string;
  status: string;
  engine: string;
  elapsedMs: number;
  startedAt: string;
  finishedAt: string | null;
  steps: ProcessingStepRecord[];
};

/** 会议详情：逐字记录单独分页取，不随详情一起返回。 */
export type MeetingDetail = {
  meeting: MeetingRecord;
  participants: ParticipantRecord[];
  todos: TodoRecord[];
  recordings: RecordingRecord[];
  segmentTotal: number;
  latestRun: ProcessingRunRecord | null;
};

export type ServiceSqliteState = { available: true; version: string } | { available: false; reason: string };

/** 本地服务与数据库的运行状态，用于配置页展示与排错。 */
export type ServiceStatusRecord = {
  ok: boolean;
  version: string;
  startedAt: string;
  activeUploads: number;
  sqlite: ServiceSqliteState;
  data: {
    dir: string;
    dbPath: string;
    dbBytes: number;
    audioDir: string;
    audioBytes: number;
    counts: { meetings: number; recordings: number; participants: number; segments: number } | null;
  };
};
