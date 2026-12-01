"""crispasrembed 的 HTTP 服务：音频 → 声纹向量。

接口一览（字段含义见 README）：

    GET  /health                     健康检查：模型、维度、设备、统计
    GET  /v1/models                  模型清单（面板里「模型名称」就填这个 id）
    POST /v1/audio/embeddings        单文件向量化（可切片、可带分段向量）
    POST /v1/audio/embeddings/batch  多文件向量化（单个文件失败不影响其它）
    POST /v1/audio/embeddings/verify 两段音频比相似度（标定阈值用）

几个刻意的取舍：

  - 模型只在进程内加载一次，多进程会各占一份内存，因此固定 workers=1；
  - 加载放在后台线程，健康检查立刻可用；请求会等加载完成（可配超时）而不是直接失败；
  - 向量一律单位化后返回，与 `service/voiceprint.ts` 的口径一致。
"""

from __future__ import annotations

import logging
import os
import secrets
import time
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from audio_io import TARGET_RATE, AudioError, decode, slice_samples
from embedder import AudioEmbedding, CampplusEmbedder
from settings import Settings, apply_environment, from_args
from voiceprint import cosine

LOG = logging.getLogger("crispasrembed.server")

SERVICE_NAME = "crispasrembed"
VERSION = "0.1.0"

_TRUE = {"1", "true", "yes", "on"}
_FALSE = {"0", "false", "no", "off"}


def as_bool(value: str | None, default: bool = False) -> bool:
    """表单里的布尔值：认常见的几种写法，认不出来就用默认值。"""
    if value is None:
        return default
    text = value.strip().lower()
    if text in _TRUE:
        return True
    if text in _FALSE:
        return False
    return default


def as_optional_bool(value: str | None) -> bool | None:
    """三态布尔：没传 / 认不出 → None（跟随服务配置）。"""
    if value is None:
        return None
    text = value.strip().lower()
    if text in _TRUE:
        return True
    if text in _FALSE:
        return False
    return None


def create_app(settings: Settings, embedder: CampplusEmbedder | None = None) -> FastAPI:
    """组装 FastAPI 应用；`embedder` 可注入，便于测试时换掉模型。"""
    service = embedder or CampplusEmbedder(settings)
    started_at = time.time()

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        service.load_async()
        LOG.info("模型在后台加载中，/health 可以看到状态")
        yield

    app = FastAPI(
        title=SERVICE_NAME,
        version=VERSION,
        description="基于 FunASR CAM++ 的音频向量化服务：只给声纹向量，不做文字转写",
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.embedder = service

    # ---------------- 内部工具 ----------------

    def require_service() -> CampplusEmbedder:
        """模型不可用时给出明确的 503，而不是把请求挂死。"""
        if service.state == "ready":
            return service
        if service.state == "loading" and service.wait_ready(settings.wait_load_ms):
            return service
        detail = service.error or ("模型正在加载，稍后重试" if service.state == "loading" else "模型不可用")
        raise HTTPException(status_code=503, detail=f"声纹模型不可用：{detail}", headers={"Retry-After": "10"})

    def check_size(data: bytes, filename: str) -> None:
        limit = settings.max_upload_mb * 1024 * 1024
        if len(data) > limit:
            raise HTTPException(status_code=413, detail=f"{filename or '音频'} 超过上传上限 {settings.max_upload_mb} MB")

    def prepare(data: bytes, filename: str, start_ms: float | None, end_ms: float | None):
        """字节流 → 16k 单声道采样点；返回 (采样点, 切片起点毫秒)。"""
        try:
            samples = decode(data, filename or "audio", TARGET_RATE)
            if start_ms is None and end_ms is None:
                return samples, 0
            offset_ms = int(round(max(0.0, float(start_ms or 0))))
            return slice_samples(samples, start_ms, end_ms, TARGET_RATE), offset_ms
        except AudioError as error:
            raise HTTPException(status_code=400, detail=str(error)) from error

    def run_embed(current: CampplusEmbedder, samples, use_vad: bool | None) -> AudioEmbedding:
        try:
            return current.embed(samples, use_vad=use_vad)
        except AudioError as error:
            raise HTTPException(status_code=400, detail=str(error)) from error
        except RuntimeError as error:
            raise HTTPException(status_code=502, detail=f"向量化失败：{error}") from error

    def payload_of(result: AudioEmbedding, *, include_segments: bool, offset_ms: int = 0, filename: str = "") -> dict:
        body: dict = {
            "object": "embedding",
            "filename": filename or None,
            "model": result.model,
            "dim": result.dim,
            "normalized": True,
            "embedding": [round(float(value), 6) for value in result.embedding],
            "duration_ms": result.duration_ms,
            "speech_ms": result.speech_ms,
            "segment_count": len(result.segments),
            "offset_ms": offset_ms,
            "elapsed_ms": result.elapsed_ms,
            "device": result.device,
        }
        if include_segments:
            body["segments"] = [
                {
                    "index": item.index,
                    "start_ms": item.start_ms + offset_ms,
                    "end_ms": item.end_ms + offset_ms,
                    "speech_ms": item.speech_ms,
                    "embedding": [round(float(value), 6) for value in item.embedding],
                }
                for item in result.segments
            ]
        return body

    def meta_of(filename: str, offset_ms: int, result: AudioEmbedding) -> dict:
        return {
            "filename": filename,
            "duration_ms": result.duration_ms,
            "speech_ms": result.speech_ms,
            "segment_count": len(result.segments),
            "offset_ms": offset_ms,
            "elapsed_ms": result.elapsed_ms,
            "device": result.device,
        }

    async def embed_upload(current: CampplusEmbedder, upload: UploadFile):
        """读一个上传文件并向量化（整段，不做切片）。"""
        name = upload.filename or "audio"
        data = await upload.read()
        check_size(data, name)
        samples, offset_ms = prepare(data, name, None, None)
        result = await run_in_threadpool(run_embed, current, samples, None)
        return name, offset_ms, result

    # ---------------- 接口 ----------------

    @app.get("/", include_in_schema=False)
    def root() -> dict:
        return {
            "service": SERVICE_NAME,
            "version": VERSION,
            "docs": "/docs",
            "endpoints": [
                "GET /health",
                "GET /v1/models",
                "POST /v1/audio/embeddings",
                "POST /v1/audio/embeddings/batch",
                "POST /v1/audio/embeddings/verify",
            ],
        }

    @app.get("/health", summary="健康检查")
    def health() -> dict:
        return {
            "service": SERVICE_NAME,
            "version": VERSION,
            "status": "ok" if service.state == "ready" else service.state,
            "uptime_ms": int((time.time() - started_at) * 1000),
            "pid": os.getpid(),
            "config": {
                "vad_enabled": settings.vad_enabled,
                "min_speech_ms": settings.min_speech_ms,
                "max_chunk_ms": settings.max_chunk_ms,
                "max_segments": settings.max_segments,
                "verify_threshold": settings.verify_threshold,
                "api_key_required": bool(settings.api_key),
            },
            **service.status(),
        }

    @app.get("/v1/models", summary="模型信息")
    def models() -> dict:
        return {
            "object": "list",
            "data": [
                {
                    "id": service.model_id,
                    "object": "model",
                    "kind": "speaker-embedding",
                    "framework": "funasr-campplus",
                    "dim": service.dim or None,
                    "state": service.state,
                }
            ],
        }

    @app.post("/v1/audio/embeddings", summary="单文件向量化")
    async def embeddings(
        file: UploadFile = File(..., description="音频文件；16kHz 单声道 WAV 最省事"),
        include_segments: str | None = Form(None, description="true 时额外返回每个语音片段的向量"),
        start_ms: float | None = Form(None, description="只算这一段（毫秒），配合 end_ms 做切片"),
        end_ms: float | None = Form(None, description="切片终点（毫秒），缺省到音频末尾"),
        vad: str | None = Form(None, description="false 时跳过 VAD，整段算一个向量"),
    ) -> JSONResponse:
        name = file.filename or "audio"
        data = await file.read()
        check_size(data, name)
        current = require_service()
        samples, offset_ms = prepare(data, name, start_ms, end_ms)
        result = await run_in_threadpool(run_embed, current, samples, as_optional_bool(vad))
        return JSONResponse(
            payload_of(
                result,
                include_segments=as_bool(include_segments),
                offset_ms=offset_ms,
                filename=name,
            )
        )

    @app.post("/v1/audio/embeddings/batch", summary="多文件向量化")
    async def embeddings_batch(
        files: list[UploadFile] = File(..., description="可重复出现的 files 字段"),
        include_segments: str | None = Form(None),
        vad: str | None = Form(None),
    ) -> JSONResponse:
        current = require_service()
        items: list[dict] = []
        for index, upload in enumerate(files):
            name = upload.filename or f"audio-{index}"
            entry: dict = {"index": index, "filename": name}
            try:
                data = await upload.read()
                check_size(data, name)
                samples, offset_ms = prepare(data, name, None, None)
                result = await run_in_threadpool(run_embed, current, samples, as_optional_bool(vad))
                entry.update(
                    payload_of(
                        result,
                        include_segments=as_bool(include_segments),
                        offset_ms=offset_ms,
                        filename=name,
                    )
                )
            except HTTPException as error:
                # 单个文件失败不该让整批失败：把原因写在这一条上，其余继续算
                entry["error"] = error.detail
            items.append(entry)
        return JSONResponse({"object": "list", "count": len(items), "model": current.model_id, "data": items})

    @app.post("/v1/audio/embeddings/verify", summary="比较两段音频是否同一人")
    async def verify(
        file1: UploadFile = File(...),
        file2: UploadFile = File(...),
        threshold: float | None = Form(None, description="判定阈值，缺省用服务配置"),
    ) -> JSONResponse:
        current = require_service()
        first_name, first_offset, first = await embed_upload(current, file1)
        second_name, second_offset, second = await embed_upload(current, file2)
        similarity = cosine(first.embedding, second.embedding)
        limit = settings.verify_threshold if threshold is None else min(1.0, max(0.0, float(threshold)))
        return JSONResponse(
            {
                "object": "similarity",
                "model": current.model_id,
                "dim": first.dim,
                "similarity": round(similarity, 4),
                "threshold": limit,
                "same": bool(similarity >= limit),
                "first": meta_of(first_name, first_offset, first),
                "second": meta_of(second_name, second_offset, second),
            }
        )

    # ---------------- 密钥与异常 ----------------

    if settings.api_key:
        public = {"/", "/health", "/docs", "/openapi.json", "/redoc"}

        @app.middleware("http")
        async def guard(request: Request, call_next):
            if request.url.path in public:
                return await call_next(request)
            supplied = request.headers.get("x-api-key", "").strip()
            if not supplied:
                header = request.headers.get("authorization", "")
                if header.lower().startswith("bearer "):
                    supplied = header[7:].strip()
            if not secrets.compare_digest(supplied, settings.api_key):
                return JSONResponse({"detail": "接口密钥不正确"}, status_code=401)
            return await call_next(request)

    @app.exception_handler(AudioError)
    async def handle_audio_error(_: Request, error: AudioError) -> JSONResponse:
        return JSONResponse({"detail": str(error)}, status_code=400)

    return app


def main(argv: list[str] | None = None) -> int:
    settings = from_args(argv)
    logging.basicConfig(
        level=getattr(logging, settings.log_level.upper(), logging.INFO),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    # 模型下载路径必须在 import funasr 之前生效，而 funasr 是加载模型时才导入的
    apply_environment(settings)

    LOG.info(
        "启动 %s v%s：http://%s:%d（device=%s，模型 %s，VAD %s）",
        SERVICE_NAME,
        VERSION,
        settings.host,
        settings.port,
        settings.device,
        settings.model,
        "开" if settings.vad_enabled else "关",
    )
    if settings.api_key:
        LOG.info("已启用接口密钥校验（/health 与文档页免校验）")

    # workers 固定 1：模型在进程内，多进程只会多占几份内存
    uvicorn.run(create_app(settings), host=settings.host, port=settings.port, log_level=settings.log_level, workers=1)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
