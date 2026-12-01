import { mountButton, mountEmpty, mountList } from "@openchamber/sdk/ui";
import type { Handle, ListItem, Tone } from "@openchamber/sdk/ui";
import { onUnmount, track } from "../app/lifecycle";
import { resumeStep } from "../app/status";
import { addSection, card, headContent, iconButton, railCard } from "../components/blocks";
import { confirmAction } from "../components/confirm";
import { notify } from "../openchamber/host";
import { describeServiceError, describeServiceUnavailable } from "../openchamber/service";
import { resetPipeline } from "../services/ai-pipeline";
import { loadMeetingLibrary, openStoredMeeting, removeStoredMeeting } from "../services/meeting-library";
import { serviceReady } from "../services/repository";
import { startNewMeeting, state } from "../state/meeting";
import { HISTORY_STEP_LABELS } from "../types";
import type { HistoryMeeting, HistoryStatus, ViewContext } from "../types";
import { el } from "../utils/dom";
import { formatTimer } from "../utils/format";

const STATUS_TONE: Record<HistoryStatus, Tone> = {
  已完成: "success",
  待确认: "warning",
  已归档: "neutral",
  录音: "neutral",
  确认参与人: "warning",
  确认会议内容: "warning",
  获取会议文件: "info",
};

/** 概览里单独计数的终态。 */
const STATUS_LIST: readonly HistoryStatus[] = ["已完成", "待确认", "已归档"];

/** 仍在向导里的会议：状态文案就是它当前停在哪一步。 */
const PROGRESS_LIST: readonly HistoryStatus[] = Object.values(HISTORY_STEP_LABELS);

/**
 * 「会议列表」视图：列出本地数据库里的全部会议，点击任意一场载入其资料。
 *
 * 由顶栏「会议列表」按钮进入，不属于向导步骤。
 * 数据全部来自 SQLite：读取失败或本地服务不可用时给出原因，不用演示数据顶替。
 */
export function mountMeetingsPage(ctx: ViewContext): void {
  const workspace = ctx.workspace;

  const wrap = el("div");
  const rail = el("div", "cm-rail");
  workspace.append(wrap, rail);

  /* ---------- 会议列表 ---------- */
  const main = card();
  wrap.appendChild(main.section);
  headContent(main.headText, "会议记录", "idle", "会议列表", "选择任意一场可载入其会议资料继续查看");

  const listSection = addSection(main.section, "全部会议");
  const listCount = el("span", undefined, "读取中");
  listSection.meta.appendChild(listCount);
  const listBox = el("div");
  listSection.body.appendChild(listBox);

  const actions = el("div", "cm-form-bar");
  actions.style.marginTop = "16px";
  const homeBox = el("div");
  actions.append(
    homeBox,
    el("div", "cm-note", "会议列表按会议时间倒序排列：点击任意一场载入其资料，点行末的删除按钮可删除整场会议。"),
  );
  main.section.appendChild(actions);
  track(
    mountButton(homeBox, {
      label: "返回首页",
      variant: "outline",
      size: "sm",
      onClick: () => ctx.go("start"),
    }),
  );

  /* ---------- rail: 会议概览 ---------- */
  const overviewCard = railCard("会议概览");
  const overviewList = el("div", "cm-config");
  overviewCard.node.appendChild(overviewList);
  const overviewNote = el("div", "cm-rail-note", "正在读取本地数据库…");
  overviewCard.node.appendChild(overviewNote);
  rail.appendChild(overviewCard.node);

  let meetings: HistoryMeeting[] = [];
  let listHandle: Handle<Record<string, unknown>> | null = null;
  onUnmount(() => {
    listHandle?.dispose();
    listHandle = null;
  });

  function paintOverview(): void {
    overviewList.replaceChildren();
    const rows: Array<[string, string]> = [
      ["会议总数", `${meetings.length} 场`],
      ...STATUS_LIST.map(
        (status): [string, string] => [status, `${meetings.filter((item) => item.status === status).length} 场`],
      ),
      [
        "进行中",
        `${meetings.filter((item) => PROGRESS_LIST.includes(item.status)).length} 场`,
      ],
      ["累计时长", formatTimer(meetings.reduce((sum, item) => sum + item.durationMs, 0))],
      ["累计参会人次", `${meetings.reduce((sum, item) => sum + item.participantCount, 0)} 人次`],
    ];
    for (const [key, value] of rows) {
      const row = el("div", "cm-config-row");
      row.appendChild(el("span", "cm-config-key", key));
      row.appendChild(el("span", "cm-config-val", value));
      overviewList.appendChild(row);
    }
  }

  function paintEmpty(title: string, body: string): void {
    const emptyBox = el("div");
    listBox.replaceChildren(emptyBox);
    listHandle?.dispose();
    listHandle = null;
    void mountEmpty(emptyBox, { title, body });
    overviewList.replaceChildren();
  }

  function paintList(list: HistoryMeeting[]): void {
    const items: ListItem[] = list.map((meeting) => ({
      id: meeting.id,
      title: meeting.title,
      subtitle: `${meeting.date} · ${meeting.location} · ${meeting.participantCount} 位参与人 · ${meeting.todoCount} 项待办`,
      meta: formatTimer(meeting.durationMs),
      badge: { label: meeting.status, tone: STATUS_TONE[meeting.status] },
    }));
    listBox.replaceChildren();
    listHandle?.dispose();
    listHandle = mountList(listBox, {
      items,
      selectedId: null,
      ariaLabel: "所有会议",
      emptyText: "还没有会议记录",
      onSelect: (id) => void openMeeting(id),
    });
    attachRowActions(list);
  }

  /**
   * SDK 列表没有行内操作位：渲染完成后按顺序在每一行的末尾补一个删除按钮。
   * 行本身也是按钮，这里拦下冒泡，避免删到一半顺手把会议打开了。
   */
  function attachRowActions(list: HistoryMeeting[]): void {
    const rows = Array.from(listBox.querySelectorAll(".oc-sdk-row"));
    // 行按数据顺序渲染：数量对不上说明列表结构变了，宁可不加按钮，也不要删错会议。
    if (rows.length !== list.length) return;
    rows.forEach((row, index) => {
      const meeting = list[index];
      const button = iconButton(
        "trash",
        `删除会议《${meeting.title}》`,
        (event) => {
          event.stopPropagation();
          void removeMeeting(meeting);
        },
        "error",
      );
      button.classList.add("cm-row-action");
      row.appendChild(button);
    });
  }

  /** 删除一场会议：二次确认后调用本地服务，再把列表与概览重新读一遍。 */
  async function removeMeeting(meeting: HistoryMeeting): Promise<void> {
    const confirmed = await confirmAction({
      title: "删除会议",
      body: `《${meeting.title}》的录音文件、逐字记录、参与人与待办都会一并删除，删除后无法恢复。`,
      confirmLabel: "删除",
      tone: "error",
    });
    if (!confirmed) return;

    try {
      await removeStoredMeeting(meeting.id);
      // 删掉的正是界面上正在编辑的那一场：清空本地资料，避免后续保存把它写回数据库。
      if (state.id === meeting.id) {
        resetPipeline();
        startNewMeeting();
        ctx.refreshTitle();
        ctx.refreshChrome();
      }
      notify("success", `已删除《${meeting.title}》`);
      await load();
    } catch (error) {
      notify("error", `删除会议失败 · ${describeServiceError(error)}`);
    }
  }

  /** 载入一场会议的资料，并回到这场会议当前该处理的那一步。 */
  async function openMeeting(id: string): Promise<void> {
    try {
      const meeting = await openStoredMeeting(id);
      ctx.refreshTitle();
      ctx.refreshChrome();
      notify("info", `已载入《${meeting.title}》`);
      // 会议做到哪一步就停在哪一步：已经跑完的后台步骤不会被当成没跑过
      ctx.go(resumeStep());
    } catch (error) {
      notify("error", `载入会议失败 · ${describeServiceError(error)}`);
    }
  }

  async function load(): Promise<void> {
    if (!serviceReady()) {
      const reason = await describeServiceUnavailable();
      listCount.textContent = "不可用";
      paintEmpty("本地数据库不可用", "还没有连上本地服务。");
      overviewNote.textContent = reason;
      return;
    }
    try {
      meetings = await loadMeetingLibrary(200);
      listCount.textContent = `${meetings.length} 场`;
      if (!meetings.length) {
        paintEmpty("还没有会议记录", "完成一次录音后，会议会自动写入本地数据库。");
        overviewNote.textContent = "数据来自本地 SQLite 数据库。";
        return;
      }
      paintList(meetings);
      paintOverview();
      overviewNote.textContent = `数据来自本地 SQLite 数据库 · 共 ${meetings.length} 场`;
    } catch (error) {
      const reason = describeServiceError(error);
      listCount.textContent = "读取失败";
      paintEmpty("读取会议记录失败", reason);
      overviewNote.textContent = reason;
    }
  }

  void load();
}
