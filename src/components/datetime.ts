import type { Handle } from "@openchamber/sdk/ui";
import { el } from "../utils/dom";
import { composeMeetingTime, parseMeetingTime } from "../utils/format";

/**
 * 会议时间控件：日期 + 起止时分。
 *
 * 用浏览器的原生 `date` / `time` 输入：点开就有日历与时间选择，键盘也能直接敲数字
 * （日期敲 `20261004`、时间敲 `1430` 都会被认下来）；`time` 的步长锁在分钟上，
 * 因此没有秒这一栏。
 *
 * 对外仍然是一条会议时间文本（「2026年10月4日 22:00 到 22:00」）：会议时间是会议
 * 资料里的一个字段，数据库、会议列表与导出的纪要都按这条文本读写，控件只做两端的
 * 转换（见 utils/format 的 parseMeetingTime / composeMeetingTime）。
 */
export type MeetingTimeFieldProps = {
  /** 当前的会议时间文本。 */
  value: string;
  /** 用户改完后的会议时间文本。 */
  onChange: (value: string) => void;
};

/** 原生日期 / 时间输入：类型固定，时间锁到分钟（没有秒）。 */
function nativeInput(type: "date" | "time", label: string): HTMLInputElement {
  const input = el("input", "cm-time-input");
  input.type = type;
  if (type === "time") input.step = "60";
  input.setAttribute("aria-label", label);
  return input;
}

export function mountMeetingTimeField(root: Element, props: MeetingTimeFieldProps): Handle<MeetingTimeFieldProps> {
  let current = props;

  // 复用 SDK 字段的类名，标签与内容的排列、配色跟同一页上的其它字段完全一致
  const field = el("label", "oc-sdk oc-sdk-field cm-meeting-time");
  const caption = el("span", "oc-sdk-field-label", "会议时间");
  const box = el("div", "cm-time-inputs");
  const dateInput = nativeInput("date", "会议日期");
  const startInput = nativeInput("time", "开始时间");
  const endInput = nativeInput("time", "结束时间");
  box.append(dateInput, startInput, el("span", "cm-time-sep", "到"), endInput);
  field.append(caption, box);
  root.appendChild(field);

  /**
   * 把一条会议时间文本铺到三个控件上。
   *
   * 值没变时不去写控件：日期与时间是分段录入的，反复写回会打断正在输入的用户。
   */
  function paint(text: string): void {
    const parts = parseMeetingTime(text);
    if (dateInput.value !== parts.date) dateInput.value = parts.date;
    if (startInput.value !== parts.start) startInput.value = parts.start;
    if (endInput.value !== parts.end) endInput.value = parts.end;
  }

  /** 三个控件 → 一条会议时间文本。 */
  function commit(): void {
    const next = composeMeetingTime({ date: dateInput.value, start: startInput.value, end: endInput.value });
    if (next === current.value) return;
    // 记下刚提交的值：change 与回车可能都会走一次，别把同一个改动上报两遍
    current = { ...current, value: next };
    current.onChange(next);
  }

  /** 回车即落定：敲完数字不必再去点别处。 */
  function onKeydown(event: KeyboardEvent): void {
    if (event.key !== "Enter") return;
    event.preventDefault();
    commit();
  }

  const inputs = [dateInput, startInput, endInput];
  // 只在值定下来时提交（change 或回车）：日期/时间是分段录入的，逐次 input 提交会把
  // 中间态（还没填完的「14:__」）当成会议时间写进会议资料
  for (const input of inputs) {
    input.addEventListener("change", commit);
    input.addEventListener("keydown", onKeydown);
  }
  paint(current.value);

  return {
    update: (next) => {
      current = { ...current, ...next };
      paint(current.value);
    },
    dispose: () => {
      for (const input of inputs) {
        input.removeEventListener("change", commit);
        input.removeEventListener("keydown", onKeydown);
      }
      field.remove();
    },
  };
}
