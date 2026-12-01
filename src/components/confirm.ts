import { mountButton } from "@openchamber/sdk/ui";
import { onUnmount } from "../app/lifecycle";
import { el } from "../utils/dom";
import { icon } from "./icons";

export type ConfirmOptions = {
  /** 标题：一句话说明要做什么。 */
  title: string;
  /** 正文：说明影响范围与是否可恢复。 */
  body?: string;
  /** 确认按钮文案，默认「确认」。 */
  confirmLabel?: string;
  /** 危险操作（删除等）用 error 语气：图标与确认按钮都按危险色处理。 */
  tone?: "error";
};

/**
 * 危险操作的二次确认弹层。
 *
 * 返回用户是否确认：点击「取消」、按 Esc、点击遮罩都视为放弃；
 * 视图切换时弹层自动关闭，并按放弃处理，避免回调落在已经卸载的页面上。
 */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const danger = options.tone === "error";
    let settled = false;

    const finish = (ok: boolean): void => {
      if (settled) return;
      settled = true;
      document.removeEventListener("keydown", onKeydown, true);
      backdrop.remove();
      resolve(ok);
    };

    const onKeydown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      finish(false);
    };

    const backdrop = el("div", "cm-modal");
    const card = el("div", "cm-modal-card");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", options.title);

    const head = el("div", "cm-modal-head");
    if (danger) head.dataset.tone = "error";
    head.append(icon(danger ? "alert" : "check", 16), el("div", "cm-modal-title", options.title));
    card.appendChild(head);
    if (options.body) card.appendChild(el("div", "cm-modal-body", options.body));

    const actions = el("div", "cm-modal-actions");
    const cancelBox = el("div");
    const confirmBox = el("div");
    actions.append(cancelBox, confirmBox);
    card.appendChild(actions);
    backdrop.appendChild(card);
    document.body.appendChild(backdrop);

    mountButton(cancelBox, {
      label: "取消",
      variant: "outline",
      size: "sm",
      onClick: () => finish(false),
    });
    mountButton(confirmBox, {
      label: options.confirmLabel ?? "确认",
      variant: danger ? "destructive" : "default",
      size: "sm",
      onClick: () => finish(true),
    });

    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) finish(false);
    });
    document.addEventListener("keydown", onKeydown, true);
    /* 默认焦点给「取消」：误触回车不会执行危险操作。 */
    cancelBox.querySelector("button")?.focus();
    onUnmount(() => finish(false));
  });
}
