"""Experimental loopback-only async diagnostic controller."""
import asyncio
import socket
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


class ResolveRequest(BaseModel):
    hostname: str = Field(min_length=1, max_length=253)


@app.post("/resolve")
async def resolve(request: ResolveRequest):
    hostname = request.hostname.strip().lower()
    if hostname != "localhost":
        raise HTTPException(400, "Prototype supports localhost only")
    if lock.locked():
        raise HTTPException(429, "Another operation is running")
    async with lock:
        try:
            records = await asyncio.get_running_loop().getaddrinfo(
                hostname, None, type=socket.SOCK_STREAM
            )
        except socket.gaierror as exc:
            raise HTTPException(404, "Hostname resolution failed") from exc
        return {"hostname": hostname, "addresses": sorted({
            r[4][0] for r in records if r[4][0] in ("127.0.0.1", "::1")
        })}


@app.post("/diagnostic")
async def diagnostic(request: DiagnosticRequest):
    global last_request
    if request.url not in ("http://127.0.0.1:8888/", "https://127.0.0.1:8889/") or request.hostname.lower() not in ("", "localhost"):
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
                hostname=request.hostname,
            )
        finally:
            await worker.close()
