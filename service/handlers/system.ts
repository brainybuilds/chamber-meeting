import type { ServiceContext } from "../context";
import { HttpError } from "../http";
import { invalidateSystemStt, systemSttSnapshot } from "../openchamber-stt";
import { standalonePanelUrl } from "../panel";
import { picStatus } from "../pic";
import { LLM_SOURCES, PROMPT_KINDS } from "../settings";
import { directorySize, fileSize } from "../runtime";
import { counts } from "../store";
import { activeUploads } from "../uploads";

/** 宿主用它判断服务是否就绪：只要进程活着就回 200。 */
export const health = (): { ok: true } => ({ ok: true });

/**
 * 独立访问信息。
 *
 * 扩展面板拿它展示/打开「可读写本地数据库」的独立访问地址；
 * 地址不含令牌，令牌在服务托管页面时注入到页面里。
 */
export function access(ctx: ServiceContext): unknown {
  const origin = `http://127.0.0.1:${ctx.env.port}`;
  return {
    port: ctx.env.port,
    origin,
    panelUrl: standalonePanelUrl(ctx.env),
    dataDir: ctx.env.dataDir,
    dbPath: ctx.env.dbPath,
    sqliteAvailable: ctx.db !== null,
    /**
     * 用户用自建 web 服务（如 `python -m http.server 8000`）托管 panel/ 目录时，
     * 把这段参数拼到面板地址后面打开一次即可完成接入。
     * 该接口本身需要已授权通道，因此令牌不会泄漏给未授权的调用者。
     */
    attachQuery: `?base=${encodeURIComponent(origin)}&token=${encodeURIComponent(ctx.env.token)}`,
    /** 固定端口上的地址与是否监听成功：面板可以长期用这个地址。 */
    localPanelUrl: localPanelUrl(ctx),
    localPortBound: ctx.localPortBound,
  };
}

/** 固定的本地服务地址：面板由用户自己的 web 服务托管时也能用它自动找到服务。 */
const localPanelUrl = (ctx: ServiceContext): string => `http://127.0.0.1:${ctx.env.localPort}/panel/index.html`;

/** 服务配置读取。 */
export function getSettings(ctx: ServiceContext): unknown {
  return {
    allowLocalOrigins: ctx.settings.allowLocalOrigins,
    micRecorder: ctx.settings.micRecorder,
    micDevice: ctx.settings.micDevice,
    // 纪要模型与提示词是「后台初始化参数」：面板读它做可视化调整，服务调用时用它。
    // 提示词分段按 PROMPT_KINDS 整体摊开：以后再加一段（如「会议过程」）不必回来改这里
    llm: { ...ctx.settings.llm },
    prompts: Object.fromEntries(PROMPT_KINDS.map((kind) => [kind, { ...ctx.settings.prompts[kind] }])),
    // 会议材料的去向：配置值（autoDeliver / repoDir）与解析后的实际目录一起给，
    // 面板既能看到「填的是什么」，也能看到「最终会写到哪」
    pic: picStatus(ctx),
    localPort: ctx.env.localPort,
    localPortBound: ctx.localPortBound,
    localPanelUrl: localPanelUrl(ctx),
  };
}

/**
 * OpenChamber 系统语音录入配置。
 *
 * 面板「录音设置」用它展示系统当前用的模型、服务地址与可选模型清单；
 * 用户在 OpenChamber 里换完模型后带 `refresh=1` 再读一次即可。
 */
export async function getSystemAsr(query: URLSearchParams): Promise<unknown> {
  if (query.get("refresh") === "1") invalidateSystemStt();
  return { stt: await systemSttSnapshot(query.get("refresh") === "1") };
}

/** 只接受字符串字段并去掉首尾空白；用于录音程序与设备两处配置。 */
function readText(record: Record<string, unknown>, key: string, label: string): string | null {
  if (!(key in record)) return null;
  const value = record[key];
  if (typeof value !== "string") throw HttpError.badRequest(`${label} 必须是字符串`);
  return value.trim().slice(0, 300);
}

/** 模型地址/名称这类字段要放长一点：URL 与模型 tag 都可能很长。 */
function readLongText(value: unknown): string {
  if (typeof value !== "string") throw HttpError.badRequest("该字段必须是字符串");
  return value.trim().slice(0, 500);
}

function readBoundedNumber(value: unknown, key: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw HttpError.badRequest(`${key} 必须是数字`);
  }
  return Math.min(max, Math.max(min, value));
}

/** 纪要模型：只更新请求里出现的字段，其余保持原值。 */
function mergeLlm(current: ServiceContext["settings"]["llm"], raw: unknown): ServiceContext["settings"]["llm"] {
  if (typeof raw !== "object" || raw === null) throw HttpError.badRequest("llm 必须是对象");
  const record = raw as Record<string, unknown>;
  const next = { ...current };
  if ("source" in record) {
    const source = record.source;
    if (typeof source !== "string" || !(LLM_SOURCES as readonly string[]).includes(source)) {
      throw HttpError.badRequest(`llm.source 只能是 ${LLM_SOURCES.join(" / ")} 之一`);
    }
    next.source = source as ServiceContext["settings"]["llm"]["source"];
  }
  if ("providerId" in record) next.providerId = readLongText(record.providerId);
  if ("baseUrl" in record) next.baseUrl = readLongText(record.baseUrl);
  if ("model" in record) next.model = readLongText(record.model);
  if ("apiKey" in record) next.apiKey = readLongText(record.apiKey);
  if ("temperature" in record) next.temperature = readBoundedNumber(record.temperature, "temperature", 0, 2);
  if ("maxOutputTokens" in record) {
    next.maxOutputTokens = Math.round(readBoundedNumber(record.maxOutputTokens, "maxOutputTokens", 1, 32_000));
  }
  if ("timeoutMs" in record) {
    next.timeoutMs = Math.round(readBoundedNumber(record.timeoutMs, "timeoutMs", 1_000, 600_000));
  }
  return next;
}

/** 提示词模板：按分段、按 system/user 局部更新，空字符串是合法输入。 */
function mergePrompts(
  current: ServiceContext["settings"]["prompts"],
  raw: unknown,
): ServiceContext["settings"]["prompts"] {
  if (typeof raw !== "object" || raw === null) throw HttpError.badRequest("prompts 必须是对象");
  const record = raw as Record<string, unknown>;
  const next = {
    participants: { ...current.participants },
    minutes: { ...current.minutes },
    process: { ...current.process },
    todos: { ...current.todos },
  };
  for (const kind of PROMPT_KINDS) {
    if (!(kind in record)) continue;
    const pair = record[kind];
    if (typeof pair !== "object" || pair === null) throw HttpError.badRequest(`prompts.${kind} 必须是对象`);
    const entry = pair as Record<string, unknown>;
    // 提示词可能很长（含规则与示例），上限按请求体上限量级给足
    if ("system" in entry) next[kind].system = readPromptText(entry.system, `prompts.${kind}.system`);
    if ("user" in entry) next[kind].user = readPromptText(entry.user, `prompts.${kind}.user`);
  }
  return next;
}

function readPromptText(value: unknown, key: string): string {
  if (typeof value !== "string") throw HttpError.badRequest(`${key} 必须是字符串`);
  return value.slice(0, 40_000);
}

/** PIC 投递配置：只更新请求里出现的字段，其余保持原值。 */
function mergePic(current: ServiceContext["settings"]["pic"], raw: unknown): ServiceContext["settings"]["pic"] {
  if (typeof raw !== "object" || raw === null) throw HttpError.badRequest("pic 必须是对象");
  const record = raw as Record<string, unknown>;
  const next = { ...current };
  if ("autoDeliver" in record) {
    if (typeof record.autoDeliver !== "boolean") throw HttpError.badRequest("pic.autoDeliver 必须是布尔值");
    next.autoDeliver = record.autoDeliver;
  }
  if ("repoDir" in record) {
    if (typeof record.repoDir !== "string") throw HttpError.badRequest("pic.repoDir 必须是字符串");
    // 目录可能很长（绝对路径），上限与模型地址同一量级
    next.repoDir = record.repoDir.trim().slice(0, 500);
  }
  return next;
}

/**
 * 服务配置修改（按字段局部更新）。
 *
 * 打开「允许本机网页免令牌访问」后，任何本机来源的网页都能读写会议数据库，
 * 界面上的说明会写清代价；这里只负责如实落盘。
 * 录音程序与采集设备是本地采集要用的覆盖值，留空即回到自动探测 / 系统默认。
 * 纪要模型与提示词则由面板可视化调整后写到这里，服务调用模型时读它。
 * 会议材料的去向（投递到 PIC）同样是这里的一等配置。
 */
export function putSettings(ctx: ServiceContext, body: unknown): unknown {
  const record = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const next = { ...ctx.settings };
  let changed = false;

  if ("allowLocalOrigins" in record) {
    if (typeof record.allowLocalOrigins !== "boolean") {
      throw HttpError.badRequest("allowLocalOrigins 必须是布尔值");
    }
    next.allowLocalOrigins = record.allowLocalOrigins;
    changed = true;
  }
  const recorder = readText(record, "micRecorder", "micRecorder");
  if (recorder !== null) {
    next.micRecorder = recorder;
    changed = true;
  }
  const device = readText(record, "micDevice", "micDevice");
  if (device !== null) {
    next.micDevice = device;
    changed = true;
  }
  if ("llm" in record) {
    next.llm = mergeLlm(ctx.settings.llm, record.llm);
    changed = true;
  }
  if ("prompts" in record) {
    next.prompts = mergePrompts(ctx.settings.prompts, record.prompts);
    changed = true;
  }
  if ("pic" in record) {
    next.pic = mergePic(ctx.settings.pic, record.pic);
    changed = true;
  }
  if (!changed) throw HttpError.badRequest("没有需要更新的配置项");

  try {
    ctx.saveSettings(next);
  } catch (error) {
    throw new HttpError(500, "SETTINGS_WRITE_FAILED", `写入服务配置失败：${error instanceof Error ? error.message : String(error)}`);
  }
  return getSettings(ctx);
}

/** 界面用它展示数据落点、SQLite 是否可用与已有数据量。 */
export function status(ctx: ServiceContext): unknown {
  const db = ctx.db;
  return {
    ok: true,
    version: ctx.version,
    startedAt: ctx.startedAt,
    activeUploads: activeUploads(),
    sqlite: db
      ? { available: true, version: db.info().version }
      : { available: false, reason: ctx.sqliteReason ?? "本地数据库不可用" },
    data: {
      dir: ctx.env.dataDir,
      dbPath: ctx.env.dbPath,
      dbBytes: fileSize(ctx.env.dbPath) ?? 0,
      audioDir: ctx.env.audioDir,
      audioBytes: directorySize(ctx.env.audioDir),
      counts: db ? counts(db) : null,
    },
  };
}
