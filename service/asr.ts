import { spawn } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { DictationProtocol } from "./dictation-protocol";
import { HttpError } from "./http";
import type { DictationTarget } from "./openchamber-stt";
import { PCM_BYTES_PER_SAMPLE, PCM_SAMPLE_RATE, SAMPLES_PER_MS, resolveFfmpeg } from "./recorder";
import { WsClient } from "./ws";

/**
 * 识别服务客户端（vLLM Realtime 协议，crispasr / audio.cpp 服务端通用）。
 *
 * 面板跑在宿主 sandbox iframe 里，直连内网识别服务会受混合内容、来源校验等
 * 浏览器限制；因此这条长连接改由本地服务持有——服务本来就在采集音频，
 * PCM 顺手就送进了模型，音频再也不必跨进程传一遍。
 *
 * 面板只做两件事：轮询增量文本（`pollTranscript`）、发起离线转写（`startTranscription`）。
 *
 * 协议往返（与面板侧实现一致，仅运行环境不同）：
 *
 * ```
 * 连接建立 → 服务端 {"type":"session.created","max_turn_seconds":30}
 * 上行     → {"type":"input_audio_buffer.append","audio":"<base64 PCM16LE 16kHz 单声道>"}
 * 提交     → {"type":"input_audio_buffer.commit"}
 * 下行     → {"type":"conversation.item.input_audio_transcription.delta","delta":"…"}
 * 下行     → {"type":"conversation.item.input_audio_transcription.completed",
 *             "transcript":"…","audio_duration_ms":…,"realtime_factor":…}
 * ```
 */

/** 期望轮长（毫秒）：实测该服务端每轮会重解码已累积的前缀，5 秒一轮最跟手。 */
const TARGET_TURN_MS = 5000;
/**
 * 送往识别服务的批量长度（毫秒）。
 *
 * 录音程序把 PCM 切得很碎（Windows 的 dshow 常见十几到五十毫秒一块），逐块发意味着
 * 每秒几十个 WebSocket 帧：服务端要为每一帧解 JSON、解 base64、跑一次解码，
 * 每秒的固定开销被放大好几倍，实时率一旦掉到 1 以下，积压就再也追不回来
 * （扩展方式下「延迟只增不减」就是这么来的）。这里先攒够 200ms 再发，
 * 帧数降到每秒 5 个以内，代价是增量文本最多晚 0.2 秒出现。
 */
const BATCH_MS = 200;
/** 等待一轮结果的上限。 */
const TURN_TIMEOUT_MS = 30_000;
/** 连续超时次数上限。 */
const MAX_TURN_TIMEOUTS = 3;
/** 收尾等待上限。 */
const DRAIN_TIMEOUT_MS = 60_000;
/**
 * 积压上限与恢复线（毫秒）。
 *
 * 识别服务处理不过来时（实时率低于 1），继续灌音频只会让积压无限增长，
 * 界面上就是「延迟越来越大、永远不回零」。这里给积压设一道闸：超过上限
 * 就暂停送音频，等服务端追到恢复线再继续。被跳过的音频不会丢——录音文件
 * 始终是完整的，第二步会按录音补做整段转写（见「语音转文字」任务）。
 */
const BACKLOG_HIGH_MS = 12_000;
const BACKLOG_LOW_MS = 4_000;
/**
 * 一轮在源时间轴上的长度（毫秒）：按真实时间每 5 秒交一轮。
 *
 * 静音被跳过后，一轮里的音频比 5 秒少，反而更省——实测该服务端的收尾耗时
 * 随轮长超线性增长（4s 轮约 0.2s、8s 轮约 2.8s、18s 轮约 12.8s）。
 */
const TURN_SOURCE_MS = TARGET_TURN_MS;
/** 轮次区间队列上限：超过说明识别服务已经很久没回应，再攒也没用。 */
const MAX_SPANS = 64;
/** 事件缓冲上限：面板轮询很勤，超过说明对面已经没人消费了。 */
const MAX_EVENTS = 4000;
/** 离线转写每次推送的音频长度（毫秒）。 */
const PUSH_MS = 400;
/**
 * 离线转写时，走系统听写协议每段提交的长度（毫秒）。
 *
 * vLLM Realtime 那边每轮 5 秒自动提交；听写协议没有自动提交，需要在整段音频
 * 里自己切段。服务端一段听写的收尾开销随长度增长，10 秒是实测比较稳的折中。
 */
const DICTATION_COMMIT_MS = 10_000;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 把配置里的地址补成 WebSocket 地址。
 *
 * 面板已经做过同样的归一化（`realtimeUrl`），这里再兜一次：
 * 服务收到的地址可能来自旧版本面板，`http://host:8082` 这类写法不该直接报协议错。
 */
function normalizeAsrUrl(endpoint: string): string {
  const raw = endpoint.trim();
  if (/^wss?:\/\//i.test(raw)) return raw;
  const withScheme = /^https?:\/\//i.test(raw) ? raw.replace(/^http/i, "ws") : `ws://${raw}`;
  try {
    const url = new URL(withScheme);
    if (!url.pathname || url.pathname === "/") url.pathname = "/v1/realtime";
    return url.toString();
  } catch {
    return raw;
  }
}

/* ---------------- 协议连接 ---------------- */

export type AsrTurnInfo = { audioMs: number; realtimeFactor: number };

export type AsrProtocolHandlers = {
  onDelta?: (delta: string) => void;
  onTurn?: (text: string, info: AsrTurnInfo) => void;
  onState?: (state: AsrProtocolState, detail: string) => void;
  /**
   * 每送出一帧 commit 就回调一次，`sentMs` 为本轮真正发送的音频时长。
   *
   * 提交有两条来源：调用方主动 commit，以及攒满轮长后的自动提交（见 append）。
   * 两条都必须上报，否则实时这一侧的「轮次 ↔ 源时间区间」记账会错位。
   */
  onCommit?: (sentMs: number) => void;
};

export type AsrProtocolState = "connecting" | "live" | "error" | "closed";

/** 一次识别连接：只管收发与背压计数，不认识「会议」。 */
class AsrProtocol {
  state: AsrProtocolState = "connecting";
  detail = "";
  /** 本轮已送入模型的音频时长（毫秒）。 */
  turnMs = 0;

  private readonly client: WsClient;
  private readonly handlers: AsrProtocolHandlers;
  private commitMs = TARGET_TURN_MS;
  private turnOpen = false;
  private pending = 0;
  private waiters: Array<() => void> = [];
  /** 攒着还没发出去的 PCM（见 BATCH_MS）。 */
  private queued: Buffer[] = [];
  private queuedMs = 0;
  /** 收到的原始 PCM 块数与真正发出去的帧数：界面用它们说明「音频喂得多碎」。 */
  private chunks = 0;
  private frames = 0;
  /** 服务端上报的上一次实时率（处理耗时 / 音频时长）。 */
  private factor = 0;
  /** 最后一轮的处理耗时（毫秒），用于界面区分「服务端慢」和「链路慢」。 */
  private turnCostMs = 0;
  private lastTurnAt = 0;
  /** 正在等待会话就绪的 `open()`。 */
  private pendingOpen: { ok: () => void; fail: (reason: string) => void } | null = null;

  constructor(endpoint: string, handlers: AsrProtocolHandlers) {
    this.handlers = handlers;
    this.client = new WsClient(normalizeAsrUrl(endpoint), {
      onMessage: (text) => this.receive(text),
      onClose: (reason) => {
        if (this.state === "closed") return;
        this.setState("error", reason);
      },
      onError: (reason) => this.setState("error", reason),
    });
  }

  /**
   * 建立连接，`session.created` 到达才算就绪。
   *
   * 只等 TCP/WS 握手是不够的：此刻状态还是 `connecting`，`append` 会把音频
   * 全部丢掉。因此这里一直等到服务端确认会话，或超时/报错为止。
   */
  async open(timeoutMs = 8000): Promise<void> {
    const ready = new Promise<void>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error("连接识别服务超时"));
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

  /**
   * 送入一段 16kHz 单声道 PCM16：先进批量缓冲，攒够再发。
   *
   * 返回值表示音频「已被接受」而不是「已经发出去」——批量里的那部分会在
   * 之后的 flush 里发出，界面统计的已送入时长因此不会漏算。
   */
  append(pcm: Buffer): boolean {
    if (this.state !== "live" || !pcm.length) return false;
    const ms = pcm.length / PCM_BYTES_PER_SAMPLE / SAMPLES_PER_MS;
    this.chunks += 1;
    this.queued.push(pcm);
    this.queuedMs += ms;
    this.turnMs += ms;
    this.turnOpen = true;
    if (this.queuedMs >= BATCH_MS) this.flush();
    // 提交必须在批量发完之后，否则这一轮会少一段音频
    if (this.turnMs >= this.commitMs) this.commit();
    return true;
  }

  /** 把攒下的 PCM 合成一帧发出去；没攒到东西就是空操作。 */
  private flush(): void {
    if (!this.queued.length) return;
    const pcm = this.queued.length === 1 ? this.queued[0] : Buffer.concat(this.queued);
    this.queued = [];
    this.queuedMs = 0;
    if (this.client.send(JSON.stringify({ type: "input_audio_buffer.append", audio: pcm.toString("base64") }))) {
      this.frames += 1;
    }
  }

  /** 提交当前轮，触发服务端输出该轮完整转写；这一轮没有音频时返回 false。 */
  commit(): boolean {
    if (!this.turnOpen || this.state !== "live") return false;
    const sent = this.turnMs;
    this.flush();
    this.client.send(JSON.stringify({ type: "input_audio_buffer.commit" }));
    this.turnOpen = false;
    this.turnMs = 0;
    this.pending += 1;
    this.lastTurnAt = Date.now();
    this.handlers.onCommit?.(sent);
    return true;
  }

  get pendingTurns(): number {
    return this.pending;
  }

  /** 本轮已经送出去的音频时长（毫秒）：提交时用来记账。 */
  get turnAudioMs(): number {
    return this.turnMs;
  }

  /** 收到的原始 PCM 块数。 */
  get chunkCount(): number {
    return this.chunks;
  }

  /** 真正发往识别服务的音频帧数。 */
  get frameCount(): number {
    return this.frames;
  }

  /** 服务端上报的上一次实时率。 */
  get realtimeFactor(): number {
    return this.factor;
  }

  /**
   * 最后一轮「提交 → 完成」的实测耗时（毫秒）。
   *
   * 与实时率一起用：耗时长而实时率低，说明瓶颈在音频之外的链路；
   * 实时率本身就接近或超过 1，说明识别服务跟不上实时音频。
   */
  get lastTurnCostMs(): number {
    return this.turnCostMs;
  }

  /** 等待已提交的轮全部返回；超时返回 false。 */
  whenDrained(timeoutMs: number): Promise<boolean> {
    if (this.pending === 0) return Promise.resolve(true);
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

  /** 正常关闭：断开连接并把状态落到 `closed`。 */
  close(): void {
    if (this.state === "closed") return;
    this.setState("closed", "识别服务已关闭");
    this.client.close();
  }

  /** 立刻断开（服务退出时用）。 */
  destroy(): void {
    this.client.destroy();
  }

  /** 把连接失败落到状态上：握手失败不会走 onClose，面板得看到原因。 */
  fail(reason: string): void {
    if (this.state === "closed") return;
    this.setState("error", reason);
  }

  private receive(text: string): void {
    let frame: Record<string, unknown>;
    try {
      frame = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return;
    }
    const type = String(frame.type ?? "");
    if (type === "session.created") {
      const maxTurnMs = Number(frame.max_turn_seconds ?? 0) * 1000;
      if (Number.isFinite(maxTurnMs) && maxTurnMs > 0) {
        // 服务端上限只作兜底：取上限的 60% 与期望轮长中较小者
        this.commitMs = clamp(Math.min(TARGET_TURN_MS, maxTurnMs * 0.6), 2000, TARGET_TURN_MS);
      }
      this.setState("live", `已连接 · 每 ${Math.round(this.commitMs / 100) / 10} 秒自动提交一轮`);
      return;
    }
    if (type === "conversation.item.input_audio_transcription.delta") {
      const delta = String(frame.delta ?? "");
      if (delta) this.handlers.onDelta?.(delta);
      return;
    }
    if (type === "conversation.item.input_audio_transcription.completed") {
      const audioMs = Number(frame.audio_duration_ms ?? 0);
      const factor = Number(frame.realtime_factor ?? 0);
      if (Number.isFinite(factor) && factor > 0) this.factor = factor;
      // 提交 → 完成的实际耗时：界面用它区分「服务端慢」与「链路慢」
      if (this.lastTurnAt > 0) this.turnCostMs = Date.now() - this.lastTurnAt;
      this.pending = Math.max(0, this.pending - 1);
      this.handlers.onTurn?.(String(frame.transcript ?? ""), { audioMs, realtimeFactor: factor });
      if (this.pending === 0) {
        for (const waiter of this.waiters.splice(0)) waiter();
      }
      return;
    }
    if (type === "error") {
      const error = frame.error as { message?: string } | undefined;
      this.setState("error", error?.message ?? "识别服务返回错误");
    }
  }

  private setState(state: AsrProtocolState, detail: string): void {
    if (this.state === state && this.detail === detail) return;
    this.state = state;
    this.detail = detail;
    if (state === "live") this.pendingOpen?.ok();
    if (state === "error" || state === "closed") this.pendingOpen?.fail(detail);
    this.handlers.onState?.(state, detail);
  }
}

/** 识别目标：自定义 vLLM Realtime 地址，或 OpenChamber 系统语音录入。 */
export type AsrTarget = string | DictationTarget;

/** 两种协议对外暴露同一组方法，上层按需选择实现。 */
type LiveProtocol = AsrProtocol | DictationProtocol;

function createProtocol(target: AsrTarget, handlers: AsrProtocolHandlers): LiveProtocol {
  return typeof target === "string" ? new AsrProtocol(target, handlers) : new DictationProtocol(target, handlers);
}

/* ---------------- 实时转写：面板轮询增量文本 ---------------- */

export type LiveAsrState = "off" | "connecting" | "live" | "error" | "closed";

export type TranscriptEvent =
  | { seq: number; kind: "delta"; text: string }
  | { seq: number; kind: "turn"; text: string; audioMs: number; realtimeFactor: number }
  | { seq: number; kind: "state"; state: LiveAsrState; detail: string };

/** 还没有序号的事件；序号由服务端统一分配。 */
type TranscriptEventInput =
  | { kind: "delta"; text: string }
  | { kind: "turn"; text: string; audioMs: number; realtimeFactor: number }
  | { kind: "state"; state: LiveAsrState; detail: string };

export type LiveAsrSnapshot = {
  state: LiveAsrState;
  detail: string;
  /** 已送入识别服务的音频时长（毫秒）。 */
  pushedMs: number;
  /** 已返回完整结果的音频时长（毫秒）。 */
  finalizedMs: number;
  /** 当前这一轮在源时间轴上已经走过多长（毫秒）：面板用它把段落对齐到说话开始。 */
  turnMs: number;
  /** 采集到的音频总时长（源时间轴，毫秒）：静音跳过与限量都不影响它。 */
  sourceMs: number;
  /** 因静音门限而没送进识别服务的音频时长（毫秒）。 */
  silenceMs: number;
  /** 已提交但还没返回结果的轮数：≥2 说明识别服务已经跟不上实时音频。 */
  pendingTurns: number;
  /** 服务端上报的上一次实时率（处理耗时 / 音频时长，越小越快）。 */
  realtimeFactor: number;
  /** 最后一轮「提交 → 完成」的实测耗时（毫秒）。 */
  turnCostMs: number;
  /** 每秒收到的原始 PCM 块数：录音程序把音频切得多碎。 */
  chunksPerSecond: number;
  /** 每秒真正发往识别服务的帧数：批量发送后应远小于块数。 */
  framesPerSecond: number;
  /** 正在限量：积压到顶后暂停送音频，等识别服务追上。 */
  held: boolean;
  /** 因限量而没送进识别服务的音频时长（毫秒）：第二步会补做转写。 */
  skippedMs: number;
};

/** 一轮在源时间轴上的区间，以及这一轮真正送出去的音频时长。 */
type TurnSpan = { from: number; to: number; sent: number };

type LiveSession = {
  protocol: LiveProtocol;
  events: TranscriptEvent[];
  /** 下一个事件的序号（从 1 开始）。 */
  nextSeq: number;
  /** 缓冲区里最旧事件的序号。 */
  firstSeq: number;
  dropped: boolean;
  waiters: Array<() => void>;
  closing: boolean;
  /** 已送入识别服务的音频时长（毫秒）：静音被跳过后会小于源音频。 */
  pushedMs: number;
  /** 已返回完整结果的音频时长（毫秒，与 pushedMs 同一口径）。 */
  finalizedMs: number;
  /** 采集到的音频总时长（源时间轴，毫秒）：静音跳过与限量都不影响它。 */
  sourceMs: number;
  /** 当前这一轮在源时间轴上的起点（毫秒）。 */
  turnFrom: number;
  /** 已提交、还没收到完整结果的轮次信息（先进先出，与 completed 一一对应）。 */
  spans: TurnSpan[];
  /** 正在限量：积压到顶后暂停送音频，等识别服务追上。 */
  held: boolean;
  /** 因限量而没送进识别服务的音频时长（毫秒）。 */
  skippedMs: number;
  /** 因静音门限而没送进识别服务的音频时长（毫秒）。 */
  silenceMs: number;
  /** 会话建立时刻：界面用它把「已送入时长」和真实时间对比，判断音频是不是实时。 */
  startedAt: number;
};

let live: LiveSession | null = null;

/** 唤醒所有等待新事件的轮询请求。 */
function wake(session: LiveSession): void {
  for (const waiter of session.waiters.splice(0)) waiter();
}

function emit(session: LiveSession, event: TranscriptEventInput): void {
  const seq = session.nextSeq;
  session.nextSeq += 1;
  // 逐种构造：展开联合类型会丢掉判别式，导致下游拿不到精确字段
  const entry: TranscriptEvent =
    event.kind === "delta"
      ? { seq, kind: "delta", text: event.text }
      : event.kind === "turn"
        ? { seq, kind: "turn", text: event.text, audioMs: event.audioMs, realtimeFactor: event.realtimeFactor }
        : { seq, kind: "state", state: event.state, detail: event.detail };
  session.events.push(entry);
  if (session.events.length > MAX_EVENTS) {
    const removed = session.events.length - MAX_EVENTS;
    session.events.splice(0, removed);
    session.dropped = true;
  }
  session.firstSeq = session.events.length ? session.events[0].seq : session.nextSeq;
  wake(session);
}

export function liveAsrSnapshot(): LiveAsrSnapshot {
  if (!live) {
    return {
      state: "off",
      detail: "",
      pushedMs: 0,
      finalizedMs: 0,
      turnMs: 0,
      sourceMs: 0,
      silenceMs: 0,
      pendingTurns: 0,
      realtimeFactor: 0,
      turnCostMs: 0,
      chunksPerSecond: 0,
      framesPerSecond: 0,
      held: false,
      skippedMs: 0,
    };
  }
  // 每秒速率：用会话真实存活时间换算，界面据此判断音频是不是按实时速率送入
  const seconds = Math.max(0.5, (Date.now() - live.startedAt) / 1000);
  const rate = (count: number): number => Math.round((count / seconds) * 10) / 10;
  return {
    state: live.protocol.state,
    detail: live.protocol.detail,
    pushedMs: Math.round(live.pushedMs),
    finalizedMs: Math.round(live.finalizedMs),
    // 源时间轴上的本轮进度：静音被跳过后它仍按真实时间走
    turnMs: Math.round(live.sourceMs - live.turnFrom),
    sourceMs: Math.round(live.sourceMs),
    silenceMs: Math.round(live.silenceMs),
    pendingTurns: live.protocol.pendingTurns,
    realtimeFactor: Math.round(live.protocol.realtimeFactor * 100) / 100,
    turnCostMs: Math.round(live.protocol.lastTurnCostMs),
    chunksPerSecond: rate(live.protocol.chunkCount),
    framesPerSecond: rate(live.protocol.frameCount),
    held: live.held,
    skippedMs: Math.round(live.skippedMs),
  };
}

/**
 * 打开实时识别连接。
 *
 * 连接是异步建立的：这里立刻返回快照，面板通过轮询看到 `connecting → live`
 * 或 `connecting → error`，不会因为识别服务不可达而卡住「开始录音」。
 */
export function startLiveAsr(target: AsrTarget): LiveAsrSnapshot {
  stopLiveAsr(0);
  const session: LiveSession = {
    protocol: createProtocol(target, {
      onDelta: (delta) => emit(session, { kind: "delta", text: delta }),
      onTurn: (text, info) => {
        // 服务端只知道自己收到的音频时长（静音被跳过，与真实时间对不上）；
        // 每一轮的源时间区间是我们自己记的，按它回填，面板的时间轴才对得上
        const span = session.spans.shift();
        const sourceMs = span ? span.to - span.from : info.audioMs;
        session.finalizedMs += span ? span.sent : info.audioMs;
        emit(session, { kind: "turn", text, audioMs: sourceMs, realtimeFactor: info.realtimeFactor });
      },
      onState: (state, detail) => emit(session, { kind: "state", state, detail }),
      // 每交一轮就记下它在源时间轴上的区间：静音被跳过、或服务端返回的时长
      // 只覆盖它实际收到的音频时，都要靠这段记账把时间轴还原成真实时间
      onCommit: (sentMs) => {
        session.spans.push({ from: session.turnFrom, to: session.sourceMs, sent: sentMs });
        session.turnFrom = session.sourceMs;
        if (session.spans.length > MAX_SPANS) session.spans.shift();
      },
    }),
    events: [],
    nextSeq: 1,
    firstSeq: 1,
    dropped: false,
    waiters: [],
    closing: false,
    pushedMs: 0,
    finalizedMs: 0,
    sourceMs: 0,
    turnFrom: 0,
    spans: [],
    held: false,
    skippedMs: 0,
    silenceMs: 0,
    startedAt: Date.now(),
  };
  live = session;
  void session.protocol.open().catch((error: unknown) => {
    session.protocol.fail(error instanceof Error ? error.message : String(error));
  });
  return liveAsrSnapshot();
}

/**
 * 采集到的 PCM 交给识别服务。
 *
 * 三件事按顺序发生：
 * 1. 源时间轴推进（不管这一块送不送），提交节奏与时间轴都按它算；
 * 2. 静音块直接不送——识别服务按音频秒数算开销，送静音等于没省；
 * 3. 积压到顶时暂停送音频，等识别服务追上（避免延迟单向增长）。
 *
 * 音频先进协议层的批量缓冲（见 BATCH_MS），这里按「已接受」计入已送入时长。
 */
export function appendLivePcm(pcm: Buffer, speech: boolean): void {
  if (!live || live.closing) return;
  const ms = pcm.length / PCM_BYTES_PER_SAMPLE / SAMPLES_PER_MS;
  live.sourceMs += ms;
  if (!speech) {
    live.silenceMs += ms;
  } else {
    // 积压到顶就停下让服务端追；回到恢复线以下再继续（见 BACKLOG_HIGH_MS）
    const backlog = live.pushedMs - live.finalizedMs;
    if (backlog >= BACKLOG_HIGH_MS) live.held = true;
    else if (backlog <= BACKLOG_LOW_MS) live.held = false;
    if (live.held) live.skippedMs += ms;
    else if (live.protocol.append(pcm)) live.pushedMs += ms;
  }
  // 提交按源音频的节奏走：静音被跳过也不会让一轮拖成十几秒
  if (live.sourceMs - live.turnFrom >= TURN_SOURCE_MS) commitTurn(live);
}

/**
 * 提交当前轮。
 *
 * 轮次区间的记账在 `onCommit` 里完成（自动提交也走那条路），这里只负责
 * 「这一轮全是静音、没有音频可提交」的情况：把起点挪到当前时刻，
 * 否则下一轮会把这段静音也算进去。
 */
function commitTurn(session: LiveSession): void {
  if (!session.protocol.commit()) session.turnFrom = session.sourceMs;
}

/** 提交当前轮（暂停、结束会议时用）：同时记下这一轮的源时间区间。 */
export function commitLiveTurn(): void {
  if (live) commitTurn(live);
}

/**
 * 收尾：提交最后一轮，等结果回来后断开。
 *
 * 不阻塞调用方：面板随后继续轮询，直到看到 `closed` 与最后一段转写。
 */
export function stopLiveAsr(graceMs = 6000): void {
  const session = live;
  if (!session || session.closing) return;
  session.closing = true;
  // 走 commitTurn：最后一轮的源时间区间同样要记下来，收尾的转写才对得上时间轴
  if (session.protocol.state === "live") commitTurn(session);
  void drainLive(session, graceMs);
}

async function drainLive(session: LiveSession, graceMs: number): Promise<void> {
  const deadline = Date.now() + graceMs;
  while (session.protocol.pendingTurns > 0 && Date.now() < deadline) {
    await sleep(80);
  }
  session.protocol.close();
  // 会话留在原地：最后一轮的转写与「已关闭」状态还要靠轮询取回去，
  // 下一次 startLiveAsr 会把它替换掉。
}

/**
 * 轮询增量文本；`waitMs` 内没有新事件就先挂起，减少空轮询。
 *
 * 返回值里的 `cursor` 要原样作为下一次请求的 `after` 传回来。它等于「已发出
 * 的最大序号」而不是「下一个序号」，否则面板每次都会跳过一条事件。
 */
export async function pollTranscript(
  after: number,
  waitMs: number,
): Promise<{ events: TranscriptEvent[]; cursor: number; dropped: boolean }> {
  const session = live;
  if (!session) return { events: [], cursor: Math.max(0, after), dropped: false };

  // 事件条目本身就带序号，按序号过滤即可跨过「缓冲区被裁剪」的边界
  const from = Math.max(0, after);
  let collected = collect(session, from);
  if (!collected.length && waitMs > 0 && !session.closing && session.protocol.state !== "closed") {
    await new Promise<void>((resolve) => {
      let settled = false;
      const timer = setTimeout(() => done(), waitMs);
      const done = (): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        session.waiters = session.waiters.filter((fn) => fn !== waiter);
        resolve();
      };
      const waiter = (): void => done();
      session.waiters.push(waiter);
    });
    collected = collect(session, from);
  }
  // 「丢过事件」只提示一次：面板收到后就该重新对齐，不必每轮都提醒
  const dropped = session.dropped;
  session.dropped = false;
  return { events: collected, cursor: session.nextSeq - 1, dropped };
}

const collect = (session: LiveSession, after: number): TranscriptEvent[] =>
  session.events.filter((event) => event.seq > after);

/* ---------------- 离线转写：整段音频送进同一个识别服务 ---------------- */

export type TranscriptionSegment = { atMs: number; durationMs: number; text: string };

export type TranscriptionStatus = {
  state: "idle" | "running" | "done" | "failed" | "cancelled";
  /** 0~1；总量未知时为 0。 */
  progress: number;
  detail: string;
  segments: TranscriptionSegment[];
  /** 已处理的音频时长（毫秒）。 */
  processedMs: number;
  /** 音频总时长（毫秒）。 */
  totalMs: number;
  /** 服务端上报的平均实时率。 */
  realtimeFactor: number;
  error: string;
};

export type TranscriptionInput = {
  recordings: { recordingId: string; name: string; path: string }[];
  /** 自定义识别地址，或 OpenChamber 系统语音录入。 */
  target: AsrTarget;
};

type TranscriptionJob = TranscriptionStatus & { cancelled: boolean };

let job: TranscriptionJob | null = null;

const idleJob = (): TranscriptionJob => ({
  state: "idle",
  progress: 0,
  detail: "",
  segments: [],
  processedMs: 0,
  totalMs: 0,
  realtimeFactor: 0,
  error: "",
  cancelled: false,
});

export const transcriptionStatus = (): TranscriptionStatus => {
  if (!job) return idleJob();
  const { cancelled: _cancelled, ...status } = job;
  return status;
};

/** 取消当前离线转写：下一次进度检查时收尾。 */
export function cancelTranscription(): TranscriptionStatus {
  if (job && job.state === "running") {
    job.cancelled = true;
    job.detail = "正在中止…";
  }
  return transcriptionStatus();
}

/* ---- 音频解码：WAV 直接读，其余交给 ffmpeg ---- */

export type DecodedClip = { name: string; pcm: Buffer; durationMs: number };

/** 已解析的 WAV 结构。 */
type WavLayout = { pcm: Buffer; durationMs: number };

/**
 * 直接读 WAV（PCM16 / 16kHz / 单声道）。
 *
 * 服务自己录出来的音频就是这个格式，读它不需要 ffmpeg；
 * 其他参数（44.1kHz、立体声、浮点格式）一律交给 ffmpeg 转码，
 * 保证识别服务只会收到 16kHz 单声道。
 */
function readWav(path: string): WavLayout | null {
  let size = 0;
  try {
    size = statSync(path).size;
  } catch {
    return null;
  }
  if (size < 44) return null;
  const buffer = readFileSync(path);
  if (buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") return null;

  let format: { code: number; channels: number; sampleRate: number; bits: number } | null = null;
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString("ascii", offset, offset + 4);
    const declared = buffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (id === "fmt ") {
      format = {
        code: buffer.readUInt16LE(start),
        channels: buffer.readUInt16LE(start + 2),
        sampleRate: buffer.readUInt32LE(start + 4),
        bits: buffer.readUInt16LE(start + 14),
      };
    }
    if (id === "data") {
      // 录音进程被强杀时长度字段可能是 0：以文件实际剩余长度为准
      const available = Math.max(0, buffer.length - start);
      const length = declared > 0 && declared <= available ? declared : available;
      const pcm = buffer.subarray(start, start + length);
      if (!format) return null;
      if (format.code !== 1 || format.bits !== 16 || format.channels !== 1 || format.sampleRate !== PCM_SAMPLE_RATE) {
        return null;
      }
      return { pcm, durationMs: (pcm.length / PCM_BYTES_PER_SAMPLE / SAMPLES_PER_MS) || 0 };
    }
    offset = start + declared + (declared % 2);
  }
  return null;
}

/** 用 ffmpeg 把任意格式转成 16kHz 单声道 PCM16。 */
function transcode(path: string, ffmpeg: string, name: string): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const child = spawn(
      ffmpeg,
      ["-nostdin", "-hide_banner", "-loglevel", "error", "-i", path, "-ac", "1", "-ar", String(PCM_SAMPLE_RATE), "-f", "s16le", "-"],
      { stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
    );
    const chunks: Buffer[] = [];
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => {
      stderr = `${stderr}${chunk.toString("utf8")}`.slice(-600);
    });
    child.on("error", (error: Error) => reject(new Error(`无法启动 ffmpeg 解码 ${name}：${error.message}`)));
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`ffmpeg 解码 ${name} 失败（code=${code ?? "?"}）：${stderr.trim().split("\n").slice(-2).join("；")}`));
        return;
      }
      resolve(Buffer.concat(chunks));
    });
  });
}

/**
 * 读盘 → 16kHz 单声道 PCM16。
 *
 * 离线转写与声纹向量化共用它：本服务自己录的 WAV 直接读，上传的 mp3 / webm 等
 * 交给 ffmpeg 转码，两条路拿到的都是同一种 PCM。
 */
export async function decodeRecording(
  recording: { name: string; path: string },
  override: string,
): Promise<DecodedClip> {
  const wav = readWav(recording.path);
  if (wav) {
    return { name: recording.name, pcm: wav.pcm, durationMs: wav.durationMs };
  }
  const ffmpeg = resolveFfmpeg(override);
  if (!ffmpeg.ok) {
    throw new Error(`「${recording.name}」不是 16kHz 单声道 WAV，需要 ffmpeg 解码：${ffmpeg.reason}`);
  }
  const pcm = await transcode(recording.path, ffmpeg.bin, recording.name);
  return { name: recording.name, pcm, durationMs: pcm.length / PCM_BYTES_PER_SAMPLE / SAMPLES_PER_MS };
}

/**
 * 开始一次离线转写：读盘 → 解码 → 按轮推送识别服务 → 返回带真实时间轴的段落。
 *
 * 与面板侧实现同一套节流（每轮等结果回来再推下一轮），避免把服务压垮；
 * 进度、实时率全部来自服务端真实返回。
 */
export function startTranscription(input: TranscriptionInput, micRecorderOverride: string): TranscriptionStatus {
  if (job && job.state === "running") {
    throw HttpError.conflict("已有一个离线转写任务在进行中，请先等它结束或中止它", "TRANSCRIBE_BUSY");
  }
  if (!input.recordings.length) throw HttpError.badRequest("没有可转写的音频文件");
  const targetReady = typeof input.target === "string" ? Boolean(input.target.trim()) : Boolean(input.target.wsUrl);
  if (!targetReady) throw HttpError.badRequest("没有可用的识别服务：请在录音设置里选择系统语音录入或填写服务地址");
  job = { ...idleJob(), state: "running", detail: "正在读取音频" };
  const current = job;
  void runTranscription(current, input, micRecorderOverride);
  return transcriptionStatus();
}

async function runTranscription(current: TranscriptionJob, input: TranscriptionInput, override: string): Promise<void> {
  try {
    const clips: DecodedClip[] = [];
    for (const recording of input.recordings) {
      current.detail = `正在读取 ${recording.name}`;
      clips.push(await decodeRecording(recording, override));
    }
    const pcm = Buffer.concat(clips.map((clip) => clip.pcm));
    const totalSamples = Math.floor(pcm.length / PCM_BYTES_PER_SAMPLE);
    current.totalMs = Math.round(totalSamples / SAMPLES_PER_MS);
    if (!totalSamples) {
      current.state = "done";
      current.progress = 1;
      current.detail = "音频里没有可转写的采样";
      return;
    }

    current.detail = "正在连接识别服务";
    let factorSum = 0;
    let factorCount = 0;
    const protocol = createProtocol(input.target, {
      onDelta: () => undefined,
      onTurn: (text, info) => {
        const durationMs = Math.round(info.audioMs);
        const trimmed = text.trim();
        if (trimmed) {
          current.segments.push({ atMs: Math.round(current.processedMs), durationMs, text: trimmed });
        }
        current.processedMs += info.audioMs;
        current.progress = Math.min(1, current.processedMs / current.totalMs);
        current.detail = `已转写 ${Math.round(current.processedMs / 1000)} 秒 / ${Math.round(current.totalMs / 1000)} 秒`;
        if (info.realtimeFactor > 0) {
          factorSum += info.realtimeFactor;
          factorCount += 1;
          current.realtimeFactor = factorSum / factorCount;
        }
      },
    });
    await protocol.open(20_000);

    const chunkSamples = Math.round((PCM_SAMPLE_RATE * PUSH_MS) / 1000);
    // 听写协议没有「攒满一轮自动提交」，按固定长度自己切段
    const dictation = typeof input.target !== "string";
    let sinceCommitMs = 0;
    let timeouts = 0;
    for (let offset = 0; offset < totalSamples; offset += chunkSamples) {
      if (current.cancelled || protocol.state !== "live") break;
      while (protocol.pendingTurns > 0) {
        const drained = await protocol.whenDrained(TURN_TIMEOUT_MS);
        if (drained) {
          timeouts = 0;
          continue;
        }
        timeouts += 1;
        if (timeouts >= MAX_TURN_TIMEOUTS) {
          throw new Error("识别服务处理超时");
        }
      }
      const start = offset * PCM_BYTES_PER_SAMPLE;
      const end = Math.min(totalSamples, offset + chunkSamples) * PCM_BYTES_PER_SAMPLE;
      protocol.append(pcm.subarray(start, end));
      if (dictation) {
        sinceCommitMs += PUSH_MS;
        if (sinceCommitMs >= DICTATION_COMMIT_MS) {
          protocol.commit();
          sinceCommitMs = 0;
        }
      }
    }

    protocol.commit();
    await protocol.whenDrained(DRAIN_TIMEOUT_MS);
    protocol.close();

    if (current.cancelled) {
      current.state = "cancelled";
      current.detail = "已中止（已转写的段落保留）";
      return;
    }
    current.state = "done";
    current.progress = 1;
    current.detail = `已转写 ${current.segments.length} 段`;
    if (!current.segments.length) current.error = "识别服务没有返回可用的转写内容";
  } catch (error) {
    current.state = "failed";
    current.error = error instanceof Error ? error.message : String(error);
    current.detail = current.error;
  }
}

/** 服务退出时清理：断开长连接。 */
export function killAsr(): void {
  live?.protocol.destroy();
  live = null;
  if (job && job.state === "running") job.cancelled = true;
}
