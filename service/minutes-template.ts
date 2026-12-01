import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import type { ServiceContext } from "./context";
import { escapeXml, parseDocx, unescapeXml } from "./docx-layout";
import { HttpError } from "./http";
import { renderDocxPdf } from "./pdf";
import { assertInside, fileSize } from "./runtime";
import { asString, assertId, newId, nowIso } from "./values";
import defaultTemplateBase64 from "./templates/default-minutes.docx";

/**
 * 会议纪要模板：文件管理 + 按模板渲染 docx。
 *
 * 模板就是一份普通的 .docx，正文里用 `{{字段}}` 占位（见 TEMPLATE_FIELDS）。
 * 渲染时把占位符换成「确认会议内容」页上的对应字段，其余部件原样搬回去，
 * 所以模板里的表格、字体、页眉页脚都保留。
 *
 * 为什么放在服务里做：
 * 1. docx 是 ZIP 包，解开要 inflate，Node 自带 zlib；
 * 2. 模板本体应该落在数据目录里，跟会议记录一起备份、一起被「数据目录」统计到；
 * 3. 面板只需要收发 JSON，不用自己解压/压缩二进制。
 *
 * 占位符常常被 Word 拆到多个 run 里（`{{` + `c` + `onclusion` + `}}`），
 * 所以替换不能对 XML 直接做字符串替换，必须先按段落把 run 拼回用户看到的文字。
 */

/** 模板目录：data/minutes-templates。 */
const DIR_NAME = "minutes-templates";
const INDEX_NAME = "index.json";
/** 单个模板的大小上限：内置模板 24KB，留足余量但不至于被塞进一个大文件。 */
const MAX_TEMPLATE_BYTES = 4 * 1024 * 1024;
/** 渲染结果上限：结果按一次性响应送回面板（base64），过大就该改用其它方式。 */
const MAX_RENDER_BYTES = 256 * 1024;
/** PDF 上限：和 docx 一起走同一条响应，超了就退回内置排版。 */
const MAX_PDF_BYTES = 1024 * 1024;
/** 单个字段的长度上限：模板用来排版，不该拿来塞整场逐字记录。 */
const MAX_VALUE_CHARS = 20_000;
/** 分片上传的单片原始字节数：base64 后仍留在宿主请求体上限之内（与导出同一口径）。 */
export const TEMPLATE_CHUNK_BYTES = 40_000;
/** 模板预览的字符上限：让人看清结构就行。 */
const PREVIEW_CHARS = 1200;

/** 模板里可用的占位符：与「确认会议内容」页的字段一一对应。 */
export const TEMPLATE_FIELDS: ReadonlyArray<{ key: string; label: string }> = [
  { key: "title", label: "会议主题" },
  { key: "time", label: "会议时间" },
  { key: "location", label: "会议地点" },
  { key: "participants", label: "参会人员" },
  { key: "summary", label: "会议摘要" },
  { key: "process", label: "会议过程" },
  { key: "todos", label: "待办事项" },
  { key: "conclusion", label: "关键结论" },
];

/** 占位符写法：`{{title}}`，允许空格与点线（便于扩展成 `{{todos.0}}`）。 */
const PLACEHOLDER = /\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g;

export type TemplateRecord = {
  id: string;
  /** 面板上显示的名字，默认取上传时的文件名。 */
  name: string;
  sizeBytes: number;
  createdAt: string;
  /** 首次启动时内置的初始化模板（可以删除）。 */
  builtin?: boolean;
};

/** 模板清单 + 当前启用的是哪一份。 */
type TemplateIndex = {
  activeId: string;
  templates: TemplateRecord[];
};

/** 返回给面板的模板视图：带上占位符与正文预览，省得面板再解析 docx。 */
export type TemplateView = TemplateRecord & {
  active: boolean;
  /** 模板里出现的占位符（按出现顺序去重）。 */
  placeholders: string[];
  /** 正文预览（纯文本，按段落换行）。 */
  preview: string;
};

type UploadState = {
  name: string;
  tmpPath: string;
  received: number;
  nextSeq: number;
};

/** 正在上传的模板：与导出上传同一套「先建会话、再分片、收尾落盘」的做法。 */
const uploads = new Map<string, UploadState>();

const templateDir = (ctx: ServiceContext): string =>
  assertInside(ctx.env.dataDir, join(ctx.env.dataDir, "data", DIR_NAME));

const indexFile = (ctx: ServiceContext): string => join(templateDir(ctx), INDEX_NAME);

/** 模板文件的落盘路径：id 已经过字符集校验，这里再挡一道路径穿越。 */
const templateFile = (ctx: ServiceContext, id: string): string =>
  assertInside(templateDir(ctx), join(templateDir(ctx), `${assertId(id, "模板 id")}.docx`));

/* ---------------- XML：按段落把 run 拼回文字，再替换占位符 ---------------- */

/** 一个 `<w:t>` 文本节点：在 XML 里的位置，以及它承载的文字。 */
type TextRun = { start: number; end: number; text: string };

/** 同一段落里的若干 run：占位符可能横跨它们。 */
type RunGroup = { para: number; runs: TextRun[] };

/**
 * 把 XML 里的 `<w:t>` 按段落分组。
 *
 * `<w:t>` 只匹配「文本节点」本身，`<w:tab/>`、`<w:tbl>` 这些不会误命中；
 * `<w:p>` 不会嵌套（文本框里的段落自带 `<w:p>`），所以「最近的段落起点」这个
 * 判断就够用。
 */
function paragraphRuns(xml: string): RunGroup[] {
  const starts: number[] = [];
  for (const match of xml.matchAll(/<w:p(?:\s[^>]*)?>/g)) starts.push(match.index ?? 0);

  const groups: RunGroup[] = [];
  let cursor = 0;
  for (const match of xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)) {
    const at = match.index ?? 0;
    while (cursor + 1 < starts.length && starts[cursor + 1]! <= at) cursor += 1;
    const para = starts[cursor] ?? -1;
    const open = match[0].indexOf(">") + 1;
    const run: TextRun = {
      start: at + open,
      end: at + match[0].length - "</w:t>".length,
      text: unescapeXml(match[1] ?? ""),
    };
    const last = groups[groups.length - 1];
    // 段落变了就起一组：跨段落的 `{{` / `}}` 不该被当成一个占位符
    if (last && last.para === para) last.runs.push(run);
    else groups.push({ para, runs: [run] });
  }
  return groups;
}

/** 模板里用到的占位符（按首次出现顺序去重）。 */
export function templatePlaceholders(xml: string): string[] {
  const found: string[] = [];
  for (const group of paragraphRuns(xml)) {
    const text = group.runs.map((run) => run.text).join("");
    if (!text.includes("{{")) continue;
    for (const match of text.matchAll(PLACEHOLDER)) {
      const key = match[1]!;
      if (!found.includes(key)) found.push(key);
    }
  }
  return found;
}

/** 占位符替换后的文字：多行内容按 Word 的换行写成 `<w:br/>`。 */
const encodeValue = (value: string): string =>
  value
    .split("\n")
    .map((line) => escapeXml(line))
    .join('</w:t><w:br/><w:t xml:space="preserve">');

/**
 * 把 XML 里的 `{{字段}}` 换成实际内容，其余一字不动。
 *
 * 替换按「右到左」落到各个 run 上：占位符起点所在的 run 写入内容，被它压住的
 * 其余 run 只删掉覆盖到的那一段，因此前后文与各自的字体设置都还在。
 * 认不出来的占位符保持原样——宁可留在文档里看得见，也不要悄悄删掉。
 */
export function substitutePlaceholders(xml: string, values: Record<string, string>): string {
  const edits: Array<{ start: number; end: number; text: string }> = [];

  for (const group of paragraphRuns(xml)) {
    const text = group.runs.map((run) => run.text).join("");
    if (!text.includes("{{")) continue;
    const matches = [...text.matchAll(PLACEHOLDER)];

    // 从右往左处理，左边的偏移量才不会被打乱
    for (let index = matches.length - 1; index >= 0; index -= 1) {
      const match = matches[index]!;
      const key = match[1]!;
      if (!(key in values)) continue;
      const from = match.index ?? 0;
      const to = from + match[0].length;
      const replacement = encodeValue(values[key] ?? "");

      let offset = 0;
      for (const run of group.runs) {
        const runStart = offset;
        const runEnd = offset + run.text.length;
        offset = runEnd;
        const overlapStart = Math.max(from, runStart);
        const overlapEnd = Math.min(to, runEnd);
        if (overlapStart >= overlapEnd) continue;
        edits.push({
          start: run.start + (overlapStart - runStart),
          end: run.start + (overlapEnd - runStart),
          // 只有占位符起点所在的 run 写入内容，其余 run 只是被让出这一段
          text: overlapStart === from ? replacement : "",
        });
      }
    }
  }

  if (!edits.length) return xml;
  edits.sort((left, right) => right.start - left.start);
  let out = xml;
  for (const edit of edits) out = out.slice(0, edit.start) + edit.text + out.slice(edit.end);
  return out;
}

/** 正文预览：按段落把文字拼出来，供后台管理里确认模板长什么样。 */
export function previewText(xml: string, maxChars = PREVIEW_CHARS): string {
  const lines = paragraphRuns(xml).map((group) => group.runs.map((run) => run.text).join("").trimEnd());
  // 连续空行压成一行，免得预览里全是空行
  const collapsed = lines.filter((line, index) => line !== "" || lines[index - 1] !== "");
  const text = collapsed.join("\n").trim();
  return text.length > maxChars ? `${text.slice(0, maxChars)}\n…` : text;
}

/* ---------------- ZIP：docx 就是个 ZIP 包 ---------------- */

type ZipEntry = { name: string; data: Buffer };

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[index] = value;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let value = 0xffffffff;
  for (const byte of buffer) value = CRC_TABLE[(value ^ byte) & 0xff]! ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

/** 从尾部往前找结尾记录：注释最长 64KB，所以最多回退这么多。 */
function findEndOfCentralDirectory(buffer: Buffer): number {
  const lowest = Math.max(0, buffer.length - 22 - 0xffff);
  for (let offset = buffer.length - 22; offset >= lowest; offset -= 1) {
    if (buffer.readUInt32LE(offset) === EOCD_SIGNATURE) return offset;
  }
  throw HttpError.badRequest("这不是有效的 docx：没有找到 ZIP 结尾记录");
}

/**
 * 解 ZIP。
 *
 * 只认中央目录：Word 写的本地头里可能把长度字段留成 0（真正的值放在数据描述符里），
 * 拿本地头去算数据位置会错位。
 */
function unzip(buffer: Buffer): ZipEntry[] {
  const eocd = findEndOfCentralDirectory(buffer);
  const total = buffer.readUInt16LE(eocd + 10);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  if (total === 0xffff || centralOffset === 0xffffffff) {
    throw HttpError.badRequest("模板使用了 ZIP64 格式，暂不支持");
  }

  const entries: ZipEntry[] = [];
  let cursor = centralOffset;
  for (let index = 0; index < total; index += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== CENTRAL_SIGNATURE) {
      throw HttpError.badRequest("这不是有效的 docx：中央目录损坏");
    }
    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer.toString("utf8", cursor + 46, cursor + 46 + nameLength);

    if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) {
      throw HttpError.badRequest(`这不是有效的 docx：条目 ${name} 的本地头损坏`);
    }
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const raw = buffer.subarray(dataStart, dataStart + compressedSize);
    if (method === 0) entries.push({ name, data: Buffer.from(raw) });
    else if (method === 8) entries.push({ name, data: inflateRawSync(raw) });
    else throw HttpError.badRequest(`模板里有不支持的压缩方式（${method}）：${name}`);

    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** 重新打 ZIP：条目按原顺序写回，时间戳固定，输出因此是可复现的。 */
function zip(entries: readonly ZipEntry[]): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const deflated = deflateRawSync(entry.data);
    const crc = crc32(entry.data);

    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(LOCAL_SIGNATURE, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // 文件名按 UTF-8
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE((1 << 5) | 1, 12); // 1980-01-01
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(deflated.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    name.copy(local, 30);
    parts.push(local, deflated);

    const record = Buffer.alloc(46 + name.length);
    record.writeUInt32LE(CENTRAL_SIGNATURE, 0);
    record.writeUInt16LE(20, 4);
    record.writeUInt16LE(20, 6);
    record.writeUInt16LE(0x0800, 8);
    record.writeUInt16LE(8, 10);
    record.writeUInt16LE(0, 12);
    record.writeUInt16LE((1 << 5) | 1, 14);
    record.writeUInt32LE(crc, 16);
    record.writeUInt32LE(deflated.length, 20);
    record.writeUInt32LE(entry.data.length, 24);
    record.writeUInt16LE(name.length, 28);
    record.writeUInt16LE(0, 30);
    record.writeUInt16LE(0, 32);
    record.writeUInt16LE(0, 34);
    record.writeUInt16LE(0, 36);
    record.writeUInt32LE(0, 38);
    record.writeUInt32LE(offset, 42);
    name.copy(record, 46);
    central.push(record);

    offset += local.length + deflated.length;
  }

  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(EOCD_SIGNATURE, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...central, end]);
}

/** 正文、页眉页脚与脚注里都可能写占位符；样式、主题、图片等部件原样搬过去。 */
const CONTENT_PART = /^word\/(document\d*|header\d*|footer\d*|footnotes|endnotes)\.xml$/;

/** 取出某个部件的文字；没有这个部件时返回空串。 */
function partXml(entries: readonly ZipEntry[], name: string): string {
  const entry = entries.find((item) => item.name === name);
  return entry ? entry.data.toString("utf8") : "";
}

/** 检查这一份是不是能当模板用的 docx。 */
function validateDocx(buffer: Buffer): void {
  const entries = unzip(buffer);
  if (!entries.some((entry) => entry.name === "word/document.xml")) {
    throw HttpError.badRequest("这不是有效的 docx：缺少 word/document.xml");
  }
}

/* ---------------- 模板清单 ---------------- */

function isRecord(value: unknown): value is TemplateRecord {
  const item = value as Partial<TemplateRecord> | null;
  return typeof item?.id === "string" && typeof item.name === "string" && typeof item.sizeBytes === "number";
}

function readIndex(ctx: ServiceContext): TemplateIndex {
  const path = indexFile(ctx);
  if (!existsSync(path)) return seedIndex(ctx);
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as Partial<TemplateIndex>;
    const templates = Array.isArray(parsed.templates) ? parsed.templates.filter(isRecord) : [];
    const activeId = typeof parsed.activeId === "string" ? parsed.activeId : "";
    return {
      activeId: templates.some((item) => item.id === activeId) ? activeId : (templates[0]?.id ?? ""),
      templates,
    };
  } catch {
    // 索引坏了就当"一份模板都没有"：文件还在，用户可以重新上传，不至于整页打不开
    return { activeId: "", templates: [] };
  }
}

function writeIndex(ctx: ServiceContext, index: TemplateIndex): void {
  mkdirSync(templateDir(ctx), { recursive: true });
  writeFileSync(indexFile(ctx), `${JSON.stringify(index, null, 2)}\n`, "utf8");
}

/**
 * 首次使用时把内置模板落盘，作为初始化模板。
 *
 * 只在索引文件不存在时做一次：用户删掉内置模板之后就该真的没了，
 * 而不是每次打开后台管理又冒出来。
 */
function seedIndex(ctx: ServiceContext): TemplateIndex {
  const id = "builtin-minutes";
  const bytes = Buffer.from(defaultTemplateBase64, "base64");
  mkdirSync(templateDir(ctx), { recursive: true });
  writeFileSync(templateFile(ctx, id), bytes);
  const record: TemplateRecord = {
    id,
    name: "个人会议纪要模板（内置）",
    sizeBytes: bytes.length,
    createdAt: nowIso(),
    builtin: true,
  };
  const index: TemplateIndex = { activeId: id, templates: [record] };
  writeIndex(ctx, index);
  return index;
}

/** 读一份模板，附上占位符与正文预览。 */
function describe(ctx: ServiceContext, record: TemplateRecord, activeId: string): TemplateView {
  let placeholders: string[] = [];
  let preview = "";
  try {
    const entries = unzip(readFileSync(templateFile(ctx, record.id)));
    const xml = partXml(entries, "word/document.xml");
    placeholders = templatePlaceholders(xml);
    preview = previewText(xml);
  } catch {
    // 模板文件缺失或损坏：清单照常列出，前端会看到「读不出占位符」
    preview = "";
  }
  return { ...record, active: record.id === activeId, placeholders, preview };
}

export function listTemplates(ctx: ServiceContext): { activeId: string; templates: TemplateView[] } {
  const index = readIndex(ctx);
  return { activeId: index.activeId, templates: index.templates.map((item) => describe(ctx, item, index.activeId)) };
}

/* ---------------- 上传 ---------------- */

/** 开始一次模板上传：先约定名字与大小，再按分片送内容。 */
export function startTemplateUpload(ctx: ServiceContext, name: string, sizeBytes: number): { id: string; chunkBytes: number } {
  const clean = asString(name).trim() || "会议纪要模板.docx";
  if (!clean.toLowerCase().endsWith(".docx")) {
    throw HttpError.badRequest("模板必须是 .docx 文件");
  }
  if (sizeBytes <= 0) throw HttpError.badRequest("模板文件是空的");
  if (sizeBytes > MAX_TEMPLATE_BYTES) {
    throw HttpError.badRequest(`模板不能超过 ${Math.round(MAX_TEMPLATE_BYTES / 1024)}KB`);
  }
  const id = newId("tpl");
  const tmpPath = assertInside(ctx.env.tmpDir, join(ctx.env.tmpDir, `${id}.part`));
  mkdirSync(ctx.env.tmpDir, { recursive: true });
  writeFileSync(tmpPath, Buffer.alloc(0));
  uploads.set(id, { name: clean, tmpPath, received: 0, nextSeq: 0 });
  return { id, chunkBytes: TEMPLATE_CHUNK_BYTES };
}

/** 追加一片；必须按 seq 严格递增，缺片直接报错而不是写出损坏文件。 */
export function appendTemplateChunk(id: string, seq: number, base64: string): { received: number; nextSeq: number } {
  const upload = uploads.get(assertId(id, "上传 id"));
  if (!upload) throw HttpError.notFound("模板上传会话不存在或已结束，请重新上传", "UPLOAD_NOT_FOUND");
  if (seq !== upload.nextSeq) {
    throw HttpError.conflict(`分片顺序不正确：期望 ${upload.nextSeq}，收到 ${seq}`, "SEQ_MISMATCH");
  }
  const data = Buffer.from(base64, "base64");
  if (!data.length) throw HttpError.badRequest("分片内容为空");
  if (data.length > TEMPLATE_CHUNK_BYTES) {
    throw HttpError.badRequest(`分片超过上限 ${TEMPLATE_CHUNK_BYTES} 字节`, "CHUNK_TOO_LARGE");
  }
  writeFileSync(upload.tmpPath, data, { flag: "a" });
  upload.received += data.length;
  upload.nextSeq += 1;
  return { received: upload.received, nextSeq: upload.nextSeq };
}

/** 收尾：校验确实是 docx，落盘成模板并启用它。 */
export function finishTemplateUpload(ctx: ServiceContext, rawId: string): { activeId: string; templates: TemplateView[] } {
  const id = assertId(rawId, "上传 id");
  const upload = uploads.get(id);
  if (!upload) throw HttpError.notFound("模板上传会话不存在或已结束，请重新上传", "UPLOAD_NOT_FOUND");
  uploads.delete(id);

  const bytes = readFileSync(upload.tmpPath);
  rmSync(upload.tmpPath, { force: true });
  try {
    validateDocx(bytes);
  } catch (error) {
    throw error instanceof HttpError ? error : HttpError.badRequest("这不是有效的 docx 文件");
  }

  const index = readIndex(ctx);
  const templateId = newId("tpl");
  mkdirSync(templateDir(ctx), { recursive: true });
  writeFileSync(templateFile(ctx, templateId), bytes);

  // 同名模板只留最新那份：反复上传同一份文件不该把清单撑满
  const templates = index.templates.filter((item) => item.name !== upload.name);
  templates.push({ id: templateId, name: upload.name, sizeBytes: bytes.length, createdAt: nowIso() });
  writeIndex(ctx, { activeId: templateId, templates });
  return listTemplates(ctx);
}

/* ---------------- 启用 / 删除 / 下载 ---------------- */

/** 启用某一份模板。 */
export function activateTemplate(ctx: ServiceContext, rawId: string): { activeId: string; templates: TemplateView[] } {
  const id = assertId(rawId, "模板 id");
  const index = readIndex(ctx);
  if (!index.templates.some((item) => item.id === id)) {
    throw HttpError.notFound(`模板不存在：${id}`, "TEMPLATE_NOT_FOUND");
  }
  writeIndex(ctx, { ...index, activeId: id });
  return listTemplates(ctx);
}

/** 删除模板：删掉正在启用的那份时，自动启用剩下的第一份。 */
export function removeTemplate(ctx: ServiceContext, rawId: string): { activeId: string; templates: TemplateView[] } {
  const id = assertId(rawId, "模板 id");
  const index = readIndex(ctx);
  const templates = index.templates.filter((item) => item.id !== id);
  if (templates.length === index.templates.length) {
    throw HttpError.notFound(`模板不存在：${id}`, "TEMPLATE_NOT_FOUND");
  }
  rmSync(templateFile(ctx, id), { force: true });
  const activeId = index.activeId === id ? (templates[0]?.id ?? "") : index.activeId;
  writeIndex(ctx, { activeId, templates });
  return listTemplates(ctx);
}

/** 当前启用的模板；没有启用任何模板时返回 null。 */
export function activeTemplate(ctx: ServiceContext): TemplateRecord | null {
  const index = readIndex(ctx);
  return index.templates.find((item) => item.id === index.activeId) ?? null;
}

/** 按 id 取模板文件的路径与大小，供「下载模板」登记一次性下载地址。 */
export function templateFileInfo(ctx: ServiceContext, rawId: string): { path: string; size: number; name: string } {
  const id = assertId(rawId, "模板 id");
  const record = readIndex(ctx).templates.find((item) => item.id === id);
  if (!record) throw HttpError.notFound(`模板不存在：${id}`, "TEMPLATE_NOT_FOUND");
  const path = templateFile(ctx, id);
  if (!existsSync(path)) throw HttpError.notFound(`模板文件已不存在：${id}`, "TEMPLATE_FILE_MISSING");
  return { path, size: fileSize(path) ?? record.sizeBytes, name: record.name };
}

/* ---------------- 渲染 ---------------- */

/** 字段取值：只接受字符串，并限制单字段长度。 */
function collectValues(raw: unknown): Record<string, string> {
  const source = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const values: Record<string, string> = {};
  for (const { key } of TEMPLATE_FIELDS) {
    const value = asString(source[key]);
    if (!value) continue;
    values[key] = value.length > MAX_VALUE_CHARS ? `${value.slice(0, MAX_VALUE_CHARS)}\n…` : value;
  }
  return values;
}

/** 渲染结果：docx 本体 + 按模板版式画好的 PDF（画不出来时为 null）。 */
export type RenderedTemplate = { bytes: Buffer; pdf: Buffer | null };

/**
 * 用模板渲染一份 docx，并顺带画出同样版式的 PDF。
 *
 * 面板把「确认会议内容」页上的字段原样送来，这里只做替换与打包，
 * 不认识模板里的业务含义——换模板不需要动服务。
 *
 * PDF 是服务端自己排的（见 pdf.ts）：解析排版、画内容流都在这里完成，不依赖用户
 * 机器上装没装 Word。解析或绘制失败时只把 pdf 置空（面板回退内置排版），
 * docx 本体照常给出。
 */
export function renderTemplate(bytes: Buffer, values: Record<string, string>): RenderedTemplate {
  const entries = unzip(bytes);
  if (!entries.some((entry) => entry.name === "word/document.xml")) {
    throw HttpError.badRequest("模板缺少 word/document.xml");
  }
  let documentXml = "";
  const rendered = entries.map((entry) => {
    if (!CONTENT_PART.test(entry.name)) return entry;
    const xml = substitutePlaceholders(entry.data.toString("utf8"), values);
    if (entry.name === "word/document.xml") documentXml = xml;
    return { name: entry.name, data: Buffer.from(xml, "utf8") };
  });

  return { bytes: zip(rendered), pdf: renderPdf(rendered, documentXml) };
}

/** 按模板版式画 PDF；解析或绘制出问题时返回 null，由面板回退到内置排版。 */
function renderPdf(entries: readonly ZipEntry[], documentXml: string): Buffer | null {
  const text = (name: string): string => entries.find((entry) => entry.name === name)?.data.toString("utf8") ?? "";
  const parts = (pattern: RegExp): string[] =>
    entries.filter((entry) => pattern.test(entry.name)).map((entry) => entry.data.toString("utf8"));
  try {
    return renderDocxPdf(
      parseDocx({
        document: documentXml,
        styles: text("word/styles.xml"),
        headers: parts(/^word\/header\d*\.xml$/),
        footers: parts(/^word\/footer\d*\.xml$/),
      }),
    );
  } catch {
    return null;
  }
}

/** 用当前启用的模板渲染；没有启用模板时返回 null，由面板回退到内置排版。 */
export function renderActiveTemplate(
  ctx: ServiceContext,
  rawValues: unknown,
): { name: string; template: TemplateRecord; base64: string; sizeBytes: number; pdf: Buffer | null } | null {
  const record = activeTemplate(ctx);
  if (!record) return null;
  const rendered = renderTemplate(readFileSync(templateFile(ctx, record.id)), collectValues(rawValues));
  if (rendered.bytes.length > MAX_RENDER_BYTES) {
    throw HttpError.badRequest(
      `渲染结果 ${Math.round(rendered.bytes.length / 1024)}KB 超过上限 ${Math.round(MAX_RENDER_BYTES / 1024)}KB：请精简模板里的图片等大体积内容`,
      "RENDER_TOO_LARGE",
    );
  }
  return {
    name: record.name,
    template: record,
    base64: rendered.bytes.toString("base64"),
    sizeBytes: rendered.bytes.length,
    // 过大的 PDF 不塞进响应：按内置排版给一份，别把页面拖垮
    pdf: rendered.pdf && rendered.pdf.length <= MAX_PDF_BYTES ? rendered.pdf : null,
  };
}
