"""NSL local diagnostics controller."""
import socket
import re
import json
from pathlib import Path
from ipaddress import ip_address
from threading import Lock
from time import monotonic

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from typing import Annotated, Literal
from urllib.parse import urlsplit
import httpx
from dataclasses import asdict

from .httpworker import HTTPWorker
from .tcpworker import TCPWorker

app = FastAPI(title="NSL")
lock = Lock()
last_request = float("-inf")
CONFIG_PATH = Path(__file__).resolve().parents[1] / "config" / "config.json"

def load_destinations():
    if not CONFIG_PATH.exists():
        return frozenset()
    with CONFIG_PATH.open(encoding="utf-8") as config_file:
        entries = json.load(config_file)["diagnostics"]["authorized_destinations"]
    if not isinstance(entries, list):
        raise ValueError("authorized_destinations must be a list of IP addresses")
    return frozenset(str(ip_address(entry)) for entry in entries)

AUTHORIZED_DESTINATIONS = load_destinations()


class DiagnosticRequest(BaseModel):
    url: str = Field(max_length=2048)
    hostname: str = Field(default='', max_length=253)
    method: Literal["GET", "POST"] = "GET"
    payload: str = Field(default="", max_length=4096)
    content_type: Literal["text/html", "application/json"] = "text/html"
    verify_ssl: bool = True
    preview: bool = False
    timeout: float = Field(default=3.0, ge=0.1, le=5.0)


@app.get("/health")
def health():
    return {"status": "ok"}


class ResolveRequest(BaseModel):
    hostname: str = Field(min_length=1, max_length=253)


@app.post("/resolve")
def resolve(request: ResolveRequest):
    hostname = request.hostname.strip()
    if not re.fullmatch(r"[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9.])?", hostname):
        raise HTTPException(400, "Invalid hostname")
    if not lock.acquire(blocking=False):
        raise HTTPException(429, "Another operation is running")
    try:
        try:
            records = socket.getaddrinfo(hostname, None, type=socket.SOCK_STREAM)
        except socket.gaierror as exc:
            raise HTTPException(404, "Hostname resolution failed") from exc
        return {"hostname": hostname, "addresses": sorted({r[4][0] for r in records})}
    finally:
        lock.release()


@app.post("/diagnostic")
def diagnostic(request: DiagnosticRequest):
    global last_request
    try:
        target = httpx.URL(request.url)
        parsed = urlsplit(request.url)
        if (target.scheme not in ('http', 'https') or str(ip_address(target.host)) not in AUTHORIZED_DESTINATIONS
                or parsed.hostname != target.host or parsed.username is not None or parsed.password is not None):
            raise ValueError('Destination not permitted')
    except (ValueError, httpx.InvalidURL) as exc:
        raise HTTPException(400, str(exc)) from exc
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
                request.payload, request.content_type, preview=request.preview, hostname=request.hostname
            )
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        finally:
            worker.close()
    finally:
        lock.release()

Port = Annotated[int, Field(ge=1, le=65535, strict=True)]


class TCPDiagnosticRequest(BaseModel):
    ip: str = Field(max_length=128)
    ports: list[Port] = Field(min_length=1, max_length=100)
    timeout: float = Field(default=1.0, ge=0.1, le=5.0)

@app.post("/tcp/diagnostic")
def tcp_diagnostic(request: TCPDiagnosticRequest):
    global last_request
    try:
        destination = str(ip_address(request.ip))
        if destination not in AUTHORIZED_DESTINATIONS:
            raise ValueError("Destination not permitted")
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc

    ports = list(dict.fromkeys(request.ports))  # dedupe, keep order

    if not lock.acquire(blocking=False):
        raise HTTPException(429, "Diagnostic already running")
    try:
        if monotonic() - last_request < 1:
            raise HTTPException(429, "Wait before another diagnostic")
        last_request = monotonic()
        worker = TCPWorker(timeout=request.timeout)
        try:
            results = [asdict(worker.connect(destination, port)) for port in ports]
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        return {"ip": destination, "count": len(results), "results": results}
    finally:
        last_request = monotonic()  # cooldown starts when the scan finishes
        lock.release()


class TCPSelectionRequest(BaseModel):
    ip: str = Field(max_length=128)
    ports: list[Annotated[int, Field(strict=True)]] = Field(min_length=1, max_length=100)


@app.post("/tcp/validate")
def tcp_validate(request: TCPSelectionRequest):
    """Validate a proposed selection without opening connections."""
    try:
        destination = str(ip_address(request.ip))
        if destination not in AUTHORIZED_DESTINATIONS:
            raise ValueError("Destination not permitted")
        if any(not 1 <= port <= 65535 for port in request.ports):
            raise ValueError("Invalid TCP port")
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc

    ports = list(dict.fromkeys(request.ports))
    return {"ip": destination, "ports": ports, "count": len(ports)}
