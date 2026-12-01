-- =============================================================================
-- 会议助手 · SQLite 结构 v2：发言人识别与声纹库
--
-- 新增两张表，沿用 v1 的设计原则（人只存一份、关系单独存、只存结构化数据）：
--   1. meeting_speakers   —— 某场会议里识别出的发言人聚类（含声纹向量），
--      供第二步「确认参与人」展示与人工改派；向量留在会议侧，便于事后复核
--      与「把这段声音录进声纹库」。
--   2. speaker_voiceprints —— 跨会议复用的声纹库，按人员目录（participants）
--      归档：同一个人在不同会议上识别出的声纹取平均，越用越准。
--
-- 声纹向量以 Float32 小端字节保存（BLOB），维度记在 dim 里；比较前统一单位化。
-- =============================================================================

-- 会议内的发言人：一次识别（diarization）产生若干聚类，每个聚类一行
CREATE TABLE IF NOT EXISTS meeting_speakers (
  id             TEXT PRIMARY KEY,
  meeting_id     TEXT NOT NULL REFERENCES meetings (id) ON DELETE CASCADE,
  label          TEXT NOT NULL,                 -- 识别服务给出的聚类标签，如 SPEAKER_00
  display_name   TEXT NOT NULL DEFAULT '',      -- 界面展示名：匹配到的姓名或「发言人 1」
  participant_id TEXT REFERENCES participants (id) ON DELETE SET NULL,
  similarity     REAL,                          -- 与声纹库最佳匹配的余弦相似度；无匹配为 NULL
  matched_by     TEXT NOT NULL DEFAULT 'none',  -- auto（声纹自动匹配）| manual（人工指定）| none
  model          TEXT NOT NULL DEFAULT '',      -- 声纹模型标识（向量化服务给出的模型名）
  dim            INTEGER NOT NULL DEFAULT 0,    -- 向量维度
  embedding      BLOB,                          -- Float32 小端；未提供声纹时为 NULL
  segment_count  INTEGER NOT NULL DEFAULT 0,    -- 该发言人占用的逐字记录段数
  duration_ms    INTEGER NOT NULL DEFAULT 0,    -- 该发言人累计说话时长
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);

-- 一场会议里按标签唯一；重复写入按标签更新（重跑识别不会堆重复行）
CREATE UNIQUE INDEX IF NOT EXISTS idx_meeting_speakers_label ON meeting_speakers (meeting_id, label);

-- 发言人的逐字记录按 speaker_id 反查：确认页与导出都走这条路径
CREATE INDEX IF NOT EXISTS idx_segments_speaker ON transcript_segments (meeting_id, speaker_id);

-- 声纹库：一个人在一个模型下一份平均声纹
CREATE TABLE IF NOT EXISTS speaker_voiceprints (
  id                TEXT PRIMARY KEY,
  participant_id    TEXT REFERENCES participants (id) ON DELETE CASCADE,
  name              TEXT NOT NULL DEFAULT '',   -- 冗余姓名：人员被删除后仍能显示这份声纹属于谁
  model             TEXT NOT NULL,              -- 声纹模型标识（向量化服务给出的模型名）
  dim               INTEGER NOT NULL,           -- 向量维度
  embedding         BLOB NOT NULL,              -- Float32 小端，已单位化
  samples           INTEGER NOT NULL DEFAULT 1, -- 累计学习到的样本数（多会议取平均）
  source_meeting_id TEXT,                       -- 最近一次学习来自哪场会议
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);

-- 同一人 + 同一模型只保留一份（participant_id 为空的行不受约束）
CREATE UNIQUE INDEX IF NOT EXISTS idx_voiceprints_person ON speaker_voiceprints (participant_id, model);
