-- =============================================================================
-- 会议助手 · SQLite 结构 v3：会议过程与待办事项
--
-- 两处调整，沿用 v1 的设计原则（字段是业务语义、关系明确、必要索引）：
--
--   1. meetings.process —— AI 归纳的「会议过程」正文，与摘要、关键结论并列，
--      是「确认会议内容」里可以人工校对的一等字段。
--   2. topics → todos   —— 「议题清单」改为「待办事项」：会上需要后续处理的事项，
--      记事项内容、待办人与预期时间。原来的 minutes（预计时长，整数）在新的
--      语义下不再成立，改为 due_at（预期完成时间，文本，如「本周五」「10 月 9 日前」）——
--      预期时间多为口语表述，存文本才能原样保留模型与人工的写法。
--
-- 历史数据整体迁移：已有的议题按待办保留，预期时间留空（等人工补充或重新抽取）。
-- =============================================================================

ALTER TABLE meetings ADD COLUMN process TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS todos (
  id                   TEXT PRIMARY KEY,
  meeting_id           TEXT NOT NULL REFERENCES meetings (id) ON DELETE CASCADE,
  seq                  INTEGER NOT NULL DEFAULT 0,
  title                TEXT NOT NULL,
  owner_participant_id TEXT REFERENCES participants (id) ON DELETE SET NULL,
  due_at               TEXT NOT NULL DEFAULT '',   -- 预期时间，原样保留自然语言表述
  confirmed            INTEGER NOT NULL DEFAULT 0,
  source               TEXT NOT NULL DEFAULT 'ai', -- ai | manual
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_todos_meeting ON todos (meeting_id, seq);

INSERT INTO todos (id, meeting_id, seq, title, owner_participant_id, due_at, confirmed, source, created_at, updated_at)
SELECT id, meeting_id, seq, title, owner_participant_id, '', confirmed, source, created_at, updated_at
  FROM topics;

DROP TABLE topics;
