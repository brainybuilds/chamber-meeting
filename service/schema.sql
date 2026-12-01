-- =============================================================================
-- 会议助手 · SQLite 结构 v1
--
-- 设计原则（对应 .codebuddy/rules/05-data.md）：
--   1. 结构化业务数据进数据库，音频等大型文件进文件系统；
--      数据库只保存文件名、类型、大小、路径、创建时间与处理状态。
--   2. 数据模型与界面解耦：字段是业务语义，不照搬页面对象。
--   3. 关系明确：会议 1—N 到会记录 / 录音 / 逐字记录 / 议题 / 处理运行。
--   4. 不重复存储：人只存一份（participants），会议与人的关系单独存
--      （meeting_participants），角色与确认状态属于关系而非人。
--   5. 查询路径都有索引：历史列表、逐字记录按序、到会名单按序。
--
-- 时间统一使用 ISO8601 字符串（UTC），时长/大小用整数毫秒与字节。
-- 布尔用 0/1（SQLite 没有布尔类型）。
-- =============================================================================

-- 会议：一场会的全部基本信息与 AI 结论
CREATE TABLE IF NOT EXISTS meetings (
  id                TEXT    PRIMARY KEY,              -- 会议 id（由面板生成，便于离线写入后重放）
  title             TEXT    NOT NULL DEFAULT '',
  title_confirmed   INTEGER NOT NULL DEFAULT 0,       -- 标题是否已确认（0/1）
  location          TEXT    NOT NULL DEFAULT '',
  meeting_date      TEXT    NOT NULL DEFAULT '',      -- 展示用日期，如「9月27日」
  started_at        TEXT,                             -- 首次录音开始时间
  ended_at          TEXT,                             -- 最后一次录音结束时间
  duration_ms       INTEGER NOT NULL DEFAULT 0,       -- 全部录音时长合计
  status            TEXT    NOT NULL DEFAULT 'draft', -- draft | processing | review | confirmed | archived
  transcript_source TEXT    NOT NULL DEFAULT 'none',  -- none | asr | offline | demo
  summary           TEXT    NOT NULL DEFAULT '',
  conclusion        TEXT    NOT NULL DEFAULT '',
  processed_at      TEXT,                             -- 逐字记录产出时间
  created_at        TEXT    NOT NULL,
  updated_at        TEXT    NOT NULL
);

-- 历史会议列表：按会议日期倒序、同日按创建时间倒序
CREATE INDEX IF NOT EXISTS idx_meetings_list ON meetings (meeting_date DESC, created_at DESC);

-- 人员目录：同名视为同一个人，跨会议复用，避免同一人重复存储
CREATE TABLE IF NOT EXISTS participants (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  title      TEXT NOT NULL DEFAULT '',   -- 职位/所属
  email      TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 到会关系：第二步「确认参与人」的数据（角色、来源、是否确认）
CREATE TABLE IF NOT EXISTS meeting_participants (
  meeting_id     TEXT    NOT NULL REFERENCES meetings (id) ON DELETE CASCADE,
  participant_id TEXT    NOT NULL REFERENCES participants (id) ON DELETE CASCADE,
  role           TEXT    NOT NULL DEFAULT '参与者', -- 主持人 | 记录员 | 参与者 | 客户
  source         TEXT    NOT NULL DEFAULT '邀请',   -- 邀请 | 录音识别 | 手动添加
  confirmed      INTEGER NOT NULL DEFAULT 0,
  seq            INTEGER NOT NULL DEFAULT 0,        -- 名单展示顺序
  created_at     TEXT    NOT NULL,
  updated_at     TEXT    NOT NULL,
  PRIMARY KEY (meeting_id, participant_id)
);

CREATE INDEX IF NOT EXISTS idx_meeting_participants ON meeting_participants (meeting_id, seq);

-- 录音文件：音频本体在文件系统，这里只保存元数据与引用
CREATE TABLE IF NOT EXISTS recordings (
  id          TEXT    PRIMARY KEY,
  meeting_id  TEXT    NOT NULL REFERENCES meetings (id) ON DELETE CASCADE,
  name        TEXT    NOT NULL,
  kind        TEXT    NOT NULL,                 -- recorded（现场录音）| uploaded（上传音频）
  mime_type   TEXT    NOT NULL DEFAULT 'audio/webm',
  size_bytes  INTEGER NOT NULL DEFAULT 0,       -- 真实文件字节数
  duration_ms INTEGER NOT NULL DEFAULT 0,
  file_path   TEXT,                             -- 相对数据目录的路径；上传未完成时为 NULL
  status      TEXT    NOT NULL DEFAULT 'pending', -- pending | uploading | ready | failed
  error       TEXT    NOT NULL DEFAULT '',      -- 失败原因（含文件缺失/损坏）
  seq         INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_recordings_meeting ON recordings (meeting_id, seq);

-- 逐字记录：按段落保存，保留真实时间轴，供第 3/4 步使用
CREATE TABLE IF NOT EXISTS transcript_segments (
  id           TEXT    PRIMARY KEY,
  meeting_id   TEXT    NOT NULL REFERENCES meetings (id) ON DELETE CASCADE,
  recording_id TEXT    REFERENCES recordings (id) ON DELETE SET NULL,
  seq          INTEGER NOT NULL,                -- 会议内顺序
  start_ms     INTEGER NOT NULL DEFAULT 0,      -- 音频内起始位置
  duration_ms  INTEGER NOT NULL DEFAULT 0,
  speaker_id   TEXT    REFERENCES participants (id) ON DELETE SET NULL,
  text         TEXT    NOT NULL,
  source       TEXT    NOT NULL DEFAULT 'asr',  -- asr | offline | demo
  created_at   TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_segments_meeting ON transcript_segments (meeting_id, seq);

-- 议题与待办：由 AI 提取或人工添加，负责人指向人员目录
CREATE TABLE IF NOT EXISTS topics (
  id                   TEXT    PRIMARY KEY,
  meeting_id           TEXT    NOT NULL REFERENCES meetings (id) ON DELETE CASCADE,
  seq                  INTEGER NOT NULL DEFAULT 0,
  title                TEXT    NOT NULL,
  owner_participant_id TEXT    REFERENCES participants (id) ON DELETE SET NULL,
  minutes              INTEGER NOT NULL DEFAULT 0,
  confirmed            INTEGER NOT NULL DEFAULT 0,
  source               TEXT    NOT NULL DEFAULT 'ai', -- ai | manual
  created_at           TEXT    NOT NULL,
  updated_at           TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_topics_meeting ON topics (meeting_id, seq);

-- AI 预处理运行：每次处理的整体结果（重跑会新增一次运行，历史可追溯）
CREATE TABLE IF NOT EXISTS processing_runs (
  id          TEXT    PRIMARY KEY,
  meeting_id  TEXT    NOT NULL REFERENCES meetings (id) ON DELETE CASCADE,
  status      TEXT    NOT NULL DEFAULT 'running', -- running | done | failed
  engine      TEXT    NOT NULL DEFAULT '',        -- 识别服务 / 纪要模型标识
  elapsed_ms  INTEGER NOT NULL DEFAULT 0,
  started_at  TEXT    NOT NULL,
  finished_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_runs_meeting ON processing_runs (meeting_id, started_at DESC);

-- AI 预处理步骤：每一步的真实状态、进度、耗时与结论（界面进度即来自这里）
CREATE TABLE IF NOT EXISTS processing_steps (
  id         TEXT    PRIMARY KEY,
  run_id     TEXT    NOT NULL REFERENCES processing_runs (id) ON DELETE CASCADE,
  step_id    TEXT    NOT NULL,                 -- collect | decode | vad | asr | ...
  title      TEXT    NOT NULL,
  status     TEXT    NOT NULL,                 -- pending | running | done | skipped | failed
  progress   REAL,                             -- 0~1；无法量化的步骤为 NULL
  elapsed_ms INTEGER NOT NULL DEFAULT 0,
  output     TEXT    NOT NULL DEFAULT '',
  result     TEXT    NOT NULL DEFAULT '',
  seq        INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_steps_run ON processing_steps (run_id, seq);
