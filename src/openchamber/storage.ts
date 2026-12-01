import type { JsonValue } from "@openchamber/sdk";
import { host, isHostReady } from "./host";

/**
 * 扩展配置的持久化。
 *
 * 优先使用宿主的扩展存储：数据挂在所连接的服务器上，无需额外能力，
 * 卸载扩展时一并删除。未连接宿主（浏览器预览）时退回 localStorage，
 * 让预览环境也能保存配置。
 */
const PREVIEW_PREFIX = "cm-preview:";

export async function storageGet(key: string): Promise<unknown> {
  if (host && isHostReady()) {
    try {
      return await host.storage.get(key);
    } catch {
      return undefined;
    }
  }
  try {
    const raw = window.localStorage.getItem(PREVIEW_PREFIX + key);
    return raw === null ? undefined : (JSON.parse(raw) as unknown);
  } catch {
    return undefined;
  }
}

/** 写入成功返回 true；宿主存储失败且预览缓存也写不进去时返回 false。 */
export async function storageSet(key: string, value: unknown): Promise<boolean> {
  if (host && isHostReady()) {
    try {
      await host.storage.set(key, value as JsonValue);
      return true;
    } catch {
      return false;
    }
  }
  try {
    window.localStorage.setItem(PREVIEW_PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
