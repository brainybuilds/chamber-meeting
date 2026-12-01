import { el } from "../utils/dom";
import { icon } from "./icons";

/** 主卡片：头部（标题区） + 内容区。 */
export function card(): { section: HTMLElement; head: HTMLElement; headText: HTMLElement; body: HTMLElement } {
  const section = el("section", "cm-card");
  const head = el("div", "cm-card-head");
  const headText = el("div", "cm-card-head-text");
  head.appendChild(headText);
  section.appendChild(head);
  return { section, head, headText, body: section };
}

/**
 * 写入卡片头部文案，并返回一个未挂载的右侧 pill 容器，
 * 调用方需要时再自行 append。
 */
export function headContent(
  headText: HTMLElement,
  kicker: string,
  kickerTone: string,
  title: string,
  sub: string,
): HTMLElement {
  const k = el("span", "cm-kicker");
  k.dataset.tone = kickerTone;
  k.appendChild(el("span", "cm-dot"));
  k.appendChild(el("span", undefined, kicker));
  headText.appendChild(k);
  headText.appendChild(el("div", "cm-card-title", title));
  const subNode = el("div", "cm-card-sub", sub);
  // 没有副标题时不占位（连外边距一起收起），标题下方直接接内容
  subNode.hidden = !sub;
  headText.appendChild(subNode);
  return el("span", "cm-pill");
}

/** 卡片内的分区。 */
export function addSection(
  parent: HTMLElement,
  title: string,
): { block: HTMLElement; body: HTMLElement; meta: HTMLElement } {
  const block = el("div", "cm-section");
  const head = el("div", "cm-section-head");
  head.appendChild(el("span", "cm-section-title", title));
  const meta = el("div", "cm-section-meta");
  head.appendChild(meta);
  block.appendChild(head);
  parent.appendChild(block);
  return { block, body: block, meta };
}

export function bar(value: number, tone?: "success" | "warning"): { node: HTMLElement; set: (next: number) => void } {
  const node = el("div", "cm-bar");
  if (tone) node.dataset.tone = tone;
  const fill = el("i");
  fill.style.width = `${Math.max(0, Math.min(100, value))}%`;
  node.appendChild(fill);
  return {
    node,
    set: (next: number) => {
      fill.style.width = `${Math.max(0, Math.min(100, next))}%`;
    },
  };
}

export function strip(
  tone: string,
  text: string,
  iconName?: string,
): { node: HTMLElement; set: (tone: string, text: string) => void } {
  const node = el("div", "cm-strip");
  node.dataset.tone = tone;
  const iconSlot = el("span", "cm-slot");
  if (iconName) iconSlot.appendChild(icon(iconName, 13));
  const label = el("span", undefined, text);
  node.append(iconSlot, label);
  return {
    node,
    set: (nextTone: string, nextText: string) => {
      node.dataset.tone = nextTone;
      label.textContent = nextText;
    },
  };
}

/** 右侧边栏卡片。 */
export function railCard(title: string): { node: HTMLElement; head: HTMLElement } {
  const node = el("div", "cm-rail-card");
  const head = el("div", "cm-rail-head");
  head.appendChild(el("span", "cm-rail-title", title));
  node.appendChild(head);
  return { node, head };
}

export function iconButton(
  name: string,
  label: string,
  /** 传入事件，便于把按钮放进可点击的容器（如列表行）里时阻止冒泡。 */
  onClick: (event: MouseEvent) => void,
  tone?: "error",
): HTMLButtonElement {
  const button = el("button", "cm-iconbtn");
  button.type = "button";
  button.title = label;
  button.setAttribute("aria-label", label);
  if (tone) button.dataset.tone = tone;
  button.appendChild(icon(name, 15));
  button.addEventListener("click", onClick);
  return button;
}

/**
 * 让文本域的高度跟着内容走。
 *
 * 多行字段原来按固定行数铺开：内容少时留一大片空白、内容多时又要在小框里滚动。
 * 这里按真实内容高度算，上下各留 `minRows` / `maxRows` 行：
 * 短内容不留空、长内容到上限才滚动。
 *
 * 量之前先把 `rows` 收成 1：`scrollHeight` 不会小于当前框高，不收掉默认行数就量不准
 * 内容变短的情况。挂载时量一次，之后每次输入、每次窗口缩放再量。
 *
 * 调用方拿到的是 `{ fit, dispose }`：程序改过内容（例如后台 AI 把结果填进来）之后
 * 要自己调一次 `fit`，页面离开时调 `dispose`（见 app/lifecycle 的 onUnmount）。
 */
export type AutoGrowHandle = {
  /** 重新按当前内容量一次高度。 */
  fit: () => void;
  dispose: () => void;
};

export function autoGrowTextarea(
  box: Element,
  options: { minRows?: number; maxRows?: number } = {},
): AutoGrowHandle {
  const area = box.querySelector("textarea");
  if (!area) return { fit: () => undefined, dispose: () => undefined };
  const style = window.getComputedStyle(area);
  const lineHeight = Number.parseFloat(style.lineHeight) || 20;
  const padding = (Number.parseFloat(style.paddingTop) || 0) + (Number.parseFloat(style.paddingBottom) || 0);
  const min = (options.minRows ?? 2) * lineHeight + padding;
  const max = Math.max(min, (options.maxRows ?? 12) * lineHeight + padding);
  // 高度自己算，就不需要再让用户拖右下角改变它
  area.classList.add("cm-autogrow");

  const fit = (): void => {
    area.rows = 1;
    area.style.height = "auto";
    const next = Math.min(Math.max(area.scrollHeight, min), max);
    area.style.height = `${next}px`;
    // 到上限之后才让框内滚动：没到上限时藏掉滚动条，免得为 1px 误差闪一条出来
    area.style.overflowY = area.scrollHeight > next ? "auto" : "hidden";
  };

  // fit 必须排在 SDK 的 input 监听之后：它要先把手写的值落进 props（paint 会重置 rows），
  // 再按最终内容量高度
  area.addEventListener("input", fit);
  // 面板宽度变了，换行位置就变，高度得跟着重算（否则内容会被裁掉）
  window.addEventListener("resize", fit);
  fit();

  return {
    fit,
    dispose: () => {
      area.removeEventListener("input", fit);
      window.removeEventListener("resize", fit);
    },
  };
}

/** 图标 + 文字的小标签，用于信息行。 */
export function chipNode(iconName: string, text: string): HTMLElement {
  const node = el("span");
  node.style.display = "inline-flex";
  node.style.alignItems = "center";
  node.style.gap = "5px";
  node.appendChild(icon(iconName, 13));
  node.appendChild(el("span", undefined, text));
  return node;
}
