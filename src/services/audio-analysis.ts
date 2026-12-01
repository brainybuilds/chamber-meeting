import { downsample, mixToMono, toInt16, yieldToUi } from "../utils/audio";

/**
 * 音频分析：把本次会议的录音文件真正读进来，解码成 16kHz 单声道 PCM16，
 * 并用能量法做一次语音活动检测（VAD）。
 *
 * 这里给出的是可核对的事实数据 —— 文件字节数、解码后的真实时长与采样率、
 * 音量峰值、有效语音与静音时长、语音片段数量，供「AI 预处理」页展示，
 * 也供离线转写继续使用。
 */

/** 识别服务固定要求 16kHz 单声道。 */
export const TARGET_SAMPLE_RATE = 16000;

/**
 * 浏览器端整段解码的时长上限。
 *
 * `decodeAudioData` 只能一次性解码整个文件，解码后的浮点缓冲约等于
 * 「采样率 × 时长 × 4 字节」，超长音频会直接把标签页撑爆，
 * 因此超过上限的文件不参与离线解码，并在界面上说明原因。
 */
export const MAX_DECODE_MS = 30 * 60 * 1000;

/** 待处理的音频来源（录音或上传）。 */
export type AudioSource = {
  id: string;
  name: string;
  url: string | null;
  durationMs: number;
};

/** 已读入内存的音频文件。 */
export type LoadedClip = {
  id: string;
  name: string;
  /** 真实文件字节数。 */
  bytes: number;
  buffer: ArrayBuffer;
  /** 录音元数据里的时长；解码后以真实时长为准。 */
  durationMs: number;
};

/** 已解码并统一为 16kHz 单声道 PCM16 的音频。 */
export type DecodedClip = {
  id: string;
  name: string;
  bytes: number;
  /** 解码得到的真实时长。 */
  durationMs: number;
  /** 源文件采样率。 */
  sampleRate: number;
  channels: number;
  pcm: Int16Array;
};

export type SpeechRegion = { startMs: number; endMs: number };

/** VAD 结论。 */
export type SpeechStats = {
  speechMs: number;
  silenceMs: number;
  regions: SpeechRegion[];
  /** 峰值振幅（0~1）。 */
  peak: number;
  /** 整体均方根（0~1）。 */
  rms: number;
};

export type LoadResult = { clips: LoadedClip[]; failures: string[] };
export type DecodeResult = { decoded: DecodedClip[]; failures: string[]; skipped: string[] };

/** 把解码失败翻译成能看懂的原因。 */
function describeDecodeError(error: unknown): string {
  if (typeof DOMException !== "undefined" && error instanceof DOMException) {
    if (error.name === "EncodingError") return "浏览器无法解码该音频格式";
    if (error.name === "NotSupportedError") return "当前浏览器不支持该音频格式";
  }
  return error instanceof Error && error.message ? error.message : "音频解码失败";
}

/** 读取录音 / 上传的音频文件；逐段回调真实进度。 */
export async function loadRecordings(
  sources: readonly AudioSource[],
  onProgress: (ratio: number, detail: string) => void,
): Promise<LoadResult> {
  const clips: LoadedClip[] = [];
  const failures: string[] = [];
  const usable = sources.filter((source) => source.url !== null);
  for (let index = 0; index < usable.length; index += 1) {
    const source = usable[index];
    onProgress(index / usable.length, `正在读取 ${source.name}`);
    try {
      const response = await fetch(source.url as string);
      const buffer = await response.arrayBuffer();
      clips.push({
        id: source.id,
        name: source.name,
        bytes: buffer.byteLength,
        buffer,
        durationMs: source.durationMs,
      });
    } catch (error) {
      failures.push(`${source.name}：${error instanceof Error ? error.message : "读取失败"}`);
    }
    await yieldToUi();
  }
  onProgress(1, clips.length ? `已读取 ${clips.length} 段音频文件` : "没有可读取的音频文件");
  return { clips, failures };
}

/** 解码音频并统一为 16kHz 单声道 PCM16；逐段回调真实进度。 */
export async function decodeClips(
  clips: readonly LoadedClip[],
  onProgress: (ratio: number, detail: string) => void,
): Promise<DecodeResult> {
  const decoded: DecodedClip[] = [];
  const failures: string[] = [];
  const skipped: string[] = [];
  if (!clips.length) return { decoded, failures, skipped };

  const context = new AudioContext();
  try {
    for (let index = 0; index < clips.length; index += 1) {
      const clip = clips[index];
      onProgress(index / clips.length, `正在解码 ${clip.name}`);
      if (clip.durationMs > MAX_DECODE_MS) {
        skipped.push(`${clip.name}（${Math.round(clip.durationMs / 60000)} 分钟，超过浏览器端解码上限）`);
        continue;
      }
      try {
        const audio = await context.decodeAudioData(clip.buffer.slice(0));
        const mono = mixToMono(audio);
        decoded.push({
          id: clip.id,
          name: clip.name,
          bytes: clip.bytes,
          durationMs: Math.round(audio.duration * 1000),
          sampleRate: audio.sampleRate,
          channels: audio.numberOfChannels,
          pcm: toInt16(downsample(mono, audio.sampleRate, TARGET_SAMPLE_RATE)),
        });
      } catch (error) {
        failures.push(`${clip.name}：${describeDecodeError(error)}`);
      }
      await yieldToUi();
    }
  } finally {
    void context.close().catch(() => undefined);
  }
  onProgress(1, decoded.length ? `已解码 ${decoded.length} 段音频` : "没有解码成功的音频");
  return { decoded, failures, skipped };
}

/** 语音活动检测的帧长与判定参数。 */
const FRAME_MS = 20;
/** 低于该长度的语音片段视为噪声，直接丢弃。 */
const MIN_SPEECH_MS = 320;
/** 连续静音超过该长度才认为一段话结束（滞后判定，避免把句子切碎）。 */
const HANG_MS = 320;
/** 间隔小于该长度的两个片段合并为一段。 */
const MIN_GAP_MS = 240;
/** 判定阈值下限（帧均方根）。 */
const MIN_RMS = 0.005;
/** 整段音频的最高帧电平低于该值，直接判定为全程静音。 */
const SILENCE_RMS = 0.004;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/**
 * 能量法 VAD：以 20ms 为一帧计算均方根，用噪声底与整体电平推出阈值，
 * 再按滞后规则切出语音片段。全部结论来自真实音频采样。
 */
export async function detectSpeech(
  pcm: Int16Array,
  onProgress: (ratio: number) => void,
): Promise<SpeechStats> {
  const samplesPerFrame = Math.round((TARGET_SAMPLE_RATE * FRAME_MS) / 1000);
  const totalMs = (pcm.length / TARGET_SAMPLE_RATE) * 1000;
  const frames = Math.floor(pcm.length / samplesPerFrame);
  if (!frames) return { speechMs: 0, silenceMs: Math.round(totalMs), regions: [], peak: 0, rms: 0 };

  const energies = new Float32Array(frames);
  let peak = 0;
  let sumSquares = 0;
  for (let frame = 0; frame < frames; frame += 1) {
    const start = frame * samplesPerFrame;
    let sum = 0;
    for (let index = start; index < start + samplesPerFrame; index += 1) {
      const sample = pcm[index] / 32768;
      const abs = sample < 0 ? -sample : sample;
      if (abs > peak) peak = abs;
      sum += sample * sample;
    }
    const rms = Math.sqrt(sum / samplesPerFrame);
    energies[frame] = rms;
    sumSquares += rms * rms;
    if (frame % 2500 === 0) {
      onProgress(frame / frames);
      await yieldToUi();
    }
  }

  const overallRms = Math.sqrt(sumSquares / frames);
  const sorted = Float32Array.from(energies).sort();
  const noiseFloor = sorted[Math.floor(sorted.length * 0.2)] ?? 0;
  const loudestFrame = sorted[sorted.length - 1] ?? 0;

  // 全程电平极低：没有任何可用语音，避免把底噪判成语音。
  if (loudestFrame < SILENCE_RMS) {
    onProgress(1);
    return { speechMs: 0, silenceMs: Math.round(totalMs), regions: [], peak, rms: overallRms };
  }

  // 阈值取「噪声底」与「整体电平」的较大者，并强制夹在最大帧电平之下：
  // 连续说话或持续环境音里没有安静片段，噪声底会逼近人声电平，
  // 必须靠上限兜住，否则会把整段真实语音判成静音。
  const threshold = clamp(Math.max(noiseFloor * 3, overallRms * 0.25, MIN_RMS), 0, loudestFrame * 0.6);
  const hangFrames = Math.max(1, Math.round(HANG_MS / FRAME_MS));

  const raw: SpeechRegion[] = [];
  let openFrame = -1;
  let quietFrames = 0;
  for (let frame = 0; frame < frames; frame += 1) {
    if (energies[frame] >= threshold) {
      if (openFrame < 0) openFrame = frame;
      quietFrames = 0;
      continue;
    }
    if (openFrame < 0) continue;
    quietFrames += 1;
    if (quietFrames >= hangFrames) {
      raw.push({ startMs: openFrame * FRAME_MS, endMs: (frame - quietFrames + 1) * FRAME_MS });
      openFrame = -1;
      quietFrames = 0;
    }
  }
  if (openFrame >= 0) raw.push({ startMs: openFrame * FRAME_MS, endMs: frames * FRAME_MS });

  const regions: SpeechRegion[] = [];
  for (const region of raw) {
    if (region.endMs - region.startMs < MIN_SPEECH_MS) continue;
    const last = regions[regions.length - 1];
    if (last && region.startMs - last.endMs < MIN_GAP_MS) last.endMs = region.endMs;
    else regions.push({ ...region });
  }

  let speechMs = 0;
  for (const region of regions) {
    region.endMs = Math.min(region.endMs, Math.round(totalMs));
    speechMs += region.endMs - region.startMs;
  }
  onProgress(1);
  return {
    speechMs: Math.round(speechMs),
    silenceMs: Math.max(0, Math.round(totalMs) - Math.round(speechMs)),
    regions,
    peak,
    rms: overallRms,
  };
}
