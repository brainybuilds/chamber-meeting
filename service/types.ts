import { asBool, asInt, asRecord, asString, pick } from "./values";

/**
 * 数据库行 → 接口记录。
 *
 * 行类型贴着表结构（snake_case），接口记录面向调用方（camelCase）；
 * 两者之间只在这里转换，界面与 SQL 互不感知对方的写法。
 */

export const MEETING_STATUS = ["draft", "processing", "review", "confirmed", "archived"] as const;
export const TRANSCRIPT_SOURCE = ["none", "asr", "offline", "demo"] as const;
export const PARTICIPANT_ROLE = ["主持人", "记录员", "参与者", "客户"] as const;
export const PARTICIPANT_SOURCE = ["邀请", "录音识别", "手动添加"] as const;
export const RECORDING_KIND = ["recorded", "uploaded"] as const;
export const RECORDING_STATUS = ["pending", "uploading", "ready", "failed"] as const;
export const RUN_STATUS = ["running", "done", "failed"] as const;
export const STEP_STATUS = ["pending", "running", "done", "skipped", "failed"] as const;
/** 人工确认步骤（与面板的 StepId 一致）：向导进度只取这几个值。 */
export const PROGRESS_STEP = ["record", "people", "content", "files"] as const;
/** 发言人是怎么定下来的：声纹自动匹配 / 人工指定 / 尚未确定。 */
export const SPEAKER_MATCHED_BY = ["auto", "manual", "none"] as const;

/** 声纹向量维度上限：识别服务给出的向量不该超过这个长度（挡住异常响应）。 */
export const MAX_EMBEDDING_DIM = 4096;

export type MeetingRow = {
  id: string;
  title: string;
  title_confirmed: number;
  location: string;
  meeting_date: string;
  started_at: string | null;
  ended_at: string | null;
  duration_ms: number;
  status: string;
  transcript_source: string;
  summary: string;
  conclusion: string;
  process: string;
  processed_at: string | null;
  /** 用户点过「下一步」的最后一个人工确认步骤；一次都没点过时为空。 */
  progress_step: string;
  created_at: string;
  updated_at: string;
};

export type MeetingRecord = {
  id: string;
  title: string;
  titleConfirmed: boolean;
  location: string;
  meetingDate: string;
  startedAt: string | null;
  endedAt: string | null;
  durationMs: number;
  status: string;
  transcriptSource: string;
  summary: string;
  conclusion: string;
  /** AI 归纳的会议过程。 */
  process: string;
  processedAt: string | null;
  /** 用户点过「下一步」的最后一个人工确认步骤；一次都没点过时为空。 */
  progressStep: string;
  createdAt: string;
  updatedAt: string;
};

/** 历史列表项：只带列表需要的字段与计数，不含正文。 */
export type MeetingListItem = {
  id: string;
  title: string;
  meetingDate: string;
  location: string;
  durationMs: number;
  status: string;
  transcriptSource: string;
  /** 用户点过「下一步」的最后一个人工确认步骤：列表用它说明这场会议停在哪一步。 */
  progressStep: string;
  participantCount: number;
  todoCount: number;
  recordingCount: number;
  createdAt: string;
  updatedAt: string;
};

export type ParticipantRow = {
  id: string;
  name: string;
  title: string;
  email: string;
  created_at: string;
  updated_at: string;
};

export type MeetingParticipantRow = {
  meeting_id: string;
  participant_id: string;
  name: string;
  title: string;
  email: string;
  role: string;
  source: string;
  confirmed: number;
  seq: number;
};

export type MeetingParticipantRecord = {
  participantId: string;
  name: string;
  title: string;
  email: string;
  role: string;
  source: string;
  confirmed: boolean;
  seq: number;
};

export type RecordingRow = {
  id: string;
  meeting_id: string;
  name: string;
  kind: string;
  mime_type: string;
  size_bytes: number;
  duration_ms: number;
  file_path: string | null;
  status: string;
  error: string;
  seq: number;
  created_at: string;
  updated_at: string;
};

export type RecordingRecord = {
  id: string;
  meetingId: string;
  name: string;
  kind: string;
  mimeType: string;
  sizeBytes: number;
  durationMs: number;
  filePath: string | null;
  status: string;
  error: string;
  seq: number;
  createdAt: string;
  updatedAt: string;
};

export type SegmentRow = {
  id: string;
  meeting_id: string;
  recording_id: string | null;
  seq: number;
  start_ms: number;
  duration_ms: number;
  speaker_id: string | null;
  text: string;
  source: string;
  created_at: string;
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
  source: string;
  createdAt: string;
};

export type TodoRow = {
  id: string;
  meeting_id: string;
  seq: number;
  title: string;
  owner_participant_id: string | null;
  due_at: string;
  confirmed: number;
  source: string;
  created_at: string;
  updated_at: string;
};

export type TodoRecord = {
  id: string;
  meetingId: string;
  seq: number;
  title: string;
  ownerParticipantId: string | null;
  ownerName: string | null;
  /** 预期完成时间，保留自然语言写法。 */
  dueAt: string;
  confirmed: boolean;
  source: string;
  createdAt: string;
  updatedAt: string;
};

export type RunRow = {
  id: string;
  meeting_id: string;
  status: string;
  engine: string;
  elapsed_ms: number;
  started_at: string;
  finished_at: string | null;
};

export type StepRow = {
  id: string;
  run_id: string;
  step_id: string;
  title: string;
  status: string;
  progress: number | null;
  elapsed_ms: number;
  output: string;
  result: string;
  seq: number;
  updated_at: string;
};

export type ProcessingStepRecord = {
  stepId: string;
  title: string;
  status: string;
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

/* ---------------- 行 → 记录 ---------------- */

export const toMeeting = (row: MeetingRow): MeetingRecord => ({
  id: row.id,
  title: row.title,
  titleConfirmed: row.title_confirmed === 1,
  location: row.location,
  meetingDate: row.meeting_date,
  startedAt: row.started_at,
  endedAt: row.ended_at,
  durationMs: row.duration_ms,
  status: row.status,
  transcriptSource: row.transcript_source,
  summary: row.summary,
  conclusion: row.conclusion,
  process: row.process,
  processedAt: row.processed_at,
  progressStep: row.progress_step,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export const toParticipant = (row: MeetingParticipantRow): MeetingParticipantRecord => ({
  participantId: row.participant_id,
  name: row.name,
  title: row.title,
  email: row.email,
  role: row.role,
  source: row.source,
  confirmed: row.confirmed === 1,
  seq: row.seq,
});

export const toRecording = (row: RecordingRow): RecordingRecord => ({
  id: row.id,
  meetingId: row.meeting_id,
  name: row.name,
  kind: row.kind,
  mimeType: row.mime_type,
  sizeBytes: row.size_bytes,
  durationMs: row.duration_ms,
  filePath: row.file_path,
  status: row.status,
  error: row.error,
  seq: row.seq,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export const toSegment = (row: SegmentRow): SegmentRecord => ({
  id: row.id,
  meetingId: row.meeting_id,
  recordingId: row.recording_id,
  seq: row.seq,
  startMs: row.start_ms,
  durationMs: row.duration_ms,
  speakerId: row.speaker_id,
  text: row.text,
  source: row.source,
  createdAt: row.created_at,
});

export const toTodo = (row: TodoRow, ownerName: string | null): TodoRecord => ({
  id: row.id,
  meetingId: row.meeting_id,
  seq: row.seq,
  title: row.title,
  ownerParticipantId: row.owner_participant_id,
  ownerName,
  dueAt: row.due_at,
  confirmed: row.confirmed === 1,
  source: row.source,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export const toRun = (row: RunRow, steps: StepRow[]): ProcessingRunRecord => ({
  id: row.id,
  status: row.status,
  engine: row.engine,
  elapsedMs: row.elapsed_ms,
  startedAt: row.started_at,
  finishedAt: row.finished_at,
  steps: steps.map(toStep),
});

export const toStep = (row: StepRow): ProcessingStepRecord => ({
  stepId: row.step_id,
  title: row.title,
  status: row.status,
  progress: row.progress,
  elapsedMs: row.elapsed_ms,
  output: row.output,
  result: row.result,
  seq: row.seq,
});

/* ---------------- 请求体 → 写入值 ---------------- */

export type MeetingInput = {
  title: string;
  titleConfirmed: boolean;
  location: string;
  meetingDate: string;
  startedAt: string | null;
  endedAt: string | null;
  durationMs: number;
  status: string;
  transcriptSource: string;
  summary: string;
  conclusion: string;
  process: string;
  processedAt: string | null;
  progressStep: string;
};

/** 行 → 写入值：PUT 未提供的字段沿用库里的现值，实现局部更新。 */
export const meetingInputFromRow = (row: MeetingRow): MeetingInput => ({
  title: row.title,
  titleConfirmed: row.title_confirmed === 1,
  location: row.location,
  meetingDate: row.meeting_date,
  startedAt: row.started_at,
  endedAt: row.ended_at,
  durationMs: row.duration_ms,
  status: row.status,
  transcriptSource: row.transcript_source,
  summary: row.summary,
  conclusion: row.conclusion,
  process: row.process,
  processedAt: row.processed_at,
  progressStep: row.progress_step,
});

export function readMeetingInput(body: unknown, fallback: Partial<MeetingInput> = {}): MeetingInput {
  const record = asRecord(body) ?? {};
  const text = (key: keyof MeetingInput, fallbackText: string): string =>
    key in record ? asString(record[key], "") : fallbackText;
  return {
    title: text("title", fallback.title ?? ""),
    titleConfirmed: "titleConfirmed" in record ? asBool(record.titleConfirmed) : (fallback.titleConfirmed ?? false),
    location: text("location", fallback.location ?? ""),
    meetingDate: text("meetingDate", fallback.meetingDate ?? ""),
    startedAt: "startedAt" in record ? nullableText(record.startedAt) : (fallback.startedAt ?? null),
    endedAt: "endedAt" in record ? nullableText(record.endedAt) : (fallback.endedAt ?? null),
    durationMs: "durationMs" in record ? asInt(record.durationMs) : (fallback.durationMs ?? 0),
    status: "status" in record ? pick(record.status, MEETING_STATUS, "draft") : (fallback.status ?? "draft"),
    transcriptSource:
      "transcriptSource" in record
        ? pick(record.transcriptSource, TRANSCRIPT_SOURCE, "none")
        : (fallback.transcriptSource ?? "none"),
    summary: text("summary", fallback.summary ?? ""),
    conclusion: text("conclusion", fallback.conclusion ?? ""),
    process: text("process", fallback.process ?? ""),
    processedAt: "processedAt" in record ? nullableText(record.processedAt) : (fallback.processedAt ?? null),
    // 向导进度只往前走：面板没带这个字段、或带了一个不认识的值时，沿用库里的现值
    progressStep:
      "progressStep" in record
        ? pick(record.progressStep, PROGRESS_STEP, fallback.progressStep ?? "")
        : (fallback.progressStep ?? ""),
  };
}

export type ParticipantInput = {
  participantId: string | null;
  name: string;
  title: string;
  email: string;
  role: string;
  source: string;
  confirmed: boolean;
};

export function readParticipantInput(value: unknown): ParticipantInput | null {
  const record = asRecord(value);
  if (!record) return null;
  const name = asString(record.name).trim();
  if (!name) return null;
  return {
    participantId: asString(record.participantId).trim() || null,
    name: name.slice(0, 60),
    title: asString(record.title).trim().slice(0, 60),
    email: asString(record.email).trim().slice(0, 120),
    role: pick(record.role, PARTICIPANT_ROLE, "参与者"),
    source: pick(record.source, PARTICIPANT_SOURCE, "邀请"),
    confirmed: asBool(record.confirmed),
  };
}

export type TodoInput = {
  title: string;
  ownerName: string;
  dueAt: string;
  confirmed: boolean;
  source: string;
};

export function readTodoInput(value: unknown): TodoInput | null {
  const record = asRecord(value);
  if (!record) return null;
  const title = asString(record.title).trim();
  if (!title) return null;
  return {
    title: title.slice(0, 300),
    ownerName: asString(record.ownerName).trim().slice(0, 60),
    // 预期时间是自然语言（「本周五」「10 月 9 日前」），只限长度，不改写法
    dueAt: asString(record.dueAt).trim().slice(0, 60),
    confirmed: asBool(record.confirmed),
    source: asString(record.source) === "manual" ? "manual" : "ai",
  };
}

export type SegmentInput = {
  id: string;
  recordingId: string | null;
  startMs: number;
  durationMs: number;
  speakerId: string | null;
  text: string;
  source: string;
};

export function readSegmentInput(value: unknown): SegmentInput | null {
  const record = asRecord(value);
  if (!record) return null;
  const text = asString(record.text);
  if (!text) return null;
  return {
    id: asString(record.id).slice(0, 64),
    recordingId: asString(record.recordingId).trim() || null,
    startMs: Math.max(0, asInt(record.startMs, 0)),
    durationMs: Math.max(0, asInt(record.durationMs, 0)),
    speakerId: asString(record.speakerId).trim() || null,
    text,
    source: pick(record.source, TRANSCRIPT_SOURCE, "asr"),
  };
}

export type StepInput = {
  stepId: string;
  title: string;
  status: string;
  progress: number | null;
  elapsedMs: number;
  output: string;
  result: string;
};

export function readStepInput(value: unknown): StepInput | null {
  const record = asRecord(value);
  if (!record) return null;
  const stepId = asString(record.stepId).trim();
  if (!stepId) return null;
  const rawProgress = record.progress;
  return {
    stepId: stepId.slice(0, 40),
    title: asString(record.title).slice(0, 80),
    status: pick(record.status, STEP_STATUS, "pending"),
    progress: typeof rawProgress === "number" && Number.isFinite(rawProgress) ? rawProgress : null,
    elapsedMs: Math.max(0, asInt(record.elapsedMs, 0)),
    output: asString(record.output).slice(0, 200),
    result: asString(record.result).slice(0, 500),
  };
}

function nullableText(value: unknown): string | null {
  const text = asString(value).trim();
  return text || null;
}

/* ---------------- 发言人（声纹） ---------------- */

export type MeetingSpeakerRow = {
  id: string;
  meeting_id: string;
  label: string;
  display_name: string;
  participant_id: string | null;
  similarity: number | null;
  matched_by: string;
  model: string;
  dim: number;
  embedding: Uint8Array | null;
  segment_count: number;
  duration_ms: number;
  created_at: string;
  updated_at: string;
};

/**
 * 接口里的发言人记录。
 *
 * 声纹向量不外发（只给模型与维度）：匹配与「录入声纹库」都在服务侧完成，
 * 面板拿到的是一份能直接渲染的发言人资料。
 */
export type MeetingSpeakerRecord = {
  id: string;
  label: string;
  displayName: string;
  participantId: string | null;
  similarity: number | null;
  matchedBy: string;
  model: string;
  dim: number;
  hasEmbedding: boolean;
  segmentCount: number;
  durationMs: number;
  createdAt: string;
  updatedAt: string;
};

export const toMeetingSpeaker = (row: MeetingSpeakerRow): MeetingSpeakerRecord => ({
  id: row.id,
  label: row.label,
  displayName: row.display_name,
  participantId: row.participant_id,
  similarity: row.similarity,
  matchedBy: row.matched_by,
  model: row.model,
  dim: row.dim,
  hasEmbedding: Boolean(row.embedding && row.embedding.byteLength),
  segmentCount: row.segment_count,
  durationMs: row.duration_ms,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export type VoiceprintRow = {
  id: string;
  participant_id: string | null;
  name: string;
  model: string;
  dim: number;
  embedding: Uint8Array;
  samples: number;
  source_meeting_id: string | null;
  created_at: string;
  updated_at: string;
};

/** 声纹库条目：跨会议复用，界面上只需要「是谁、几个样本、什么时候学的」。 */
export type VoiceprintRecord = {
  id: string;
  participantId: string | null;
  name: string;
  model: string;
  dim: number;
  samples: number;
  sourceMeetingId: string | null;
  createdAt: string;
  updatedAt: string;
};

export const toVoiceprint = (row: VoiceprintRow): VoiceprintRecord => ({
  id: row.id,
  participantId: row.participant_id,
  name: row.name,
  model: row.model,
  dim: row.dim,
  samples: row.samples,
  sourceMeetingId: row.source_meeting_id,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/** 识别出的声纹：读入时只接受有限数字，并限制长度。 */
export function readEmbedding(value: unknown): number[] | null {
  if (!Array.isArray(value) || !value.length || value.length > MAX_EMBEDDING_DIM) return null;
  const vector: number[] = [];
  for (const item of value) {
    const num = typeof item === "number" ? item : Number(item);
    if (!Number.isFinite(num)) return null;
    vector.push(num);
  }
  return vector;
}

export type SpeakerInput = {
  id: string;
  label: string;
  displayName: string;
  participantId: string | null;
  /** 面板重传已有发言人时带上：不传则保持原值（由服务侧匹配结果决定）。 */
  similarity: number | null;
  matchedBy: string | null;
  model: string;
  embedding: number[] | null;
  segmentCount: number;
  durationMs: number;
};

export function readSpeakerInput(value: unknown): SpeakerInput | null {
  const record = asRecord(value);
  if (!record) return null;
  const label = asString(record.label).trim();
  if (!label) return null;
  const rawSimilarity = record.similarity;
  return {
    id: asString(record.id).slice(0, 64),
    label: label.slice(0, 80),
    displayName: asString(record.displayName).trim().slice(0, 80),
    participantId: nullableText(record.participantId),
    similarity:
      typeof rawSimilarity === "number" && Number.isFinite(rawSimilarity)
        ? Math.max(-1, Math.min(1, rawSimilarity))
        : null,
    matchedBy: record.matchedBy === undefined ? null : pick(record.matchedBy, SPEAKER_MATCHED_BY, "none"),
    model: asString(record.model).trim().slice(0, 60),
    embedding: readEmbedding(record.embedding),
    segmentCount: Math.max(0, asInt(record.segmentCount, 0)),
    durationMs: Math.max(0, asInt(record.durationMs, 0)),
  };
}

export type VoiceprintInput = {
  id: string;
  participantId: string | null;
  name: string;
  model: string;
  embedding: number[];
};

export function readVoiceprintInput(value: unknown): VoiceprintInput | null {
  const record = asRecord(value);
  if (!record) return null;
  const embedding = readEmbedding(record.embedding);
  if (!embedding) return null;
  const model = asString(record.model).trim().slice(0, 60) || "default";
  return {
    id: asString(record.id).slice(0, 64),
    participantId: nullableText(record.participantId),
    name: asString(record.name).trim().slice(0, 80),
    model,
    embedding,
  };
}
