import { HostRequestError, connectHost } from "@openchamber/sdk";
import type { HostClient, HostReadyContext, ToastKind } from "@openchamber/sdk";
import { applyHostReady } from "@openchamber/sdk/ui";
import { el } from "../utils/dom";
import { clampText } from "../utils/format";

/**
 * OpenChamber SDK 的集中封装。
 *
 * 业务代码只通过本模块访问宿主能力，避免 SDK 调用散落在页面中。
 */
let client: HostClient | null = null;
try {
  client = connectHost();
} catch {
  client = null;
}

/** 宿主客户端；在浏览器预览时为 null（界面演示模式）。 */
export const host: HostClient | null = client;

let ready = false;
export const isHostReady = (): boolean => ready;

const readyListeners = new Set<() => void>();

/** 订阅「宿主已就绪」：用于区分扩展方式与浏览器独立访问。 */
export function subscribeReady(listener: () => void): () => void {
  readyListeners.add(listener);
  return () => {
    readyListeners.delete(listener);
  };
}

/** 集成（密钥）连接状态：用于提示用户密钥是否已在宿主里配好。 */
export type HostConnection = { connected: boolean; account: string };

let connection: HostConnection = { connected: false, account: "" };
const connectionListeners = new Set<() => void>();

export const hostConnection = (): HostConnection => connection;

export function subscribeConnection(listener: () => void): () => void {
  connectionListeners.add(listener);
  return () => {
    connectionListeners.delete(listener);
  };
}

function applyConnection(next: { connected?: boolean; account?: string } | null | undefined): void {
  connection = { connected: Boolean(next?.connected), account: next?.account ?? "" };
  for (const listener of connectionListeners) listener();
}

const toastHost = document.getElementById("cm-toasts") as HTMLElement | null;

function localToast(kind: ToastKind, message: string): void {
  if (!toastHost) return;
  const node = el("div", "cm-toast", message);
  node.dataset.tone = kind;
  toastHost.appendChild(node);
  window.setTimeout(() => node.remove(), 2800);
}

/** 优先使用宿主 toast，未连接宿主时回退到本地提示。 */
export function notify(kind: ToastKind, message: string): void {
  const text = clampText(message, 180);
  if (host && ready) {
    void host.toast({ kind, message: text }).catch(() => localToast(kind, text));
    return;
  }
  localToast(kind, text);
}

/** 统一的宿主调用包装：失败时提示并返回 null。 */
export async function hostCall<T>(label: string, run: (host: HostClient) => Promise<T>): Promise<T | null> {
  if (!host) {
    notify("error", "未连接 OpenChamber 宿主");
    return null;
  }
  try {
    return await run(host);
  } catch (error) {
    const detail = error instanceof HostRequestError ? `${error.code}: ${error.message}` : String(error);
    notify("error", `${label}失败 · ${detail}`);
    return null;
  }
}

/** 注册宿主 ready 回调，应用主题与集成连接状态。 */
export function initHost(onReady?: () => void): void {
  if (!host) return;
  host.onReady((ctx: HostReadyContext) => {
    ready = true;
    applyHostReady(ctx, document.documentElement);
    applyConnection(ctx.connection);
    for (const listener of readyListeners) listener();
    onReady?.();
  });
  // 用户在「设置 → 集成」保存密钥后，连接状态会变化。
  host.onConnection((next) => applyConnection(next));
}

export function disposeHost(): void {
  host?.dispose();
}
