import type { ServiceContext } from "../context";
import { requireDb } from "../context";
import { insertRun, latestRun } from "../store";
import { asArray, asInt, asRecord, asString, assertId, newId, pick } from "../values";
import { RUN_STATUS, readStepInput, toRun } from "../types";
import { writableMeeting } from "./common";

/** 写入一次 AI 预处理的结果：整体状态 + 每一步的真实进度与结论。 */
export function postRunHandler(ctx: ServiceContext, rawId: string, body: unknown): unknown {
  const db = requireDb(ctx);
  const id = assertId(rawId, "会议 id");
  writableMeeting(db, id);
  const record = asRecord(body) ?? {};
  const runId = asString(record.runId).trim() || newId("run");
  const startedAt = asString(record.startedAt).trim() || new Date().toISOString();
  const finishedAt = asString(record.finishedAt).trim() || null;
  const steps = asArray(record.steps)
    .map(readStepInput)
    .filter((step) => step !== null);
  insertRun(
    db,
    id,
    {
      id: assertId(runId, "运行 id"),
      status: pick(record.status, RUN_STATUS, "done"),
      engine: asString(record.engine).slice(0, 120),
      elapsedMs: Math.max(0, asInt(record.elapsedMs, 0)),
      startedAt,
      finishedAt,
    },
    steps,
  );
  const run = latestRun(db, id);
  return { run: run ? toRun(run.run, run.steps) : null };
}
