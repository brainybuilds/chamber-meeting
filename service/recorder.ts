import { spawnSync } from "node:child_process";

/**
 * 录音后端：把系统麦克风采集为 16kHz 单声道 PCM16 并写到标准输出。
 *
 * 面板运行在宿主的 sandbox iframe 里，浏览器不把麦克风交给它；因此录音改由
 * 本地服务（宿主拉起的 Node 进程）完成。Node 自身没有音频输入 API，实际采集
 * 交给系统上的命令行录音程序，本模块只负责「找到它、给出参数、认出设备」。
 *
 * 所有后端都把裸 PCM 写到 stdout，服务端再把同一份字节写进 WAV 文件：
 * 面板因此既能拿到增量音频做实时转写，也能在结束后播放完整录音。
 */

/** 采集格式：与识别服务要求的 16kHz 单声道一致。 */
export const PCM_SAMPLE_RATE = 16000;
export const PCM_CHANNELS = 1;
export const PCM_BYTES_PER_SAMPLE = 2;
/** 每毫秒的采样点数，用于把字节数换算成时长。 */
export const SAMPLES_PER_MS = PCM_SAMPLE_RATE / 1000;

/** 一个候选后端模板：同一 id 可以按平台出现多次。 */
export type RecorderCandidate = {
  id: string;
  label: string;
  /** PATH 上的可执行文件名。 */
  bin: string;
  /** 探测可执行文件是否存在时用的参数。 */
  probeArgs: readonly string[];
  /** 生成采集参数；`device` 为空表示用系统默认输入。 */
  args: (device: string) => string[];
  /** 该后端支持的平台；省略表示全部平台。 */
  platforms?: readonly NodeJS.Platform[];
  /** 找不到时的安装提示，直接展示给用户。 */
  hint: string;
};

/** 已确定要执行的录音命令。 */
export type RecorderBackend = {
  id: string;
  label: string;
  bin: string;
  args: readonly string[];
  hint: string;
};

/** 候选后端的探测结果，配置页用它说明「为什么用不了」。 */
export type CandidateProbe = {
  id: string;
  label: string;
  bin: string;
  found: boolean;
  hint: string;
};

/** 把裸 PCM 输出到 stdout 的公共参数。 */
const RAW_OUTPUT = ["-ac", String(PCM_CHANNELS), "-ar", String(PCM_SAMPLE_RATE), "-f", "s16le", "-"];

/**
 * 候选后端，顺序即优先级：FFmpeg 覆盖三个平台且设备控制最完整，排在最前；
 * Linux 上 arecord（alsa-utils）几乎总是随系统安装，作为兜底。
 */
const CANDIDATES: readonly RecorderCandidate[] = [
  {
    id: "ffmpeg",
    label: "FFmpeg（Windows dshow）",
    bin: "ffmpeg",
    probeArgs: ["-version"],
    platforms: ["win32"],
    args: (device) => [
      "-nostdin",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "dshow",
      // 设备缓冲：50ms 会让 ffmpeg 每秒醒来二十次，给机器上的识别服务添乱；
      // 200ms 只多 0.15 秒采集延迟，唤醒次数少四倍（音频仍是实时的）
      "-audio_buffer_size",
      "200",
      "-i",
      `audio=${device}`,
      ...RAW_OUTPUT,
    ],
    hint: "Windows 需要 FFmpeg：可执行 winget install Gyan.FFmpeg，或从 ffmpeg.org 下载后把 bin 目录加入 PATH",
  },
  {
    id: "ffmpeg",
    label: "FFmpeg（macOS avfoundation）",
    bin: "ffmpeg",
    probeArgs: ["-version"],
    platforms: ["darwin"],
    args: (device) => [
      "-nostdin",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "avfoundation",
      "-i",
      `:${device || "0"}`,
      ...RAW_OUTPUT,
    ],
    hint: "macOS 需要 FFmpeg：可执行 brew install ffmpeg",
  },
  {
    id: "ffmpeg",
    label: "FFmpeg（Linux PulseAudio）",
    bin: "ffmpeg",
    probeArgs: ["-version"],
    platforms: ["linux"],
    args: (device) => [
      "-nostdin",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "pulse",
      "-i",
      device || "default",
      ...RAW_OUTPUT,
    ],
    hint: "Linux 需要 FFmpeg：可执行 sudo apt install ffmpeg（或发行版对应命令）",
  },
  {
    id: "ffmpeg-alsa",
    label: "FFmpeg（Linux ALSA）",
    bin: "ffmpeg",
    probeArgs: ["-version"],
    platforms: ["linux"],
    args: (device) => [
      "-nostdin",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "alsa",
      "-i",
      device || "default",
      ...RAW_OUTPUT,
    ],
    hint: "Linux 需要 FFmpeg（ALSA 采集）：可执行 sudo apt install ffmpeg",
  },
  {
    id: "arecord",
    label: "ALSA arecord",
    bin: "arecord",
    probeArgs: ["--version"],
    platforms: ["linux"],
    args: (device) => [
      "-q",
      "-D",
      device || "default",
      "-f",
      "S16_LE",
      "-r",
      String(PCM_SAMPLE_RATE),
      "-c",
      String(PCM_CHANNELS),
      "-t",
      "raw",
      "-",
    ],
    hint: "Linux 需要 alsa-utils：可执行 sudo apt install alsa-utils",
  },
  {
    id: "sox",
    label: "SoX",
    bin: "sox",
    probeArgs: ["--version"],
    platforms: ["darwin", "linux"],
    args: () => [
      "-q",
      "-d",
      "-t",
      "raw",
      "-r",
      String(PCM_SAMPLE_RATE),
      "-c",
      String(PCM_CHANNELS),
      "-e",
      "signed",
      "-b",
      "16",
      "-",
    ],
    hint: "需要 SoX：macOS 可执行 brew install sox，Linux 可执行 sudo apt install sox",
  },
];

/** 当前平台上的候选后端。 */
export function platformCandidates(platform: NodeJS.Platform = process.platform): RecorderCandidate[] {
  return CANDIDATES.filter((candidate) => !candidate.platforms || candidate.platforms.includes(platform));
}

/** 可执行文件是否真的可用：能跑起来并且没有 ENOENT。 */
function probeBinary(bin: string, args: readonly string[]): boolean {
  try {
    const result = spawnSync(bin, [...args], { stdio: "ignore", timeout: 6000, windowsHide: true });
    return !result.error;
  } catch {
    return false;
  }
}

/** 用户填的录音后端覆盖值：可能是后端 id，也可能是可执行文件路径。 */
const looksLikePath = (value: string): boolean => /[\\/]/.test(value);

/**
 * 从可执行文件名猜出该用哪套参数。
 *
 * 覆盖值填的是路径时，参数按同名后端走（ffmpeg / sox / arecord）；
 * 认不出来的名字按 FFmpeg 处理——它是唯一能覆盖三个平台的后端。
 */
function candidateForBinary(bin: string, platform: NodeJS.Platform): RecorderCandidate | null {
  const name = bin.replace(/\.exe$/i, "").split(/[\\/]/).pop()?.toLowerCase() ?? "";
  const pool = platformCandidates(platform);
  if (name.includes("arecord")) return pool.find((item) => item.id === "arecord") ?? null;
  if (name.includes("sox")) return pool.find((item) => item.id === "sox") ?? null;
  return pool.find((item) => item.id.startsWith("ffmpeg")) ?? null;
}

/**
 * 找出可用的 ffmpeg：离线转写要解码非 WAV 音频时用。
 *
 * 与采集后端分开探测：Linux 上可能用 arecord 采集，但仍然需要 ffmpeg 解码上传的音频。
 */
export function resolveFfmpeg(override: string): { ok: true; bin: string } | { ok: false; reason: string } {
  const wanted = override.trim();
  if (looksLikePath(wanted)) {
    return probeBinary(wanted, ["-version"])
      ? { ok: true, bin: wanted }
      : { ok: false, reason: `指定的 ffmpeg 不可用：${wanted}` };
  }
  const candidate = platformCandidates(process.platform).find((item) => item.id.startsWith("ffmpeg"));
  const bin = candidate?.bin ?? "ffmpeg";
  if (probeBinary(bin, ["-version"])) return { ok: true, bin };
  return {
    ok: false,
    reason: "未找到 ffmpeg：解码上传的 mp3 / m4a / webm 等音频需要它（本服务自己录出的 WAV 不需要）",
  };
}

/** 采集方案：确认好的后端，以及可选的设备名。 */
export type CaptureResolution =
  | { ok: true; backend: RecorderBackend; microphones: string[]; candidates: CandidateProbe[] }
  | { ok: false; reason: string; hint: string; candidates: CandidateProbe[] };

/**
 * 决定这次采集到底跑哪条命令。
 *
 * `override` 留空表示自动探测（按候选顺序挑第一个能用的）；
 * `device` 留空表示用系统默认输入，Windows 的 dshow 必须先枚举出设备名。
 */
export function resolveCapture(
  platform: NodeJS.Platform,
  override: string,
  device: string,
): CaptureResolution {
  const pool = platformCandidates(platform);
  const found = pool.map((candidate) => probeBinary(candidate.bin, candidate.probeArgs));
  const candidates: CandidateProbe[] = pool.map((candidate, index) => ({
    id: candidate.id,
    label: candidate.label,
    bin: candidate.bin,
    found: found[index],
    hint: candidate.hint,
  }));

  const wanted = override.trim();
  let chosen: RecorderCandidate | null = null;
  let bin = "";

  if (wanted) {
    if (looksLikePath(wanted)) {
      chosen = candidateForBinary(wanted, platform);
      bin = wanted;
    } else {
      chosen = pool.find((item) => item.id === wanted) ?? null;
      bin = chosen?.bin ?? wanted;
    }
    if (!chosen) {
      return {
        ok: false,
        reason: `无法识别录音程序「${wanted}」，请填后端名（ffmpeg / sox / arecord）或可执行文件路径`,
        hint: "也可以把配置里的「录音程序」留空，改为自动探测",
        candidates,
      };
    }
    if (!probeBinary(bin, chosen.probeArgs)) {
      return { ok: false, reason: `指定的录音程序不可用：${bin}`, hint: chosen.hint, candidates };
    }
  } else {
    const index = found.indexOf(true);
    if (index < 0) {
      const hints = [...new Set(candidates.map((item) => item.hint))];
      return {
        ok: false,
        reason: "未找到可用的录音程序：PATH 上没有 ffmpeg、sox 或 arecord",
        hint: hints[0] ?? "请安装上述任一录音程序，或在配置页手动填写可执行文件路径",
        candidates,
      };
    }
    chosen = pool[index];
    bin = chosen.bin;
  }

  // 设备：明确填写的优先；否则 Windows 的 dshow 必须先枚举出真实设备名。
  let resolvedDevice = device.trim();
  const microphones = chosen.id.startsWith("ffmpeg") ? listMicrophones(platform, bin) : [];
  if (!resolvedDevice && chosen.id === "ffmpeg" && platform === "win32") {
    if (!microphones.length) {
      return {
        ok: false,
        reason: "没有枚举到录音设备：FFmpeg 在 Windows 上必须指定 dshow 设备名",
        hint: "确认系统里存在可用的麦克风，或在配置页手动填写设备名",
        candidates,
      };
    }
    resolvedDevice = microphones[0];
  }
  if (!resolvedDevice && chosen.id === "ffmpeg" && platform === "darwin" && microphones.length) {
    resolvedDevice = "0";
  }

  return {
    ok: true,
    candidates,
    microphones,
    backend: {
      id: chosen.id,
      label: chosen.label,
      bin,
      args: chosen.args(resolvedDevice),
      hint: chosen.hint,
    },
  };
}

/** dshow 设备行：`"麦克风 (Realtek)" (audio)`。 */
const DSHOW_AUDIO = /"([^"]+)"\s*\(audio\)/g;

/**
 * 枚举可用的麦克风，供 Windows 选设备与配置页展示。
 *
 * FFmpeg 把设备列表写到 stderr，解析失败时返回空数组——调用方据此给出
 * 「请手动填写设备名」的提示，而不是把解析结果当成唯一真相。
 */
export function listMicrophones(platform: NodeJS.Platform, bin: string): string[] {
  if (platform === "win32") {
    const result = spawnSync(bin, ["-hide_banner", "-list_devices", "true", "-f", "dshow", "-i", "dummy"], {
      encoding: "utf8",
      timeout: 10_000,
      windowsHide: true,
    });
    const text = `${result.stderr ?? ""}${result.stdout ?? ""}`;
    const names: string[] = [];
    for (const match of text.matchAll(DSHOW_AUDIO)) {
      if (!names.includes(match[1])) names.push(match[1]);
    }
    return names;
  }
  if (platform === "darwin") {
    const result = spawnSync(bin, ["-hide_banner", "-f", "avfoundation", "-list_devices", "true", "-i", ""], {
      encoding: "utf8",
      timeout: 10_000,
      windowsHide: true,
    });
    const lines = `${result.stderr ?? ""}`.split("\n");
    const names: string[] = [];
    let inAudio = false;
    for (const line of lines) {
      if (line.includes("AVFoundation audio devices")) {
        inAudio = true;
        continue;
      }
      if (!inAudio) continue;
      // 形如 `[AVFoundation indev @ 0x…] [0] MacBook Pro 麦克风`
      const match = /\]\s*\[(\d+)\]\s*(.+?)\s*$/.exec(line);
      if (match) names.push(`${match[1]} · ${match[2]}`);
      if (line.includes("AVFoundation video devices")) break;
    }
    return names;
  }
  return [];
}

/** 把命令还原成可复制的一行，配置页与技术提示都用它。 */
export const commandLine = (backend: RecorderBackend): string =>
  [backend.bin, ...backend.args].map((part) => (/\s/.test(part) ? `"${part}"` : part)).join(" ");
