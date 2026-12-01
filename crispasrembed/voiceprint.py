"""声纹向量工具：单位化、加权平均、余弦相似度与 Float32 字节编解码。

与仓内 `service/voiceprint.ts` 刻意保持同一套口径——两边算出来的相似度必须能互相
解释，因此规则完全一致：

  1. 比较前统一单位化，余弦相似度退化成点积，跨维度也能直接算；
  2. 同一人的多段样本按权重（这里用语音时长）平均后再单位化；
  3. 合并新样本时按已有样本数加权，一次噪声大的录音不会把模板带偏。

`encode_float32_le` / `decode_float32_le` 对应 SQLite 里 `voiceprints.embedding`
那个 BLOB，两边可以直接互换，不必走 JSON 中转。
"""

from __future__ import annotations

import numpy as np

"""零向量判定阈值：小于它视为没有方向。"""
EPS = 1e-12


def normalize(values) -> np.ndarray | None:
    """单位化；空向量、含非有限值或范数为零时返回 None。"""
    vector = np.asarray(values, dtype=np.float32).reshape(-1)
    if vector.size == 0 or not np.all(np.isfinite(vector)):
        return None
    norm = float(np.linalg.norm(vector.astype(np.float64)))
    if not np.isfinite(norm) or norm <= EPS:
        return None
    return (vector.astype(np.float64) / norm).astype(np.float32)


def average(vectors, weights=None) -> np.ndarray | None:
    """多段向量加权平均后单位化；维度不一致的样本被丢弃，权重非正的样本跳过。

    `weights` 与 `vectors` 按下标对应；不传则等权。
    """
    pairs: list[tuple[np.ndarray, float]] = []
    for index, value in enumerate(vectors):
        vector = np.asarray(value, dtype=np.float32).reshape(-1)
        if vector.size == 0:
            continue
        weight = 1.0
        if weights is not None:
            weight = float(weights[index]) if index < len(weights) else 1.0
        if not np.isfinite(weight) or weight <= 0:
            continue
        pairs.append((vector, weight))
    if not pairs:
        return None

    dim = pairs[0][0].size
    total = np.zeros(dim, dtype=np.float64)
    weight_sum = 0.0
    for vector, weight in pairs:
        if vector.size != dim:
            continue
        total += vector.astype(np.float64) * weight
        weight_sum += weight
    if weight_sum <= 0:
        return None
    return normalize(total / weight_sum)


def merge(base, base_samples: int, sample) -> np.ndarray | None:
    """把新样本并进已有模板：按样本数加权（同 `service/voiceprint.ts` 的 mergeEmbedding）。"""
    unit = normalize(sample)
    if unit is None:
        return normalize(base) if base is not None else None
    if base is None or base_samples <= 0:
        return unit
    normalized_base = normalize(base)
    if normalized_base is None or normalized_base.size != unit.size:
        return unit
    weight = float(base_samples)
    merged = (normalized_base.astype(np.float64) * weight + unit.astype(np.float64)) / (weight + 1.0)
    return normalize(merged)


def cosine(a, b) -> float:
    """余弦相似度：输入应为单位向量；维度不一致时按较短的算（与 TS 侧一致）。"""
    first = np.asarray(a, dtype=np.float64).reshape(-1)
    second = np.asarray(b, dtype=np.float64).reshape(-1)
    length = int(min(first.size, second.size))
    if length == 0:
        return 0.0
    value = float(np.dot(first[:length], second[:length]))
    return value if np.isfinite(value) else 0.0


def encode_float32_le(values) -> bytes:
    """浮点数组 → Float32 小端字节（SQLite BLOB 用的就是这一串）。"""
    return np.asarray(values, dtype="<f4").reshape(-1).tobytes()


def decode_float32_le(blob) -> np.ndarray | None:
    """Float32 小端字节 → 浮点数组；长度不是 4 的倍数、为空或全零时返回 None。"""
    if not blob or len(blob) % 4 != 0:
        return None
    vector = np.frombuffer(bytes(blob), dtype="<f4").astype(np.float32)
    if vector.size == 0 or not np.any(vector) or not np.all(np.isfinite(vector)):
        return None
    return vector
