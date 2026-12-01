"""命令行：不启服务也能向量化与比对。

用途是「核对」而不是「上线」：

    python cli.py selftest                  纯数学自检，不需要模型，装完先跑它
    python cli.py embed a.wav [--segments]  单条或批量向量化，可存成 .npy
    python cli.py verify a.wav b.wav        比两段音频像不像同一个人（标定阈值）

所有子命令都接受同一批模型参数（`--model`、`--device`、`--no-vad`、`--max-chunk-ms` …），
服务端参数用 `python server.py --help` 查看。
"""

from __future__ import annotations

import argparse
import json
import logging
import struct
import sys
from pathlib import Path

import numpy as np

from audio_io import TARGET_RATE, AudioError, decode, resample, slice_samples, write_wav
from embedder import AudioEmbedding, CampplusEmbedder, ms_to_samples, resolve_device, samples_to_ms
from settings import Settings, add_embedder_options, apply_environment, from_namespace
from voiceprint import average, cosine, decode_float32_le, encode_float32_le, merge, normalize


# ---------------- embed ----------------

def _embed_command(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(prog="cli.py embed", description="把音频变成声纹向量")
    parser.add_argument("audio", nargs="+", help="音频文件路径，可多个")
    parser.add_argument("--segments", action="store_true", help="同时打印每个语音片段的信息")
    parser.add_argument("--json", action="store_true", help="以 JSON 输出（含完整向量）")
    parser.add_argument("--out", default="", help="把向量写入该目录（<名字>.npy 与 <名字>.json）")
    add_embedder_options(parser)
    args = parser.parse_args(argv)

    settings = from_namespace(args)
    apply_environment(settings)
    _setup_logging(settings.log_level)
    service = _load(settings)

    payloads: list[dict] = []
    for path in args.audio:
        result = _embed_one(service, path)
        payloads.append(_payload(path, result))
        if not args.json:
            print(_describe(path, result))
            if args.segments:
                for item in result.segments:
                    norm = float(np.linalg.norm(item.embedding))
                    print(
                        f"    #{item.index}  {item.start_ms:>7} - {item.end_ms:<7} ms"
                        f"  时长 {item.speech_ms:>6} ms  |v|={norm:.4f}",
                    )
        if args.out:
            _save(args.out, path, result)

    if args.json:
        print(json.dumps(payloads, ensure_ascii=False, indent=2))
    return 0


# ---------------- verify ----------------

def _verify_command(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(prog="cli.py verify", description="比较两段音频是否同一人")
    parser.add_argument("first", help="第一段音频")
    parser.add_argument("second", help="第二段音频")
    parser.add_argument("--threshold", type=float, default=0.5, help="判定阈值（默认 0.5）")
    add_embedder_options(parser)
    args = parser.parse_args(argv)

    settings = from_namespace(args)
    apply_environment(settings)
    _setup_logging(settings.log_level)
    service = _load(settings)

    first = _embed_one(service, args.first)
    second = _embed_one(service, args.second)
    similarity = cosine(first.embedding, second.embedding)
    threshold = min(1.0, max(0.0, args.threshold))

    print(_describe(args.first, first))
    print(_describe(args.second, second))
    print(f"相似度={similarity:.4f}  阈值={threshold:.2f}  → {'同一人' if similarity >= threshold else '不同人'}")
    return 0


# ---------------- selftest ----------------

def _selftest_command(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(prog="cli.py selftest", description="不需要模型的纯数学自检")
    parser.parse_args(argv)

    checks: list[tuple[str, bool, str]] = []

    def check(name: str, run) -> None:
        try:
            outcome = run()
        except Exception as error:  # 自检本身出错也要如实报出来
            checks.append((name, False, f"异常 {type(error).__name__}: {error}"))
            return
        ok, detail = outcome if isinstance(outcome, tuple) else (outcome, "")
        checks.append((name, bool(ok), str(detail)))

    def close(a, b, tolerance: float = 1e-5) -> bool:
        return np.allclose(np.asarray(a, dtype=np.float64), np.asarray(b, dtype=np.float64), atol=tolerance)

    # —— 声纹数学 ——
    check("单位化（3,4）→（0.6,0.8）", lambda: close(normalize([3.0, 4.0]), [0.6, 0.8]))
    check("零向量单位化返回 None", lambda: normalize([0.0, 0.0, 0.0]) is None)
    check("含非有限值返回 None", lambda: normalize([1.0, float("nan")]) is None)
    check("正交向量余弦为 0", lambda: close(cosine(normalize([1.0, 0.0]), normalize([0.0, 1.0])), 0.0))
    check("同向量余弦为 1", lambda: close(cosine(normalize([1.0, 2.0]), normalize([1.0, 2.0])), 1.0))
    check("维度不同也能算（按较短）", lambda: close(cosine(normalize([1.0, 0.0, 0.0]), normalize([1.0, 0.0])), 1.0))
    check(
        "按时长加权平均",
        lambda: close(average([[1.0, 0.0], [0.0, 1.0]], [1, 3]), normalize([1.0, 3.0])),
    )
    check("平均时丢弃维度不一致的样本", lambda: close(average([[1.0, 0.0, 0.0], [0.0, 1.0]]), normalize([1.0, 0.0, 0.0])))
    check("merge 按已有样本数加权", lambda: close(merge([1.0, 0.0], 1, [0.0, 1.0]), normalize([1.0, 1.0])))
    check("Float32 小端字节往返", lambda: close(decode_float32_le(encode_float32_le([0.5, -0.25, 0.125])), [0.5, -0.25, 0.125]))
    check("全零 BLOB 解码为 None", lambda: decode_float32_le(b"\x00" * 8) is None)

    # —— 音频读写 ——
    tone = np.sin(2 * np.pi * 440.0 * np.arange(TARGET_RATE) / TARGET_RATE).astype(np.float32)

    def wav_roundtrip() -> tuple[bool, str]:
        import tempfile

        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "tone.wav"
            write_wav(path, tone)
            back = decode(path.read_bytes(), "tone.wav")
        return back.size == tone.size and np.max(np.abs(back - tone)) < 1e-4, f"点数 {back.size}"

    check("WAV 写入 → 读回一致", wav_roundtrip)

    def float_wav() -> tuple[bool, str]:
        payload = np.asarray(tone, dtype="<f4").tobytes()
        fmt = struct.pack("<HHIIHH", 3, 1, TARGET_RATE, TARGET_RATE * 4, 4, 32)
        chunks = b"fmt " + struct.pack("<I", len(fmt)) + fmt + b"data" + struct.pack("<I", len(payload)) + payload
        blob = b"RIFF" + struct.pack("<I", 4 + len(chunks)) + b"WAVE" + chunks
        back = decode(blob, "float.wav")
        return back.size == tone.size and np.max(np.abs(back - tone)) < 1e-5, f"点数 {back.size}"

    check("float32 WAV 解析正确", float_wav)

    def resample_length() -> tuple[bool, str]:
        source = np.sin(2 * np.pi * 440.0 * np.arange(48000) / 48000).astype(np.float32)
        target = resample(source, 48000, TARGET_RATE)
        return target.size == TARGET_RATE, f"点数 {target.size}"

    check("48k → 16k 重采样点数正确", resample_length)

    long_tone = np.tile(tone, 3)

    def slicing() -> tuple[bool, str]:
        piece = slice_samples(long_tone, 1000, 2000, TARGET_RATE)
        return piece.size == TARGET_RATE, f"点数 {piece.size}"

    check("切片按毫秒取长度正确", slicing)

    def too_short() -> tuple[bool, str]:
        try:
            slice_samples(long_tone, 0, 20, TARGET_RATE)
        except AudioError:
            return True, "如期报错"
        return False, "没有报错"

    check("过短切片被拒绝", too_short)
    check("采样点与毫秒互转", lambda: samples_to_ms(ms_to_samples(1500)) == 1500)

    # —— 切段计划（不加载模型，只用参数）——
    planner = CampplusEmbedder(Settings(vad_enabled=False, max_chunk_ms=1000, min_speech_ms=800))
    sampler = CampplusEmbedder(Settings(vad_enabled=False, max_segments=4))

    def split_ranges() -> tuple[bool, str]:
        # 3.5 秒音频、上限 1 秒、下限 0.8 秒：最后那 0.5 秒的碎片被丢掉
        ranges = planner._split(3 * TARGET_RATE + TARGET_RATE // 2, 0, 3 * TARGET_RATE + TARGET_RATE // 2)  # noqa: SLF001
        expected = [(0, 16000), (16000, 32000), (32000, 48000)]
        return ranges == expected, f"{ranges}"

    check("过短片段被丢弃", split_ranges)

    def short_whole() -> tuple[bool, str]:
        # 整段只有 0.25 秒：不能因为短于下限就回「没有语音」，兜底保留一段
        ranges = planner._split(TARGET_RATE // 4, 0, TARGET_RATE // 4)  # noqa: SLF001
        return ranges == [(0, TARGET_RATE // 4)], f"{ranges}"

    check("整段短于下限时兜底保留一段", short_whole)

    def cap_ranges() -> tuple[bool, str]:
        capped = sampler._cap([(index, index + 1) for index in range(8)])  # noqa: SLF001
        return len(capped) == 4 and capped[0] == (0, 1) and capped[-1] == (7, 8), f"{capped}"

    check("段数上限按时间轴均匀取样", cap_ranges)

    def vad_ms() -> tuple[bool, str]:
        parsed = planner._parse_vad([{"value": [[0, 1000], [2000, 3500]]}], 4000.0)  # noqa: SLF001
        return parsed == [(0.0, 1000.0), (2000.0, 3500.0)], f"{parsed}"

    check("VAD 毫秒区间解析", vad_ms)

    def vad_samples() -> tuple[bool, str]:
        parsed = planner._parse_vad([{"value": [[0, TARGET_RATE * 2]]}], 1000.0)  # noqa: SLF001
        return parsed == [(0.0, 1000.0)], f"{parsed}"

    check("VAD 采样点区间被校准并夹回总时长", vad_samples)
    check("VAD 空结果返回空表", lambda: planner._parse_vad([{"value": []}], 100.0) == [])  # noqa: SLF001
    check("设备解析返回非空字符串", lambda: bool(resolve_device("cpu")))

    # —— 模型返回解析（喂假数据，不加载模型）——
    def extract_shape() -> tuple[bool, str]:
        vector = CampplusEmbedder._extract([{"spk_embedding": np.ones((1, 4), dtype=np.float32)}])  # noqa: SLF001
        return vector.size == 4, f"维度 {vector.size}"

    check("(1,dim) 张量拍平成 dim", extract_shape)

    def extract_multi() -> tuple[bool, str]:
        rows = np.stack([np.zeros(4, dtype=np.float32), np.ones(4, dtype=np.float32)])
        vector = CampplusEmbedder._extract([{"embedding": rows}])  # noqa: SLF001
        return close(vector, np.full(4, 0.5)), f"{vector}"

    check("多行向量取平均", extract_multi)

    def extract_missing() -> tuple[bool, str]:
        try:
            CampplusEmbedder._extract([{"text": "没有向量"}])  # noqa: SLF001
        except RuntimeError:
            return True, "如期报错"
        return False, "没有报错"

    check("缺少向量字段时如实报错", extract_missing)

    for name, ok, detail in checks:
        suffix = f"  ({detail})" if detail and not ok else ""
        print(f"{'PASS' if ok else 'FAIL'}  {name}{suffix}")

    failed = [name for name, ok, _ in checks if not ok]
    print(f"\n{len(checks) - len(failed)} / {len(checks)} 项通过")
    if failed:
        print("未通过：" + "、".join(failed))
        return 1
    return 0


# ---------------- 公共工具 ----------------

def _setup_logging(level: str) -> None:
    """日志走 stderr；把模型日志压到 WARNING，stdout 留给结果。"""
    logging.basicConfig(
        level=getattr(logging, level.upper(), logging.INFO),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    logging.getLogger("crispasrembed.embedder").setLevel(logging.WARNING)


def _load(settings: Settings) -> CampplusEmbedder:
    service = CampplusEmbedder(settings)
    if not service.load():
        raise SystemExit(f"模型加载失败：{service.error}")
    print(
        f"模型 {service.model_id}（dim={service.dim}，device={service.device}，VAD "
        f"{'开' if service.vad_ready else '关'}）",
        file=sys.stderr,
    )
    return service


def _read(path: str) -> np.ndarray:
    target = Path(path)
    try:
        return decode(target.read_bytes(), target.name, TARGET_RATE)
    except OSError as error:
        raise SystemExit(f"读不了 {path}：{error}") from error
    except AudioError as error:
        raise SystemExit(f"解析失败 {path}：{error}") from error


def _embed_one(service: CampplusEmbedder, path: str) -> AudioEmbedding:
    try:
        return service.embed(_read(path))
    except (AudioError, RuntimeError) as error:
        raise SystemExit(f"向量化失败 {path}：{error}") from error


def _describe(path: str, result: AudioEmbedding) -> str:
    return (
        f"{Path(path).name}  维度={result.dim}  "
        f"语音={result.speech_ms / 1000:.1f}s/{result.duration_ms / 1000:.1f}s  "
        f"片段={len(result.segments)}  设备={result.device}  用时={result.elapsed_ms}ms"
    )


def _payload(path: str, result: AudioEmbedding) -> dict:
    return {
        "filename": Path(path).name,
        "model": result.model,
        "dim": result.dim,
        "normalized": True,
        "embedding": [round(float(value), 6) for value in result.embedding],
        "duration_ms": result.duration_ms,
        "speech_ms": result.speech_ms,
        "segment_count": len(result.segments),
        "elapsed_ms": result.elapsed_ms,
        "device": result.device,
        "segments": [
            {
                "index": item.index,
                "start_ms": item.start_ms,
                "end_ms": item.end_ms,
                "speech_ms": item.speech_ms,
                "embedding": [round(float(value), 6) for value in item.embedding],
            }
            for item in result.segments
        ],
    }


def _save(directory: str, path: str, result: AudioEmbedding) -> None:
    target = Path(directory)
    target.mkdir(parents=True, exist_ok=True)
    stem = Path(path).stem or "audio"
    np.save(target / f"{stem}.npy", result.embedding)
    meta = _payload(path, result)
    meta.pop("embedding", None)
    meta.pop("segments", None)
    (target / f"{stem}.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"    已保存 {target / f'{stem}.npy'}")


def _print_help() -> None:
    print(
        "crispasrembed 命令行\n\n"
        "  python cli.py selftest                       纯数学自检（不需要模型）\n"
        "  python cli.py embed a.wav [--segments]       向量化，可多个文件\n"
        "  python cli.py verify a.wav b.wav             比较两段音频是否同一人\n\n"
        "子命令都接受模型参数：--model、--device、--no-vad、--max-chunk-ms 等；\n"
        "服务端请用 python server.py --help",
    )


def main(argv: list[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if not args or args[0] in {"-h", "--help", "help"}:
        _print_help()
        return 0
    handlers = {"embed": _embed_command, "verify": _verify_command, "selftest": _selftest_command}
    handler = handlers.get(args[0])
    if handler is None:
        print(f"未知子命令：{args[0]}\n", file=sys.stderr)
        _print_help()
        return 2
    return handler(args[1:])


if __name__ == "__main__":
    raise SystemExit(main())
