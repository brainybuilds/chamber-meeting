/**
 * 视图生命周期管理。
 *
 * 页面挂载时通过 `track()` 注册需要释放的句柄与订阅，
 * Shell 切换视图时统一释放，业务状态与长生命周期资源不受影响。
 */
let disposers: Array<() => void> = [];

export function track<T extends { dispose: () => void }>(handle: T): T {
  disposers.push(() => handle.dispose());
  return handle;
}

/** 注册一个自定义释放回调（订阅退订、定时器等）。 */
export function onUnmount(dispose: () => void): void {
  disposers.push(dispose);
}

export function clearTracked(): void {
  for (const dispose of disposers) dispose();
  disposers = [];
}
