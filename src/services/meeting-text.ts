import { meetingTitle, nameOf, participantLine, participantOf, speakerLabel, state, totalDuration } from "../state/meeting";
import type { TranscriptSource } from "../types";
import { safeFileName } from "../utils/download";
import { formatSegTime, formatTimer } from "../utils/format";

/**
 * 会议材料的文本。
 *
 * 「会议纪要」导出、「转写全文」导出、右侧预览与「投递到 PIC」共用这里的同一份
 * 文本：同一个东西只写一遍，改一处不会让两条路径慢慢走样。
 */

/** 供界面与投递材料共用的转写来源说明。 */
export function transcriptSourceLabel(source: TranscriptSource): string {
  switch (source) {
    case "asr":
      return "录音期实时识别";
    case "offline":
      return "音频离线转写";
    case "demo":
      return "界面演示文本";
    default:
      return "尚未生成";
  }
}

/** 「2026-10-3」：文件名里的日期后缀。 */
export function dateTag(): string {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

/** 逐字记录：每段带时间轴与发言人。 */
export function transcriptText(): string {
  const lines: string[] = [];
  for (const segment of state.segments) {
    const label = speakerLabel(participantOf(segment.speakerId));
    lines.push(`[${formatSegTime(segment.at)}] ${label.name}${label.role ? `（${label.role}）` : ""}：${segment.text}`);
  }
  return lines.join("\n") || "（本次会议没有转写内容）";
}

/** 多行字段按行展开；为空时给一句占位。 */
function pushLines(target: string[], text: string, fallback: string): void {
  for (const part of (text.trim() ? text : fallback).split("\n")) target.push(part);
}

/** 纪要正文（不含标题）：从「时间」到「关键结论」。 */
function pushMinutesBody(lines: string[]): void {
  lines.push(`时间：${state.date || "未填写"}`);
  lines.push(`地点：${state.location || "未填写"}`);
  lines.push(`时长：${formatTimer(totalDuration())}`);
  lines.push("");
  lines.push("参会人");
  if (!state.participants.length) lines.push("（未填写）");
  // 职务没识别出来时不写占位名：只留角色，读起来是「刘洋（参与者）」而不是「刘洋（未识别 · 参与者）」
  for (const person of state.participants) lines.push(`· ${participantLine(person)}`);
  lines.push("");
  lines.push("会议摘要");
  pushLines(lines, state.summary, "（未填写）");
  lines.push("");
  lines.push("会议过程");
  pushLines(lines, state.process, "（未填写）");
  lines.push("");
  lines.push("待办事项");
  if (!state.todos.length) lines.push("（无待办）");
  for (const item of state.todos) {
    lines.push(
      `· ${item.title || "未填写"} · 待办人：${nameOf(item.ownerId)} · 预期时间：${item.dueAt || "未填写"}`,
    );
  }
  lines.push("");
  lines.push("关键结论");
  pushLines(lines, state.conclusion, "（未填写）");
}

/** 会议纪要正文（含标题）：同时用于 docx 导出与右侧预览。 */
export function minutesText(): string {
  const lines: string[] = [];
  lines.push(meetingTitle());
  lines.push("");
  pushMinutesBody(lines);
  return lines.join("\n");
}

/** 纪要正文（不含标题）：投递到 PIC 的会议记录用它，标题由调用方按 Markdown 写。 */
function minutesBodyText(): string {
  const lines: string[] = [];
  pushMinutesBody(lines);
  return lines.join("\n");
}

/* ---------------- 投递到 PIC ---------------- */

/**
 * 投递件的文件名。
 *
 * 带会议 id 有两个作用：同一天两场同名会议不会撞在一起；同一场会议重新投递时
 * 落到同一个名字上覆盖，而不是在收件箱里堆出一串副本（服务侧还会清掉改名前的旧件）。
 */
export function picFileName(): string {
  return `${safeFileName(meetingTitle())}-会议记录-${dateTag()}-${state.id}.md`;
}

/**
 * 投递到 PIC 的那份材料：一份 Markdown，会议纪要 + 逐字记录。
 *
 * 刻意不带「生成时间」这类每次都不同的内容：同一场会议反复投递必须产出同一份
 * 字节，PIC 才能按 sha256 幂等去重（否则每次投递都会多出一条证据）。
 */
export function picConversationText(): string {
  const lines: string[] = [];
  lines.push(`# ${meetingTitle()}`);
  lines.push("");
  lines.push(
    `> 会议记录 · 由 OpenChamber「会议」扩展投递 · 会议 id ${state.id} · 转写来源：${transcriptSourceLabel(
      state.transcriptSource,
    )}`,
  );
  lines.push("");
  lines.push("## 会议纪要");
  lines.push("");
  pushLines(lines, minutesBodyText(), "（未生成）");
  lines.push("");
  lines.push("## 逐字记录");
  lines.push("");
  pushLines(lines, transcriptText(), "（本次会议没有转写内容）");
  lines.push("");
  return lines.join("\n");
}
