"""NSL local diagnostics controller."""
from threading import Lock
from time import monotonic

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from typing import Literal

from .httpworker import HTTPWorker

app = FastAPI(title="NSL")
lock = Lock()
last_request = float("-inf")


class DiagnosticRequest(BaseModel):
    url: str = Field(max_length=2048)
    method: Literal["GET", "POST"] = "GET"
    payload: str = Field(default="", max_length=4096)
    content_type: Literal["text/html", "application/json"] = "text/html"
    verify_ssl: bool = True
    preview: bool = False
    timeout: float = Field(default=3.0, ge=0.1, le=5.0)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/diagnostic")
def diagnostic(request: DiagnosticRequest):
    global last_request
    if not lock.acquire(blocking=False):
        raise HTTPException(429, "Diagnostic already running")
    try:
        if monotonic() - last_request < 1:
            raise HTTPException(429, "Wait before another diagnostic")
        last_request = monotonic()
        worker = HTTPWorker(timeout=request.timeout, verify_ssl=request.verify_ssl)
        try:
            return worker.request(
                request.url, request.method,
                request.payload, request.content_type, preview=request.preview
            )
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        finally:
            worker.close()
    finally:
        lock.release()
