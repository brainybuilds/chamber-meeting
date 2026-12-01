import { randomBytes } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ServerResponse } from "node:http";
import type { ServiceContext } from "./context";
import { HttpError, sendJson } from "./http";
import { rememberDelivery, resolveTarget, writeConversation, type PicDeliveryRecord } from "./pic";
import { assertInside, removeFileQuietly } from "./runtime";

/**
 * 面板生成的产出件：导出下载件与投递到 PIC 的会议材料。
 *
 * 面板跑在宿主的 sandbox iframe 里（没有 allow-downloads），浏览器不让它自己触发
 * 下载；所以「下载」改由本地服务落盘，再让宿主在系统浏览器里打开这个一次性地址
 * ——系统浏览器不在沙箱里，`Content-Disposition: attachment` 能正常生效。
 *
 * 面板与宿主之间的单次请求体同样有上限（字符级 64k），因此内容分片上传：
 * 先建会话，再按 seq 追加，最后收尾。两类产出件共用这条通道，只有收尾不同：
 * 下载件落导出目录换地址，投递件写进 PIC 的收件箱（见 service/pic.ts）。
 *
 * 地址里的随机 id 就是凭据：10 分钟有效、下载一次即失效；面板送来的临时件在
 * 响应后删除，指向录音本体的那份只登记、不复制、不删除。
 */

/** 每片原始字节数：base64 后约 53KB，留在宿主请求体上限之内（与录音上传同一口径）。 */
export const MAX_CHUNK_BYTES = 40_000;

/** 下载链接有效期：面板随即就会让宿主打开，给足打开系统浏览器的时间即可。 */
const TTL_MS = 10 * 60 * 1000;

type ExportEntry = {
  path: string;
  name: string;
  mime: string;
  size: number;
  expiresAt: number;
  /** 是否是服务临时落盘的副本：下载后删掉；引用原始录音时为 false。 */
  temporary: boolean;
};

type UploadState = {
  name: string;
  mime: string;
  tmpPath: string;
  received: number;
  nextSeq: number;
  /** 收尾时去哪里：下载件换成一次性地址；投递件写进 PIC 收件箱。 */
  sink: "download" | "pic-inbox";
  /** 投递件的来源会议 id（下载件不用）。 */
  meetingId: string;
};

const tickets = new Map<string, ExportEntry>();

const uploads = new Map<string, UploadState>();

const exportsDir = (ctx: ServiceContext): string => join(ctx.env.dataDir, "data", "exports");

function sweep(): void {
  const now = Date.now();
  for (const [id, entry] of tickets) {
    if (entry.expiresAt > now) continue;
    tickets.delete(id);
    if (entry.temporary) removeFileQuietly(entry.path);
  }
}

/** 系统浏览器要访问的地址：优先固定端口，没绑上时退回宿主分配的端口。 */
const serviceOrigin = (ctx: ServiceContext): string =>
  `http://127.0.0.1:${ctx.localPortBound ? ctx.env.localPort : ctx.env.port}`;

function issue(ctx: ServiceContext, entry: Omit<ExportEntry, "expiresAt">): { url: string } {
  sweep();
  const id = randomBytes(16).toString("hex");
  tickets.set(id, { ...entry, expiresAt: Date.now() + TTL_MS });
  return { url: `${serviceOrigin(ctx)}/exports/${id}` };
}

/* ---------------- 分片上传（面板生成的产出件） ---------------- */

/** 开一次上传会话：落在临时目录里，收尾时才决定去向。 */
function openUpload(ctx: ServiceContext, name: string, mime: string, sink: UploadState["sink"], meetingId: string): { id: string; chunkBytes: number } {
  const id = randomBytes(12).toString("hex");
  const suffix = sink === "pic-inbox" ? "pic" : "export";
  const tmpPath = assertInside(ctx.env.tmpDir, join(ctx.env.tmpDir, `${id}.${suffix}.part`));
  mkdirSync(dirname(tmpPath), { recursive: true });
  uploads.set(id, { name, mime, tmpPath, received: 0, nextSeq: 0, sink, meetingId });
  return { id, chunkBytes: MAX_CHUNK_BYTES };
}

/** 开始一次导出上传：先约定文件名与类型，再按分片送内容。 */
export function startExportUpload(ctx: ServiceContext, name: string, mime: string): { id: string; chunkBytes: number } {
  return openUpload(ctx, name, mime, "download", "");
}

/**
 * 开始一次「投递到 PIC」。
 *
 * 与导出下载共用同一套分片通道：分片不是为文件大小，而是宿主单次请求体的字符
 * 上限——逐字记录长的会议一次送不完。收尾时写进 PIC 收件箱，不落导出目录、
 * 也不发一次性下载地址。
 */
export function startPicDelivery(ctx: ServiceContext, name: string, meetingId: string): { id: string; chunkBytes: number } {
  return openUpload(ctx, name, "text/markdown; charset=utf-8", "pic-inbox", meetingId);
}

/** 追加一片；必须按 seq 严格递增，缺片直接报错而不是写出损坏文件。 */
export function appendUploadChunk(id: string, seq: number, base64: string): { received: number; nextSeq: number } {
  const upload = uploads.get(id);
  if (!upload) throw HttpError.notFound("上传会话不存在或已结束，请重新操作", "UPLOAD_NOT_FOUND");
  if (seq !== upload.nextSeq) {
    throw HttpError.conflict(`分片顺序不正确：期望 ${upload.nextSeq}，收到 ${seq}`, "SEQ_MISMATCH");
  }
  const data = Buffer.from(base64, "base64");
  if (!data.length) throw HttpError.badRequest("分片内容为空");
  if (data.length > MAX_CHUNK_BYTES) {
    throw HttpError.badRequest(`分片超过上限 ${MAX_CHUNK_BYTES} 字节`, "CHUNK_TOO_LARGE");
  }
  appendFileSync(upload.tmpPath, data);
  upload.received += data.length;
  upload.nextSeq += 1;
  return { received: upload.received, nextSeq: upload.nextSeq };
}

/** 收尾：把分片拼成的临时文件移到导出目录，换成一次性下载地址。 */
export function finishExportUpload(ctx: ServiceContext, id: string): { url: string } {
  const upload = uploads.get(id);
  if (!upload) throw HttpError.notFound("导出上传会话不存在或已结束，请重新点击下载", "UPLOAD_NOT_FOUND");
  if (upload.sink !== "download") throw HttpError.conflict("这次上传不是导出下载", "SINK_MISMATCH");
  if (upload.received === 0) {
    uploads.delete(id);
    removeFileQuietly(upload.tmpPath);
    throw HttpError.badRequest("导出内容为空，没有可下载的内容");
  }
  uploads.delete(id);
  const dir = exportsDir(ctx);
  mkdirSync(dir, { recursive: true });
  const finalPath = assertInside(dir, join(dir, id));
  renameSync(upload.tmpPath, finalPath);
  return issue(ctx, { path: finalPath, name: upload.name, mime: upload.mime, size: upload.received, temporary: true });
}

/**
 * 收尾：把分片拼成的会议材料写进 PIC 收件箱，返回实际落点。
 *
 * 目标目录不可用时如实报错（面板会把它展示给用户），不做「悄悄存到别处」的降级
 * ——投递到错的地方比没投递更糟。无论成败都清掉临时件。
 */
export function finishPicDelivery(ctx: ServiceContext, id: string): PicDeliveryRecord {
  const upload = uploads.get(id);
  if (!upload) throw HttpError.notFound("投递会话不存在或已结束，请重新点击投递", "UPLOAD_NOT_FOUND");
  if (upload.sink !== "pic-inbox") throw HttpError.conflict("这次上传不是 PIC 投递", "SINK_MISMATCH");
  uploads.delete(id);
  if (upload.received === 0) {
    removeFileQuietly(upload.tmpPath);
    throw HttpError.badRequest("投递内容为空，没有可投递的内容");
  }
  try {
    const target = resolveTarget(ctx.settings.pic);
    if (!target.ready) throw new HttpError(409, "PIC_TARGET_UNAVAILABLE", target.reason);
    const written = writeConversation(target, upload.name, readFileSync(upload.tmpPath), upload.meetingId);
    return rememberDelivery({ at: new Date().toISOString(), meetingId: upload.meetingId, ...written });
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(500, "PIC_WRITE_FAILED", `写入 PIC 收件箱失败：${error instanceof Error ? error.message : String(error)}`);
  } finally {
    removeFileQuietly(upload.tmpPath);
  }
}

/* ---------------- 直接登记（录音本体） ---------------- */

/** 登记一份已经在数据目录里的音频：直接引用原文件，下载后不删源文件。 */
export function registerStoredFile(
  ctx: ServiceContext,
  name: string,
  mime: string,
  path: string,
  size: number,
): { url: string } {
  return issue(ctx, { path, name, mime, size, temporary: false });
}

/* ---------------- 一次性下载 ---------------- */

/** 读出内容、响应完再把临时件删掉（引用原始录音的那份不删）。 */
export function serveExportDownload(ctx: ServiceContext, pathname: string, response: ServerResponse): void {
  const id = pathname.slice("/exports/".length);
  const entry = tickets.get(id);
  if (!entry) {
    sendJson(response, 404, { code: "NOT_FOUND", error: "下载链接已失效，请回到会议文件重新点击下载" });
    return;
  }
  tickets.delete(id);
  let data: Buffer;
  try {
    data = readFileSync(entry.path);
  } catch {
    sendJson(response, 404, { code: "NOT_FOUND", error: "导出文件已不存在" });
    return;
  }
  response.writeHead(200, {
    "content-type": entry.mime || "application/octet-stream",
    "content-length": data.length,
    // filename* 走 UTF-8 百分比编码：中文文件名在系统浏览器里不会乱码
    "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(entry.name)}`,
    "cache-control": "no-store",
  });
  response.end(data);
  if (entry.temporary) removeFileQuietly(entry.path);
}
