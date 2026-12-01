import { pipelineState, stageStatus } from "../services/ai-pipeline";
import { recorder } from "../services/recorder";
import { state } from "../state/meeting";
import type { StepId, WizardStepId } from "../types";
import { MANUAL_STEPS, WIZARD_STEPS, isAiStep, isManualStep, wizardIndex } from "./steps";

/**
 * 会议状态与向导位置。
 *
 * 会议状态只描述这场会议自身所处的阶段（是否开始录音、音频是否已处理、会议资料
 * 是否已确认），与用户当前停留在哪个步骤、哪个页面无关。
 *
 * 向导位置（走到了哪一步、哪一步还没走到）另有两条口径，两者刻意分开：
 *
 * - 「内容齐了」看会议资料（`wizardStepReady`）：决定步骤条上的状态文案与
 *   「下一步」能不能点；
 * - 「走过去了」看用户有没有点过「下一步」（`wizardStepPassed`）：决定从会议列表
 *   打开这场会议落在哪一步、后面那一步是否解锁。
 */

/** 状态点配色，对应 `.cm-kicker[data-tone]`。 */
export type MeetingStatusTone = "idle" | "live" | "busy" | "paused" | "ai" | "success";

export type MeetingStatus = {
  /** 状态说明文案。 */
  text: string;
  tone: MeetingStatusTone;
};

/** 参与人与待办是否都已确认；没有待办时视作没有待确认项。 */
function allConfirmed(): boolean {
  if (!state.participants.length) return false;
  return state.participants.every((person) => person.confirmed) && state.todos.every((item) => item.confirmed);
}

/** 步骤在步骤条上的呈现状态。 */
export type WizardStepState = "todo" | "active" | "done";

export type WizardStepStatus = {
  /** `done` 已完成；`active` 进行中（轮到用户处理或该跑这一步的任务）；`todo` 还没轮到。 */
  state: WizardStepState;
  /** 步骤条上的状态文案。 */
  text: string;
  /**
   * 向导还没走到这一步（它前面的步骤还有没走过的）：不可点击。
   *
   * 与这一步自己有没有做完无关：库里可能已经有摘要、已经存过会议文件，
   * 但只要前面的步骤没走过（含用户还没点过「下一步」的人工步骤），就不允许提前点进去。
   */
  locked: boolean;
};

/** 某一步自身的内容是否已经齐备（只看会议资料，不看用户有没有点过「下一步」）。 */
export function wizardStepReady(step: WizardStepId): boolean {
  switch (step) {
    case "record":
      return state.recordings.length > 0;
    case "audio":
    case "minutes":
    case "output":
      return stageStatus(step) === "done";
    case "people":
      // 声音处理完、识别出的名单也确认完，才算这一步做完
      return (
        stageStatus("audio") === "done" &&
        state.participants.length > 0 &&
        state.participants.every((person) => person.confirmed)
      );
    case "content":
      // 纪要整理完、待办也确认完，才算这一步做完；没有待办是正常结果，不算缺项，
      // 否则「待办为 0」时这一步永远做不完，「下一步」会一直点不动
      return stageStatus("minutes") === "done" && state.todos.every((item) => item.confirmed);
    case "files":
      return state.saved;
  }
}

/** 用户是不是已经点过「下一步」，把这个人工确认步骤走过去了。 */
function confirmedThrough(step: StepId): boolean {
  const reached = MANUAL_STEPS.findIndex((item) => item.id === state.progress);
  return reached >= 0 && MANUAL_STEPS.findIndex((item) => item.id === step) <= reached;
}

/**
 * 向导是不是已经走过这一步。
 *
 * 人工确认步骤以用户点过「下一步」为准：会议资料齐了只说明「可以往下走」，
 * 用户还没确认时这一步就没有走过去——从「会议列表」再打开这场会议要停在原地，
 * 不能按资料直接跳到后面那一步去。录音这一步例外：结束会议（录到文件）就是
 * 它的确认动作，不需要再点一次。
 *
 * 后台服务步骤以阶段跑完为准；会议文件已经写入记录库（整条流水线走完）时，
 * 人工步骤自然也都走过了。
 */
export function wizardStepPassed(step: WizardStepId): boolean {
  if (step === "record") return state.recordings.length > 0;
  if (isAiStep(step)) return stageStatus(step) === "done";
  return state.saved || confirmedThrough(step);
}

/** 记录用户点了「下一步」：向导位置只往前走，回头看不会把进度退回去。 */
export function markStepConfirmed(step: StepId): boolean {
  const index = MANUAL_STEPS.findIndex((item) => item.id === step);
  const reached = MANUAL_STEPS.findIndex((item) => item.id === state.progress);
  if (index < 0 || index <= reached) return false;
  state.progress = step;
  return true;
}

/**
 * 这一步之前的人工确认步骤是不是都走过了：没走过就说明向导还没走到这里。
 *
 * 只看人工确认步骤：后台服务步骤现在由「下一步」在后台起起来（见 app/shell 的
 * startFollowingStage），用户不会再被停在 AI 处理页上，所以「确认会议内容」在
 * AI 整理纪要还没跑完时也必须是能进去的——进去之后那一页会把结果补上
 * （见 pages/content）。反过来，只要前面的确认步骤没走过，后面的步骤一律不可点。
 */
function precedingPassed(step: WizardStepId): boolean {
  const index = wizardIndex(step);
  return MANUAL_STEPS.filter((item) => wizardIndex(item.id) < index).every((item) => wizardStepPassed(item.id));
}

/**
 * 会议当前进度所在的那一步：第一个还没走过的向导步骤；全部走过时停在最后一步。
 *
 * 从会议列表或最近历史会议打开一场会议时用它决定落点：会议做到哪一步就停在哪一步，
 * 用户还没点过「下一步」的确认步骤不会被跳过，已经处理过的后台步骤也不会被再跑一遍
 * （`markPipelineSatisfied` 已按库里的结果标记完成）。
 */
export function resumeStep(): WizardStepId {
  return WIZARD_STEPS.find((step) => !wizardStepPassed(step.id))?.id ?? WIZARD_STEPS[WIZARD_STEPS.length - 1].id;
}

/**
 * 某一步在步骤条上的状态。
 *
 * - 状态文案只看这场会议自身的业务进度：这一步的内容齐了就是「已完成」，与停在哪一页、
 *   有没有点过「下一步」无关（录完音之后，无论点哪一步、停在哪个页面，第一步都是
 *   「已完成」；名单确认完但还没点「下一步」时，第二步同样显示「已完成」）。
 * - 能不能点击只看向导位置：前面的步骤还有没走过的，这一步就不可点击，
 *   确认会议内容、获取会议文件等后续步骤都不会被提前放行。
 */
export function wizardStepStatus(step: WizardStepId): WizardStepStatus {
  if (step === "record") {
    if (recorder.state === "recording") return { state: "active", text: "录音中", locked: false };
    if (recorder.state === "paused") return { state: "active", text: "已暂停", locked: false };
    // 录音是向导入口，没有前置：还没开始录也允许进来
    return state.recordings.length
      ? { state: "done", text: "已完成", locked: false }
      : { state: "todo", text: "待开始", locked: false };
  }
  const reached = precedingPassed(step);
  if (isAiStep(step) && stageStatus(step) === "running") {
    return { state: "active", text: "处理中", locked: false };
  }
  // 处理失败停在原地：这一步不算完成，步骤条上说明状态并允许回到该步骤重试
  if (isAiStep(step) && stageStatus(step) === "failed") {
    return { state: "active", text: "处理失败", locked: !reached };
  }
  if (wizardStepReady(step)) return { state: "done", text: "已完成", locked: !reached };
  if (!reached) return { state: "todo", text: "待开始", locked: true };
  return { state: "active", text: isManualStep(step) ? "进行中" : "待处理", locked: false };
}

/** 推导当前会议的状态。 */
export function meetingStatus(): MeetingStatus {
  if (recorder.state === "recording") return { text: "录音中", tone: "live" };
  if (recorder.state === "paused") return { text: "录音已暂停", tone: "paused" };
  if (!state.recordings.length) return { text: "未开始", tone: "idle" };
  if (pipelineState() === "running") return { text: "AI 处理中", tone: "ai" };
  if (!state.processed) return { text: "待处理", tone: "paused" };
  if (allConfirmed()) return { text: "已完成", tone: "success" };
  return { text: "待确认", tone: "paused" };
}
