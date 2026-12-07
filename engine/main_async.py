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
    url: str = Field(default="http://127.0.0.1:8888/", max_length=2048)
    hostname: str = Field(default="", max_length=253)
    verify_ssl: bool = True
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
    if request.url != "http://127.0.0.1:8888/" or request.hostname:
        raise HTTPException(400, "Prototype requires the local test endpoint")
    if lock.locked():
        raise HTTPException(429, "Diagnostic already running")
    async with lock:
        if monotonic() - last_request < 1:
            raise HTTPException(429, "Wait before another diagnostic")
        last_request = monotonic()
        worker = AsyncHTTPWorker(timeout=request.timeout, verify_ssl=request.verify_ssl)
        try:
            return await worker.request(
                request.url,
                method=request.method,
                payload=request.payload,
                content_type=request.content_type,
                preview=request.preview,
            )
        finally:
            await worker.close()
