import { closeSync, mkdirSync, openSync, readSync, rmSync, statSync, writeFileSync, writeSync } from "node:fs";
import type { ChildProcess } from "node:child_process";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import type { ServiceContext } from "./context";
import { HttpError } from "./http";
import {
  PCM_BYTES_PER_SAMPLE,
  PCM_CHANNELS,
  PCM_SAMPLE_RATE,
  SAMPLES_PER_MS,
  commandLine,
  resolveCapture,
  type CandidateProbe,
  type RecorderBackend,
} from "./recorder";
import { assertInside, type ServiceEnv } from "./runtime";
import { createRecording, getRecording, updateRecording } from "./store";
import { toRecording } from "./types";
import { assertId } from "./values";

/**
 * 麦克风采集会话（单例）。
 *
 * 面板的 sandbox iframe 拿不到麦克风，因此录音由本地服务执行：服务管道接住
 * 录音程序的原始 PCM，写进 `data/audio/<会议 id>/<录音 id>.wav`，
 * 并让面板按字节游标增量取走新音频做实时转写。
 *
 * 一次只允许一路采集：会议录音本身就是独占麦克风的行为，多路并发只会互相抢设备。
 * 暂停不是停掉文件，而是停掉录音进程；继续时从当前偏移接着写，WAV 仍然连续，
 * 面板的字节游标也不会错位。
 */

/** WAV 头长度：标准 44 字节（PCM）。 */
export const WAV_HEADER_BYTES = 44;

/** 头里的长度字段约每 4 秒回写一次：进程被强杀也留下能播放的文件。 */
const HEADER_PATCH_MS = 4000;

/**
 * 电平采样与历史长度。
 *
 * 面板拿不到麦克风，只能通过轮询取电平；轮询间隔最短 250ms、最长 1 秒多，
 * 直接用它画波形会一跳一跳的（独立访问时面板有 AnalyserNode，是 60fps 的）。
 * 因此服务按固定 50ms 采样、保留最近 3 秒的历史，面板按帧回放这段历史，
 * 两种访问方式的波形才一致。
 */
const LEVEL_SAMPLE_MS = 50;
const LEVEL_HISTORY_MAX = 60;

/**
 * 送识别服务前的话音门限（只影响识别，不影响录音文件）。
 *
 * 识别服务的开销按「音频秒数」算：实测把静音替换成同长度的数字静音后，
 * 它的积压照样增长，说明底噪它并不会跳过。所以这里不是压低音量，
 * 而是**根本不给**——低于门限的块直接不送。
 *
 * 会议录音里静音通常占一半上下（实测 55%），砍掉之后识别服务每秒要处理的
 * 音频少了一半，实时率自然回到 1 以下。丢掉的都是没人说话的部分，
 * 转写内容不受影响；录音文件仍然写原始音频，时间轴由服务自己记（见 asr.ts）。
 */
const GATE_RATIO = 1.5;
const GATE_MIN_LEVEL = 3;

/** stderr 只保留最后几行，用于失败说明。 */
const STDERR_TAIL_LINES = 4;

export type CaptureState = "idle" | "recording" | "paused" | "failed";

/** 面板看到的采集状态。 */
export type CaptureSnapshot = {
  state: CaptureState;
  meetingId: string | null;
  recordingId: string | null;
  name: string;
  /** 已采到的 PCM 字节数（不含 WAV 头），供界面展示与排错。 */
  pcmBytes: number;
  /** 已录制时长（毫秒，暂停时间不计入）。 */
  elapsedMs: number;
  /** 麦克风电平 0-100，供界面画波形。 */
  level: number;
  /** 最近的电平采样（每 50ms 一个，最旧在前）：面板按帧回放成连续波形。 */
  levels: number[];
  /** 已采样的电平点总数：面板据此判断 `levels` 里哪些是新的。 */
  levelSeq: number;
  /** 已跳过的静音时长（毫秒）：识别服务因此少处理这些音频。 */
  silenceMs: number;
  /** 最近的静音底噪（0-100，取最近几秒电平的最小值）。 */
  noiseFloor: number;
  error: string;
  recorder: { id: string; label: string; bin: string; command: string; hint: string } | null;
};

/** 开始采集的入参。 */
export type CaptureInput = {
  meetingId: string;
  recordingId: string;
  name: string;
  /**
   * PCM 消费者：服务把采到的音频直接交给它。
   *
   * 实时识别就挂在这里——音频在同一个进程内从录音程序流进识别长连接，
   * 不必再绕到面板再传回来。`speech` 为该块是否含话音：识别服务按音频
   * 秒数算开销，静音块由消费方决定丢不丢（见 chunkHasSpeech）。
   */
  onPcm?: (chunk: Buffer, speech: boolean) => void;
};

type Session = {
  meetingId: string;
  recordingId: string;
  name: string;
  filePath: string;
  relativePath: string;
  fd: number;
  child: ChildProcess | null;
  state: Exclude<CaptureState, "idle">;
  error: string;
  backend: RecorderBackend;
  bytes: number;
  level: number;
  /** 最近的电平采样（环形，最多 LEVEL_HISTORY_MAX 个）与采样总数。 */
  levels: number[];
  levelSeq: number;
  levelAt: number;
  /** 已跳过的静音时长（毫秒）。 */
  silenceMs: number;
  startedAt: number;
  pausedMs: number;
  pausedAt: number | null;
  stderr: string[];
  patchAt: number;
  /** PCM 消费者；`speech` 表示该块是否含话音（静音块由消费方决定丢不丢）。 */
  onPcm: ((chunk: Buffer, speech: boolean) => void) | null;
};

let session: Session | null = null;

/** 采集内容一律落在数据目录内，落点与上传录音一致，删除逻辑因此可以复用。 */
const audioRelativePath = (meetingId: string, recordingId: string): string =>
  ["data", "audio", meetingId, `${recordingId}.wav`].join("/");

const elapsed = (current: Session): number => {
  const live = current.state === "recording" ? Date.now() - current.startedAt : (current.pausedAt ?? Date.now()) - current.startedAt;
  return Math.max(0, live - current.pausedMs);
};

/** 去掉在内存里已停止的会话，返回当前快照。 */
export function captureState(): CaptureSnapshot {
  if (!session) {
    return {
      state: "idle",
      meetingId: null,
      recordingId: null,
      name: "",
      pcmBytes: 0,
      elapsedMs: 0,
      level: 0,
      levels: [],
      levelSeq: 0,
      silenceMs: 0,
      noiseFloor: 0,
      error: "",
      recorder: null,
    };
  }
  return {
    state: session.state,
    meetingId: session.meetingId,
    recordingId: session.recordingId,
    name: session.name,
    pcmBytes: session.bytes,
    elapsedMs: elapsed(session),
    level: session.state === "recording" ? session.level : 0,
    // 暂停/结束时不再回放旧波形，界面立刻收敛成基线
    levels: session.state === "recording" ? [...session.levels] : [],
    levelSeq: session.levelSeq,
    silenceMs: Math.round(session.silenceMs),
    noiseFloor: session.levels.length ? Math.min(...session.levels) : 0,
    error: session.error,
    recorder: {
      id: session.backend.id,
      label: session.backend.label,
      bin: session.backend.bin,
      command: commandLine(session.backend),
      hint: session.backend.hint,
    },
  };
}

/** 本机录音环境：能不能录、用哪个后端、有哪些麦克风。 */
export type CaptureEnvironment = {
  platform: NodeJS.Platform;
  available: boolean;
  reason: string;
  hint: string;
  backend: { id: string; label: string; bin: string; command: string; hint: string } | null;
  microphones: string[];
  candidates: CandidateProbe[];
};

/** 探测当前环境能怎么录：配置页与失败提示都以此为准，不猜。 */
export function captureEnvironment(settings: { micRecorder: string; micDevice: string }): CaptureEnvironment {
  const resolved = resolveCapture(process.platform, settings.micRecorder, settings.micDevice);
  if (resolved.ok) {
    return {
      platform: process.platform,
      available: true,
      reason: "",
      hint: "",
      backend: {
        id: resolved.backend.id,
        label: resolved.backend.label,
        bin: resolved.backend.bin,
        command: commandLine(resolved.backend),
        hint: resolved.backend.hint,
      },
      microphones: resolved.microphones,
      candidates: resolved.candidates,
    };
  }
  return {
    platform: process.platform,
    available: false,
    reason: resolved.reason,
    hint: resolved.hint,
    backend: null,
    microphones: [],
    candidates: resolved.candidates,
  };
}

/* ---------------- WAV ---------------- */

/** 生成 16kHz 单声道 PCM16 的 WAV 头；长度字段先填 0，收尾时回写。 */
function wavHeader(dataBytes: number): Buffer {
  const header = Buffer.alloc(WAV_HEADER_BYTES);
  const byteRate = PCM_SAMPLE_RATE * PCM_CHANNELS * 2;
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(PCM_CHANNELS, 22);
  header.writeUInt32LE(PCM_SAMPLE_RATE, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(PCM_CHANNELS * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(dataBytes, 40);
  return header;
}

/** 回写 RIFF 与 data 的长度字段（分别在偏移 4 与 40）。 */
function patchWavHeader(current: Session): void {
  try {
    const fd = openSync(current.filePath, "r+");
    try {
      const riff = Buffer.alloc(4);
      riff.writeUInt32LE(36 + current.bytes, 0);
      writeSync(fd, riff, 0, 4, 4);
      const data = Buffer.alloc(4);
      data.writeUInt32LE(current.bytes, 0);
      writeSync(fd, data, 0, 4, 40);
    } finally {
      closeSync(fd);
    }
  } catch {
    /* 文件已被删除等情况：长度字段不准也比中断录音更重要 */
  }
}

/* ---------------- 电平 ---------------- */

/**
 * 由一段 PCM16 算麦克风电平（0-100）。
 *
 * 只抽样最多 512 个点：录音时每秒要处理 32KB 音频，逐点计算没必要，
 * 而界面上的波形只需要「有声音时起伏」这一层信息。
 */
function measureLevel(chunk: Buffer): number {
  const samples = Math.floor(chunk.length / 2);
  if (!samples) return 0;
  const step = Math.max(1, Math.floor(samples / 512));
  let sum = 0;
  let counted = 0;
  for (let index = 0; index < samples; index += step) {
    const sample = chunk.readInt16LE(index * 2) / 32768;
    sum += sample * sample;
    counted += 1;
  }
  if (!counted) return 0;
  const rms = Math.sqrt(sum / counted);
  return Math.min(100, Math.round(rms * 320));
}

/* ---------------- 录音进程 ---------------- */

/** 把录音进程接进会话：stdout 是裸 PCM，stderr 只留最后几行做失败说明。 */
function spawnRecorder(current: Session): void {
  const child = spawn(current.backend.bin, [...current.backend.args], {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  current.child = child;

  child.stdout?.on("data", (chunk: Buffer) => {
    appendPcm(current, chunk);
  });

  child.stderr?.on("data", (chunk: Buffer) => {
    const lines = chunk
      .toString("utf8")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    current.stderr = [...current.stderr, ...lines].slice(-STDERR_TAIL_LINES * 3);
  });

  child.on("error", (error: Error) => {
    failCapture(`无法启动录音程序 ${current.backend.bin}：${error.message}`);
  });

  child.on("exit", (code, signal) => {
    if (current.child === child) current.child = null;
    // 暂停/停止会先把 state 移走，走到这里的异常退出才算失败
    if (current.state !== "recording") return;
    const tail = current.stderr.slice(-STDERR_TAIL_LINES).join("；");
    failCapture(`录音程序已退出（code=${code ?? "-"} signal=${signal ?? "-"}）${tail ? `：${tail}` : ""}`);
  });
}

/** 当前静音门限：底噪的 GATE_RATIO 倍，且不低于一个绝对下限。 */
function gateThreshold(current: Session): number {
  if (!current.levels.length) return GATE_MIN_LEVEL;
  return Math.max(GATE_MIN_LEVEL, Math.min(...current.levels) * GATE_RATIO);
}

/**
 * 这一块要不要送给识别服务。
 *
 * 低于门限的块**直接不送**（不是压低音量）：识别服务按音频秒数算开销，
 * 送同长度的数字静音等于没省。丢掉的都是没人说话的部分，转写内容不受影响；
 * 音频总时长与时间轴由服务自己记（见 asr.ts 的源时间轴）。
 */
function chunkHasSpeech(current: Session, level: number): boolean {
  // 平滑电平（拖尾）也高于门限时算有话音：刚起/刚停话时宁可多送一点，
  // 也不要因为一两个块的瞬时值偏低而丢掉轻声的字
  const threshold = gateThreshold(current);
  return level >= threshold || current.level >= threshold;
}

function appendPcm(current: Session, chunk: Buffer): void {
  if (current.state !== "recording" || !chunk.length) return;
  try {
    writeSync(current.fd, chunk, 0, chunk.length);
  } catch (error) {
    failCapture(`写入录音文件失败：${error instanceof Error ? error.message : String(error)}`);
    return;
  }
  current.bytes += chunk.length;
  const level = measureLevel(chunk);
  const speech = chunkHasSpeech(current, level);
  if (!speech) current.silenceMs += chunk.length / PCM_BYTES_PER_SAMPLE / SAMPLES_PER_MS;
  current.onPcm?.(chunk, speech);
  // 平滑一下，避免波形因为单个采样块跳变
  current.level = Math.round(current.level * 0.55 + level * 0.45);
  const now = Date.now();
  // 按固定 50ms 采样，与采集块大小无关：面板据此回放出和独立访问一样的波形
  if (now - current.levelAt >= LEVEL_SAMPLE_MS) {
    current.levelAt = now;
    current.levels.push(current.level);
    current.levelSeq += 1;
    if (current.levels.length > LEVEL_HISTORY_MAX) {
      current.levels.splice(0, current.levels.length - LEVEL_HISTORY_MAX);
    }
  }
  if (now - current.patchAt >= HEADER_PATCH_MS) {
    current.patchAt = now;
    patchWavHeader(current);
  }
}

/** 结束子进程；暂停与停止都从这里走。 */
function killRecorder(current: Session): void {
  const child = current.child;
  current.child = null;
  if (!child) return;
  try {
    child.stdout?.removeAllListeners();
    child.kill();
  } catch {
    /* 进程可能已经退出 */
  }
}

/** 采集失败：把已录到的内容收尾并如实标记，绝不静默丢弃。 */
function failCapture(reason: string): void {
  const current = session;
  if (!current || current.state === "failed") return;
  current.state = "failed";
  current.error = reason;
  current.level = 0;
  current.pausedAt = Date.now();
  killRecorder(current);
  patchWavHeader(current);
  closeFd(current);
  process.stderr.write(`[meeting-service] 采集失败：${reason}\n`);
}

function closeFd(current: Session): void {
  try {
    closeSync(current.fd);
  } catch {
    /* 已经关闭 */
  }
}

/* ---------------- 对外操作 ---------------- */

/** 开始一次采集：建记录、开文件、拉起录音进程。 */
export function startCapture(ctx: ServiceContext, input: CaptureInput): CaptureSnapshot {
  if (!ctx.db) throw new HttpError(503, "DB_UNAVAILABLE", ctx.sqliteReason ?? "本地数据库不可用");
  if (session) {
    if (session.state !== "failed") {
      throw HttpError.conflict(
        `已有一路录音正在进行（${session.name || session.recordingId}），请先结束它`,
        "CAPTURE_BUSY",
      );
    }
    // 失败残留：先把内容落地，再让新的采集接管
    finalizeFailed(ctx);
  }

  const meetingId = assertId(input.meetingId, "会议 id");
  const recordingId = assertId(input.recordingId, "录音 id");
  const name = input.name.trim().slice(0, 200) || "会议录音";

  const resolved = resolveCapture(process.platform, ctx.settings.micRecorder, ctx.settings.micDevice);
  if (!resolved.ok) throw new HttpError(503, "RECORDER_MISSING", resolved.hint ? `${resolved.reason}。${resolved.hint}` : resolved.reason);

  const relativePath = audioRelativePath(meetingId, recordingId);
  const filePath = assertInside(ctx.env.dataDir, join(ctx.env.dataDir, relativePath));
  mkdirSync(dirname(filePath), { recursive: true });

  createRecording(ctx.db, meetingId, {
    id: recordingId,
    name,
    kind: "recorded",
    mimeType: "audio/wav",
    durationMs: 0,
    sizeBytes: 0,
  });
  updateRecording(ctx.db, recordingId, { status: "pending", error: "" });

  writeFileSync(filePath, wavHeader(0));
  const fd = openSync(filePath, "a");
  const now = Date.now();
  session = {
    meetingId,
    recordingId,
    name,
    filePath,
    relativePath,
    fd,
    child: null,
    state: "recording",
    error: "",
    backend: resolved.backend,
    bytes: 0,
    level: 0,
    levels: [],
    levelSeq: 0,
    levelAt: now,
    silenceMs: 0,
    startedAt: now,
    pausedMs: 0,
    pausedAt: null,
    stderr: [],
    patchAt: now,
    onPcm: input.onPcm ?? null,
  };
  spawnRecorder(session);
  return captureState();
}

/** 暂停：停掉录音进程，文件保持可续写。 */
export function pauseCapture(): CaptureSnapshot {
  if (session && session.state === "recording") {
    killRecorder(session);
    session.state = "paused";
    session.pausedAt = Date.now();
    session.level = 0;
    patchWavHeader(session);
  }
  return captureState();
}

/** 继续：重新拉起录音进程，从当前偏移接着写同一个文件。 */
export function resumeCapture(): CaptureSnapshot {
  if (session && session.state === "paused") {
    if (session.pausedAt !== null) {
      session.pausedMs += Date.now() - session.pausedAt;
      session.pausedAt = null;
    }
    session.state = "recording";
    session.patchAt = Date.now();
    spawnRecorder(session);
  }
  return captureState();
}

/** 结束采集：收尾 WAV、写回录音记录。失败状态也走这里清理。 */
export function stopCapture(ctx: ServiceContext): { capture: CaptureSnapshot; recording: unknown } {
  if (!session) return { capture: captureState(), recording: null };
  const current = session;

  if (current.state === "recording") {
    killRecorder(current);
    current.state = "paused";
    current.pausedAt = Date.now();
  }
  patchWavHeader(current);
  closeFd(current);

  const durationMs = Math.round(elapsed(current));
  const sizeBytes = current.bytes + WAV_HEADER_BYTES;
  const failed = current.state === "failed";
  const detail = finalize(ctx, current, failed ? "failed" : "ready");
  session = null;
  return { capture: captureState(), recording: detail };
}

/**
 * 把一段采集落到数据库（并处理失败残留）。
 *
 * 成功的录音保留文件并写入相对路径；失败的那段没有保留价值，
 * 连同文件一起清掉，避免在数据目录里留下没人引用的半截音频。
 */
function finalize(ctx: ServiceContext, current: Session, status: "ready" | "failed"): unknown {
  const sizeBytes = current.bytes + WAV_HEADER_BYTES;
  const durationMs = Math.round(elapsed(current));
  if (status === "failed") {
    try {
      rmSync(current.filePath, { force: true });
    } catch {
      /* 文件可能已被清理：删除失败不影响结果 */
    }
  }
  if (!ctx.db) throw new HttpError(503, "DB_UNAVAILABLE", ctx.sqliteReason ?? "本地数据库不可用");
  updateRecording(ctx.db, current.recordingId, {
    filePath: status === "failed" ? null : current.relativePath,
    sizeBytes,
    durationMs,
    status,
    error: status === "failed" ? current.error || "采集失败" : "",
  });
  const row = getRecording(ctx.db, current.recordingId);
  return row ? toRecording(row) : null;
}

/** 失败残留的收尾：让下一次采集可以重新开始。 */
function finalizeFailed(ctx: ServiceContext): void {
  const current = session;
  if (!current) return;
  patchWavHeader(current);
  closeFd(current);
  try {
    finalize(ctx, current, "failed");
  } catch {
    /* 数据库不可用或记录已删除：至少把会话清掉，别挡住下一次采集 */
  }
  session = null;
}

/** 服务退出时清理：结束子进程、回写长度字段。 */
export function killCapture(): void {
  const current = session;
  if (!current) return;
  killRecorder(current);
  patchWavHeader(current);
  closeFd(current);
  session = null;
}

/** 面板取回已落盘的录音文件：按块读，避免一次把整段音频塞进一次请求。 */
export function readFileChunk(path: string, offset: number, length: number): Buffer {
  const fd = openSync(path, "r");
  try {
    const buffer = Buffer.alloc(length);
    const read = readSync(fd, buffer, 0, length, offset);
    return read === length ? buffer : buffer.subarray(0, read);
  } finally {
    closeSync(fd);
  }
}

/** 已落盘录音的大小；文件不在时返回 null。 */
export function storedFileSize(path: string): number | null {
  try {
    const info = statSync(path);
    return info.isFile() ? info.size : null;
  } catch {
    return null;
  }
}

/** 供 handlers 复用：把相对路径还原成绝对路径。 */
export function resolveStoredPath(env: ServiceEnv, relativePath: string): string {
  return assertInside(env.dataDir, join(env.dataDir, relativePath));
}
