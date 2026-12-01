import { describeServiceError } from "../openchamber/service";
import { base64ToBytes } from "../utils/audio";
import {
  fetchRecordingAudioChunk,
  pauseHostCapture,
  pollHostCapture,
  resumeHostCapture,
  startHostCapture,
  stopHostCapture,
  stopLiveAsr,
} from "./repository";
import type { AsrLiveSnapshot, CaptureSnapshot, LiveAsrInput, TranscriptEvent } from "./repository";

/**
 * 宿主采集会话：录音与识别都在本地服务里完成，面板只轮询结果。
 *
 * 面板跑在宿主的 sandbox iframe 里：浏览器不给它麦克风，也不方便直连内网识别
 * 服务。于是这两件事都交给宿主拉起的服务进程：
 *
 * ```
 * 面板 --serviceRequest--> 宿主 --HTTP 127.0.0.1--> 服务 --录音程序--> 麦克风
 *                                                   └--WebSocket--> 识别服务
 * ```
 *
 * 音频因此完全不经过面板：服务把采集到的 PCM 直接送进识别长连接，面板只按
 * 事件游标取回增量文本。需要音频本体时（播放、音频分析）再按分块读回。
 */

/** 轮询间隔下限：识别结果按帧合并，没必要每几十毫秒问一次。 */
const POLL_MIN_INTERVAL_MS = 250;
/** 单次轮询挂起上限：这段时间没有新文本就先等着，省掉空轮询。 */
const POLL_WAIT_MS = 1000;
/** 收尾时最多再等多久，用于取回最后一轮转写与「已关闭」状态。 */
const DRAIN_TIMEOUT_MS = 8000;
/** 连续请求失败次数上限：超过即认定服务不可用，不再无声重试。 */
const MAX_POLL_FAILURES = 5;
/** 取回音频文件时的单块大小与块数上限（约 512MB）。 */
const AUDIO_CHUNK_BYTES = 32 * 1024;
const AUDIO_MAX_CHUNKS = 16 * 1024;
/** 服务端电平采样间隔（毫秒），与 service/capture.ts 的 LEVEL_SAMPLE_MS 保持一致。 */
const LEVEL_SAMPLE_MS = 50;
/**
 * 回放队列上限：约 0.6 秒。
 *
 * 队列里攒着的是「已经拿到但还没画出来」的电平：它保证两次轮询之间波形不断流，
 * 但攒得越多、画面就越滞后于说话，因此只留够填满最长轮询间隔的一小段。
 */
const LEVEL_QUEUE_MAX = 12;

export type HostCaptureHandlers = {
  /** 逐字增量；同一轮内多次触发，需要按顺序拼接。 */
  onDelta: (delta: string) => void;
  /** 一轮结束：`text` 为该轮完整转写。 */
  onTurn: (text: string, audioMs: number) => void;
  /** 识别连接状态变化。 */
  onAsrState: (state: AsrLiveSnapshot["state"], detail: string) => void;
  /** 采集失败：录音程序掉了、服务不可用、识别连接断开。 */
  onFailure: (reason: string) => void;
};

export type HostCaptureOptions = {
  /** 会议 id：采集记录挂在这场会上。 */
  meetingId: string;
  /** 录音 id：面板生成，同时是数据库主键。 */
  recordingId: string;
  /** 录音显示名。 */
  name: string;
  /** 实时识别配置；null 表示只录音、不转写。 */
  asr: LiveAsrInput | null;
  handlers: HostCaptureHandlers;
};

/** 结束采集后交给业务层的真实结果。 */
export type HostCaptureResult = {
  id: string;
  name: string;
  durationMs: number;
  sizeBytes: number;
  /** 服务端是否把这段音频标为失败（失败时业务层需要重新归档）。 */
  failed: boolean;
  error: string;
};

export class HostCapture {
  readonly id: string;
  readonly name: string;
  readonly label: string;
  /** 最近一次轮询到的识别状态。 */
  asr: AsrLiveSnapshot;

  private readonly handlers: HostCaptureHandlers;
  private timer: number | null = null;
  private cursor = 0;
  /**
   * 波形回放：轮询间隔是 250ms 起步、静音时能到 1 秒多，直接拿轮询到的单个电平
   * 画波形就会一跳一跳。服务端按 50ms 采样并保留最近几秒，这里按真实时间把它
   * 一帧一帧放出来，扩展方式的波形才和独立访问（60fps 的 AnalyserNode）一致。
   */
  private levelQueue: number[] = [];
  /** 下一个待回放采样的绝对序号（服务端的采样总数是同一坐标系）。 */
  private levelSeq = 0;
  /** 回放位置（单位：采样点，带小数用于插值）。 */
  private playPos = 0;
  private playAt = 0;
  /** 队列里最后一个电平，用于两次轮询之间保持波形。 */
  private heldLevel = 0;
  private durationMs = 0;
  /** 已采集的音频字节数：界面用它算出「音频是不是按实时速率进来的」。 */
  private bytes = 0;
  /** 送识别前被跳过的静音时长，以及当前静音底噪。 */
  private gated = 0;
  private floor = 0;
  private error = "";
  /** 连续请求失败次数。 */
  private failures = 0;
  /** 已请求结束：其后不再排新的轮询。 */
  private stopping = false;
  /** 已释放：页面卸载后不再发起任何请求。 */
  private disposed = false;

  constructor(input: { id: string; name: string; label: string; asr: AsrLiveSnapshot; handlers: HostCaptureHandlers }) {
    this.id = input.id;
    this.name = input.name;
    this.label = input.label;
    this.asr = input.asr;
    this.handlers = input.handlers;
    this.schedule(0);
  }

  /** 麦克风电平（0-100），与浏览器采集的 `meterLevel()` 同一量纲。 */
  level(): number {
    const now = performance.now();
    // 两次调用之间的真实时间就是该回放多久的音频（默认按一帧算）
    const elapsed = this.playAt ? Math.min(250, now - this.playAt) : LEVEL_SAMPLE_MS;
    this.playAt = now;
    const queue = this.levelQueue;
    if (!queue.length) {
      // 新采样还没到：保持最后一个电平，波形不会掉回基线
      this.playPos = 0;
      return this.heldLevel;
    }
    this.playPos += elapsed / LEVEL_SAMPLE_MS;
    if (this.playPos >= queue.length) {
      // 这一段历史放完了：停在最后一个采样上等下一次轮询
      this.heldLevel = queue[queue.length - 1];
      this.levelQueue = [];
      this.playPos = 0;
      return this.heldLevel;
    }
    const index = Math.floor(this.playPos);
    const next = queue[Math.min(queue.length - 1, index + 1)];
    const value = queue[index] + (next - queue[index]) * (this.playPos - index);
    if (index > 0) {
      // 丢掉已经放过的采样，队列长度因此始终有界
      queue.splice(0, index);
      this.playPos -= index;
    }
    this.heldLevel = value;
    return value;
  }

  /** 把轮询到的新采样接进回放队列；首次或落后太多时只留最近一小段，保证波形跟手。 */
  private applyLevels(snapshot: { levels: number[]; levelSeq: number }): void {
    const levels = snapshot.levels ?? [];
    const start = snapshot.levelSeq - levels.length;
    if (this.levelSeq < start || this.levelSeq > snapshot.levelSeq) {
      this.levelSeq = Math.max(start, snapshot.levelSeq - LEVEL_QUEUE_MAX);
    }
    const fresh = levels.slice(this.levelSeq - start);
    if (!fresh.length) return;
    this.levelSeq = snapshot.levelSeq;
    this.levelQueue.push(...fresh);
    const overflow = this.levelQueue.length - LEVEL_QUEUE_MAX;
    if (overflow > 0) {
      this.levelQueue.splice(0, overflow);
      this.playPos = Math.max(0, this.playPos - overflow);
    }
  }

  private resetLevel(): void {
    this.levelQueue = [];
    this.levelSeq = 0;
    this.playPos = 0;
    this.playAt = 0;
    this.heldLevel = 0;
  }

  /** 本轮已送入识别服务、尚未提交的音频时长（毫秒）。 */
  get turnAudioMs(): number {
    return this.asr.turnMs;
  }

  /** 已采集的音频字节数（16kHz 单声道 PCM16 下每毫秒 32 字节）。 */
  get audioBytes(): number {
    return this.bytes;
  }

  /** 已跳过的静音时长（毫秒）：这部分音频没有送给识别服务。 */
  get silenceMs(): number {
    return this.gated;
  }

  /** 最近的静音底噪（0-100）。 */
  get noiseFloor(): number {
    return this.floor;
  }

  /** 服务端记录的采集时长（毫秒）：与 `audioBytes` 相除即音频速率。 */
  get capturedMs(): number {
    return this.durationMs;
  }

  /** 采集失败的说明；正常时为空。 */
  get failure(): string {
    return this.error;
  }

  pause(): void {
    if (this.stopping) return;
    this.resetLevel();
    void pauseHostCapture().catch((error: unknown) => this.fail(describeServiceError(error)));
  }

  resume(): void {
    if (this.stopping) return;
    void resumeHostCapture().catch((error: unknown) => this.fail(describeServiceError(error)));
  }

  /**
   * 结束采集：先停录音与实时识别，再把最后一段转写取回来。
   *
   * 音频与记录都已经在服务侧落定，这里只负责收尾与回报真实结果。
   */
  async stop(): Promise<HostCaptureResult> {
    this.stopping = true;
    this.clearTimer();
    if (this.disposed) {
      // 页面卸载过：服务端仍在录，这里只回报已知的本地信息
      return { id: this.id, name: this.name, durationMs: this.durationMs, sizeBytes: 0, failed: false, error: "" };
    }

    let failed = false;
    let durationMs = this.durationMs;
    let sizeBytes = 0;
    try {
      const result = await stopHostCapture();
      if (result.recording) {
        durationMs = result.recording.durationMs;
        sizeBytes = result.recording.sizeBytes;
      }
      if (result.capture.state === "failed") {
        failed = true;
        this.error = result.capture.error || "本地服务录音中断";
      }
    } catch (error) {
      // 收尾失败不影响已落盘的音频，但要如实报出来
      this.error = describeServiceError(error);
      failed = true;
    }

    if (!failed) {
      try {
        await stopLiveAsr();
        await this.drainTranscript();
      } catch (error) {
        // 识别没收到尾也不要紧：录音本身是完整的
        this.handlers.onAsrState("error", describeServiceError(error));
      }
    }
    return { id: this.id, name: this.name, durationMs, sizeBytes, failed, error: this.error };
  }

  /** 只停止轮询：录音属于长生命周期资源，页面切换/卸载不停止它。 */
  dispose(): void {
    this.stopping = true;
    this.disposed = true;
    this.clearTimer();
  }

  /** 收尾阶段继续取事件，直到服务报告识别已关闭或超时。 */
  private async drainTranscript(): Promise<void> {
    const deadline = Date.now() + DRAIN_TIMEOUT_MS;
    while (Date.now() < deadline && !this.disposed) {
      const result = await pollHostCapture(this.cursor, 400);
      this.cursor = result.transcript.cursor;
      this.accept(result.transcript.events);
      this.applyAsr(result.asr);
      if (result.asr.state === "closed" || result.asr.state === "off") return;
    }
  }

  private clearTimer(): void {
    if (this.timer === null) return;
    window.clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(delayMs: number): void {
    if (this.stopping || this.disposed) return;
    this.timer = window.setTimeout(() => void this.tick(), delayMs);
  }

  /** 取一次状态与增量文本；成功后按最小间隔继续排下一轮。 */
  private async tick(): Promise<void> {
    this.timer = null;
    if (this.stopping || this.disposed) return;
    try {
      const result = await pollHostCapture(this.cursor, POLL_WAIT_MS);
      this.failures = 0;
      this.cursor = result.transcript.cursor;
      this.accept(result.transcript.events);
      this.applyAsr(result.asr);
      if (result.capture.state === "recording") this.applyLevels(result.capture);
      else this.resetLevel();
      this.durationMs = result.capture.elapsedMs;
      this.bytes = result.capture.pcmBytes;
      this.gated = result.capture.silenceMs;
      this.floor = result.capture.noiseFloor;
      if (result.capture.state === "failed") {
        this.fail(result.capture.error || "本地服务录音中断");
        return;
      }
      this.schedule(POLL_MIN_INTERVAL_MS);
    } catch (error) {
      // 单次失败可能是宿主代理抖动，连续失败才算采集不可用
      this.failures += 1;
      if (this.failures >= MAX_POLL_FAILURES) {
        this.fail(`${describeServiceError(error)}（连续 ${this.failures} 次）`);
        return;
      }
      this.schedule(POLL_MIN_INTERVAL_MS);
    }
  }

  /** 把一批事件交给业务层；顺序即服务端的顺序。 */
  private accept(events: readonly TranscriptEvent[]): void {
    for (const event of events) {
      if (event.kind === "delta") {
        this.handlers.onDelta(event.text);
        continue;
      }
      if (event.kind === "turn") {
        this.handlers.onTurn(event.text, event.audioMs);
        continue;
      }
      this.applyAsrState(event.state, event.detail);
    }
  }

  /** 事件里的状态与快照里的状态是同一份事实，只在真的变化时通知界面。 */
  private applyAsrState(state: AsrLiveSnapshot["state"], detail: string): void {
    const changed = this.asr.state !== state || this.asr.detail !== detail;
    this.asr = { ...this.asr, state, detail };
    if (changed) this.handlers.onAsrState(state, detail);
  }

  private applyAsr(next: AsrLiveSnapshot): void {
    this.applyAsrState(next.state, next.detail);
    this.asr = next;
  }

  private fail(reason: string): void {
    if (this.stopping || this.error) return;
    this.error = reason;
    this.resetLevel();
    this.clearTimer();
    this.handlers.onFailure(reason);
  }
}

/** 开始一次新的宿主采集：服务负责录音，并按需接上识别长连接。 */
export async function openHostCapture(options: HostCaptureOptions): Promise<HostCapture> {
  const started = await startHostCapture({
    meetingId: options.meetingId,
    recordingId: options.recordingId,
    name: options.name,
    asr: options.asr,
  });
  if (started.capture.state === "failed") {
    throw new Error(started.capture.error || "本地服务无法开始录音");
  }
  return new HostCapture({
    id: options.recordingId,
    name: options.name,
    label: started.capture.recorder?.label ?? "本地服务",
    asr: started.asr,
    handlers: options.handlers,
  });
}

/**
 * 接管一次已经在跑的采集（页面重载后）。
 *
 * 事件游标从头开始：新会话的时间轴是空的，服务端也保留了这段录音的全部事件，
 * 重新取一遍反而让逐字记录完整。
 */
export function adoptHostCapture(
  snapshot: CaptureSnapshot,
  asr: AsrLiveSnapshot,
  options: Omit<HostCaptureOptions, "meetingId" | "asr">,
): HostCapture {
  return new HostCapture({
    id: options.recordingId,
    name: options.name || snapshot.name,
    label: snapshot.recorder?.label ?? "本地服务",
    asr,
    handlers: options.handlers,
  });
}

/* ---------------- 音频本体：按需从服务读回 ---------------- */

/** 同一条录音只取一次：多个入口（播放、音频分析）共用这份结果。 */
const audioUrls = new Map<string, Promise<string | null>>();

/**
 * 取回已落盘录音的可播放地址（Blob URL）。
 *
 * 音频本体在数据目录里，面板要播放或做音频分析时才分块读走；
 * 读不回来时返回 null，由调用方决定怎么提示。
 */
export function ensureStoredAudioUrl(recordingId: string): Promise<string | null> {
  const cached = audioUrls.get(recordingId);
  if (cached) return cached;
  const pending = fetchStoredAudio(recordingId).catch(() => null);
  audioUrls.set(recordingId, pending);
  return pending;
}

async function fetchStoredAudio(recordingId: string): Promise<string | null> {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (let round = 0; round < AUDIO_MAX_CHUNKS; round += 1) {
    const chunk = await fetchRecordingAudioChunk(recordingId, offset, AUDIO_CHUNK_BYTES);
    const bytes = base64ToBytes(chunk.data);
    if (bytes.length) parts.push(bytes);
    offset = chunk.next;
    if (chunk.eof || offset >= chunk.total) break;
  }
  if (!parts.length) return null;
  return URL.createObjectURL(new Blob(parts, { type: "audio/wav" }));
}
