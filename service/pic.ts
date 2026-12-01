import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { basename, isAbsolute, join, resolve } from "node:path";
import type { ServiceContext } from "./context";
import { PACKAGE_ROOT, removeFileQuietly } from "./runtime";
import type { PicServiceConfig } from "./settings";

/**
 * 投递到 PIC（个人智能管家）。
 *
 * 一场会议整理完的成果是一份「对话材料」：会议纪要 + 逐字记录。这里把它写成一份
 * Markdown，落进 PIC 的 `inbox/conversations/`，剩下的交给 PIC 自己的 watcher 与
 * processor——两边只通过「一个目录里的一份文件」耦合，谁都不需要知道对方在不在运行。
 *
 * 目标目录怎么定：
 * - 默认：扩展住在 `<工作区根>/extensions/<扩展>` 下，PIC 与 `extensions/` 并列，
 *   于是默认就是 `<工作区根>/pic`，不需要写死任何绝对路径；
 * - 用户填了 `repoDir` 就以它为准（绝对路径，或相对工作区根目录的路径）。
 *
 * 认「仓库」不认名字：PIC 的目录可能与扩展不同名，但它一定有 `inbox/` 与
 * `system/schema/rules.json`。对不上就不投递，避免把会议材料写进一个不相干的目录。
 */

/** 工作区根目录：扩展住在 `<工作区根>/extensions/<扩展>` 下。 */
const WORKSPACE_ROOT = resolve(PACKAGE_ROOT, "..", "..");

/** 会议产物的落点：PIC 收件箱下的对话材料（见 PIC 的 pic-scan 目录分派）。 */
const INBOX_SEGMENTS = ["inbox", "conversations"] as const;

export type PicTarget = {
  /** 解析后的 PIC 仓库目录。 */
  repoDir: string;
  /** 解析后的收件箱目录。 */
  inboxDir: string;
  /** 可以写入。 */
  ready: boolean;
  /** 不可用的原因（`ready` 为假时给出，可直接展示给用户）。 */
  reason: string;
  /** 目标位置是推导出来的还是用户填的。 */
  origin: "default" | "configured";
};

/** 这次投递的结果。 */
export type PicDeliveryRecord = {
  /** 投递时刻（ISO8601）。 */
  at: string;
  /** 这份材料来自哪场会议。 */
  meetingId: string;
  /** 收件箱里的文件名。 */
  name: string;
  /** 收件箱里的完整路径。 */
  path: string;
  /** false 表示内容与已在收件箱里的那份一致，没有改动文件。 */
  written: boolean;
  bytes: number;
};

/** 像不像 PIC 仓库：认它的规矩文件与收件箱，不靠目录名。 */
function looksLikePicRepo(dir: string): boolean {
  return existsSync(join(dir, "system", "schema", "rules.json")) || existsSync(join(dir, "inbox"));
}

/** 算出投递目标。只读不写：目录该不该建留到真正落盘时决定。 */
export function resolveTarget(config: PicServiceConfig): PicTarget {
  const configured = config.repoDir.trim();
  const origin: PicTarget["origin"] = configured ? "configured" : "default";
  const repoDir = configured
    ? isAbsolute(configured)
      ? resolve(configured)
      : resolve(WORKSPACE_ROOT, configured)
    : join(WORKSPACE_ROOT, "pic");
  const inboxDir = join(repoDir, ...INBOX_SEGMENTS);
  const unavailable = (reason: string): PicTarget => ({ repoDir, inboxDir, ready: false, reason, origin });

  if (resolve(repoDir) === PACKAGE_ROOT) {
    return unavailable("PIC 目录不能是扩展自己的目录，请填写 PIC 所在的位置");
  }
  if (!existsSync(repoDir)) {
    return unavailable(
      origin === "default"
        ? `找不到 PIC 目录（${repoDir}）：可在「后台管理 → 服务与数据库」里指定它的位置`
        : `找不到 PIC 目录：${repoDir}`,
    );
  }
  if (!looksLikePicRepo(repoDir)) {
    return unavailable(`${repoDir} 看起来不是 PIC 目录（没有 inbox/ 或 system/schema/rules.json）`);
  }
  return { repoDir, inboxDir, ready: true, reason: "", origin };
}

/**
 * 收件箱里的文件名。
 *
 * 面板给的名字是人读的（会议标题 + 日期 + 会议 id），但它是从面板来的输入：
 * 去掉路径分隔符与 Windows 保留字符，避免写出收件箱之外去。PIC 会跳过以 `.`
 * 开头的文件，所以也不能让名字以点开头。
 */
export function safeInboxName(raw: string): string {
  const cleaned = raw
    .replace(/[\\/:*?"<>|]/g, "-")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");
  const base = cleaned.replace(/\.md$/i, "").trim().slice(0, 120) || "会议记录";
  return `${base}.md`;
}

/** 同名文件的内容是否与这次要写的一致。 */
function sameBytes(path: string, bytes: Buffer): boolean {
  try {
    if (statSync(path).size !== bytes.length) return false;
    return readFileSync(path).equals(bytes);
  } catch {
    return false;
  }
}

/**
 * 同一场会议在收件箱里只留一份。
 *
 * 文件名带会议 id，因此「改过标题」或「换了一天再投递」只是换了个名字，同一场
 * 会议会留下一串副本。这里在写入前清掉旧件——PIC 早已把上一次的原件归档在
 * `evidence/_originals/` 下，删掉收件箱里的副本不会丢掉已有证据。
 */
function removeOlderCopies(dir: string, keep: string, meetingId: string): void {
  if (!meetingId) return;
  const suffix = `-${meetingId}.md`;
  for (const entry of readdirSync(dir)) {
    if (entry === keep || !entry.endsWith(suffix)) continue;
    removeFileQuietly(join(dir, entry));
  }
}

/**
 * 落盘一份会议材料。
 *
 * 收件箱里已有同名文件且内容一致时不写：PIC 按 sha256 幂等，重复投递本来就不会
 * 产生第二份证据，但改文件的 mtime 会惊动它的 watcher，白白多扫一轮。内容变了才
 * 覆盖——PIC 已经把上一次的原件归档在 `evidence/_originals/` 下，覆盖收件箱里
 * 的这份不会丢掉已有证据。
 *
 * 先写 `.tmp` 再改名：PIC 的 watcher 与 scan 都跳过 `.tmp` / `.part`，
 * 因此不会读到写了一半的文件。
 */
export function writeConversation(
  target: PicTarget,
  name: string,
  bytes: Buffer,
  meetingId: string,
): Omit<PicDeliveryRecord, "at" | "meetingId"> {
  if (!target.ready) throw new Error(target.reason);
  mkdirSync(target.inboxDir, { recursive: true });
  const path = join(target.inboxDir, safeInboxName(name));
  const file = basename(path);
  if (existsSync(path) && sameBytes(path, bytes)) {
    removeOlderCopies(target.inboxDir, file, meetingId);
    return { name: file, path, written: false, bytes: bytes.length };
  }
  const tmp = join(target.inboxDir, `${file}.tmp`);
  try {
    writeFileSync(tmp, bytes);
    renameSync(tmp, path);
  } catch (error) {
    removeFileQuietly(tmp);
    throw error;
  }
  removeOlderCopies(target.inboxDir, file, meetingId);
  return { name: file, path, written: true, bytes: bytes.length };
}

/* ---------------- 上次投递的结果 ---------------- */

let lastDelivery: PicDeliveryRecord | null = null;

/** 记下这次投递的结果；面板切走再回来时仍能看到「上次投递」。 */
export const rememberDelivery = (record: PicDeliveryRecord): PicDeliveryRecord => (lastDelivery = record);

export const lastPicDelivery = (): PicDeliveryRecord | null => lastDelivery;

/* ---------------- 状态 ---------------- */

export type PicStatus = {
  /** 是否自动投递。 */
  autoDeliver: boolean;
  /** 配置里填的 PIC 目录（空表示按默认位置推导）。 */
  repoDir: string;
  /** 解析后的实际目录与可用性。 */
  resolved: PicTarget;
  /** 上一次投递的结果；这次服务启动后还没投递过时为 null。 */
  last: PicDeliveryRecord | null;
};

export const picStatus = (ctx: ServiceContext): PicStatus => ({
  autoDeliver: ctx.settings.pic.autoDeliver,
  repoDir: ctx.settings.pic.repoDir,
  resolved: resolveTarget(ctx.settings.pic),
  last: lastPicDelivery(),
});
