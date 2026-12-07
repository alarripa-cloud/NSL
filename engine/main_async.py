"""Experimental loopback-only async diagnostic controller."""
import asyncio
from time import monotonic

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from typing import Literal

from .httpworker_async import AsyncHTTPWorker

app = FastAPI(title="NSL Async Prototype")
lock = asyncio.Lock()
last_request = float("-inf")


class DiagnosticRequest(BaseModel):
    method: Literal["GET", "POST"] = "GET"
    payload: str = Field(default="", max_length=4096)
    content_type: Literal["text/html", "application/json"] = "text/html"
    preview: bool = False
    timeout: float = Field(default=3.0, ge=0.1, le=5.0)


@app.get("/health")
async def health():
    return {"status": "ok", "engine": "async"}


@app.post("/diagnostic")
async def diagnostic(request: DiagnosticRequest):
    global last_request
    if lock.locked():
        raise HTTPException(429, "Diagnostic already running")
    async with lock:
        if monotonic() - last_request < 1:
            raise HTTPException(429, "Wait before another diagnostic")
        last_request = monotonic()
        worker = AsyncHTTPWorker(timeout=request.timeout)
        try:
            return await worker.request(
                "http://127.0.0.1:8888/",
                method=request.method,
                payload=request.payload,
                content_type=request.content_type,
                preview=request.preview,
            )
        finally:
            await worker.close()
