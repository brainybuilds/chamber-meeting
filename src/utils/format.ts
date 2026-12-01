export const pad2 = (n: number): string => String(n).padStart(2, "0");

/** mm:ss，超过一小时显示 h:mm:ss。 */
export function formatTimer(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const text = `${pad2(Math.floor((total % 3600) / 60))}:${pad2(total % 60)}`;
  return hours > 0 ? `${hours}:${text}` : text;
}

/** hh:mm:ss。 */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${pad2(Math.floor(total / 3600))}:${pad2(Math.floor((total % 3600) / 60))}:${pad2(total % 60)}`;
}

/** mm:ss，用于转写时间轴。 */
export function formatSegTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function clampText(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/** 「2026年9月26日 8:57:30秒」。 */
export function formatDateTime(date = new Date()): string {
  const text = `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  return `${text} ${date.getHours()}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}秒`;
}

/** 「9月26日 · 星期六」。 */
export function dateLine(): string {
  const d = new Date();
  return `${d.getMonth() + 1}月${d.getDate()}日 · ${d.toLocaleDateString("zh-CN", { weekday: "long" })}`;
}

/** 「2026年9月27日 20:08:32」：录音起始时刻等场景使用。 */
export function formatStamp(date = new Date()): string {
  const day = `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  return `${day} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

/* ---------------- 会议时间：控件取值 ↔ 文本 ---------------- */

/**
 * 会议时间控件的取值，与「确认会议内容」页上的三个原生输入一一对应：
 * `date` 是日期控件的 `YYYY-MM-DD`，`start` / `end` 是时间控件的 `HH:MM`（没有秒）。
 * 空串表示这一项还没填。
 */
export type MeetingTimeFields = { date: string; start: string; end: string };

/** `HH:MM`；时间控件只会给出这种完整写法。 */
const CLOCK_PATTERN = /(\d{1,2}):(\d{2})/g;
/** 「2026年10月4日」：`formatWindow` 写出来的完整日期。 */
const FULL_DAY_PATTERN = /(\d{4})年(\d{1,2})月(\d{1,2})日/;
/** 「10月4日」：没有年份的占位写法（`dateLine`）。 */
const MONTH_DAY_PATTERN = /(\d{1,2})月(\d{1,2})日/;
/** 日期控件的取值。 */
const DATE_VALUE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const isoDay = (year: number, month: number, day: number): string => `${year}-${pad2(month)}-${pad2(day)}`;

/**
 * 会议时间文本 → 控件取值。
 *
 * 这条文本可能是应用自己写的（`formatWindow` 的录音时间窗、`dateLine` 的占位日期），
 * 也可能是用户以前手打的说法：能认出来的部分填进控件，认不出来的留空，由用户补。
 *
 * 没有年份的「10月4日」按今年算：那是 `dateLine` 的占位写法，会议就是今天开的。
 */
export function parseMeetingTime(text: string): MeetingTimeFields {
  const clocks = [...text.matchAll(CLOCK_PATTERN)].map((match) => `${pad2(Number(match[1]))}:${match[2]}`);
  const full = FULL_DAY_PATTERN.exec(text);
  const partial = full ? null : MONTH_DAY_PATTERN.exec(text);
  const date = full
    ? isoDay(Number(full[1]), Number(full[2]), Number(full[3]))
    : partial
      ? isoDay(new Date().getFullYear(), Number(partial[1]), Number(partial[2]))
      : "";
  return { date, start: clocks[0] ?? "", end: clocks[1] ?? "" };
}

/** 日期取值 →「2026年10月4日」；还没选全时返回空串。 */
function dayText(value: string): string {
  const match = DATE_VALUE_PATTERN.exec(value);
  return match ? `${Number(match[1])}年${Number(match[2])}月${Number(match[3])}日` : "";
}

/** 日期取值的第二天 →「2026年10月5日」；取值不完整时返回空串。 */
function nextDayText(value: string): string {
  const match = DATE_VALUE_PATTERN.exec(value);
  if (!match) return "";
  const next = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + 1);
  return `${next.getFullYear()}年${next.getMonth() + 1}月${next.getDate()}日`;
}

/** 「22:00」「22:00 到 23:30」；跨天的结束端按 `formatWindow` 的写法带上日期。 */
function windowText(fields: MeetingTimeFields): string {
  const { start, end } = fields;
  if (!start || !end) return start || end;
  if (end >= start) return `${start} 到 ${end}`;
  const next = nextDayText(fields.date);
  return next ? `${start} 到 ${next} ${end}` : `${start} 到 ${end}`;
}

/**
 * 控件取值 → 会议时间文本。
 *
 * 与 `formatWindow` 保持同一套写法（跨天时结束端带上日期），这样录完音自动填进来的
 * 时间窗与用户手工改过的值看起来完全一致。
 */
export function composeMeetingTime(fields: MeetingTimeFields): string {
  return [dayText(fields.date), windowText(fields)].filter(Boolean).join(" ");
}

/**
 * 时间窗：「2026年9月27日 20:08 到 21:35」，用于会议的起止时间。
 *
 * 跨天时结束端也带日期（「…23:40 到 9月28日 00:15」），否则只补时分。
 */
export function formatWindow(startMs: number, endMs: number): string {
  const start = new Date(startMs);
  const end = new Date(endMs);
  const day = (date: Date): string => `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  const clock = (date: Date): string => `${date.getHours()}:${pad2(date.getMinutes())}`;
  const head = `${day(start)} ${clock(start)}`;
  return day(start) === day(end) ? `${head} 到 ${clock(end)}` : `${head} 到 ${day(end)} ${clock(end)}`;
}
