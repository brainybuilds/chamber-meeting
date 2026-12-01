import { mountButton, mountCheckbox, mountSelect, mountTextField } from "@openchamber/sdk/ui";
import type { Handle } from "@openchamber/sdk/ui";
import { onUnmount, track } from "../app/lifecycle";
import { addSection, autoGrowTextarea, bar, card, iconButton, railCard, strip } from "../components/blocks";
import { mountMeetingTimeField } from "../components/datetime";
import { stageFailedTask, stageStatus, subscribePipeline } from "../services/ai-pipeline";
import { flushParticipants, persistParticipants } from "../services/participant-store";
import {
  UNTITLED_TITLE,
  applyMeetingDefaults,
  isTitlePending,
  setMeetingTitle,
  state,
  totalDuration,
} from "../state/meeting";
import type { Participant, ViewContext } from "../types";
import { el, uid } from "../utils/dom";
import { formatTimer } from "../utils/format";

/** 步骤 3：确认会议内容。 */
export function mountContentPage(ctx: ViewContext): void {
  const workspace = ctx.workspace;

  // 会议时间/地点为空时补默认值：时间取录音时间窗，地点默认「网络会议」
  applyMeetingDefaults();

  const rail = el("div", "cm-rail");
  const wrap = el("div");
  workspace.append(wrap, rail);

  // 页头那一整块（步骤名、状态、说明）与下方内容重复，去掉，保持界面简洁。
  const main = card();
  main.head.remove();
  wrap.appendChild(main.section);

  /*
   * 后台「AI整理纪要」的进度。
   *
   * 「下一步」会直接在后台把这一段处理起起来（见 app/shell 的 startFollowingStage），
   * 所以这一页可能是在 AI 还在跑的时候进来的：先显示进度，结果到了再填进下面的字段
   * （见页末的订阅）。
   */
  const minutesStrip = strip("warning", "", "sparkles");
  minutesStrip.node.classList.add("cm-hidden");
  main.section.insertBefore(minutesStrip.node, main.section.firstChild);

  /* ---------- 会议信息 ---------- */
  // 一行一项：左侧标签、右侧内容；主题独占一行，时间与地点同一行，参会人员可直接编辑。
  const infoSection = addSection(main.section, "会议信息");
  const peopleCount = el("span", undefined, `${state.participants.length} 位参与人`);
  infoSection.meta.appendChild(peopleCount);
  const infoRows = el("div", "cm-info-list");
  infoSection.body.appendChild(infoRows);

  // 会议主题由 AI 识别或人工确认：人工填写/修改即视为已确认，清空则回到待确认。
  // 已确认时不再提示「主题已确认」，只有待确认时才给一句说明。
  const titleHelper = (): string => (isTitlePending() ? "AI 尚未识别确认，填写后即视为确认" : "");
  const titleRow = el("div", "cm-field-row");
  infoRows.appendChild(titleRow);
  const titleField = track(
    mountTextField(titleRow, {
      label: "会议主题",
      value: state.title,
      placeholder: UNTITLED_TITLE,
      helper: titleHelper(),
      onChange: (value) => {
        setMeetingTitle(value);
        titleField.update({ value, helper: titleHelper() });
        ctx.refreshTitle();
        paintRail();
      },
    }),
  );

  const datePlaceRow = el("div", "cm-info-row-2");
  infoRows.appendChild(datePlaceRow);
  // 会议时间是「年月日 + 起止时分」三个控件，独占一整行；会议地点跟在它后面
  const dateRow = el("div", "cm-field-row cm-span-2");
  const placeRow = el("div", "cm-field-row");
  datePlaceRow.append(dateRow, placeRow);
  track(
    mountMeetingTimeField(dateRow, {
      value: state.date,
      onChange: (value) => {
        state.date = value;
        // 人工改过就固化下来：之后再加录音也不会把这里改回录音时间窗
        state.dateConfirmed = true;
        paintRail();
      },
    }),
  );
  const placeField = track(
    mountTextField(placeRow, {
      label: "会议地点",
      value: state.location,
      onChange: (value) => {
        state.location = value;
        placeField.update({ value });
        paintRail();
      },
    }),
  );

  // 参会人员可直接编辑：名单在「确认参与人」那一步维护，这里也支持手工修改（顿号或逗号分隔）。
  const peopleRow = el("div", "cm-field-row");
  infoRows.appendChild(peopleRow);
  track(
    mountTextField(peopleRow, {
      label: "参会人员",
      value: state.participants.map((person) => person.name.trim()).filter(Boolean).join("、"),
      placeholder: "录入姓名，多人用顿号或逗号分隔",
      helper: "可直接编辑，多人用顿号、逗号分隔",
      onChange: (value) => {
        syncParticipants(value);
        peopleCount.textContent = `${state.participants.length} 位参与人`;
        // 待办人的候选取自名单：名单变了，下拉选项要跟着更新
        paintTodos();
        paintRail();
      },
    }),
  );

  /**
   * 把录入文本同步进名单。
   *
   * 同名保留原记录（沿用 id、角色等），新名字按「手动添加」建人，文本里去掉的名字
   * 从名单移除；改动走参与者持久化，与第二步「确认参与人」共用同一套落库逻辑。
   */
  function syncParticipants(text: string): void {
    const seen = new Set<string>();
    const names: string[] = [];
    for (const part of text.split(/[、,，;；\n\r\t]+/)) {
      const name = part.trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      names.push(name);
    }
    const known = new Map(state.participants.map((person) => [person.name.trim(), person]));
    const next: Participant[] = names.map((name) => {
      const person = known.get(name);
      if (person) {
        known.delete(name);
        return person;
      }
      return { id: uid("p"), name, title: "", email: "", role: "参与者", confirmed: true, source: "手动添加" };
    });
    // 被删掉的人还挂在待办上时把归属清空，免得留一个指向不存在的人
    for (const removed of known.values()) {
      for (const item of state.todos) if (item.ownerId === removed.id) item.ownerId = "";
    }
    state.participants = next;
    persistParticipants();
  }

  /* ---------- 会议摘要 ---------- */
  const summarySection = addSection(main.section, "会议摘要");
  const summaryBox = el("div");
  summarySection.body.appendChild(summaryBox);
  const summaryField = track(
    mountTextField(summaryBox, {
      value: state.summary,
      multiline: true,
      rows: 4,
      placeholder: "由 AI 依据逐字记录归纳",
      helper: `${state.summary.length} 字 · 由录音转写生成`,
      onChange: (value) => {
        state.summary = value;
        summaryField.update({ value, helper: `${value.length} 字 · 由录音转写生成` });
        paintRail();
      },
    }),
  );
  const summaryGrow = autoGrowTextarea(summaryBox);
  onUnmount(summaryGrow.dispose);

  /* ---------- 会议过程 ---------- */
  const processSection = addSection(main.section, "会议过程");
  const processBox = el("div");
  processSection.body.appendChild(processBox);
  const processField = track(
    mountTextField(processBox, {
      value: state.process,
      multiline: true,
      rows: 4,
      placeholder: "由 AI 依据逐字记录按时间先后归纳整场会议是怎么开的",
      helper: `${state.process.length} 字 · 由录音转写生成`,
      onChange: (value) => {
        state.process = value;
        processField.update({ value, helper: `${value.length} 字 · 由录音转写生成` });
        paintRail();
      },
    }),
  );
  const processGrow = autoGrowTextarea(processBox);
  onUnmount(processGrow.dispose);

  /* ---------- 待办事项 ---------- */
  const todoSection = addSection(main.section, "待办事项");
  const addTodoBox = el("div");
  todoSection.meta.appendChild(addTodoBox);
  track(
    mountButton(addTodoBox, {
      label: "添加待办",
      variant: "ghost",
      size: "sm",
      onClick: () => {
        state.todos.push({
          id: uid("t"),
          title: "",
          confirmed: false,
          ownerId: state.participants[0]?.id ?? "",
          dueAt: "",
        });
        paintTodos();
        paintRail();
      },
    }),
  );
  const todoBox = el("div");
  todoSection.body.appendChild(todoBox);

  let todoHandles: Array<Handle<Record<string, unknown>>> = [];
  function paintTodos(): void {
    for (const handle of todoHandles) handle.dispose();
    todoHandles = [];
    todoBox.replaceChildren();

    if (!state.todos.length) {
      // 待办为空是正常结果：给一行说明就够，不用带有大块留白的空状态
      // （SDK 的空状态上下各留 40px，一屏里这里占得太多）
      todoBox.appendChild(el("div", "cm-note", "暂无待办 · AI 没有从会议里抽取到需要后续处理的事项，可点右上角「添加待办」"));
      return;
    }

    const rows = el("div", "cm-rows");
    todoBox.appendChild(rows);

    for (const item of state.todos) {
      const row = el("div", "cm-item");
      const top = el("div", "cm-item-top");

      const checkBox = el("div", "cm-slot");
      top.appendChild(checkBox);
      todoHandles.push(
        mountCheckbox(checkBox, {
          label: "",
          checked: item.confirmed,
          onChange: (checked) => {
            item.confirmed = checked;
            paintRail();
            ctx.refreshChrome();
          },
        }) as unknown as Handle<Record<string, unknown>>,
      );

      const fieldBox = el("div", "cm-item-main");
      top.appendChild(fieldBox);
      const field = mountTextField(fieldBox, {
        value: item.title,
        placeholder: "待办事项内容",
        onChange: (value) => {
          item.title = value;
          field.update({ value });
        },
      });
      todoHandles.push(field as unknown as Handle<Record<string, unknown>>);

      top.appendChild(
        iconButton(
          "trash",
          "删除待办",
          () => {
            const index = state.todos.findIndex((entry) => entry.id === item.id);
            if (index >= 0) state.todos.splice(index, 1);
            paintTodos();
            paintRail();
          },
          "error",
        ),
      );
      row.appendChild(top);

      const meta = el("div", "cm-item-meta");
      meta.dataset.indent = "sm";

      // 待办人：AI 认不出来时留空，由人工从名单里选
      const ownerBox = el("div", "cm-w-role");
      meta.appendChild(ownerBox);
      todoHandles.push(
        mountSelect(ownerBox, {
          value: item.ownerId,
          placeholder: "待办人",
          options: state.participants.map((p) => ({ id: p.id, label: p.name, hint: p.title })),
          onChange: (value) => {
            item.ownerId = value;
          },
        }) as unknown as Handle<Record<string, unknown>>,
      );

      // 预期时间：保留 AI 或人工写的自然语言说法（如「本周五」）
      const dueBox = el("div", "cm-w-due");
      meta.appendChild(dueBox);
      const dueField = mountTextField(dueBox, {
        value: item.dueAt,
        placeholder: "预期时间",
        onChange: (value) => {
          item.dueAt = value;
          dueField.update({ value });
        },
      });
      todoHandles.push(dueField as unknown as Handle<Record<string, unknown>>);

      row.appendChild(meta);
      rows.appendChild(row);
    }
  }

  /* ---------- 关键结论 ---------- */
  const conclusionSection = addSection(main.section, "关键结论");
  const conclusionBox = el("div");
  conclusionSection.body.appendChild(conclusionBox);
  const conclusionField = track(
    mountTextField(conclusionBox, {
      value: state.conclusion,
      multiline: true,
      rows: 3,
      placeholder: "一行一条结论",
      onChange: (value) => {
        state.conclusion = value;
        conclusionField.update({ value });
        paintRail();
      },
    }),
  );
  const conclusionGrow = autoGrowTextarea(conclusionBox);
  onUnmount(conclusionGrow.dispose);

  /* ---------- rail ---------- */
  const completenessCard = railCard("内容完整度");
  const completenessValue = el("div", "cm-progress-value");
  const completenessLabel = el("span", undefined, "已填写");
  const completenessStrong = el("b", undefined, "0%");
  completenessValue.append(completenessLabel, completenessStrong);
  completenessCard.node.appendChild(completenessValue);
  const completenessBar = bar(0);
  completenessBar.node.style.marginTop = "10px";
  completenessCard.node.appendChild(completenessBar.node);
  const completenessNote = el("div", "cm-rail-note", "");
  completenessCard.node.appendChild(completenessNote);
  rail.appendChild(completenessCard.node);

  const todoCard = railCard("待办确认");
  const todoValue = el("div", "cm-progress-value");
  const todoLabel = el("span", undefined, "已确认");
  const todoStrong = el("b", undefined, "0 / 0");
  todoValue.append(todoLabel, todoStrong);
  todoCard.node.appendChild(todoValue);
  const todoBar = bar(0, "success");
  todoBar.node.style.marginTop = "10px";
  todoCard.node.appendChild(todoBar.node);
  const todoNote = el("div", "cm-rail-note", "");
  todoCard.node.appendChild(todoNote);
  rail.appendChild(todoCard.node);

  const summaryRail = railCard("会议概况");
  const summaryList = el("div");
  summaryList.style.marginTop = "8px";
  summaryRail.node.appendChild(summaryList);
  rail.appendChild(summaryRail.node);

  function railRow(label: string, value: string): HTMLElement {
    const row = el("div", "cm-item");
    row.style.padding = "8px 0";
    const top = el("div", "cm-item-top");
    const text = el("div", "cm-item-main");
    text.appendChild(el("div", "cm-item-sub", label));
    text.appendChild(el("div", "cm-item-title", value));
    top.appendChild(text);
    row.appendChild(top);
    return row;
  }

  function paintRail(): void {
    // 没有待办是正常结果，不算缺项；有待办时每条都要有内容
    const todosReady = state.todos.every((item) => item.title.trim().length > 0);
    const checks = [
      state.title.trim().length > 0,
      state.summary.trim().length > 0,
      state.process.trim().length > 0,
      todosReady,
      state.conclusion.trim().length > 0,
    ];
    const done = checks.filter(Boolean).length;
    const percent = Math.round((done / checks.length) * 100);
    completenessStrong.textContent = `${percent}%`;
    completenessBar.set(percent);
    const missing: string[] = [];
    if (!checks[0]) missing.push("会议主题");
    if (!checks[1]) missing.push("会议摘要");
    if (!checks[2]) missing.push("会议过程");
    if (!checks[3]) missing.push("待办事项");
    if (!checks[4]) missing.push("关键结论");
    completenessNote.textContent = missing.length ? `还缺 ${missing.join("、")}` : "各项内容均已填写，可以生成纪要";

    const total = state.todos.length;
    const confirmed = state.todos.filter((item) => item.confirmed).length;
    // 无待办时不显示「已确认 0 / 0」与进度条，只留一句提示
    todoValue.hidden = total === 0;
    todoBar.node.hidden = total === 0;
    todoStrong.textContent = `${confirmed} / ${total}`;
    todoBar.set(total ? (confirmed / total) * 100 : 0);
    // 待办为空是正常结果（会上没有需要跟进的事项）：提示「无待办」而不是「0 项待确认」
    todoNote.textContent = !total
      ? "无待办"
      : confirmed === total
        ? "全部待办已确认"
        : `${total - confirmed} 项待办待确认`;

    // 转写文字字数：逐字记录的字数合计（与「AI处理声音」页上的口径一致，都不是纪要里
    // 归纳出来的那几段文字）
    const transcriptChars = state.segments.reduce((sum, segment) => sum + segment.text.trim().length, 0);
    summaryList.replaceChildren(
      railRow("录音时长", formatTimer(totalDuration())),
      railRow("转写段落", `${state.segments.length} 段`),
      railRow("转写文字字数", `${transcriptChars} 字`),
    );
  }

  /* ---------- 后台整理纪要的进度与结果 ---------- */

  /** 后台跑着就给一句说明；失败时说清原因与重试入口。 */
  function paintMinutesStrip(): void {
    const phase = stageStatus("minutes");
    minutesStrip.node.classList.toggle("cm-hidden", phase === "done" || phase === "idle");
    if (phase === "running") {
      minutesStrip.set("warning", "AI 正在整理纪要：摘要、过程与待办生成后会自动填到这里");
      return;
    }
    if (phase === "failed") {
      const reason = stageFailedTask("minutes")?.result || "原因未记录";
      minutesStrip.set("error", `AI整理纪要失败：${reason} · 可点步骤条上的「AI整理纪要」重试`);
    }
  }

  /**
   * 把后台整理出来的纪要填进字段（这一页可能是在 AI 还在跑的时候进来的）。
   *
   * 会议主题也要补填：进这一页时 AI 还没给出标题，输入框是空的，AI 把标题写进状态后，
   * 顶栏与右栏「内容完整度」都直接读状态会自己跟上，只有这个输入框不会自己长出来。
   */
  function adoptMinutes(): void {
    titleField.update({ value: state.title, helper: titleHelper() });
    summaryField.update({ value: state.summary, helper: `${state.summary.length} 字 · 由录音转写生成` });
    processField.update({ value: state.process, helper: `${state.process.length} 字 · 由录音转写生成` });
    conclusionField.update({ value: state.conclusion });
    // 程序改内容不会触发输入事件，文本域的高度得自己重量一次
    summaryGrow.fit();
    processGrow.fit();
    conclusionGrow.fit();
    paintTodos();
    paintRail();
  }

  // 阶段状态一变就刷新提示；跑完的那一下把结果填进字段
  let minutesPhase = stageStatus("minutes");
  onUnmount(
    subscribePipeline(() => {
      const phase = stageStatus("minutes");
      if (phase === minutesPhase) return;
      const finished = phase === "done";
      minutesPhase = phase;
      paintMinutesStrip();
      if (finished) {
        adoptMinutes();
        // 纪要整理完，这一步的内容就齐了（见 app/status 的 wizardStepReady）：
        // 让外壳重算一次底部「下一步」，否则它会一直停在进场时算出的禁用状态
        ctx.refreshChrome();
      }
    }),
  );

  onUnmount(() => {
    for (const handle of todoHandles) handle.dispose();
    todoHandles = [];
  });
  // 离开页面时把还没落盘的名单改动立刻写库
  onUnmount(flushParticipants);

  paintMinutesStrip();
  paintTodos();
  paintRail();
}
