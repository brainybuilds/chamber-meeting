/**
 * 音频通用处理。
 *
 * 麦克风实时采集与离线音频解码都需要把浏览器音频统一成
 * 16kHz 单声道 PCM16（识别服务唯一接受的格式），因此把这段处理集中在这里。
 */

/** 16kHz 单声道 PCM16 每毫秒的字节数：音频字节数 ÷ 它就是音频时长。 */
export const PCM_BYTES_PER_MS = 32;

/** 盒式平均降采样：把 fromRate 的浮点音频压到 toRate。 */
export function downsample(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate) return input;
  const ratio = fromRate / toRate;
  const length = Math.floor(input.length / ratio);
  const result = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const start = Math.floor(index * ratio);
    const end = Math.min(input.length, Math.floor((index + 1) * ratio));
    let sum = 0;
    for (let cursor = start; cursor < end; cursor += 1) sum += input[cursor];
    result[index] = end > start ? sum / (end - start) : (input[start] ?? 0);
  }
  return result;
}

/** Float32（-1~1）→ Int16 PCM。 */
export function toInt16(input: Float32Array): Int16Array {
  const result = new Int16Array(input.length);
  for (let index = 0; index < input.length; index += 1) {
    const sample = Math.max(-1, Math.min(1, input[index]));
    result[index] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return result;
}

/** 多声道 AudioBuffer → 单声道 Float32。 */
export function mixToMono(buffer: AudioBuffer): Float32Array {
  const channels = buffer.numberOfChannels;
  const frames = buffer.length;
  const first = buffer.getChannelData(0);
  if (channels <= 1) return first;
  const mixed = new Float32Array(frames);
  for (let channel = 0; channel < channels; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let index = 0; index < frames; index += 1) mixed[index] += data[index];
  }
  for (let index = 0; index < frames; index += 1) mixed[index] /= channels;
  return mixed;
}

/** 让出主线程一帧，避免长时间计算卡住界面。 */
export function yieldToUi(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

/** base64 → 原始字节。 */
export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/** base64 → Int16Array（PCM16 小端）。 */
export function base64ToInt16(base64: string): Int16Array {
  const bytes = base64ToBytes(base64);
  const samples = Math.floor(bytes.length / 2);
  const pcm = new Int16Array(samples);
  for (let index = 0; index < samples; index += 1) {
    pcm[index] = (((bytes[index * 2 + 1] << 8) | bytes[index * 2]) << 16) >> 16;
  }
  return pcm;
}

/**
 * 生成 WAV 头（PCM16，默认 16kHz 单声道）。
 *
 * 本地服务的录音本身就是这个格式，面板把收到的 PCM 拼回可播放文件时
 * 只需要补上这个头，不必再做一次转码。
 */
export function pcmWavHeader(pcmBytes: number, sampleRate = 16000, channels = 1): Uint8Array<ArrayBuffer> {
  const header = new Uint8Array(44);
  const view = new DataView(header.buffer);
  const writeText = (offset: number, text: string): void => {
    for (let index = 0; index < text.length; index += 1) view.setUint8(offset + index, text.charCodeAt(index));
  };
  const byteRate = sampleRate * channels * 2;
  writeText(0, "RIFF");
  view.setUint32(4, 36 + pcmBytes, true);
  writeText(8, "WAVE");
  writeText(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, pcmBytes, true);
  return header;
}
