/**
 * 流式语音识别客户端（vLLM Realtime 协议，crispasr / audio.cpp 服务端通用）。
 *
 * 服务端在 `/v1/realtime` 上以 JSON 帧通信，已实测的完整往返：
 *
 * ```
 * 连接建立 → 服务端 {"type":"session.created","partial_transcription":true,
 *                    "turn_detection":"client_commit","max_turn_seconds":30}
 * 上行     → {"type":"input_audio_buffer.append","audio":"<base64 PCM16LE 单声道 16kHz>"}
 * 下行     → {"type":"conversation.item.input_audio_transcription.delta","delta":"..."}
 * 提交     → {"type":"input_audio_buffer.commit"}
 * 下行     → {"type":"conversation.item.input_audio_transcription.completed",
 *             "transcript":"...","audio_duration_ms":...,"realtime_factor":...}
 * ```
 *
 * 约定：
 * - 采样率与声道由服务端固定为 16kHz 单声道，`session.update` 会被服务端静默忽略，故不再发送；
 * - 每轮（turn）的音频上限是 `max_turn_seconds`，本客户端按期望轮长自动提交，远早于该上限；
 * - 提交到收到 `completed` 之间不要关闭连接，否则最后一轮文本会丢失。
 */

/** 已实测：服务端不支持二进制帧，音频必须以 base64 文本上传。 */
const SAMPLE_RATE = 16000;
/** 16kHz 单声道下，每毫秒 16 个采样点。 */
const SAMPLES_PER_MS = SAMPLE_RATE / 1000;
const BASE64_CHUNK = 0x1000;

export type AsrState = "connecting" | "live" | "closed" | "error";

export type AsrTurnInfo = {
  /** 本轮音频时长（毫秒）。 */
  audioMs: number;
  /** 服务端给出的实时率（处理耗时 / 音频时长，越小越快）。 */
  realtimeFactor: number;
};

export type AsrHandlers = {
  /** 逐字增量；同一轮内多次触发，需要按顺序拼接。 */
  onDelta?: (delta: string) => void;
  /** 一轮结束：`text` 为该轮完整转写。 */
  onTurnDone?: (text: string, info: AsrTurnInfo) => void;
  onState?: (state: AsrState, detail: string) => void;
};

export type AsrOptions = {
  /** 形如 `ws://host:8082/v1/realtime`；填 `host:8082` 或 `http://host:8082` 亦可。 */
  endpoint: string;
  /**
   * 期望的轮长（毫秒，默认 5000）。
   *
   * 实测该服务端每轮会重解码已累积的前缀，轮越长收尾越慢：
   * 4s 轮「提交 → 出完整文本」约 0.2s，8s 轮约 2.8s，18s 轮约 12.8s。
   * 因此默认按 5 秒切轮，既保持跟手，又不会把词切得太碎。
   */
  turnMs?: number;
  handlers?: AsrHandlers;
};

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** 把地址补全成 realtime WebSocket 地址。 */
export function realtimeUrl(endpoint: string): string {
  const raw = endpoint.trim();
  if (!raw) return "";
  if (/^wss?:\/\//i.test(raw)) return raw;
  const withScheme = /^https?:\/\//i.test(raw) ? raw.replace(/^http/i, "ws") : `ws://${raw}`;
  try {
    const url = new URL(withScheme);
    if (!url.pathname || url.pathname === "/") url.pathname = "/v1/realtime";
    return url.toString();
  } catch {
    return "";
  }
}

/** PCM16 采样点 → base64；避免一次性展开超大数组导致栈溢出。 */
function encodePcm(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + BASE64_CHUNK));
  }
  return btoa(binary);
}

export class AsrStream {
  readonly url: string;
  state: AsrState = "connecting";
  detail = "";

  private socket: WebSocket | null = null;
  /** 主动收尾中：此时连接关闭属于正常，不算错误。 */
  private closing = false;
  /** 已释放：忽略其后的连接事件。 */
  private disposed = false;
  /** 放行 open() 的等待；提前收尾时由 dispose 调用。 */
  private settleOpen: (() => void) | null = null;
  private readonly handlers: AsrHandlers;
  /** 期望轮长（毫秒）。 */
  private readonly targetTurnMs: number;
  /** 服务端声明单轮上限后，实际自动提交的阈值。 */
  private commitMs: number;
  /** 本轮已经送入模型的音频时长（毫秒）。 */
  private turnMs = 0;
  /** 本轮是否有未提交的音频。 */
  private turnOpen = false;
  /** 已提交但还没收到 completed 的轮数。 */
  private pending = 0;
  private settle: Array<() => void> = [];

  constructor(options: AsrOptions) {
    this.url = realtimeUrl(options.endpoint);
    this.handlers = options.handlers ?? {};
    this.targetTurnMs = clamp(options.turnMs ?? 5000, 2000, 20_000);
    this.commitMs = this.targetTurnMs;
  }

  /** 本轮已送入模型的音频时长：用于把段落时间轴对齐到「说话开始」的时刻。 */
  get turnAudioMs(): number {
    return this.turnMs;
  }

  /** 建立连接；`session.created` 到达即视为就绪。 */
  open(timeoutMs = 8000): Promise<void> {
    if (!this.url) {
      this.setState("error", "未填写模型地址");
      return Promise.reject(new Error("asr endpoint is empty"));
    }
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      // 提前收尾（start 之后马上 stop）时，dispose 会把这里的等待直接放行。
      this.settleOpen = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve();
      };
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        this.setState("error", "连接超时");
        this.dispose();
        reject(new Error("asr connect timeout"));
      }, timeoutMs);

      let socket: WebSocket;
      try {
        socket = new WebSocket(this.url);
      } catch (error) {
        window.clearTimeout(timer);
        this.setState("error", "地址无效");
        reject(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      this.socket = socket;
      this.setState("connecting", "正在连接识别服务…");

      socket.addEventListener("message", (event) => {
        if (this.disposed || typeof event.data !== "string") return;
        let frame: Record<string, unknown>;
        try {
          frame = JSON.parse(event.data) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = String(frame.type ?? "");
        if (type === "session.created") {
          const maxTurnMs = Number(frame.max_turn_seconds ?? 0) * 1000;
          if (Number.isFinite(maxTurnMs) && maxTurnMs > 0) {
            // 服务端上限只作为兜底：取上限的 60% 与期望轮长中较小者。
            this.commitMs = clamp(Math.min(this.targetTurnMs, maxTurnMs * 0.6), 2000, this.targetTurnMs);
          }
          this.setState("live", `已连接 · 每 ${Math.round(this.commitMs / 100) / 10} 秒自动提交一轮`);
          if (!settled) {
            settled = true;
            window.clearTimeout(timer);
            resolve();
          }
          return;
        }
        if (type === "conversation.item.input_audio_transcription.delta") {
          const delta = String(frame.delta ?? "");
          if (delta) this.handlers.onDelta?.(delta);
          return;
        }
        if (type === "conversation.item.input_audio_transcription.completed") {
          const text = String(frame.transcript ?? "");
          const audioMs = Number(frame.audio_duration_ms ?? 0);
          const factor = Number(frame.realtime_factor ?? 0);
          this.pending = Math.max(0, this.pending - 1);
          this.handlers.onTurnDone?.(text, { audioMs, realtimeFactor: factor });
          this.settle = this.settle.filter((fn) => {
            if (this.pending > 0) return true;
            fn();
            return false;
          });
          return;
        }
        if (type === "error") {
          const error = frame.error as { message?: string } | undefined;
          this.setState("error", error?.message ?? "识别服务返回错误");
          return;
        }
      });

      socket.addEventListener("error", () => {
        if (this.disposed) return;
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          this.setState("error", "无法连接识别服务");
          reject(new Error("asr socket error"));
          return;
        }
        this.setState("error", "识别服务连接中断");
      });

      socket.addEventListener("close", () => {
        window.clearTimeout(timer);
        if (this.disposed) return;
        if (!settled) {
          settled = true;
          // 还没就绪就被关掉：主动收尾时不算错误（比如刚开始录音就点结束）。
          if (this.closing) {
            this.setState("closed", "识别服务已关闭");
            resolve();
            return;
          }
          this.setState("error", "识别服务拒绝连接");
          reject(new Error("asr socket closed"));
          return;
        }
        // 只在尚未记录原因时补一条断开说明，避免覆盖更具体的错误。
        if (this.state === "live") this.setState("error", "识别服务已断开");
      });
    });
  }

  /** 送入一段 16kHz 单声道 PCM；未就绪时直接丢弃。 */
  append(pcm: Int16Array): void {
    if (this.state !== "live" || !this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    if (!pcm.length) return;
    this.socket.send(JSON.stringify({ type: "input_audio_buffer.append", audio: encodePcm(pcm) }));
    this.turnMs += pcm.length / SAMPLES_PER_MS;
    this.turnOpen = true;
    // 到达阈值立刻提交，保证每轮都低于服务端上限。
    if (this.turnMs >= this.commitMs) this.commit();
  }

  /** 提交当前轮，触发服务端输出该轮完整转写。 */
  commit(): void {
    if (!this.turnOpen || this.state !== "live" || !this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    this.socket.send(JSON.stringify({ type: "input_audio_buffer.commit" }));
    this.turnOpen = false;
    this.turnMs = 0;
    this.pending += 1;
  }

  /** 已提交但尚未返回完整结果的轮数：离线转写据此做背压，避免把服务压垮。 */
  get pendingTurns(): number {
    return this.pending;
  }

  /**
   * 等待已提交的轮全部返回结果。
   *
   * 返回 `true` 表示已排空，`false` 表示等待超时（用于判断服务是否已经卡住）。
   */
  whenIdle(timeoutMs: number): Promise<boolean> {
    if (this.pending === 0) return Promise.resolve(true);
    return new Promise<boolean>((resolve) => {
      let settled = false;
      let timer = 0;
      const finish = (drained: boolean): void => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        this.settle = this.settle.filter((fn) => fn !== done);
        resolve(drained);
      };
      const done = (): void => finish(true);
      timer = window.setTimeout(() => finish(false), timeoutMs);
      this.settle.push(done);
    });
  }

  /** 收尾：提交最后一轮，等结果回来后关闭连接。 */
  async close(graceMs = 6000): Promise<void> {
    if (this.state === "closed" || this.state === "error") {
      this.dispose();
      return;
    }
    this.closing = true;
    this.commit();
    await this.whenIdle(graceMs);
    this.setState("closed", "识别服务已关闭");
    this.dispose();
  }

  /** 立即断开，不再等待结果。 */
  dispose(): void {
    this.disposed = true;
    this.settleOpen?.();
    this.settleOpen = null;
    for (const fn of this.settle.splice(0)) fn();
    const socket = this.socket;
    this.socket = null;
    if (!socket) return;
    if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) socket.close();
  }

  private setState(state: AsrState, detail: string): void {
    if (this.state === state && this.detail === detail) return;
    this.state = state;
    this.detail = detail;
    this.handlers.onState?.(state, detail);
  }
}
