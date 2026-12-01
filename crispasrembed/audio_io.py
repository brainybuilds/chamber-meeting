"""音频读取：任意上传文件 → 16kHz 单声道 float32。

面板与扩展服务送来的 WAV 本身就是 16kHz 单声道 PCM（见 `service/recorder.ts`），
所以绝大多数请求走自带的 RIFF 解析，不依赖任何外部程序；只有 mp3/m4a 这类
压缩格式才需要 ffmpeg，其次退回 soundfile。

自写 RIFF 解析而不是用标准库 `wave`：`wave` 对 float32 WAV 与
WAVE_FORMAT_EXTENSIBLE 的处理随版本变化，读到假数据不会报错，只会让向量悄悄变差。
"""

from __future__ import annotations

import contextlib
import io
import os
import shutil
import subprocess
import tempfile
import wave
from math import gcd
from pathlib import Path

import numpy as np

"""模型要求的采样率：16kHz 单声道。"""
TARGET_RATE = 16000
"""切片下限：短于它的一段音频算不出稳定声纹。"""
MIN_SLICE_MS = 100


class AudioError(ValueError):
    """音频无法读取：格式不支持、内容损坏或切片参数不合理。"""


def decode(data: bytes, filename: str = "audio", target_rate: int = TARGET_RATE) -> np.ndarray:
    """字节流 → 16kHz 单声道 float32（幅度归一化到 [-1, 1]）。"""
    if not data:
        raise AudioError("音频内容为空")
    if data[:4] == b"RIFF" and data[8:12] == b"WAVE":
        try:
            samples, rate = _decode_wav(data)
            return resample(samples, rate, target_rate)
        except AudioError as error:
            # 压缩型 WAV（如 IMA ADPCM）我们读不了，交给外部解码器再试一次
            external = _decode_with_external(data, filename)
            if external is None:
                raise
            samples, rate = external
            return resample(samples, rate, target_rate)

    external = _decode_with_external(data, filename)
    if external is None:
        raise AudioError("无法解析音频：请提供 WAV，或安装 ffmpeg / soundfile 以支持 mp3、m4a 等格式")
    samples, rate = external
    return resample(samples, rate, target_rate)


def resample(samples: np.ndarray, source_rate: int, target_rate: int = TARGET_RATE) -> np.ndarray:
    """重采样到目标采样率：优先 soxr，其次 scipy，最后线性插值兜底。"""
    signal = np.asarray(samples, dtype=np.float32).reshape(-1)
    if signal.size == 0 or source_rate <= 0 or source_rate == target_rate:
        return signal

    try:
        import soxr  # type: ignore[import-not-found]

        return np.asarray(soxr.resample(signal, source_rate, target_rate), dtype=np.float32)
    except Exception:
        pass

    try:
        from scipy.signal import resample_poly  # type: ignore[import-not-found]

        divisor = gcd(int(source_rate), int(target_rate))
        return np.asarray(
            resample_poly(signal, target_rate // divisor, source_rate // divisor),
            dtype=np.float32,
        )
    except Exception:
        pass

    # 线性插值：有混叠但不会改变基频，装 soxr 就能用上更好的重采样
    count = int(round(signal.size / float(source_rate) * target_rate))
    if count <= 0:
        return np.zeros(0, dtype=np.float32)
    positions = np.linspace(0.0, signal.size - 1, count, dtype=np.float64)
    return np.interp(positions, np.arange(signal.size, dtype=np.float64), signal).astype(np.float32)


def slice_samples(
    samples: np.ndarray,
    start_ms: float | None = None,
    end_ms: float | None = None,
    rate: int = TARGET_RATE,
) -> np.ndarray:
    """按毫秒取一段音频；越界部分被夹回，空切片或过短切片直接报错。"""
    signal = np.asarray(samples, dtype=np.float32).reshape(-1)
    total = signal.size
    if start_ms is None and end_ms is None:
        return signal

    start = 0 if start_ms is None else int(round(float(start_ms) * rate / 1000.0))
    end = total if end_ms is None else int(round(float(end_ms) * rate / 1000.0))
    start = max(0, min(start, total))
    end = max(start, min(end, total))
    if end - start < int(rate * MIN_SLICE_MS / 1000.0):
        raise AudioError(f"切片太短：至少要 {MIN_SLICE_MS} 毫秒")
    return signal[start:end]


def write_wav(path: str | Path, samples: np.ndarray, rate: int = TARGET_RATE) -> None:
    """写成 16bit PCM WAV。

    模型从文件读音频最省事，也最容易复现：临时文件比临时数组少一层兼容性猜测。
    """
    clipped = np.clip(np.asarray(samples, dtype=np.float32).reshape(-1), -1.0, 1.0)
    pcm = (clipped * 32767.0).astype("<i2")
    with wave.open(str(path), "wb") as writer:
        writer.setnchannels(1)
        writer.setsampwidth(2)
        writer.setframerate(int(rate))
        writer.writeframes(pcm.tobytes())


def duration_ms(samples: np.ndarray, rate: int = TARGET_RATE) -> int:
    """采样点数 → 毫秒。"""
    return int(round(np.asarray(samples).size / float(rate) * 1000.0))


@contextlib.contextmanager
def temp_audio_path(suffix: str = ".wav"):
    """临时文件路径：先关掉句柄再交出去。

    Windows 上仍被占用的临时文件无法被 ffmpeg 打开，用独立路径可以避开这个坑，
    退出时统一删掉。
    """
    handle, name = tempfile.mkstemp(prefix="crispasrembed-", suffix=suffix or ".bin")
    os.close(handle)
    try:
        yield Path(name)
    finally:
        with contextlib.suppress(OSError):
            os.unlink(name)


# ---------------- WAV 解析 ----------------

"""RIFF 里的格式码：PCM 与 IEEE float，其余（ADPCM 等）交给外部解码器。"""
FORMAT_PCM = 1
FORMAT_FLOAT = 3
FORMAT_EXTENSIBLE = 0xFFFE


def _decode_wav(data: bytes) -> tuple[np.ndarray, int]:
    (tag, channels, rate, bits), payload = _wav_chunks(data)
    if channels <= 0:
        raise AudioError(f"WAV 声道数异常：{channels}")
    if tag == FORMAT_PCM:
        samples = _pcm_samples(payload, bits)
    elif tag == FORMAT_FLOAT:
        if bits == 32:
            samples = np.frombuffer(payload, dtype="<f4").astype(np.float32)
        elif bits == 64:
            samples = np.frombuffer(payload, dtype="<f8").astype(np.float32)
        else:
            raise AudioError(f"浮点 WAV 位宽不支持：{bits} bit")
    else:
        raise AudioError(f"WAV 编码不支持：format={tag}")

    if channels > 1:
        usable = samples.size - samples.size % channels
        samples = samples[:usable].reshape(-1, channels).mean(axis=1)
    return samples.astype(np.float32), int(rate)


def _wav_chunks(data: bytes) -> tuple[tuple[int, int, int, int], bytes]:
    """扫一遍 RIFF 块，取出生效的 fmt 信息与 data 内容。"""
    if len(data) < 12 or data[:4] != b"RIFF" or data[8:12] != b"WAVE":
        raise AudioError("不是 WAV 文件")
    offset = 12
    info: tuple[int, int, int, int] | None = None
    payload = bytearray()
    while offset + 8 <= len(data):
        chunk_id = data[offset : offset + 4]
        size = int.from_bytes(data[offset + 4 : offset + 8], "little")
        body = offset + 8
        end = min(body + max(0, size), len(data))
        if chunk_id == b"fmt " and info is None:
            if size < 16:
                raise AudioError("fmt 块不完整")
            info = (
                int.from_bytes(data[body : body + 2], "little"),
                int.from_bytes(data[body + 2 : body + 4], "little"),
                int.from_bytes(data[body + 4 : body + 8], "little"),
                int.from_bytes(data[body + 14 : body + 16], "little"),
            )
            if info[0] == FORMAT_EXTENSIBLE:
                if size < 40:
                    raise AudioError("WAVE_FORMAT_EXTENSIBLE 缺少子格式说明")
                info = (
                    int.from_bytes(data[body + 24 : body + 26], "little"),
                    info[1],
                    info[2],
                    info[3],
                )
        elif chunk_id == b"data":
            payload += data[body:end]
        offset = body + max(0, size) + (size & 1)
    if info is None:
        raise AudioError("WAV 里没有 fmt 块")
    if not payload:
        raise AudioError("WAV 里没有音频数据")
    return info, bytes(payload)


def _pcm_samples(payload: bytes, bits: int) -> np.ndarray:
    if bits == 8:
        # 8bit PCM 是无符号的，128 为中心
        return (np.frombuffer(payload, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
    if bits == 16:
        return np.frombuffer(payload, dtype="<i2").astype(np.float32) / 32768.0
    if bits == 24:
        raw = np.frombuffer(payload, dtype=np.uint8)
        usable = raw.size - raw.size % 3
        triple = raw[:usable].reshape(-1, 3).astype(np.int32)
        value = triple[:, 0] | (triple[:, 1] << 8) | (triple[:, 2] << 16)
        value = np.where(value & 0x800000, value - 0x1000000, value)
        return value.astype(np.float32) / 8388608.0
    if bits == 32:
        return np.frombuffer(payload, dtype="<i4").astype(np.float32) / 2147483648.0
    raise AudioError(f"PCM 位宽不支持：{bits} bit")


def _decode_with_external(data: bytes, filename: str) -> tuple[np.ndarray, int] | None:
    """ffmpeg 优先（格式最全，直接输出 float32），其次 soundfile；都没有则返回 None。"""
    return _decode_with_ffmpeg(data, filename) or _decode_with_soundfile(data)


def _decode_with_ffmpeg(data: bytes, filename: str) -> tuple[np.ndarray, int] | None:
    binary = shutil.which("ffmpeg")
    if not binary:
        return None
    suffix = Path(filename).suffix or ".bin"
    with temp_audio_path(suffix) as path:
        path.write_bytes(data)
        done = subprocess.run(
            [
                binary,
                "-v",
                "error",
                "-i",
                str(path),
                "-f",
                "f32le",
                "-ac",
                "1",
                "-ar",
                str(TARGET_RATE),
                "-",
            ],
            capture_output=True,
        )
    if done.returncode != 0 or not done.stdout:
        return None
    return np.frombuffer(done.stdout, dtype="<f4").astype(np.float32), TARGET_RATE


def _decode_with_soundfile(data: bytes) -> tuple[np.ndarray, int] | None:
    try:
        import soundfile  # type: ignore[import-not-found]
    except Exception:
        return None
    try:
        samples, rate = soundfile.read(io.BytesIO(data), dtype="float32", always_2d=True)
    except Exception:
        return None
    if samples.size == 0:
        return None
    return samples.mean(axis=1).astype(np.float32), int(rate)
