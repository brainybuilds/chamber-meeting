"""运行参数：命令行 > 环境变量 > 默认值。

单独成文件是为了让服务端（server.py）与命令行（cli.py）共用同一份定义：
两边对模型、设备、切段的默认值必须一致，否则「命令行验过的结果」和「服务跑出来的
结果」会对不上，排查起来最费时间。

环境变量统一加前缀 `CRISPASREMBED_`，例如 `CRISPASREMBED_PORT=8091`、
`CRISPASREMBED_DEVICE=mps`。模型缓存（ModelScope/HuggingFace）沿用各自官方的环境变量。
"""

from __future__ import annotations

import argparse
import os
from dataclasses import dataclass

from audio_io import TARGET_RATE

# 默认的 CAM++ 说话人确认模型：中文通用、192 维。
DEFAULT_SV_MODEL = "iic/speech_campplus_sv_zh-cn_16k-common"
# 默认模型加载失败时的别名（FunASR 的模型注册名，换个写法常能救回来）。
FALLBACK_SV_MODELS = ("cam++",)
# 默认的 FSMN-VAD：把长录音切成有效语音段，再逐段算向量。
DEFAULT_VAD_MODEL = "iic/speech_fsmn_vad_zh-cn-16k-common-pytorch"
DEFAULT_HOST = "0.0.0.0"
# 默认端口：识别服务的 8080/8082 已被占用，这里错开一位。
DEFAULT_PORT = 8090
ENV_PREFIX = "CRISPASREMBED_"


@dataclass
class Settings:
    """一份完整的运行参数。"""

    # ---------------- 服务 ----------------
    host: str = DEFAULT_HOST
    port: int = DEFAULT_PORT
    # 接口密钥：为空则不校验。
    api_key: str = ""
    # 单个上传文件的大小上限（MB）。
    max_upload_mb: int = 200
    # 模型还在加载时，请求最多等这么久（毫秒），超时才回 503。
    wait_load_ms: int = 60000
    log_level: str = "info"

    # ---------------- 模型 ----------------
    # 推理设备：auto / cpu / mps / cuda。
    device: str = "cpu"
    model: str = DEFAULT_SV_MODEL
    model_revision: str = ""
    vad_model: str = DEFAULT_VAD_MODEL
    vad_enabled: bool = True
    warmup: bool = True
    model_cache: str = ""

    # ---------------- 切段 ----------------
    # 短于它的语音段丢弃：太短的片段声纹不稳。
    min_speech_ms: int = 800
    # 单个送模型的片段上限：CAM++ 训练在短句上，切短一点更稳。
    max_chunk_ms: int = 20000
    # 最多算几段：控制长会议录音的单次耗时，超出时按时间轴均匀取样。
    max_segments: int = 32

    # ---------------- 比对 ----------------
    # verify 接口的默认判定阈值（CAM++ 只是参考值，按自己的数据标定）。
    verify_threshold: float = 0.5
    target_rate: int = TARGET_RATE


# ---------------- 环境变量与命令行 ----------------

def _env(name: str, fallback: str = "") -> str:
    return os.environ.get(f"{ENV_PREFIX}{name}", fallback)


def _env_int(name: str, fallback: int) -> int:
    raw = os.environ.get(f"{ENV_PREFIX}{name}")
    if raw is None or not raw.strip():
        return fallback
    try:
        return int(raw)
    except ValueError:
        return fallback


def _env_float(name: str, fallback: float) -> float:
    raw = os.environ.get(f"{ENV_PREFIX}{name}")
    if raw is None or not raw.strip():
        return fallback
    try:
        return float(raw)
    except ValueError:
        return fallback


def _env_bool(name: str, fallback: bool) -> bool:
    raw = os.environ.get(f"{ENV_PREFIX}{name}")
    if raw is None or not raw.strip():
        return fallback
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def add_embedder_options(parser: argparse.ArgumentParser) -> None:
    """模型、设备与切段参数：服务端与命令行共用。"""
    parser.add_argument(
        "--device",
        default=_env("DEVICE", "cpu"),
        choices=["auto", "cpu", "mps", "cuda"],
        help="推理设备（默认 cpu；auto 会按 cuda → mps → cpu 选）",
    )
    parser.add_argument("--model", default=_env("MODEL", DEFAULT_SV_MODEL), help="CAM++ 模型 id 或本地目录")
    parser.add_argument("--model-revision", default=_env("MODEL_REVISION", ""), help="模型版本（可选）")
    parser.add_argument("--vad-model", default=_env("VAD_MODEL", DEFAULT_VAD_MODEL), help="VAD 模型 id")
    parser.add_argument(
        "--no-vad",
        dest="vad_enabled",
        action="store_false",
        default=not _env_bool("NO_VAD", False),
        help="关闭 VAD：整段音频直接算一个向量",
    )
    parser.add_argument("--min-speech-ms", type=int, default=_env_int("MIN_SPEECH_MS", 800), help="丢弃多短的语音段（毫秒）")
    parser.add_argument("--max-chunk-ms", type=int, default=_env_int("MAX_CHUNK_MS", 20000), help="单个片段的时长上限（毫秒）")
    parser.add_argument("--max-segments", type=int, default=_env_int("MAX_SEGMENTS", 32), help="单次请求最多算几段")
    parser.add_argument(
        "--no-warmup",
        dest="warmup",
        action="store_false",
        default=not _env_bool("NO_WARMUP", False),
        help="跳过启动热身（省一次推理，但首次请求会慢）",
    )
    parser.add_argument("--model-cache", default=_env("MODEL_CACHE", ""), help="模型缓存目录（对应 MODELSCOPE_CACHE）")


def add_server_options(parser: argparse.ArgumentParser) -> None:
    """HTTP 服务相关参数。"""
    parser.add_argument("--host", default=_env("HOST", DEFAULT_HOST), help="监听地址")
    parser.add_argument("--port", type=int, default=_env_int("PORT", DEFAULT_PORT), help="监听端口")
    parser.add_argument(
        "--api-key",
        default=_env("API_KEY", ""),
        help="接口密钥；填了以后所有接口（除 /health）都要带 Bearer 或 X-API-Key",
    )
    parser.add_argument("--max-upload-mb", type=int, default=_env_int("MAX_UPLOAD_MB", 200), help="单个上传文件的大小上限（MB）")
    parser.add_argument("--wait-load-ms", type=int, default=_env_int("WAIT_LOAD_MS", 60000), help="模型加载期间请求最多等待多久（毫秒）")
    parser.add_argument(
        "--verify-threshold",
        type=float,
        default=_env_float("VERIFY_THRESHOLD", 0.5),
        help="/v1/audio/embeddings/verify 的默认判定阈值",
    )
    parser.add_argument(
        "--log-level",
        default=_env("LOG_LEVEL", "info"),
        choices=["critical", "error", "warning", "info", "debug"],
        help="日志级别",
    )


def build_parser() -> argparse.ArgumentParser:
    """服务端入口的参数解析器。"""
    parser = argparse.ArgumentParser(
        prog="crispasrembed",
        description="基于 FunASR CAM++ 的音频向量化服务（说话人声纹）",
    )
    add_embedder_options(parser)
    add_server_options(parser)
    return parser


def _sanitize(settings: Settings) -> Settings:
    """把明显不合理的取值夹回可用范围，避免运行时才炸。"""
    settings.port = max(1, min(65535, settings.port))
    settings.max_upload_mb = max(1, settings.max_upload_mb)
    settings.wait_load_ms = max(0, settings.wait_load_ms)
    settings.min_speech_ms = max(1, settings.min_speech_ms)
    settings.max_chunk_ms = max(settings.min_speech_ms, settings.max_chunk_ms)
    settings.max_segments = max(1, settings.max_segments)
    settings.verify_threshold = min(1.0, max(0.0, settings.verify_threshold))
    settings.device = settings.device.strip().lower() or "cpu"
    settings.api_key = settings.api_key.strip()
    return settings


def from_namespace(namespace: argparse.Namespace) -> Settings:
    """解析结果 → Settings；缺省字段用默认值补齐。"""
    fields = Settings.__dataclass_fields__
    values = {name: getattr(namespace, name) for name in fields if hasattr(namespace, name)}
    return _sanitize(Settings(**values))


def from_args(argv: list[str] | None = None) -> Settings:
    """服务端入口：解析命令行。"""
    return from_namespace(build_parser().parse_args(argv))


def apply_environment(settings: Settings) -> None:
    """把与模型下载相关的设置落进环境变量。

    必须在 `import funasr` 之前调用：模型下载路径是 FunASR / ModelScope 启动时读的。

    权重默认从 ModelScope 拉（modelscope.cn，国内直连即可，不需要镜像）；
    但 FunASR 的某些路径会走 huggingface_hub，这里给它兜一个国内镜像，
    免得在内网机器上卡住。想用官方源就自己 export HF_ENDPOINT。
    """
    os.environ.setdefault("HF_ENDPOINT", "https://hf-mirror.com")
    if settings.model_cache:
        os.environ.setdefault("MODELSCOPE_CACHE", settings.model_cache)
