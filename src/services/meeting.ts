import { host, hostCall } from "../openchamber/host";
import { state } from "../state/meeting";
import type { StepId } from "../types";
import { saveMeeting, serviceReady } from "./repository";

const STORAGE_KEY = "meeting-draft";

/**
 * 标记这场会议已经保存，并给宿主留一份会议资料副本。
 *
 * 「获取会议文件」这一步的业务完成信号：会议已经写进记录库（见 services/ai-pipeline
 * 的 store 任务，写完后调用这里）。底部不再有「完成并保存」按钮——这一步的用户可见
 * 动作是拿到文件，落库由「AI生成文件」阶段完成。
 *
 * 宿主存储里那份草稿是扩展之外的副本（宿主侧自用），写不进去不影响会议本身已经保存。
 */
export async function persistMeeting(): Promise<void> {
  state.saved = true;
  if (!host) return;
  const payload = {
    title: state.title,
    participants: state.participants.map((p) => `${p.name}(${p.role})`),
    todos: state.todos.map((todo) => todo.title),
    summary: state.summary,
    concludedAt: new Date().toISOString(),
  };
  await hostCall("保存会议资料", (client) => client.storage.set(STORAGE_KEY, payload));
}

/**
 * 记录这场会议走到哪一步（用户点了「下一步」的人工确认步骤）。
 *
 * 向导位置是这场会议自己的资料：不落库的话，从会议列表再打开这场会议就只知道
 * 会议资料齐了、不知道用户还没点过「下一步」，会直接跳到后面那一步去。
 */
export async function persistProgress(step: StepId): Promise<void> {
  if (!serviceReady()) return;
  try {
    await saveMeeting(state.id, { progressStep: step });
  } catch {
    // 写库失败不打断向导：进度还在会话里，用户再点一次「下一步」会重新写一遍
  }
}
