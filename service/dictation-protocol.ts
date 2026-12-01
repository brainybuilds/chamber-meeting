import { randomUUID } from "node:crypto";
import { PCM_BYTES_PER_SAMPLE, PCM_SAMPLE_RATE, SAMPLES_PER_MS } from "./recorder";
import type { DictationTarget } from "./openchamber-stt";
import { WsClient } from "./ws";

/**
 * OpenChamber 听写协议客户端（`/api/dictation/ws`）。
 *
 * 协议是 JSON 文本帧，一段听写（dictation）对应一次 `start → chunk… → finish`，
 * 服务端在 finish 后返回该段的最终文本。会议录音按「一轮 5 秒」提交，
 * 因此每一轮开一段新的听写即可；连接本身整场复用。
 *
 * 这里的公开接口与 `asr.ts` 里的 vLLM Realtime 客户端保持一致（open / append /
 * commit / whenDrained / close），上层的时间轴记账不用区分两种协议。
 */

export type DictationState = "connecting" | "live" | "error" | "closed";

export type DictationTurnInfo = { audioMs: number; realtimeFactor: number };

export type DictationHandlers = {
  onDelta?: (delta: string) => void;
  onTurn?: (text: string, info: DictationTurnInfo) => void;
  onState?: (state: DictationState, detail: string) => void;
  onCommit?: (sentMs: number) => void;
};

/** 听写输入的格式串：服务端只从这个串里解析采样率。 */
const INPUT_FORMAT = `audio/pcm;rate=${PCM_SAMPLE_RATE};bits=16`;
/**
 * 首块音频的等待时间（毫秒）。
 *
 * 服务端收到 `start` 后要先把听写会话建起来（本地模型可能还在加载），
 * 这期间到达的 chunk 会以「Dictation stream not started」失败。先攒一小段
 * 再发，成本只是第一块晚 0.6 秒送出，音频本身不会丢。
 */
const FIRST_CHUNK_DELAY_MS = 600;

/** 本轮已提交、等待最终文本的听写段。 */
type Turn = { id: string; sentMs: number; startedAt: number; text: string; done: boolean };

type Session = {
  id: string;
  /** 下一个要发送的 chunk 序号（从 0 开始）。 */
  seq: number;
  /** 还没发出去的音频（首块延迟期间攒下的）。 */
  buffered: Buffer[];
  bufferedMs: number;
  sentMs: number;
  startedAt: number;
  /** 服务端返回的累计文本，用来算增量。 */
  partial: string;
};

export class DictationProtocol {
  state: DictationState = "connecting";
  detail = "";

  private readonly client: WsClient;
  private readonly handlers: DictationHandlers;
  private session: Session | null = null;
  private queue: Turn[] = [];
  private waiters: Array<() => void> = [];
  private chunks = 0;
  private frames = 0;
  private factor = 0;
  private turnCostMs = 0;
  private pendingOpen: { ok: () => void; fail: (reason: string) => void } | null = null;

  constructor(target: DictationTarget, handlers: DictationHandlers) {
    this.handlers = handlers;
    this.target = target;
    this.client = new WsClient(target.wsUrl, {
      onMessage: (text) => this.receive(text),
      onClose: (reason) => {
        if (this.state === "closed") return;
        this.setState("error", reason);
      },
      onError: (reason) => this.setState("error", reason),
    });
  }

  private readonly target: DictationTarget;

  /** 连接听写服务；收到 `ready` 才算就绪。 */
  async open(timeoutMs = 10_000): Promise<void> {
    const ready = new Promise<void>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error("连接 OpenChamber 语音录入超时"));
      }, timeoutMs);
      this.pendingOpen = {
        ok: () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve();
        },
        fail: (reason) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(new Error(reason));
        },
      };
    });
    try {
      await this.client.open(timeoutMs);
      await ready;
    } finally {
      this.pendingOpen = null;
    }
  }

  /** 送入一段 16kHz 单声道 PCM16；返回是否被接受。 */
  append(pcm: Buffer): boolean {
    if (this.state !== "live" || !pcm.length) return false;
    this.chunks += 1;
    if (!this.session) this.startSession();
    const session = this.session;
    if (!session) return false;
    session.buffered.push(pcm);
    session.bufferedMs += this.msOf(pcm);
    // 首块延迟过后不再攒：每次 append 直接发，帧数与音频块数一一对应
    if (Date.now() - session.startedAt >= FIRST_CHUNK_DELAY_MS) this.flush(session);
    return true;
  }

  /** 提交当前这一轮：把攒下的音频发完，并让服务端返回最终文本。 */
  commit(): boolean {
    const session = this.session;
    if (!session || this.state !== "live") return false;
    this.flush(session);
    const sentMs = session.sentMs;
    if (sentMs <= 0) {
      // 这一轮没有任何音频：不提交，起点交给上层自己挪
      this.session = null;
      return false;
    }
    const turn: Turn = { id: session.id, sentMs, startedAt: session.startedAt, text: "", done: false };
    this.queue.push(turn);
    this.client.send(JSON.stringify({ type: "finish", dictationId: session.id, finalSeq: session.seq - 1 }));
    this.session = null;
    this.handlers.onCommit?.(sentMs);
    return true;
  }

  get pendingTurns(): number {
    return this.queue.length;
  }

  /** 当前这一轮已送出的音频时长（毫秒，含首块延迟里攒着的部分）。 */
  get turnAudioMs(): number {
    return this.session ? this.session.sentMs + this.session.bufferedMs : 0;
  }

  get chunkCount(): number {
    return this.chunks;
  }

  get frameCount(): number {
    return this.frames;
  }

  get realtimeFactor(): number {
    return this.factor;
  }

  get lastTurnCostMs(): number {
    return this.turnCostMs;
  }

  /** 等待已提交的轮全部返回；超时返回 false。 */
  whenDrained(timeoutMs: number): Promise<boolean> {
    if (this.queue.length === 0) return Promise.resolve(true);
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const timer = setTimeout(() => done(false), timeoutMs);
      const done = (drained: boolean): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.waiters = this.waiters.filter((fn) => fn !== waiter);
        resolve(drained);
      };
      const waiter = (): void => done(true);
      this.waiters.push(waiter);
    });
  }

  /** 正常关闭：取消当前段并断开连接。 */
  close(): void {
    if (this.state === "closed") return;
    if (this.session) {
      this.client.send(JSON.stringify({ type: "cancel", dictationId: this.session.id }));
      this.session = null;
    }
    this.setState("closed", "语音录入已关闭");
    this.client.close();
  }

  /** 立刻断开（服务退出时用）。 */
  destroy(): void {
    this.session = null;
    this.client.destroy();
  }

  /** 把连接失败落到状态上：握手失败不会走 onClose，面板得看到原因。 */
  fail(reason: string): void {
    if (this.state === "closed") return;
    this.setState("error", reason);
  }

  /* ---------------- 内部 ---------------- */

  private msOf(pcm: Buffer): number {
    return pcm.length / PCM_BYTES_PER_SAMPLE / SAMPLES_PER_MS;
  }

  private startSession(): void {
    const id = randomUUID();
    this.session = {
      id,
      seq: 0,
      buffered: [],
      bufferedMs: 0,
      sentMs: 0,
      startedAt: Date.now(),
      partial: "",
    };
    this.client.send(
      JSON.stringify({
        type: "start",
        dictationId: id,
        format: INPUT_FORMAT,
        options: this.startOptions(),
      }),
    );
  }

  /** 逐段听写的启动参数：与服务端「设置 → 语音」里的字段一一对应。 */
  private startOptions(): Record<string, unknown> {
    const target = this.target;
    const base: Record<string, unknown> = {
      provider: target.provider,
      ...(target.language ? { language: target.language } : {}),
      ...(target.correct ? { correct: true } : {}),
    };
    if (target.provider === "openai-compatible") {
      return {
        ...base,
        openaiCompatible: {
          baseUrl: target.serverUrl,
          model: target.model,
          ...(target.endpointPath ? { endpointPath: target.endpointPath } : {}),
        },
      };
    }
    return { ...base, localModel: target.localModel || target.model };
  }

  private flush(session: Session): void {
    if (!session.buffered.length) return;
    const pcm = session.buffered.length === 1 ? session.buffered[0] : Buffer.concat(session.buffered);
    session.buffered = [];
    session.bufferedMs = 0;
    const ms = this.msOf(pcm);
    if (
      this.client.send(
        JSON.stringify({ type: "chunk", dictationId: session.id, seq: session.seq, audio: pcm.toString("base64") }),
      )
    ) {
      session.seq += 1;
      session.sentMs += ms;
      this.frames += 1;
    }
  }

  private receive(text: string): void {
    let frame: Record<string, unknown>;
    try {
      frame = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return;
    }
    const type = String(frame.type ?? "");
    if (type === "ready") {
      this.setState("live", `已连接 OpenChamber 语音录入 · ${this.target.model || "默认模型"}`);
      return;
    }
    if (type === "partial") {
      const session = this.session;
      if (!session || frame.dictationId !== session.id) return;
      const next = typeof frame.text === "string" ? frame.text : "";
      const previous = session.partial;
      session.partial = next;
      // partial 是这一段听写的累计文本：只把新增的一截交给面板
      if (next.startsWith(previous)) {
        const delta = next.slice(previous.length);
        if (delta) this.handlers.onDelta?.(delta);
      }
      return;
    }
    if (type === "final") {
      const id = typeof frame.dictationId === "string" ? frame.dictationId : "";
      const turn = this.queue.find((item) => item.id === id);
      if (!turn) return;
      turn.text = typeof frame.text === "string" ? frame.text : "";
      turn.done = true;
      this.drainQueue();
      return;
    }
    if (type === "error") {
      const message = typeof frame.error === "string" ? frame.error : "语音录入返回错误";
      this.setState("error", message);
    }
  }

  /** 按提交顺序交出最终文本：先提交的轮先回填时间轴。 */
  private drainQueue(): void {
    while (this.queue.length && this.queue[0].done) {
      const turn = this.queue.shift() as Turn;
      const cost = Math.max(0, Date.now() - turn.startedAt);
      this.turnCostMs = cost;
      this.factor = turn.sentMs > 0 ? cost / turn.sentMs : 0;
      this.handlers.onTurn?.(turn.text, { audioMs: turn.sentMs, realtimeFactor: this.factor });
    }
    if (!this.queue.length) {
      for (const waiter of this.waiters.splice(0)) waiter();
    }
  }

  private setState(state: DictationState, detail: string): void {
    if (this.state === state && this.detail === detail) return;
    this.state = state;
    this.detail = detail;
    if (state === "live") this.pendingOpen?.ok();
    if (state === "error" || state === "closed") this.pendingOpen?.fail(detail);
    this.handlers.onState?.(state, detail);
  }
}
