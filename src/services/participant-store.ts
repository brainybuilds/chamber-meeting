import { notify } from "../openchamber/host";
import { describeServiceError, describeServiceUnavailable } from "../openchamber/service";
import { applyParticipantRecords, toParticipantPatches } from "./meeting-data";
import { saveParticipants, serviceReady } from "./repository";
import { state } from "../state/meeting";

/**
 * 到会名单的持久化。
 *
 * 第二步「确认参与人」的每次改动（角色、确认、增删）都尽快写回数据库，
 * 与流水线的批量写入共用同一套全量替换接口，避免两处逻辑分叉。
 */

/** 合并短时间内的多次改动，避免连续输入时反复请求。 */
const DEBOUNCE_MS = 400;

let timer: number | null = null;
let inFlight = false;
let dirty = false;

const listeners = new Set<() => void>();

/**
 * 订阅服务端回写后的名单变化。
 *
 * 服务端会按姓名去重并分配正式 id，界面需要据此重绘，
 * 否则会继续显示一个在数据库里已经合并掉的人。
 */
export function subscribeParticipants(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyParticipants(): void {
  for (const listener of listeners) listener();
}

async function flush(): Promise<void> {
  // 界面演示数据不写库：列表本身是假的，写进去只会污染会议记录
  if (state.demo) return;
  if (inFlight) {
    dirty = true;
    return;
  }
  if (!serviceReady()) {
    // 未连接宿主或未授权：说明原因，不静默丢弃改动
    notify("error", `参与人未写入本地数据库 · ${await describeServiceUnavailable()}`);
    return;
  }
  inFlight = true;
  dirty = false;
  try {
    const saved = await saveParticipants(state.id, toParticipantPatches());
    applyParticipantRecords(saved);
    notifyParticipants();
  } catch (error) {
    notify("error", `参与人保存失败 · ${describeServiceError(error)}`);
  } finally {
    inFlight = false;
    if (dirty) void flush();
  }
}

/** 名单有改动时调用：合并 400ms 内的多次改动后写库。 */
export function persistParticipants(): void {
  if (timer !== null) window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    timer = null;
    void flush();
  }, DEBOUNCE_MS);
}

/** 离开页面等需要立即落盘的场景。 */
export function flushParticipants(): void {
  if (timer !== null) {
    window.clearTimeout(timer);
    timer = null;
  }
  void flush();
}

/**
 * 立即写库并等它完成。
 *
 * 需要服务端正式 id 的场景用：例如改完姓名后马上要把这一簇声纹固定到这个人身上，
 * 标签页按姓名建人、回传 id 之前不能先写归属。
 */
export async function commitParticipants(): Promise<void> {
  if (timer !== null) {
    window.clearTimeout(timer);
    timer = null;
  }
  await flush();
}
