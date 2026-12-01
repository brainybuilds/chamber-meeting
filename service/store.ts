import type { Database } from "./db";
import type {
  MeetingInput,
  MeetingListItem,
  MeetingParticipantRow,
  MeetingRow,
  MeetingSpeakerRow,
  ParticipantInput,
  RecordingRow,
  RunRow,
  SegmentInput,
  SegmentRow,
  SpeakerInput,
  StepInput,
  StepRow,
  TodoInput,
  TodoRow,
  VoiceprintInput,
  VoiceprintRow,
} from "./types";
import { nowIso, newId, toBit } from "./values";

/**
 * 数据访问：所有 SQL 都集中在这里。
 *
 * 处理函数只做请求校验与响应组装，不写 SQL；
 * 事务边界由这里控制，保证「全量替换名单」这类操作要么整体成功要么整体回滚。
 */

/* ---------------- 会议 ---------------- */

export const MEETING_COLUMNS = `id, title, title_confirmed, location, meeting_date, started_at, ended_at,
  duration_ms, status, transcript_source, summary, conclusion, process, processed_at, progress_step, created_at, updated_at`;

export function getMeeting(db: Database, id: string): MeetingRow | null {
  return db.get<MeetingRow>(`SELECT ${MEETING_COLUMNS} FROM meetings WHERE id = ?`, [id]) ?? null;
}

export function listMeetings(db: Database, limit: number): MeetingListItem[] {
  return db.all<MeetingListItem>(
    `SELECT m.id                AS id,
            m.title             AS title,
            m.meeting_date      AS meetingDate,
            m.location          AS location,
            m.duration_ms       AS durationMs,
            m.status            AS status,
            m.transcript_source AS transcriptSource,
            m.progress_step     AS progressStep,
            m.created_at        AS createdAt,
            m.updated_at        AS updatedAt,
            (SELECT COUNT(*) FROM meeting_participants p WHERE p.meeting_id = m.id) AS participantCount,
            (SELECT COUNT(*) FROM todos t WHERE t.meeting_id = m.id)                 AS todoCount,
            (SELECT COUNT(*) FROM recordings r WHERE r.meeting_id = m.id)            AS recordingCount
       FROM meetings m
      ORDER BY m.meeting_date DESC, m.created_at DESC
      LIMIT ?`,
    [limit],
  );
}

/**
 * 保证会议行存在。
 *
 * 子资源（名单、逐字记录、待办、处理记录、录音）都通过外键挂在会议上，
 * 而面板可能先写子资源再补会议信息（例如录音页只加了参与人还没录），
 * 因此写入前统一补齐空会议行；读取仍然要求会议真实存在。
 */
export function ensureMeeting(db: Database, id: string): MeetingRow {
  const existing = getMeeting(db, id);
  if (existing) return existing;
  const now = nowIso();
  db.run(
    `INSERT INTO meetings (id, title, title_confirmed, location, meeting_date, duration_ms, status,
                           transcript_source, summary, conclusion, created_at, updated_at)
     VALUES (?, '', 0, '', '', 0, 'draft', 'none', '', '', ?, ?)`,
    [id, now, now],
  );
  const created = getMeeting(db, id);
  if (!created) throw new Error("会议行创建失败");
  return created;
}

export function upsertMeeting(db: Database, id: string, input: MeetingInput): MeetingRow {
  const now = nowIso();
  const existing = getMeeting(db, id);
  const params = [
    input.title,
    toBit(input.titleConfirmed),
    input.location,
    input.meetingDate,
    input.startedAt,
    input.endedAt,
    input.durationMs,
    input.status,
    input.transcriptSource,
    input.summary,
    input.conclusion,
    input.process,
    input.processedAt,
    input.progressStep,
  ];
  if (!existing) {
    db.run(
      `INSERT INTO meetings (title, title_confirmed, location, meeting_date, started_at, ended_at, duration_ms,
                            status, transcript_source, summary, conclusion, process, processed_at, progress_step,
                            id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [...params, id, now, now],
    );
  } else {
    db.run(
      `UPDATE meetings
          SET title = ?, title_confirmed = ?, location = ?, meeting_date = ?, started_at = ?, ended_at = ?,
              duration_ms = ?, status = ?, transcript_source = ?, summary = ?, conclusion = ?, process = ?,
              processed_at = ?, progress_step = ?, updated_at = ?
        WHERE id = ?`,
      [...params, now, id],
    );
  }
  const row = getMeeting(db, id);
  if (!row) throw new Error("会议写入后读取失败");
  return row;
}

/**
 * 删除会议及其全部子数据，返回需要一并删除的录音文件相对路径。
 *
 * **人员目录与声纹库不跟着删**：它们跨会议复用，是长期资产。
 *
 * 会议侧的子数据（名单关系 meeting_participants、发言人 meeting_speakers、
 * 逐字记录、待办、录音）都由外键 `ON DELETE CASCADE` 一并清掉；
 * 但 `speaker_voiceprints.participant_id` 挂在人员目录上、也是级联删除，
 * 所以以前那句「清掉不再被任何会议引用的人」会顺带把这个人学会的声纹一起删掉，
 * 下次同一人再参会又得从头认一遍。这里只解除这场会议与人的关系：
 * 人留在人员目录里，声纹留在声纹库里。
 * 要清掉某个人的声纹，走「确认参与人 → 声纹库」里的删除按钮（DELETE /speakers/voiceprints/:id）。
 */
export function deleteMeeting(db: Database, id: string): string[] {
  const files = db.all<{ file_path: string | null }>(
    "SELECT file_path FROM recordings WHERE meeting_id = ? AND file_path IS NOT NULL",
    [id],
  );
  db.run("DELETE FROM meetings WHERE id = ?", [id]);
  return files.map((row) => row.file_path).filter((path): path is string => path !== null);
}

/* ---------------- 到会名单 ---------------- */

export function listParticipants(db: Database, meetingId: string): MeetingParticipantRow[] {
  return db.all<MeetingParticipantRow>(
    `SELECT mp.meeting_id, mp.participant_id, mp.role, mp.source, mp.confirmed, mp.seq,
            p.name, p.title, p.email
       FROM meeting_participants mp
       JOIN participants p ON p.id = mp.participant_id
      WHERE mp.meeting_id = ?
      ORDER BY mp.seq ASC, p.name ASC`,
    [meetingId],
  );
}

/**
 * 目录里按 id 或姓名找到人；找不到就新建。
 *
 * 目录里姓名唯一，所以改姓名分两种：
 *   1. 新名字还没人用：就地改这个人的姓名，身份（id）保持不变——逐字记录的发言人、
 *      待办人等引用都还指着它，不必动；
 *   2. 新名字已经属于别人：以那个同名的人为准（同一场会议里两行会合并成一行），
 *      否则会撞上姓名的唯一约束。
 *
 * 职位与邮箱只在本次提供了非空值时才覆盖：同一场会议留空的字段
 * 不应把另一场会议补齐的信息清掉。
 */
function ensurePerson(db: Database, id: string | null, name: string, title: string, email: string): string {
  const now = nowIso();
  const byId = id
    ? db.get<{ id: string; name: string }>("SELECT id, name FROM participants WHERE id = ?", [id])
    : undefined;
  const nameOwner = db.get<{ id: string }>("SELECT id FROM participants WHERE name = ?", [name]);
  const update = (personId: string): void => {
    db.run(
      `UPDATE participants
          SET title = CASE WHEN ? <> '' THEN ? ELSE title END,
              email = CASE WHEN ? <> '' THEN ? ELSE email END,
              updated_at = ?
        WHERE id = ?`,
      [title, title, email, email, now, personId],
    );
  };
  if (byId && byId.name !== name && (!nameOwner || nameOwner.id === byId.id)) {
    db.run(`UPDATE participants SET name = ?, updated_at = ? WHERE id = ?`, [name, now, byId.id]);
    update(byId.id);
    return byId.id;
  }
  const byName = nameOwner ?? byId;
  if (byName) {
    update(byName.id);
    return byName.id;
  }
  const created = newId("pe");
  db.run(`INSERT INTO participants (id, name, title, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`, [
    created,
    name,
    title,
    email,
    now,
    now,
  ]);
  return created;
}

/**
 * 把一个人挂到这场会议上，不动其余名单（找不到就新建人）。
 *
 * 「录音识别」这类增量补充走这里：声纹自动匹配到的人、识别出的「发言人 N」
 * 都是这样进名单的，等用户在第二步确认或改派。
 */
export function attachParticipant(
  db: Database,
  meetingId: string,
  input: { name: string; title?: string; role?: string; source: string; confirmed?: boolean },
): { participantId: string; created: boolean } {
  const now = nowIso();
  const before = db.get<{ id: string }>("SELECT id FROM participants WHERE name = ?", [input.name]);
  const personId = ensurePerson(db, null, input.name, input.title ?? "", "");
  const max =
    db.get<{ seq: number | null }>("SELECT MAX(seq) AS seq FROM meeting_participants WHERE meeting_id = ?", [meetingId]) ??
    { seq: null };
  db.run(
    `INSERT INTO meeting_participants (meeting_id, participant_id, role, source, confirmed, seq, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (meeting_id, participant_id) DO UPDATE SET
       source = excluded.source, updated_at = excluded.updated_at`,
    [
      meetingId,
      personId,
      input.role ?? "参与者",
      input.source,
      toBit(input.confirmed ?? false),
      (max.seq ?? -1) + 1,
      now,
      now,
    ],
  );
  return { participantId: personId, created: !before };
}

/** 全量替换到会名单：先清空关系再按顺序写入，人的目录信息复用。 */
export function replaceParticipants(
  db: Database,
  meetingId: string,
  inputs: readonly { input: ParticipantInput; seq: number }[],
): MeetingParticipantRow[] {
  db.transaction(() => {
    db.run("DELETE FROM meeting_participants WHERE meeting_id = ?", [meetingId]);
    const now = nowIso();
    for (const { input, seq } of inputs) {
      const personId = ensurePerson(db, input.participantId, input.name, input.title, input.email);
      db.run(
        `INSERT INTO meeting_participants (meeting_id, participant_id, role, source, confirmed, seq, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (meeting_id, participant_id) DO UPDATE SET
           role = excluded.role, source = excluded.source, confirmed = excluded.confirmed,
           seq = MIN(meeting_participants.seq, excluded.seq), updated_at = excluded.updated_at`,
        [meetingId, personId, input.role, input.source, toBit(input.confirmed), seq, now, now],
      );
    }
  });
  return listParticipants(db, meetingId);
}

/* ---------------- 录音 ---------------- */

export function listRecordings(db: Database, meetingId: string): RecordingRow[] {
  return db.all<RecordingRow>(
    `SELECT id, meeting_id, name, kind, mime_type, size_bytes, duration_ms, file_path, status, error, seq, created_at, updated_at
       FROM recordings WHERE meeting_id = ? ORDER BY seq ASC, created_at ASC`,
    [meetingId],
  );
}

export function getRecording(db: Database, id: string): RecordingRow | null {
  return (
    db.get<RecordingRow>(
      `SELECT id, meeting_id, name, kind, mime_type, size_bytes, duration_ms, file_path, status, error, seq, created_at, updated_at
         FROM recordings WHERE id = ?`,
      [id],
    ) ?? null
  );
}

export function createRecording(
  db: Database,
  meetingId: string,
  input: { id: string; name: string; kind: string; mimeType: string; durationMs: number; sizeBytes: number },
): RecordingRow {
  const now = nowIso();
  const seq = (db.get<{ next: number }>(
    "SELECT COALESCE(MAX(seq), -1) + 1 AS next FROM recordings WHERE meeting_id = ?",
    [meetingId],
  ) ?? { next: 0 }).next;
  db.run(
    `INSERT INTO recordings (id, meeting_id, name, kind, mime_type, size_bytes, duration_ms, file_path, status, error, seq, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'uploading', '', ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       name = excluded.name, kind = excluded.kind, mime_type = excluded.mime_type,
       duration_ms = excluded.duration_ms, size_bytes = excluded.size_bytes,
       status = 'uploading', error = '', updated_at = excluded.updated_at`,
    [input.id, meetingId, input.name, input.kind, input.mimeType, input.sizeBytes, input.durationMs, seq, now, now],
  );
  const row = getRecording(db, input.id);
  if (!row) throw new Error("录音记录写入后读取失败");
  return row;
}

export function updateRecording(
  db: Database,
  id: string,
  patch: { sizeBytes?: number; status?: string; error?: string; filePath?: string | null; durationMs?: number },
): void {
  const current = getRecording(db, id);
  if (!current) throw new Error("录音记录不存在");
  db.run(
    `UPDATE recordings SET size_bytes = ?, status = ?, error = ?, file_path = ?, duration_ms = ?, updated_at = ? WHERE id = ?`,
    [
      patch.sizeBytes ?? current.size_bytes,
      patch.status ?? current.status,
      patch.error ?? current.error,
      patch.filePath === undefined ? current.file_path : patch.filePath,
      patch.durationMs ?? current.duration_ms,
      nowIso(),
      id,
    ],
  );
}

export function deleteRecording(db: Database, id: string): void {
  db.run("DELETE FROM recordings WHERE id = ?", [id]);
}

/* ---------------- 逐字记录 ---------------- */

export function countSegments(db: Database, meetingId: string): number {
  return (db.get<{ total: number }>("SELECT COUNT(*) AS total FROM transcript_segments WHERE meeting_id = ?", [meetingId]) ?? {
    total: 0,
  }).total;
}

export function listSegments(db: Database, meetingId: string, offset: number, limit: number): SegmentRow[] {
  return db.all<SegmentRow>(
    `SELECT id, meeting_id, recording_id, seq, start_ms, duration_ms, speaker_id, text, source, created_at
       FROM transcript_segments WHERE meeting_id = ? ORDER BY seq ASC LIMIT ? OFFSET ?`,
    [meetingId, limit, offset],
  );
}

export function deleteSegments(db: Database, meetingId: string): number {
  const removed = countSegments(db, meetingId);
  db.run("DELETE FROM transcript_segments WHERE meeting_id = ?", [meetingId]);
  return removed;
}

/** 追加一批逐字记录；startSeq 由面板给出，保证批次之间顺序稳定。 */
export function insertSegments(
  db: Database,
  meetingId: string,
  inputs: readonly SegmentInput[],
  startSeq: number,
): number {
  const now = nowIso();
  db.transaction(() => {
    inputs.forEach((input, index) => {
      db.run(
        `INSERT INTO transcript_segments (id, meeting_id, recording_id, seq, start_ms, duration_ms, speaker_id, text, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           seq = excluded.seq, start_ms = excluded.start_ms, duration_ms = excluded.duration_ms,
           speaker_id = excluded.speaker_id, text = excluded.text, source = excluded.source`,
        [
          input.id || newId("sg"),
          meetingId,
          input.recordingId,
          startSeq + index,
          input.startMs,
          input.durationMs,
          input.speakerId,
          input.text,
          input.source,
          now,
        ],
      );
    });
  });
  return countSegments(db, meetingId);
}

/* ---------------- 待办事项 ---------------- */

export function listTodos(db: Database, meetingId: string): { row: TodoRow; ownerName: string | null }[] {
  const rows = db.all<TodoRow & { owner_name: string | null }>(
    `SELECT t.id, t.meeting_id, t.seq, t.title, t.owner_participant_id, t.due_at, t.confirmed, t.source,
            t.created_at, t.updated_at, p.name AS owner_name
       FROM todos t
       LEFT JOIN participants p ON p.id = t.owner_participant_id
      WHERE t.meeting_id = ?
      ORDER BY t.seq ASC, t.created_at ASC`,
    [meetingId],
  );
  return rows.map((row) => ({ row, ownerName: row.owner_name }));
}

/** 全量替换待办事项；待办人按姓名解析到人员目录，找不到就留空。 */
export function replaceTodos(db: Database, meetingId: string, inputs: readonly TodoInput[]): void {
  db.transaction(() => {
    db.run("DELETE FROM todos WHERE meeting_id = ?", [meetingId]);
    const now = nowIso();
    inputs.forEach((input, index) => {
      const owner = input.ownerName
        ? db.get<{ id: string }>("SELECT id FROM participants WHERE name = ?", [input.ownerName])
        : undefined;
      db.run(
        `INSERT INTO todos (id, meeting_id, seq, title, owner_participant_id, due_at, confirmed, source, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newId("td"),
          meetingId,
          index,
          input.title,
          owner?.id ?? null,
          input.dueAt,
          toBit(input.confirmed),
          input.source,
          now,
          now,
        ],
      );
    });
  });
}

/* ---------------- AI 预处理运行 ---------------- */

export function insertRun(
  db: Database,
  meetingId: string,
  run: { id: string; status: string; engine: string; elapsedMs: number; startedAt: string; finishedAt: string | null },
  steps: readonly StepInput[],
): void {
  db.transaction(() => {
    db.run(
      `INSERT INTO processing_runs (id, meeting_id, status, engine, elapsed_ms, started_at, finished_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         status = excluded.status, engine = excluded.engine, elapsed_ms = excluded.elapsed_ms,
         finished_at = excluded.finished_at`,
      [run.id, meetingId, run.status, run.engine, run.elapsedMs, run.startedAt, run.finishedAt],
    );
    db.run("DELETE FROM processing_steps WHERE run_id = ?", [run.id]);
    const now = nowIso();
    steps.forEach((step, index) => {
      db.run(
        `INSERT INTO processing_steps (id, run_id, step_id, title, status, progress, elapsed_ms, output, result, seq, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newId("st"),
          run.id,
          step.stepId,
          step.title,
          step.status,
          step.progress,
          step.elapsedMs,
          step.output,
          step.result,
          index,
          now,
        ],
      );
    });
  });
}

export function latestRun(db: Database, meetingId: string): { run: RunRow; steps: StepRow[] } | null {
  const run = db.get<RunRow>(
    `SELECT id, meeting_id, status, engine, elapsed_ms, started_at, finished_at
       FROM processing_runs WHERE meeting_id = ? ORDER BY started_at DESC LIMIT 1`,
    [meetingId],
  );
  if (!run) return null;
  const steps = db.all<StepRow>(
    `SELECT id, run_id, step_id, title, status, progress, elapsed_ms, output, result, seq, updated_at
       FROM processing_steps WHERE run_id = ? ORDER BY seq ASC`,
    [run.id],
  );
  return { run, steps };
}

/* ---------------- 统计 ---------------- */

export function counts(db: Database): { meetings: number; recordings: number; participants: number; segments: number } {
  const read = (table: string): number =>
    (db.get<{ total: number }>(`SELECT COUNT(*) AS total FROM ${table}`) ?? { total: 0 }).total;
  return {
    meetings: read("meetings"),
    recordings: read("recordings"),
    participants: read("participants"),
    segments: read("transcript_segments"),
  };
}

/* ---------------- 发言人（会议内） ---------------- */

const SPEAKER_COLUMNS = `id, meeting_id, label, display_name, participant_id, similarity, matched_by,
  model, dim, embedding, segment_count, duration_ms, created_at, updated_at`;

export function listMeetingSpeakers(db: Database, meetingId: string): MeetingSpeakerRow[] {
  return db.all<MeetingSpeakerRow>(
    `SELECT ${SPEAKER_COLUMNS} FROM meeting_speakers WHERE meeting_id = ? ORDER BY label ASC`,
    [meetingId],
  );
}

export function getMeetingSpeaker(db: Database, id: string): MeetingSpeakerRow | null {
  return db.get<MeetingSpeakerRow>(`SELECT ${SPEAKER_COLUMNS} FROM meeting_speakers WHERE id = ?`, [id]) ?? null;
}

/**
 * 丢掉这次不再出现的发言人，返回删除的行数。
 *
 * 重新分离会换掉整套标签（识别服务那版是 `A` / `SPEAKER_00`，本地声纹聚类那版是
 * `发言人 N`），不清理的话名单里会新旧并存：一次两人对话能列出三位发言人。
 */
export function dropMeetingSpeakers(db: Database, meetingId: string, keep: readonly string[]): number {
  const labels = new Set(keep);
  const stale = listMeetingSpeakers(db, meetingId).filter((row) => !labels.has(row.label));
  if (!stale.length) return 0;
  db.transaction(() => {
    for (const row of stale) db.run("DELETE FROM meeting_speakers WHERE id = ?", [row.id]);
  });
  return stale.length;
}

/**
 * 写入一场会议的发言人聚类，按标签 upsert。
 *
 * `match` 由调用方给出（服务侧已经用声纹库算过）：只有人工改派的字段才覆盖
 * 已有行的人工结果——重跑识别不该把用户手动指定的人冲掉。
 */
export function upsertMeetingSpeakers(
  db: Database,
  meetingId: string,
  inputs: readonly SpeakerInput[],
  match: (label: string) => { participantId: string | null; similarity: number | null; matchedBy: string } | null,
): MeetingSpeakerRow[] {
  const now = nowIso();
  db.transaction(() => {
    for (const input of inputs) {
      const existing = db.get<MeetingSpeakerRow>(
        `SELECT ${SPEAKER_COLUMNS} FROM meeting_speakers WHERE meeting_id = ? AND label = ?`,
        [meetingId, input.label],
      );
      // 人工指定过的发言人保持人工结果，只有识别结果自身更新（时长/段数/向量）
      const manual = existing && existing.matched_by === "manual";
      const decided = manual
        ? {
            participantId: existing.participant_id,
            similarity: existing.similarity,
            matchedBy: "manual",
          }
        : input.matchedBy === null
          ? match(input.label)
          : { participantId: input.participantId, similarity: input.similarity, matchedBy: input.matchedBy };
      const resolved = decided ?? { participantId: null, similarity: null, matchedBy: "none" };
      const embedding = input.embedding ? Buffer.from(new Float32Array(input.embedding).buffer) : existing?.embedding ?? null;
      const id = input.id || existing?.id || newId("spk");
      const displayName = manual
        ? existing.display_name
        : input.displayName || existing?.display_name || input.label;
      db.run(
        `INSERT INTO meeting_speakers (id, meeting_id, label, display_name, participant_id, similarity, matched_by,
                                       model, dim, embedding, segment_count, duration_ms, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (meeting_id, label) DO UPDATE SET
           display_name = excluded.display_name, participant_id = excluded.participant_id,
           similarity = excluded.similarity, matched_by = excluded.matched_by, model = excluded.model,
           dim = excluded.dim, embedding = excluded.embedding, segment_count = excluded.segment_count,
           duration_ms = excluded.duration_ms, updated_at = excluded.updated_at`,
        [
          id,
          meetingId,
          input.label,
          displayName,
          resolved.participantId,
          resolved.similarity,
          resolved.matchedBy,
          input.model,
          input.embedding ? input.embedding.length : existing?.dim ?? 0,
          embedding,
          input.segmentCount,
          input.durationMs,
          existing?.created_at ?? now,
          now,
        ],
      );
    }
  });
  return listMeetingSpeakers(db, meetingId);
}

/** 人工把某个发言人指给某人（或改回未指定）：只动这一行。 */
export function assignMeetingSpeaker(
  db: Database,
  id: string,
  next: { participantId: string | null; displayName: string; similarity: number | null },
): MeetingSpeakerRow | null {
  db.run(
    `UPDATE meeting_speakers SET participant_id = ?, display_name = ?, similarity = ?, matched_by = ?, updated_at = ?
      WHERE id = ?`,
    [next.participantId, next.displayName, next.similarity, next.participantId ? "manual" : "none", nowIso(), id],
  );
  return getMeetingSpeaker(db, id);
}

/* ---------------- 声纹库 ---------------- */

const VOICEPRINT_COLUMNS = `id, participant_id, name, model, dim, embedding, samples, source_meeting_id, created_at, updated_at`;

export function listVoiceprints(db: Database): VoiceprintRow[] {
  return db.all<VoiceprintRow>(`SELECT ${VOICEPRINT_COLUMNS} FROM speaker_voiceprints ORDER BY updated_at DESC`);
}

export function getVoiceprint(db: Database, id: string): VoiceprintRow | null {
  return db.get<VoiceprintRow>(`SELECT ${VOICEPRINT_COLUMNS} FROM speaker_voiceprints WHERE id = ?`, [id]) ?? null;
}

export function findVoiceprint(
  db: Database,
  participantId: string,
  model: string,
): VoiceprintRow | null {
  return (
    db.get<VoiceprintRow>(
      `SELECT ${VOICEPRINT_COLUMNS} FROM speaker_voiceprints WHERE participant_id = ? AND model = ?`,
      [participantId, model],
    ) ?? null
  );
}

/** 写入/更新一份声纹：同一个人同一个模型只保留一份。 */
export function upsertVoiceprint(db: Database, input: VoiceprintInput & { samples: number; sourceMeetingId: string | null }): VoiceprintRow {
  const now = nowIso();
  const existing = input.participantId ? findVoiceprint(db, input.participantId, input.model) : null;
  const id = existing?.id ?? (input.id || newId("vp"));
  const dim = input.embedding.length;
  const embedding = Buffer.from(new Float32Array(input.embedding).buffer);
  db.run(
    `INSERT INTO speaker_voiceprints (id, participant_id, name, model, dim, embedding, samples, source_meeting_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       participant_id = excluded.participant_id, name = excluded.name, model = excluded.model,
       dim = excluded.dim, embedding = excluded.embedding, samples = excluded.samples,
       source_meeting_id = excluded.source_meeting_id, updated_at = excluded.updated_at`,
    [
      id,
      input.participantId,
      input.name,
      input.model,
      dim,
      embedding,
      input.samples,
      input.sourceMeetingId,
      existing?.created_at ?? now,
      now,
    ],
  );
  const row = getVoiceprint(db, id);
  if (!row) throw new Error("声纹写入后读取失败");
  return row;
}

export function deleteVoiceprint(db: Database, id: string): boolean {
  const exists = getVoiceprint(db, id);
  if (!exists) return false;
  db.run("DELETE FROM speaker_voiceprints WHERE id = ?", [id]);
  return true;
}
