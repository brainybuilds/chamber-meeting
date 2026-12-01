/**
 * 麦克风采集：把浏览器拿到的浮点音频转成 16kHz 单声道 PCM16。
 *
 * 识别服务要求固定 16kHz 单声道，而浏览器的 AudioContext 通常是 44.1/48kHz，
 * 因此这里做一次盒式平均降采样（比直接抽点更少混叠），再量化成 Int16。
 * 同时保留一个 AnalyserNode 供界面画电平波形。
 *
 * 用 ScriptProcessorNode 而不是 AudioWorklet：面板是打包后的单文件脚本，
 * AudioWorklet 需要额外的模块地址，且 blob: 模块可能被宿主 CSP 拦截。
 */

import { downsample, toInt16 } from "../utils/audio";

const TARGET_RATE = 16000;
/** 4096 帧在 48kHz 下约 85ms，正好落在识别服务期望的 100ms 粒度附近。 */
const FRAME_SIZE = 4096;

export type MicPcmSession = {
  /** 原始麦克风流，供录音文件（MediaRecorder）复用。 */
  stream: MediaStream;
  /** 电平分析节点，未连接输出，只用于读取频谱。 */
  analyser: AnalyserNode;
  frequency: Uint8Array;
  /** 停止采集并释放音频资源。 */
  dispose: () => void;
};

/** 把采集失败翻译成能指导操作的中文说明。 */
function describeMicError(error: unknown): string {
  if (typeof DOMException !== "undefined" && error instanceof DOMException) {
    switch (error.name) {
      case "NotAllowedError":
        return "麦克风权限被拒绝";
      case "SecurityError":
        return "当前页面被浏览器安全策略禁止使用麦克风";
      case "NotFoundError":
        return "未检测到麦克风设备";
      case "NotReadableError":
        return "麦克风被其他程序占用";
      case "OverconstrainedError":
        return "当前麦克风不支持所请求的采集参数";
      case "AbortError":
        return "音频采集被系统中断";
      default:
        return `音频采集失败（${error.name}）`;
    }
  }
  return error instanceof Error && error.message ? error.message : "音频采集失败";
}

/** 优先按识别服务需要的参数采集；宿主不接受约束时退回最简约束再试一次。 */
async function requestStream(media: MediaDevices): Promise<MediaStream> {
  try {
    return await media.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (error) {
    const name = typeof DOMException !== "undefined" && error instanceof DOMException ? error.name : "";
    if (name !== "OverconstrainedError" && name !== "TypeError" && name !== "NotSupportedError") {
      throw new Error(describeMicError(error));
    }
    try {
      return await media.getUserMedia({ audio: true });
    } catch (retry) {
      throw new Error(describeMicError(retry));
    }
  }
}

/** 打开麦克风并持续回调 16kHz 单声道 PCM。 */
export async function openMicPcm(onChunk: (pcm: Int16Array) => void): Promise<MicPcmSession> {
  // 非安全上下文（含宿主里的 sandbox iframe）根本不会暴露麦克风 API，先给出准确原因。
  const media = navigator.mediaDevices;
  if (!media || typeof media.getUserMedia !== "function") {
    throw new Error(
      window.isSecureContext
        ? "当前浏览器不支持音频采集"
        : "当前页面不是安全上下文（或被 sandbox iframe 限制），浏览器不提供麦克风",
    );
  }
  const stream = await requestStream(media);

  const context = new AudioContext();
  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 256;
  source.connect(analyser);

  const processor = context.createScriptProcessor(FRAME_SIZE, 1, 1);
  // ScriptProcessor 只有连到输出才会触发回调；用 0 增益节点避免把麦克风回放出来。
  const sink = context.createGain();
  sink.gain.value = 0;
  source.connect(processor);
  processor.connect(sink);
  sink.connect(context.destination);

  processor.onaudioprocess = (event: AudioProcessingEvent): void => {
    const channel = event.inputBuffer.getChannelData(0);
    onChunk(toInt16(downsample(channel, event.inputBuffer.sampleRate, TARGET_RATE)));
  };

  let disposed = false;
  return {
    stream,
    analyser,
    frequency: new Uint8Array(analyser.frequencyBinCount),
    dispose: () => {
      if (disposed) return;
      disposed = true;
      processor.onaudioprocess = null;
      try {
        processor.disconnect();
        sink.disconnect();
        source.disconnect();
        analyser.disconnect();
      } catch {
        /* 已断开 */
      }
      stream.getTracks().forEach((track) => track.stop());
      void context.close().catch(() => undefined);
    },
  };
}
