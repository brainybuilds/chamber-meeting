import { mountButton } from "@openchamber/sdk/ui";
import type { Handle } from "@openchamber/sdk/ui";
import { icon } from "../components/icons";
import { notify } from "../openchamber/host";
import { runtimeInfo, subscribeRuntime } from "../openchamber/environment";
import { stageStatus, startStage, subscribePipeline } from "../services/ai-pipeline";
import { persistProgress } from "../services/meeting";
import { recorder, subscribeRecorder } from "../services/recorder";
import { isTitlePending, state } from "../state/meeting";
import type { AiStageId, ViewContext, ViewId, WizardStepId } from "../types";
import { el } from "../utils/dom";
import { clearTracked } from "./lifecycle";
import { markStepConfirmed, meetingStatus, resumeStep, wizardStepReady, wizardStepStatus } from "./status";
import { VIEWS } from "../pages";
import {
  MANUAL_STEPS,
  WIZARD_STEPS,
  followingAiStage,
  isManualStep,
  isWizardStep,
  nextManualStep,
  previousManualStep,
  stepOfView,
  wizardStep,
} from "./steps";

const root = document.getElementById("root") as HTMLElement;

type MeetingBar = {
  /** 会议标题区（含「标题：」前缀与未确认时的红色标识）。 */
  title: HTMLElement;
  /** 会议标题文本：未生成标题时显示「未确认」。 */
  titleText: HTMLElement;
  /** 状态区：状态点 + 状态说明。 */
  meta: HTMLElement;
  metaText: HTMLElement;
};

let appNode: HTMLElement | null = null;
let meetingBar: MeetingBar | null = null;
let stepButtons: Array<{ node: HTMLButtonElement; id: WizardStepId; kind: "manual" | "ai" }> = [];
let footerRefs: {
  /** 底部这一栏本体：后台服务页上整条收起来。 */
  node: HTMLElement;
  info: HTMLElement;
  /** 「上一步」的放置容器：第一个确认步骤上整块收起来（没有上一步可点）。 */
  prevBox: HTMLElement;
  prev: Handle<{ label: string; disabled?: boolean }>;
  /** 「下一步」的放置容器：最后一步上整块收起来（没有下一步可点）。 */
  nextBox: HTMLElement;
  next: Handle<{ label: string; disabled?: boolean }>;
} | null = null;

/** 当前视图，由 Shell 持有；业务状态不因视图切换而丢失。 */
let currentView: ViewId = "start";

function buildShell(): void {
  const app = el("div", "cm-app");
  app.dataset.view = currentView;

  /* top bar */
  const topbar = el("div", "cm-topbar");
  /* 左上角品牌区：图标 + 名称整体可点击，回到首页（开始录音页）。 */
  const brandButton = el("button", "cm-brand");
  brandButton.type = "button";
  brandButton.title = "返回首页";
  brandButton.setAttribute("aria-label", "返回首页");
  brandButton.addEventListener("click", () => go("start"));
  const mark = el("div", "cm-brand-mark");
  mark.appendChild(icon("meeting", 18));
  brandButton.appendChild(mark);
  const brand = el("div", "cm-brand-text");
  brand.appendChild(el("div", "cm-brand-name", "会议"));
  brandButton.appendChild(brand);
  topbar.appendChild(brandButton);
  /* 右上角：会议标题 + 会议状态（同一行）与会议级操作 */
  const meeting = el("div", "cm-topbar-meeting");
  const title = el("span", "cm-meeting-title");
  const titleText = el("span", "cm-meeting-title-text");
  title.append(el("span", "cm-meeting-title-label", "标题："), titleText);

  const meta = el("span", "cm-kicker cm-meeting-status");
  meta.dataset.tone = "idle";
  const metaText = el("span");
  meta.append(el("span", "cm-dot"), metaText);
  meeting.append(title, meta);

  // 新会议不再放顶栏按钮：从落地页开始录音（或首页上传音频）时本来就会开启新会议。
  const meetingActions = el("div", "cm-meeting-actions");
  meetingActions.append(topbarButton("list", "会议列表", () => go("meetings")));
  meeting.appendChild(meetingActions);
  topbar.appendChild(meeting);

  const configButton = el("button", "cm-iconbtn");
  configButton.type = "button";
  configButton.title = "后台管理";
  configButton.setAttribute("aria-label", "后台管理");
  configButton.appendChild(icon("settings", 16));
  configButton.addEventListener("click", () => go("settings"));
  topbar.appendChild(configButton);

  /* 右上角最外侧：当前访问方式（扩展方式 / 独立访问），只留图标，悬停看明细。 */
  const modeButton = el("button", "cm-iconbtn cm-modebtn");
  modeButton.type = "button";
  modeButton.addEventListener("click", () => {
    const info = runtimeInfo();
    notify("info", `${info.summary} · ${info.details.join("；")}`);
  });
  topbar.appendChild(modeButton);

  const paintMode = (): void => {
    const info = runtimeInfo();
    modeButton.dataset.mode = info.mode;
    modeButton.title = [info.summary, ...info.details].join("\n");
    modeButton.setAttribute("aria-label", info.summary);
    modeButton.replaceChildren(icon(info.mode === "extension" ? "plug" : "window", 16));
  };
  paintMode();
  subscribeRuntime(paintMode);

  app.appendChild(topbar);
  meetingBar = { title, titleText, meta, metaText };

  /* step bar：四个确认步骤之间各插一个后台服务步骤（圆角按钮样式） */
  const steps = el("div", "cm-steps");
  stepButtons = [];
  let manualNo = 0;
  WIZARD_STEPS.forEach((step, index) => {
    if (step.kind === "ai") {
      const chip = el("button", "cm-ai-step");
      chip.type = "button";
      chip.dataset.step = step.id;
      chip.dataset.state = "todo";
      chip.title = step.hint;
      chip.setAttribute("aria-label", step.label);
      const badge = el("span", "cm-ai-step-icon");
      badge.appendChild(icon(step.icon ?? "sparkles", 13));
      chip.append(badge, el("span", "cm-ai-step-label", step.label));
      chip.addEventListener("click", () => go(step.id));
      steps.appendChild(chip);
      stepButtons.push({ node: chip, id: step.id, kind: "ai" });
    } else {
      manualNo += 1;
      const button = el("button", "cm-step");
      button.type = "button";
      button.dataset.step = step.id;
      button.title = step.hint;
      button.appendChild(el("span", "cm-step-num", String(manualNo)));
      const text = el("span", "cm-step-text");
      text.appendChild(el("span", "cm-step-title", step.label));
      text.appendChild(el("span", "cm-step-status", "待开始"));
      button.appendChild(text);
      button.addEventListener("click", () => go(step.id));
      steps.appendChild(button);
      stepButtons.push({ node: button, id: step.id, kind: "manual" });
    }
    if (index < WIZARD_STEPS.length - 1) {
      const sep = el("span", "cm-step-sep");
      sep.appendChild(icon("chevronRightSm", 14));
      steps.appendChild(sep);
    }
  });
  app.appendChild(steps);

  /* workspace */
  const workspace = el("div", "cm-workspace cm-scroll");
  workspace.id = "cm-workspace";
  app.appendChild(workspace);

  /* footer */
  const footer = el("div", "cm-footer");
  const info = el("div", "cm-footer-info", "");
  footer.appendChild(info);
  const buttons = el("div", "cm-footer-buttons");
  const prevBox = el("div");
  const nextBox = el("div");
  buttons.append(prevBox, nextBox);
  footer.appendChild(buttons);
  app.appendChild(footer);

  root.replaceChildren(app);
  appNode = app;

  /*
   * 上一步 / 下一步只在四个确认步骤之间走，不会把人停在 AI 处理页上：
   * 中间的后台服务步骤由「下一步」在后台起起来（见 startFollowingStage），
   * 结果由后面那一页自己补上。
   */
  const prev = mountButton(prevBox, {
    label: "上一步",
    variant: "outline",
    size: "sm",
    onClick: () => {
      const step = stepOfView(currentView);
      if (!step) return;
      // 第一个确认步骤之前就是落地页
      const target = previousManualStep(step);
      go(target ? target.id : "start");
    },
  });
  const next = mountButton(nextBox, {
    label: "下一步",
    size: "sm",
    onClick: () => {
      const step = stepOfView(currentView);
      if (!step) return;
      // 点「下一步」才算把这一步确认过去：向导位置随会议一起落库，从会议列表
      // 再打开这场会议时才不会漏掉「用户还停在这一步」
      if (isManualStep(step) && markStepConfirmed(step)) void persistProgress(step);
      startFollowingStage(step);
      const target = nextManualStep(step);
      // 最后一步（获取会议文件）没有下一步，按钮在那一步上不出现（见 paintFooter）
      if (target) go(target.id);
    },
  });
  footerRefs = { node: footer, info, prevBox, prev, nextBox, next };

  // 顶栏会议状态与步骤条跟随后台 AI 处理、录音状态实时刷新；外壳常驻，无需退订。
  subscribeRecorder(() => {
    paintMeetingBar();
    paintStepper();
  });
  subscribePipeline(() => {
    paintStepper();
    // 后台服务跑完会改变这一步做没做完（见 status 的 wizardStepReady）：底部「下一步」的
    // 可用状态要跟着重算。少了这一下，在「确认会议内容」页上点「下一步」进来时 AI 还在跑，
    // 按钮先被禁用，之后纪要整理完了也没人再算一次，就一直点不动（手改内容同样救不回来）。
    paintFooter();
    paintMeetingBar();
  });
}

/** 顶栏操作按钮：图标 + 文案，窄窗口下只保留图标。 */
function topbarButton(name: string, label: string, onClick: () => void): HTMLButtonElement {
  const button = el("button", "cm-topbar-btn");
  button.type = "button";
  button.title = label;
  button.setAttribute("aria-label", label);
  button.appendChild(icon(name, 15));
  button.appendChild(el("span", "cm-topbar-btn-label", label));
  button.addEventListener("click", onClick);
  return button;
}

/** 重绘顶栏右上角：会议标题（未生成标题时显示「未确认」）与会议状态。 */
function paintMeetingBar(): void {
  if (!meetingBar) return;
  const pending = isTitlePending();
  meetingBar.titleText.textContent = pending ? "未确认" : state.title.trim();
  meetingBar.title.dataset.pending = String(pending);
  meetingBar.title.title = pending ? "本次会议尚未生成标题，可在「确认会议内容」中填写" : state.title.trim();

  const status = meetingStatus();
  meetingBar.meta.dataset.tone = status.tone;
  meetingBar.metaText.textContent = status.text;
}

/**
 * 重绘步骤条。
 *
 * 每一步的状态都来自业务本身（见 wizardStepStatus），与「当前停在哪个页面」无关：
 *
 * - 人工确认步骤按会议资料判断：录完音之后无论点哪一步，第一步都是「已完成」；
 *   名单或待办没确认完就是「进行中」，不会因为点来点去而变。
 * - 后台服务步骤：处理中是转起来的 loading 图标，轮到它处理是阶段图标（主色），
 *   处理完是 done 图标。
 * - 还没轮到的步骤一律「待开始」并且不可点击：后面的步骤不能提前点进去。轮到没轮到
 *   看的是向导位置（见 wizardStepPassed）——人工步骤要用户点过「下一步」才算走过。
 *
 * 「当前停留的这一步」只体现在 `data-current` / `data-active` 上，仅用于高亮，
 * 不影响状态文案。
 */
function paintStepper(): void {
  const active = stepOfView(currentView);
  let manualNo = 0;
  for (const { node, id, kind } of stepButtons) {
    node.dataset.step = id;
    const stage = kind === "ai" ? (id as AiStageId) : null;
    const status = wizardStepStatus(id);
    // 后台服务步骤正在跑的时候用自己的一套样式（主色 + 转起来的图标）
    const running = stage !== null && stageStatus(stage) === "running";
    const nextState = running ? "running" : status.state;
    const changed = node.dataset.state !== nextState;
    node.dataset.state = nextState;
    node.disabled = status.locked;

    const step = wizardStep(id);
    // 门禁只看确认步骤（见 app/status 的 precedingPassed）：提示也就指向前一步确认
    const previous = previousManualStep(id);
    const hint = status.locked && previous ? `（先完成「${previous.label}」）` : "";
    node.title = `${step?.label ?? ""}：${status.text}${hint}`;
    node.setAttribute("aria-label", node.title);

    if (stage !== null) {
      node.dataset.active = String(id === active);
      if (changed) {
        const badge = node.querySelector(".cm-ai-step-icon") as HTMLElement;
        badge.replaceChildren(
          icon(running ? "loading" : status.state === "done" ? "check" : step?.icon ?? "sparkles", 13),
        );
      }
      continue;
    }
    manualNo += 1;
    node.dataset.current = String(id === active);
    if (changed) {
      const num = node.querySelector(".cm-step-num") as HTMLElement;
      num.replaceChildren(status.state === "done" ? icon("check", 13) : el("span", undefined, String(manualNo)));
    }
    const text = node.querySelector(".cm-step-status") as HTMLElement;
    if (text.textContent !== status.text) text.textContent = status.text;
  }
}

function paintFooter(): void {
  if (!footerRefs) return;
  const step = stepOfView(currentView);
  // 后台服务页不显示底部这一栏：处理自己跑完、跑完自己进入下一个确认步骤，
  // 再摆一排步骤说明与上一步/下一步只会让人以为要手动推一把（要跳转用顶部的步骤条）
  const onAiStage = step !== null && kindOf(step) === "ai";
  footerRefs.node.classList.toggle("cm-hidden", onAiStage);
  if (onAiStage) return;

  if (!step) {
    footerRefs.info.textContent = "新会议";
    footerRefs.prevBox.classList.remove("cm-hidden");
    footerRefs.nextBox.classList.remove("cm-hidden");
    footerRefs.prev.update({ label: "上一步", disabled: true });
    footerRefs.next.update({ label: "下一步", disabled: true });
    return;
  }
  const manualNo = MANUAL_STEPS.findIndex((item) => item.id === step);
  footerRefs.info.textContent = `步骤 ${manualNo + 1} / ${MANUAL_STEPS.length} · ${wizardStep(step)?.label}`;
  // 第一步（录音）没有上一步：以前那里放的是「返回」，回到首页点左上角的品牌区即可
  const previous = previousManualStep(step);
  footerRefs.prevBox.classList.toggle("cm-hidden", !previous);
  footerRefs.prev.update({ disabled: false, label: "上一步" });
  footerRefs.nextBox.classList.remove("cm-hidden");

  // 最后一步（获取会议文件）没有下一步：会议到这里已经处理完，落库由「AI生成文件」
  // 阶段的写入完成（见 services/ai-pipeline 的 store 任务），不需要用户再点一下保存
  const last = !nextManualStep(step);
  footerRefs.nextBox.classList.toggle("cm-hidden", last);
  // 这一步自己的内容齐了才放行「下一步」；点它才算走过这一步（见上面的 next 处理），
  // 所以这里看的是这一步做没做完，而不是下一步锁没锁——人工步骤要等用户点过才解锁，
  // 拿下一步的锁定状态判断会让「下一步」永远点不动
  footerRefs.next.update({ disabled: !wizardStepReady(step) });
}

/** 某个向导步骤是人工确认还是后台 AI 服务。 */
function kindOf(id: WizardStepId): "manual" | "ai" {
  return wizardStep(id)?.kind ?? "manual";
}

/**
 * 把「这一步 → 下一步」之间的后台服务步骤起起来。
 *
 * 底部按钮只在四个确认步骤之间走，处理不再需要用户点进 AI 页等它跑完：这里在后台起一次
 * （已经跑过或正在跑时 startStage 会自己跳过），结果由后面那一页补上
 * （见 pages/content、pages/people）。
 */
function startFollowingStage(step: WizardStepId): void {
  const stage = followingAiStage(step);
  if (stage) startStage(stage);
}

function viewContext(workspace: HTMLElement): ViewContext {
  return {
    workspace,
    go,
    refreshTitle: () => paintMeetingBar(),
    refreshChrome: () => {
      paintStepper();
      paintFooter();
      paintMeetingBar();
    },
  };
}

/** 切换视图：释放上一个页面的句柄，挂载新页面。 */
export function go(view: ViewId, force = false): void {
  const workspace = root.querySelector("#cm-workspace") as HTMLElement | null;
  if (!workspace) return;

  // 向导还没走到的步骤不能提前进去（步骤条上也点不了）：直接回到当前该处理的那一步。
  // 门禁只看四个确认步骤有没有确认过（见 app/status 的 precedingPassed）：后台服务步骤
  // 在按下「下一步」或「结束会议」时就已经跑起来了，不必再挡一道，人也不会被停到
  // AI 处理页上（见 app/steps 的 previousManualStep / nextManualStep）。
  if (isWizardStep(view) && wizardStepStatus(view).locked) view = resumeStep();

  if (!force && currentView === view && workspace.childElementCount) return;

  currentView = view;
  if (appNode) {
    appNode.dataset.view = view;
    appNode.dataset.step = stepOfView(view) ?? "none";
  }
  clearTracked();
  workspace.replaceChildren();
  workspace.scrollTop = 0;

  VIEWS[view](viewContext(workspace));

  paintStepper();
  paintFooter();
  paintMeetingBar();
}

/** 重绘顶栏会议名称与状态（宿主就绪、载入会议等场景调用）。 */
export function refreshMeetingBar(): void {
  paintMeetingBar();
}

let mounted = false;

/** 启动应用：构建外壳并进入落地页。 */
export function mountApp(): void {
  if (mounted) return;
  mounted = true;
  buildShell();
  go(currentView);
}
