import { mountBadge, mountButton } from "@openchamber/sdk/ui";
import type { BadgeHandle, Tone } from "@openchamber/sdk/ui";
import { onUnmount, track } from "../app/lifecycle";
import { AI_STAGE_TARGET } from "../app/steps";
import { addSection, bar, card, chipNode, railCard, strip } from "../components/blocks";
import {
  pipelineAudio,
  stageElapsedMs,
  stageFailedTask,
  stageRunningTask,
  stageStatus,
  stageSummary,
  stageTasks,
  startStage,
  subscribePipeline,
} from "../services/ai-pipeline";
import type { AiTaskStatus, AiTaskSummary } from "../services/ai-pipeline";
import { transcriptSourceLabel } from "../services/meeting-text";
import { minutesLlm, minutesLlmSummary } from "../state/minutes-config";
import { asrModeLabel, llmReady, recordingModelConfig } from "../state/model-config";
import { identifiedCount, state } from "../state/meeting";
import type { AiStageId, ViewContext } from "../types";
import { el } from "../utils/dom";
import { formatBytes, formatTimer } from "../utils/format";

const STATUS_TEXT: Record<AiTaskStatus, string> = {
  pending: "等待中",
  running: "处理中",
  done: "已完成",
  skipped: "已跳过",
  failed: "失败",
};
const STATUS_TONE: Record<AiTaskStatus, Tone> = {
  pending: "neutral",
  running: "primary",
  done: "success",
  skipped: "neutral",
  failed: "error",
};

/** 每个后台服务步骤的页面文案。 */
type StageCopy = {
  /** 卡片主标题（处理中）。 */
  runningTitle: string;
  /** 卡片主标题（已完成）。 */
  doneTitle: string;
  /** 卡片副标题：这一步做什么。 */
  sub: string;
  /** 处理对象卡片的字段（key 与 paintTarget 对应）。 */
  rows: ReadonlyArray<{ key: string; label: string }>;
};

const STAGE_COPY: Record<AiStageId, StageCopy> = {
  audio: {
    runningTitle: "AI 正在处理会议声音",
    doneTitle: "会议声音处理完成",
    sub: "读取会议录音并解码、语音活动检测、转写与说话人分离，再依据逐字记录识别到会人员",
    rows: [
      { key: "clips", label: "音频段数" },
      { key: "bytes", label: "文件大小" },
      { key: "duration", label: "音频时长" },
      { key: "speech", label: "有效语音" },
      { key: "segments", label: "逐字记录" },
      { key: "source", label: "转写来源" },
      { key: "model", label: "识别模型" },
    ],
  },
  minutes: {
    runningTitle: "AI 正在整理会议纪要",
    doneTitle: "会议纪要整理完成",
    sub: "依据逐字记录归纳摘要、会议过程与关键结论，并抽取待办事项",
    rows: [
      { key: "segments", label: "逐字记录" },
      { key: "summary", label: "会议摘要" },
      { key: "process", label: "会议过程" },
      { key: "conclusion", label: "关键结论" },
      { key: "todos", label: "待办事项" },
      { key: "people", label: "到会人员" },
      { key: "model", label: "纪要模型" },
    ],
  },
  output: {
    runningTitle: "AI 正在生成会议文件",
    doneTitle: "会议文件生成完成",
    sub: "把会议信息、到会名单、逐字记录与待办写入会议记录库，生成可导出的纪要文件",
    rows: [
      { key: "people", label: "到会人员" },
      { key: "todos", label: "待办事项" },
      { key: "segments", label: "逐字记录" },
      { key: "database", label: "会议记录库" },
      { key: "files", label: "会议文件" },
    ],
  },
};

/** 「6.2 秒」「1 分 05 秒」。 */
function secText(ms: number): string {
  if (ms <= 0) return "0 秒";
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} 秒`;
  return `${Math.floor(ms / 60_000)} 分 ${String(Math.round((ms % 60_000) / 1000)).padStart(2, "0")} 秒`;
}

/** 逐字记录字数。 */
const transcriptChars = (): number => state.segments.reduce((sum, segment) => sum + segment.text.length, 0);

/** 关键结论条数（一行一条）。 */
const conclusionLines = (): number => state.conclusion.split("\n").filter((line) => line.trim()).length;

/**
 * 后台服务步骤页（AI处理声音 / AI整理纪要 / AI生成文件）。
 *
 * 每个页面只展示自己这个阶段的任务与产出：
 *
 * - 进入时如果阶段还没跑过就自动开始处理，处理中展示真实进度、当前任务与耗时；
 * - 阶段完成（或本来就在库里）时展示真实结果，点步骤条随时可以回来查看；
 * - 处理完成后自动进入它后面那个确认步骤，用户也可以点步骤条手动前进；
 * - 任务失败（例如模型连不上）时立刻停在这一步、进度停在失败那一刻，并在底部
 *   给出失败原因与「重试」，点击后重新执行这一阶段的任务。
 *
 * 所有数字都来自真实执行结果：没有数据可处理的任务显示「已跳过」，配置缺失的
 * 显示「未完成」并给出配置入口，而不是伪造成功。
 */
export function mountAiStagePage(ctx: ViewContext, stage: AiStageId): void {
  const copy = STAGE_COPY[stage];
  const target = AI_STAGE_TARGET[stage];
  /** 进入页面时这个阶段是否已经完成：已完成就停在结果页，不再自动往下走。 */
  const startedDone = stageStatus(stage) === "done";

  const workspace = ctx.workspace;

  const wrap = el("div");
  const rail = el("div", "cm-rail");
  workspace.append(wrap, rail);

  /* ---------- main card ---------- */
  // 页头那一整块（步骤名、状态、说明）与下方内容重复，去掉，保持界面简洁。
  const main = card();
  main.head.remove();
  wrap.appendChild(main.section);

  /* ---------- 处理进度 ---------- */
  const progressSection = addSection(main.section, "处理进度");
  const progressMeta = el("span", undefined, "0 / 0 项");
  progressSection.meta.appendChild(progressMeta);

  const progressValue = el("div", "cm-progress-value");
  const progressStrong = el("b", undefined, "0%");
  progressValue.append(el("span", undefined, "整体进度"), progressStrong);
  progressSection.body.appendChild(progressValue);

  const progressBar = bar(0);
  progressBar.node.style.marginTop = "10px";
  progressSection.body.appendChild(progressBar.node);

  const progressStrip = strip("warning", "正在准备后台任务…", "sparkles");
  progressStrip.node.style.marginTop = "12px";
  progressSection.body.appendChild(progressStrip.node);

  const chipRow = el("div", "cm-chiprow");
  chipRow.style.marginTop = "12px";
  const chipDone = chipNode("check", "已完成 0 项");
  const chipUsed = chipNode("clock", "已用 0 秒");
  const chipLeft = chipNode("alert", "未完成 0 项");
  const chipAudio = chipNode("wave", "音频 00:00");
  chipRow.append(chipDone, chipUsed, chipLeft, chipAudio);
  progressSection.body.appendChild(chipRow);

  const setChip = (node: HTMLElement, text: string): void => {
    (node.lastElementChild as HTMLElement).textContent = text;
  };

  /* ---------- AI 任务 ---------- */
  const taskSection = addSection(main.section, "AI 任务");
  const taskMeta = el("span", undefined, "共 0 项");
  taskSection.meta.appendChild(taskMeta);
  const taskList = el("div", "cm-rows");
  taskSection.body.appendChild(taskList);

  type TaskRow = {
    root: HTMLElement;
    status: BadgeHandle;
    setBar: (value: number) => void;
    barNode: HTMLElement;
    elapsed: HTMLElement;
    result: HTMLElement;
  };

  let rows: TaskRow[] = [];
  const badgeHandles: BadgeHandle[] = [];

  function buildRows(): void {
    for (const handle of badgeHandles) handle.dispose();
    badgeHandles.length = 0;
    rows = [];
    taskList.replaceChildren();

    stageTasks(stage).forEach((task, index) => {
      const root = el("div", "cm-item cm-task");
      root.dataset.status = task.status;
      const top = el("div", "cm-item-top");
      top.appendChild(el("span", "cm-task-num", String(index + 1)));

      const text = el("div", "cm-item-main");
      text.appendChild(el("div", "cm-item-title", task.title));
      text.appendChild(el("div", "cm-item-sub", task.detail));
      top.appendChild(text);

      const badgeBox = el("div", "cm-slot");
      top.appendChild(badgeBox);
      const badge = mountBadge(badgeBox, { label: STATUS_TEXT[task.status], tone: STATUS_TONE[task.status] });
      badgeHandles.push(badge);
      root.appendChild(top);

      const meta = el("div", "cm-item-meta");
      const elapsed = el("span", "cm-note", "用时 —");
      const result = el("span", "cm-note", "结果 —");
      meta.append(elapsed, result);
      root.appendChild(meta);

      const taskBar = bar(0);
      taskBar.node.classList.add("cm-task-bar");
      root.appendChild(taskBar.node);

      rows.push({ root, status: badge, barNode: taskBar.node, setBar: taskBar.set, elapsed, result });
      taskList.appendChild(root);
    });
  }

  /* ---------- rail: 任务统计 ---------- */
  const statsCard = railCard("任务统计");
  const statsValue = el("div", "cm-progress-value");
  const statsStrong = el("b", undefined, "0 / 0");
  statsValue.append(el("span", undefined, "已完成"), statsStrong);
  statsCard.node.appendChild(statsValue);
  const statsBar = bar(0);
  statsBar.node.style.marginTop = "10px";
  statsCard.node.appendChild(statsBar.node);

  const statsList = el("div", "cm-config");
  statsList.style.marginTop = "12px";
  statsCard.node.appendChild(statsList);
  const statsRefs: Record<string, HTMLElement> = {};
  for (const [key, label2] of [
    ["running", "处理中"],
    ["pending", "等待中"],
    ["failed", "失败"],
    ["elapsed", "已用时长"],
  ] as Array<[string, string]>) {
    const row = el("div", "cm-config-row");
    row.appendChild(el("span", "cm-config-key", label2));
    const value = el("span", "cm-config-val", "—");
    row.appendChild(value);
    statsRefs[key] = value;
    statsList.appendChild(row);
  }
  rail.appendChild(statsCard.node);

  /* ---------- rail: 处理对象（真实数据） ---------- */
  const targetCard = railCard("处理对象");
  const targetList = el("div", "cm-config");
  targetCard.node.appendChild(targetList);
  const targetRefs: Record<string, HTMLElement> = {};
  for (const row of copy.rows) {
    const node = el("div", "cm-config-row");
    node.appendChild(el("span", "cm-config-key", row.label));
    const value = el("span", "cm-config-val", "—");
    node.appendChild(value);
    targetRefs[row.key] = value;
    targetList.appendChild(node);
  }
  const targetNote = el("div", "cm-rail-note", "");
  targetCard.node.appendChild(targetNote);
  rail.appendChild(targetCard.node);

  /* ---------- 底部操作：只在需要用户动手时才出现 ---------- */
  // 阶段跑完后会停在结果页并由页面自动进入下一步，也可以点步骤条手动前进，
  // 所以底部不再放「进入 XX」按钮与说明文字；底部只保留失败时的「重试」，
  // 点它重新执行当前阶段的任务（任务会先恢复初始状态再从头跑一遍）。
  const actions = el("div", "cm-form-bar cm-hidden");
  actions.style.marginTop = "16px";
  const actionBox = el("div");
  const actionButton = track(
    mountButton(actionBox, {
      label: "开始处理",
      size: "sm",
      disabled: true,
      onClick: () => startStage(stage),
    }),
  );
  actions.append(actionBox);
  main.section.appendChild(actions);

  /** 处理完成后稍作停留，自动进入后面那个确认步骤。 */
  let advanceTimer: number | null = null;
  function scheduleAdvance(): void {
    // 进入时阶段就已经完成：留在结果页让用户查看，不再自动跳走
    if (startedDone || advanceTimer !== null) return;
    advanceTimer = window.setTimeout(() => {
      advanceTimer = null;
      if (stageStatus(stage) === "done") ctx.go(target);
    }, 1500);
  }

  /* ---------- 动态刷新 ---------- */
  function paintStats(): AiTaskSummary {
    const summary = stageSummary(stage);
    statsStrong.textContent = `${summary.done} / ${summary.total}`;
    statsBar.set(summary.percent);
    statsRefs.running.textContent = `${summary.running} 项`;
    statsRefs.pending.textContent = `${summary.pending} 项`;
    statsRefs.failed.textContent = `${summary.failed} 项`;
    statsRefs.elapsed.textContent = secText(stageElapsedMs(stage));
    return summary;
  }

  function paintTarget(): void {
    const config = recordingModelConfig();
    const audio = pipelineAudio();
    const set = (key: string, value: string, empty = false): void => {
      const node = targetRefs[key];
      if (!node) return;
      node.textContent = value;
      if (empty) node.dataset.empty = "true";
      else delete node.dataset.empty;
    };

    if (stage === "audio") {
      set("clips", `${audio.clipCount} / ${state.recordings.length} 段`, audio.clipCount === 0);
      set("bytes", formatBytes(audio.bytes), audio.bytes === 0);
      set("duration", audio.durationMs ? formatTimer(audio.durationMs) : "—", audio.durationMs === 0);
      const speechTotal = audio.speechMs + audio.silenceMs;
      set(
        "speech",
        audio.decodedMs ? `${formatTimer(audio.speechMs)}（${Math.round((audio.speechMs / Math.max(1, speechTotal)) * 100)}%）` : "—",
        audio.decodedMs === 0,
      );
      set("segments", `${audio.segments} 段 · ${audio.chars} 字`, audio.segments === 0);
      set("source", transcriptSourceLabel(audio.transcriptSource), audio.transcriptSource === "none");
      const systemAsr = config.asr.source === "system";
      set("model", config.asr.modelName || (systemAsr ? "跟随系统语音录入" : asrModeLabel(config.asr.mode)));
      targetNote.textContent = systemAsr
        ? `识别服务：OpenChamber 系统语音录入${config.asr.modelName ? ` · ${config.asr.modelName}` : ""}`
        : `识别服务：${asrModeLabel(config.asr.mode)}${config.asr.modelName ? ` · ${config.asr.modelName}` : ""}`;
      return;
    }

    if (stage === "minutes") {
      set("segments", `${state.segments.length} 段 · ${transcriptChars()} 字`, state.segments.length === 0);
      set("summary", state.summary ? `${state.summary.length} 字` : "—", !state.summary);
      set("process", state.process ? `${state.process.length} 字` : "—", !state.process);
      set("conclusion", `${conclusionLines()} 条`, conclusionLines() === 0);
      set("todos", `${state.todos.length} 条`, state.todos.length === 0);
      set("people", `${identifiedCount()} 位 / 名单 ${state.participants.length} 位`, identifiedCount() === 0);
      set("model", llmReady() ? minutesLlmSummary() || "未配置" : "未配置", !llmReady());
      targetNote.textContent = llmReady()
        ? `摘要、过程、结论与待办都由这个模型依据逐字记录生成 · ${minutesLlmSummary()}`
        : "还没有配置纪要模型，摘要与待办会标记为未完成。";
      return;
    }

    const stored = stageTasks(stage).find((task) => task.id === "store");
    set("people", `${state.participants.length} 位`, state.participants.length === 0);
    set("todos", `${state.todos.length} 条`, state.todos.length === 0);
    set("segments", `${state.segments.length} 段`, state.segments.length === 0);
    set("database", stored?.status === "done" ? "meeting.db 已写入" : "尚未写入", stored?.status !== "done");
    set("files", "会议纪要 · 待办清单 · 转写全文 · 录音清单");
    targetNote.textContent = "文件内容按「获取会议文件」里选择的格式实时生成。";
  }

  function paint(): void {
    const tasks = stageTasks(stage);
    if (rows.length !== tasks.length) buildRows();

    const summary = paintStats();
    const phase = stageStatus(stage);
    const current = stageRunningTask(stage);
    const elapsed = stageElapsedMs(stage);

    tasks.forEach((task, index) => {
      const row = rows[index];
      if (!row) return;
      row.root.dataset.status = task.status;
      row.status.update({ label: STATUS_TEXT[task.status], tone: STATUS_TONE[task.status] });
      row.elapsed.textContent = `用时 ${task.elapsedMs > 0 ? secText(task.elapsedMs) : "—"}`;
      row.result.textContent = `结果 ${task.result || "—"}`;
      if (task.progress === null) {
        row.barNode.hidden = true;
      } else {
        row.barNode.hidden = false;
        row.setBar(task.progress * 100);
      }
    });

    progressStrong.textContent = `${Math.round(summary.percent)}%`;
    progressBar.set(summary.percent);
    progressMeta.textContent = `已结束 ${summary.settled} / ${summary.total} 项`;
    taskMeta.textContent = `共 ${summary.total} 项 · 处理中 ${summary.running}`;
    setChip(chipDone, `已完成 ${summary.done} 项`);
    setChip(chipUsed, `已用 ${secText(elapsed)}`);
    setChip(
      chipLeft,
      summary.failed
        ? `失败 ${summary.failed} 项`
        : summary.pending + summary.running
          ? `剩余 ${summary.pending + summary.running} 项`
          : "全部任务已结束",
    );
    setChip(chipAudio, `音频 ${formatTimer(state.recordings.reduce((sum, item) => sum + item.durationMs, 0))}`);

    if (phase === "done") {
      if (!summary.done) {
        progressStrip.set("warning", `本次没有可处理的真实数据，这一步已跳过；请先补齐录音或模型配置`);
      } else {
        progressStrip.set("success", copy.doneTitle);
      }
      // 完成后不再停留在底部按钮上：页面会自动进入下一步，也可以点步骤条回来查看
      actions.classList.add("cm-hidden");
      scheduleAdvance();
    } else if (phase === "running") {
      progressStrip.set("warning", current ? `${current.title} · ${current.detail}` : "正在准备后台任务…");
      actions.classList.add("cm-hidden");
    } else if (phase === "failed") {
      // 出错就停在这一步：进度不往前走，页面给出失败原因与「重试」入口
      const failedTask = stageFailedTask(stage);
      progressStrip.set(
        "error",
        `${failedTask?.title ?? "任务"}失败：${failedTask?.result || "未知原因"} · 修好后点「重试」重新执行这一步`,
      );
      actionButton.update({ label: "重试", disabled: false });
      actions.classList.remove("cm-hidden");
    } else {
      progressStrip.set("warning", "尚未开始，点击下方「开始处理」执行这一步的后台任务");
      actionButton.update({ label: "开始处理", disabled: false });
      actions.classList.remove("cm-hidden");
    }

    if (phase !== lastPhase) {
      lastPhase = phase;
      ctx.refreshChrome();
    }

    paintTarget();
  }

  let lastPhase = stageStatus(stage);
  const unsubscribe = subscribePipeline(paint);
  onUnmount(() => {
    unsubscribe();
    if (advanceTimer !== null) window.clearTimeout(advanceTimer);
    advanceTimer = null;
    for (const handle of badgeHandles) handle.dispose();
    badgeHandles.length = 0;
  });

  buildRows();
  paint();
  // 阶段还没跑过就自动开始：这一步不需要用户再点一次
  if (stageStatus(stage) === "idle") {
    startStage(stage);
    paint();
  }
}
