import { meetingTitle, nameOf, participantLine, state } from "./meeting";

/**
 * 会议纪要模板的字段对照与取值。
 *
 * 模板里的 `{{字段}}` 对应「确认会议内容」页上的哪一项，在这里集中说清楚：
 * 后台管理的「会议纪要模板管理」用它渲染对照表，「获取会议文件」用同一份定义
 * 把当前会议内容填进模板。两边共用一处，改字段只需要改这里。
 */
export type TemplateField = {
  /** 占位符名：模板里写 `{{title}}`。 */
  key: string;
  /** 对应「确认会议内容」页上的哪一项。 */
  label: string;
  /** 取值口径：这一项具体会填成什么。 */
  hint: string;
};

export const TEMPLATE_FIELDS: readonly TemplateField[] = [
  { key: "title", label: "会议主题", hint: "确认后的会议标题；未确认时是「未命名会议」" },
  { key: "time", label: "会议时间", hint: "会议时间：录音时间窗，或人工填写的内容" },
  { key: "location", label: "会议地点", hint: "会议地点，默认「网络会议」" },
  { key: "participants", label: "参会人员", hint: "一行一位：姓名（职务 · 角色）；职务没识别出来时只留角色" },
  { key: "summary", label: "会议摘要", hint: "摘要正文" },
  { key: "process", label: "会议过程", hint: "过程说明正文" },
  { key: "todos", label: "待办事项", hint: "一行一条：事项 · 待办人 · 预期时间" },
  { key: "conclusion", label: "关键结论", hint: "一行一条结论" },
];

/** 没写内容时的占位文字：与 docx 导出保持一致，空着的地方一眼能看出来。 */
const EMPTY = "（未填写）";

/**
 * 单个字段的字符上限。
 *
 * 纪要字段本来就是归纳过的短文，正常远达不到；设上限是为了让渲染请求
 * 始终留在宿主的请求体上限内（8 个字段合计约 32KB 字符）。
 */
const MAX_FIELD_CHARS = 4000;

const clampField = (text: string): string =>
  text.length > MAX_FIELD_CHARS ? `${text.slice(0, MAX_FIELD_CHARS)}\n…` : text;

/** 当前会议内容 → 模板字段取值。 */
export function templateValues(): Record<string, string> {
  const participants = state.participants.length
    ? state.participants.map((person) => participantLine(person)).join("\n")
    : EMPTY;
  const todos = state.todos.length
    ? state.todos
        .map((item) => `· ${item.title || EMPTY} · 待办人：${nameOf(item.ownerId)} · 预期时间：${item.dueAt || EMPTY}`)
        .join("\n")
    : "（无待办）";
  return {
    title: clampField(meetingTitle()),
    time: clampField(state.date.trim() || EMPTY),
    location: clampField(state.location.trim() || EMPTY),
    participants: clampField(participants),
    summary: clampField(state.summary.trim() || EMPTY),
    process: clampField(state.process.trim() || EMPTY),
    todos: clampField(todos),
    conclusion: clampField(state.conclusion.trim() || EMPTY),
  };
}
