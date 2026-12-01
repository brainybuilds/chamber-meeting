import schemaV1 from "./schema.sql";
import schemaV2 from "./schema-v2.sql";
import schemaV3 from "./schema-v3.sql";
import schemaV4 from "./schema-v4.sql";

/**
 * 数据库迁移。
 *
 * 每次结构变更追加一条，绝不修改已发布过的迁移内容：
 * 已安装的库只按 version 递增补齐差异。
 */
export type Migration = {
  version: number;
  name: string;
  sql: string;
};

export const MIGRATIONS: readonly Migration[] = [
  { version: 1, name: "initial-schema", sql: schemaV1 },
  { version: 2, name: "speakers-and-voiceprints", sql: schemaV2 },
  { version: 3, name: "meeting-process-and-todos", sql: schemaV3 },
  { version: 4, name: "meeting-progress-step", sql: schemaV4 },
];
