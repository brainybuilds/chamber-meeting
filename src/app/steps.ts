import { AI_STAGE_LABELS, HISTORY_STEP_LABELS } from "../types";
import type { AiStageId, StepId, ViewId, WizardStepId } from "../types";

/**
 * 向导的一步。
 *
 * - `manual`：需要人工确认的步骤（录音、确认参与人、确认会议内容、获取会议文件）；
 * - `ai`：后台服务步骤，进入后自动处理，处理完自动进入它后面那个确认步骤。
 */
export type WizardStep = {
  id: WizardStepId;
  kind: "manual" | "ai";
  label: string;
  hint: string;
  /** 后台服务步骤的图标；人工步骤用序号，不配图标。 */
  icon?: string;
};

/**
 * 完整向导：四个确认步骤之间各插入一个后台 AI 服务步骤。
 *
 * 录音 → AI处理声音 → 确认参与人 → AI整理纪要 → 确认会议内容
 * → AI生成文件 → 获取会议文件
 *
 * 「确认会议内容」里校对的是摘要、会议过程、关键结论与待办事项。
 */
export const WIZARD_STEPS: ReadonlyArray<WizardStep> = [
  { id: "record", kind: "manual", label: HISTORY_STEP_LABELS.record, hint: "采集会议音频" },
  { id: "audio", kind: "ai", label: AI_STAGE_LABELS.audio, hint: "转写会议录音、分离发言人", icon: "wave" },
  { id: "people", kind: "manual", label: HISTORY_STEP_LABELS.people, hint: "确认到会人员" },
  { id: "minutes", kind: "ai", label: AI_STAGE_LABELS.minutes, hint: "整理摘要、过程与待办", icon: "sparkles" },
  { id: "content", kind: "manual", label: HISTORY_STEP_LABELS.content, hint: "校对纪要要点" },
  { id: "output", kind: "ai", label: AI_STAGE_LABELS.output, hint: "生成纪要文件并写入记录库", icon: "file" },
  { id: "files", kind: "manual", label: HISTORY_STEP_LABELS.files, hint: "导出并发送纪要" },
];

/** 四个需要人工确认的步骤。 */
export const MANUAL_STEPS: ReadonlyArray<WizardStep> = WIZARD_STEPS.filter((step) => step.kind === "manual");

/** 三个后台 AI 服务步骤。 */
export const AI_STEPS: ReadonlyArray<WizardStep> = WIZARD_STEPS.filter((step) => step.kind === "ai");

export const wizardIndex = (id: WizardStepId): number => WIZARD_STEPS.findIndex((step) => step.id === id);

/** 按 id 取向导步骤定义。 */
export const wizardStep = (id: WizardStepId): WizardStep | undefined => WIZARD_STEPS.find((step) => step.id === id);

/**
 * `id` 之前最后一个人工确认步骤；它前面已经没有确认步骤时返回 undefined。
 *
 * 底部「上一步」按它跳：后台服务步骤夹在两个确认步骤之间，按钮不该把人停在
 * AI 处理页上（见 app/shell）。
 */
export function previousManualStep(id: WizardStepId): WizardStep | undefined {
  for (let index = wizardIndex(id) - 1; index >= 0; index -= 1) {
    const step = WIZARD_STEPS[index];
    if (step && step.kind === "manual") return step;
  }
  return undefined;
}

/** `id` 之后第一个人工确认步骤；它后面没有确认步骤时返回 undefined（最后一步）。 */
export function nextManualStep(id: WizardStepId): WizardStep | undefined {
  for (let index = wizardIndex(id) + 1; index < WIZARD_STEPS.length; index += 1) {
    const step = WIZARD_STEPS[index];
    if (step && step.kind === "manual") return step;
  }
  return undefined;
}

/**
 * 这一步与后面那个确认步骤之间的后台服务步骤；没有则返回 undefined。
 *
 * 它是「下一步」要在后台起起来的处理：按钮只走确认步骤，处理在后台跑完，结果由
 * 后面那一页自己补上（见 pages/content、pages/people）。
 */
export function followingAiStage(id: WizardStepId): AiStageId | undefined {
  const target = nextManualStep(id);
  const end = target ? wizardIndex(target.id) : WIZARD_STEPS.length;
  for (let index = wizardIndex(id) + 1; index < end; index += 1) {
    const step = WIZARD_STEPS[index];
    if (step && isAiStep(step.id)) return step.id;
  }
  return undefined;
}

export function isWizardStep(view: ViewId): view is WizardStepId {
  return WIZARD_STEPS.some((step) => step.id === view);
}

/** 视图是否属于需要人工确认的步骤。 */
export function isManualStep(view: ViewId): view is StepId {
  return MANUAL_STEPS.some((step) => step.id === view);
}

/** 视图是否属于后台 AI 服务步骤。 */
export function isAiStep(view: ViewId): view is AiStageId {
  return AI_STEPS.some((step) => step.id === view);
}

/** 视图所属的向导步骤；落地页、会议列表与配置页不属于任何步骤。 */
export function stepOfView(view: ViewId): WizardStepId | null {
  return isWizardStep(view) ? view : null;
}

/** 后台服务步骤完成后自动进入的确认步骤。 */
export const AI_STAGE_TARGET: Record<AiStageId, StepId> = {
  audio: "people",
  minutes: "content",
  output: "files",
};
