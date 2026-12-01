import { avatarChar, tintOf } from "../state/meeting";
import type { Participant } from "../types";
import { el } from "../utils/dom";

export function avatarNode(person: Participant | undefined, extraClass?: string): HTMLElement {
  const node = el("div", extraClass ? `cm-av ${extraClass}` : "cm-av", avatarChar(person));
  if (person) node.dataset.c = String(tintOf(person.id));
  return node;
}

/** 头像叠放，超出部分显示 +N。 */
export function avatarStack(people: Participant[], max = 4): HTMLElement {
  const stack = el("div", "cm-av-stack");
  const visible = people.slice(0, max);
  for (const person of visible) stack.appendChild(avatarNode(person));
  if (people.length > visible.length) {
    stack.appendChild(el("div", "cm-av cm-av-more", `+${people.length - visible.length}`));
  }
  return stack;
}
