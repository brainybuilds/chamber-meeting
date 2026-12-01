"""FunASR CAM++ 声纹模型封装：加载、切段、推理与向量合成。

职责只有四件事：

  1. 加载 CAM++（说话人确认）与可选的 FSMN-VAD，并跑一次热身，
     让「健康检查说就绪」= 真的能出向量；
  2. 把任意长度音频切成有效语音片段（VAD 找语音 → 按上限切短），
     逐段推理后按语音时长加权平均，得到整段的声纹向量；
  3. 单实例串行推理：模型并发安全性没有保证，用锁排队，宁可慢也不出错；
  4. 设备出错时自动退路：加载期与首次推理期在 MPS/CUDA 上失败都会退回 CPU 重载。

只给向量，不给文字：文字转写是识别服务的职责，两边各管一段。
"""

from __future__ import annotations

import logging
import threading
import time
from dataclasses import dataclass

import numpy as np

from audio_io import TARGET_RATE, AudioError, temp_audio_path, write_wav
from settings import DEFAULT_SV_MODEL, FALLBACK_SV_MODELS, Settings
from voiceprint import average, normalize

LOG = logging.getLogger("crispasrembed.embedder")

# 从 generate 返回里找声纹向量的候选字段名（各版本不完全一致）。
_EMBEDDING_KEYS = ("spk_embedding", "spk_embedding_list", "embedding", "embeddings", "vector")


@dataclass
class SegmentEmbedding:
    """一个语音片段的向量（时间为相对于本次输入的毫秒）。"""

    index: int
    start_ms: int
    end_ms: int
    embedding: np.ndarray

    @property
    def speech_ms(self) -> int:
        return max(0, self.end_ms - self.start_ms)


@dataclass
class AudioEmbedding:
    """一整段音频的向量化结果。"""

    embedding: np.ndarray
    model: str
    device: str
    duration_ms: int
    speech_ms: int
    segments: list[SegmentEmbedding]
    elapsed_ms: int

    @property
    def dim(self) -> int:
        return int(self.embedding.size)


def resolve_device(preference: str) -> str:
    """`auto`：有 CUDA 用 CUDA，Apple Silicon 上优先 MPS，否则 CPU。"""
    wanted = (preference or "auto").strip().lower()
    if wanted and wanted != "auto":
        return wanted
    try:
        import torch
    except Exception:
        return "cpu"
    try:
        if torch.cuda.is_available():
            return "cuda"
    except Exception:
        pass
    try:
        mps = getattr(torch.backends, "mps", None)
        if mps is not None and mps.is_available():
            return "mps"
    except Exception:
        pass
    return "cpu"


class CampplusEmbedder:
    """CAM++ + FSMN-VAD 的封装；线程安全（内部串行）。"""

    def __init__(self, settings: Settings):
        self.settings = settings
        self.model_id = settings.model
        self.device = resolve_device(settings.device)
        # loading / ready / failed
        self.state = "loading"
        self.error = ""
        self.dim = 0
        self.loaded_at = 0.0
        self.stats: dict[str, int] = {
            "requests": 0,
            "failures": 0,
            "segments": 0,
            "audio_ms": 0,
            "speech_ms": 0,
            "infer_ms": 0,
            "load_ms": 0,
        }
        self._sv = None
        self._vad = None
        self._lock = threading.Lock()
        self._load_lock = threading.Lock()
        self._ready = threading.Event()
        self._cpu_retry_done = False

    # ---------------- 生命周期 ----------------

    def load_async(self) -> threading.Thread:
        """后台加载：健康检查立刻可用，调用方能看到「加载中」而不是连不上。"""
        thread = threading.Thread(target=self.load, name="crispasrembed-load", daemon=True)
        thread.start()
        return thread

    def load(self) -> bool:
        """加载模型并热身；返回是否就绪。失败原因保留在 `error` 里。"""
        with self._load_lock:
            if self.state == "ready":
                return True
            self.state = "loading"
            self.error = ""
            started = time.monotonic()
            try:
                self._build_models()
                if self.settings.warmup:
                    self._warmup()
                self.state = "ready"
                self.loaded_at = time.time()
                self.stats["load_ms"] = int((time.monotonic() - started) * 1000)
                LOG.info(
                    "CAM++ 就绪：model=%s dim=%d device=%s 加载耗时=%.1f 秒",
                    self.model_id,
                    self.dim,
                    self.device,
                    time.monotonic() - started,
                )
            except Exception as error:  # 模型缺失、磁盘、网络、驱动都可能出问题：如实记录
                self.state = "failed"
                self.error = f"{type(error).__name__}: {error}"
                LOG.exception("声纹模型加载失败：%s", self.error)
            finally:
                # 无论成败都放行等待者：失败时让请求立刻拿到明确原因，而不是一直等
                self._ready.set()
            return self.state == "ready"

    def wait_ready(self, timeout_ms: int) -> bool:
        """等模型加载完成：加载中的请求在这里排队，而不是直接失败。"""
        if self.state == "ready":
            return True
        if self.state == "failed":
            return False
        return self._ready.wait(max(0.0, timeout_ms / 1000.0))

    @property
    def vad_ready(self) -> bool:
        """VAD 是否可用：没有它也能出向量，只是切段退化为整段。"""
        return self._vad is not None

    def status(self) -> dict:
        """给健康检查用的快照。"""
        return {
            "state": self.state,
            "ready": self.state == "ready",
            "error": self.error,
            "model": self.model_id,
            "dim": self.dim or None,
            "device": self.device,
            "vad": self.settings.vad_model if self._vad is not None else None,
            "loaded_at": self.loaded_at or None,
            "stats": dict(self.stats),
        }

    # ---------------- 模型 ----------------

    def _build_models(self) -> None:
        chosen = resolve_device(self.settings.device)
        try:
            self._build_on(chosen)
        except Exception:
            if chosen == "cpu":
                raise
            # MPS/CUDA 上个别算子不支持是常态：退回 CPU 至少能把服务跑起来
            LOG.warning("%s 上加载模型失败，改用 CPU 重试", chosen)
            self._build_on("cpu")

    def _build_on(self, device: str) -> None:
        self.device = device
        started = time.monotonic()
        try:
            self._sv = self._new_model(self.model_id, device)
        except Exception as error:
            # 模型 id 写错是常见部署问题：默认模型失败时按别名再试一次。
            # 但依赖没装（ImportError）时换名字也没用，直接抛出真实原因。
            alias = next((item for item in FALLBACK_SV_MODELS if item != self.model_id), "")
            if self.model_id != DEFAULT_SV_MODEL or not alias or isinstance(error, ImportError):
                raise
            LOG.warning("主模型 %s 加载失败（%s），改用别名 %s 重试", self.model_id, error, alias)
            self._sv = self._new_model(alias, device)
            self.model_id = alias
        LOG.debug("CAM++ 模型加载完成：%s（device=%s，%.1f 秒）", self.model_id, device, time.monotonic() - started)

        self._vad = None
        if not self.settings.vad_enabled:
            LOG.info("VAD 已关闭：整段音频算一个向量")
            return
        try:
            self._vad = self._new_model(self.settings.vad_model, device)
        except Exception as error:
            # VAD 只影响「切得准不准」，没有它照样出向量，不该让整个服务起不来
            LOG.warning("VAD 模型加载失败（%s），退化为整段向量化：%s", self.settings.vad_model, error)
            self._vad = None

    def _new_model(self, model_id: str, device: str):
        """构造一个 FunASR 模型。torch 只在这里被间接引入。"""
        from funasr import AutoModel  # 延迟导入：没装 funasr 时也能跑纯数学自检

        kwargs: dict[str, object] = {
            "model": model_id,
            "device": device,
            "disable_update": True,
            "disable_pbar": True,
            "disable_log": True,
        }
        if self.settings.model_revision and model_id == self.settings.model:
            kwargs["model_revision"] = self.settings.model_revision
        return AutoModel(**kwargs)

    def _warmup(self) -> None:
        """跑一遍合成音：预热内核与显存分配，顺带把向量维度坐实。"""
        vector = self._embed_chunk(_warmup_audio())
        if self.dim and vector.size != self.dim:
            raise RuntimeError(f"热身向量维度 {vector.size} 与已有维度 {self.dim} 不一致")
        self.dim = int(vector.size)

    def _load_on_cpu(self) -> None:
        """推理阶段发现设备不可用：换设备重载（模型不变）。"""
        with self._load_lock:
            self._build_on("cpu")
            if self.settings.warmup:
                self._warmup()

    # ---------------- 推理 ----------------

    def embed(self, samples: np.ndarray, *, use_vad: bool | None = None) -> AudioEmbedding:
        """把一段 16kHz 单声道音频变成单位化的声纹向量。

        `use_vad` 为 None 时按服务配置决定；显式传 False 可强制整段处理
        （调用方已经切好某位发言人的片段时用得上）。
        """
        signal = np.asarray(samples, dtype=np.float32).reshape(-1)
        if signal.size == 0:
            raise AudioError("音频为空")
        self._require_ready()
        try:
            with self._lock:
                return self._embed_locked(signal, use_vad)
        except AudioError:
            self.stats["failures"] += 1
            raise
        except Exception as error:
            if self.device == "cpu" or self._cpu_retry_done:
                self.stats["failures"] += 1
                raise
            LOG.warning("在 %s 上推理失败（%s），改用 CPU 重载模型后重试", self.device, error)
            self._cpu_retry_done = True
            self._load_on_cpu()
            with self._lock:
                return self._embed_locked(signal, use_vad)

    def _require_ready(self) -> None:
        if self.state != "ready" or self._sv is None:
            raise RuntimeError(f"声纹模型还不可用：{self.error or '正在加载'}")

    def _embed_locked(self, signal: np.ndarray, use_vad: bool | None) -> AudioEmbedding:
        started = time.monotonic()
        ranges = self._cap(self._plan(signal, use_vad))
        if not ranges:
            raise RuntimeError("没有可用的语音段：音频太短或全是静音")

        segments: list[SegmentEmbedding] = []
        for index, (start, end) in enumerate(ranges):
            vector = self._embed_chunk(signal[start:end])
            segments.append(
                SegmentEmbedding(
                    index=index,
                    start_ms=samples_to_ms(start),
                    end_ms=samples_to_ms(end),
                    embedding=vector,
                )
            )

        merged = average([item.embedding for item in segments], [item.speech_ms for item in segments])
        if merged is None:
            raise RuntimeError("声纹向量不可用（全零或维度不一致）")
        self.dim = int(merged.size)

        speech_ms = sum(item.speech_ms for item in segments)
        duration_ms = samples_to_ms(signal.size)
        elapsed_ms = int((time.monotonic() - started) * 1000)
        self.stats["requests"] += 1
        self.stats["segments"] += len(segments)
        self.stats["audio_ms"] += duration_ms
        self.stats["speech_ms"] += speech_ms
        self.stats["infer_ms"] += elapsed_ms

        return AudioEmbedding(
            embedding=merged,
            model=self.model_id,
            device=self.device,
            duration_ms=duration_ms,
            speech_ms=speech_ms,
            segments=segments,
            elapsed_ms=elapsed_ms,
        )

    # ---------------- 切段 ----------------

    def _plan(self, signal: np.ndarray, use_vad: bool | None) -> list[tuple[int, int]]:
        """决定把这段音频切成哪些片段来算向量（返回采样点区间）。

        - 开了 VAD 且模型可用：先找语音区间，区间内再按上限切短；
        - 否则：整段按上限切短。
        """
        total = int(signal.size)
        enabled = self.settings.vad_enabled if use_vad is None else bool(use_vad)
        if not enabled or self._vad is None:
            return self._split(total, 0, total)

        intervals = self._speech_intervals(signal)
        if not intervals:
            LOG.debug("VAD 没有找到语音区间，按整段处理")
            return self._split(total, 0, total)

        ranges: list[tuple[int, int]] = []
        for start_ms, end_ms in intervals:
            ranges.extend(self._split(total, ms_to_samples(start_ms), ms_to_samples(end_ms)))
        return ranges

    def _split(self, total: int, start: int, end: int) -> list[tuple[int, int]]:
        """把一个区间按时长上限切开，并丢掉过短的碎片。"""
        chunk = max(1, ms_to_samples(self.settings.max_chunk_ms))
        minimum = max(1, ms_to_samples(self.settings.min_speech_ms))
        start = max(0, min(int(start), total))
        end = max(start, min(int(end), total))

        ranges: list[tuple[int, int]] = []
        cursor = start
        while cursor < end:
            stop = min(cursor + chunk, end)
            ranges.append((cursor, stop))
            cursor = stop
        usable = [item for item in ranges if item[1] - item[0] >= minimum]
        # 整段本来就短于下限时不能全丢：给一个偏短的片段，也好过回「没有语音」
        return usable or ranges[:1]

    def _cap(self, ranges: list[tuple[int, int]]) -> list[tuple[int, int]]:
        """段数上限：超出时在时间轴上均匀取样，保证覆盖整段录音而不是只看开头。"""
        limit = max(1, self.settings.max_segments)
        if len(ranges) <= limit:
            return ranges
        picked = sorted({int(round(position)) for position in np.linspace(0, len(ranges) - 1, limit)})
        LOG.debug("片段数 %d 超过上限 %d，均匀取样为 %d 段", len(ranges), limit, len(picked))
        return [ranges[index] for index in picked]

    def _speech_intervals(self, signal: np.ndarray) -> list[tuple[float, float]]:
        """调 VAD 找语音区间（毫秒）；没有语音时返回空表，由 `_plan` 决定退路。"""
        total_ms = float(samples_to_ms(signal.size))
        with temp_audio_path(".wav") as path:
            write_wav(path, signal)
            try:
                result = self._vad.generate(
                    input=str(path),
                    cache={},
                    max_single_segment_time=self.settings.max_chunk_ms,
                )
            except TypeError:
                # 各版本参数名有差异：少传可选参数再试一次
                result = self._vad.generate(input=str(path), cache={})
        return self._parse_vad(result, total_ms)

    @staticmethod
    def _parse_vad(result, total_ms: float) -> list[tuple[float, float]]:
        """解析 VAD 输出：fsmn-vad 报毫秒区间，个别版本给采样点，这里顺手校准。"""
        item = result[0] if isinstance(result, (list, tuple)) and result else result
        if not isinstance(item, dict):
            return []
        value = item.get("value") or item.get("segments") or []
        pairs: list[tuple[float, float]] = []
        for entry in value:
            if not isinstance(entry, (list, tuple)) or len(entry) < 2:
                continue
            try:
                start, end = float(entry[0]), float(entry[1])
            except (TypeError, ValueError):
                continue
            if end > start:
                pairs.append((start, end))
        if not pairs:
            return []

        longest = max(end for _, end in pairs)
        if total_ms > 0 and longest > total_ms * 1.5 + 1000:
            scale = 1000.0 / TARGET_RATE
            pairs = [(start * scale, end * scale) for start, end in pairs]
        if total_ms > 0:
            pairs = [(max(0.0, min(start, total_ms)), max(0.0, min(end, total_ms))) for start, end in pairs]
        return [(start, end) for start, end in pairs if end > start]

    # ---------------- 单段推理 ----------------

    def _embed_chunk(self, signal: np.ndarray) -> np.ndarray:
        """一个片段 → 单位化向量。"""
        if signal.size == 0:
            raise RuntimeError("空的音频片段")
        with temp_audio_path(".wav") as path:
            write_wav(path, signal)
            try:
                result = self._sv.generate(input=str(path), cache={})
            except TypeError:
                result = self._sv.generate(str(path))
        unit = normalize(self._extract(result))
        if unit is None:
            raise RuntimeError("模型返回的向量不可用（空、全零或含非有限值）")
        return unit

    @staticmethod
    def _extract(result) -> np.ndarray:
        """从 generate 的返回里取出声纹向量。

        各版本给的键名不完全一样（`spk_embedding` / `embedding` …），解析因此是宽松的；
        找不到就如实报错，绝不假装拿到了向量。
        """
        item = result[0] if isinstance(result, (list, tuple)) and result else result
        if isinstance(item, dict):
            for key in _EMBEDDING_KEYS:
                value = item.get(key)
                if value is None:
                    continue
                vector = _to_vector(value)
                if vector is not None:
                    return vector
            keys = "、".join(str(key) for key in item.keys()) or "空"
            raise RuntimeError(f"模型没有返回声纹向量（返回字段：{keys}）")
        raise RuntimeError(f"模型返回结构无法识别：{type(item).__name__}")


# ---------------- 小工具 ----------------

def _to_vector(value) -> np.ndarray | None:
    """torch 张量 / numpy 数组 / 嵌套列表 → 一维 float32；不可用时返回 None。"""
    if hasattr(value, "detach"):  # torch.Tensor
        try:
            value = value.detach().cpu().numpy()
        except Exception:
            return None
    try:
        array = np.asarray(value, dtype=np.float32)
    except Exception:
        return None
    if array.size == 0:
        return None
    if array.ndim == 2:
        # (1, dim) / (dim, 1) 是同一批向量；多行则取平均
        array = array.reshape(-1) if 1 in array.shape else array.mean(axis=0)
    elif array.ndim > 2:
        array = array.reshape(-1)
    vector = array.reshape(-1).astype(np.float32)
    if not np.all(np.isfinite(vector)) or not np.any(vector):
        return None
    return vector


def _warmup_audio(seconds: float = 1.5, rate: int = TARGET_RATE) -> np.ndarray:
    """热身用的合成音：几个谐波叠加，两端加淡入淡出。

    别用静音——静音会让 VAD 与特征路径和真实请求不同，热身就白做了。
    """
    timeline = np.arange(int(seconds * rate), dtype=np.float32) / float(rate)
    signal = 0.32 * np.sin(2 * np.pi * 220.0 * timeline)
    signal += 0.22 * np.sin(2 * np.pi * 660.0 * timeline)
    signal += 0.12 * np.sin(2 * np.pi * 1320.0 * timeline)
    envelope = np.clip(np.minimum(timeline * 10.0, (seconds - timeline) * 10.0), 0.0, 1.0)
    return (signal * envelope * 0.7).astype(np.float32)


def samples_to_ms(count: int, rate: int = TARGET_RATE) -> int:
    """采样点数 → 毫秒。"""
    return int(round(count / float(rate) * 1000.0))


def ms_to_samples(value: float, rate: int = TARGET_RATE) -> int:
    """毫秒 → 采样点数。"""
    return int(round(float(value) * rate / 1000.0))
