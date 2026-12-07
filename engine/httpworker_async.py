"""Experimental single-request asynchronous loopback diagnostic."""
import asyncio
from time import perf_counter
from urllib.parse import urlsplit

import httpx

from dataclasses import dataclass


@dataclass
class HTTPResult:
    status: int | None
    latency_ms: float
    body_bytes_sent: int
    body_bytes_received: int
    error: str | None = None
    response_preview: str | None = None
    response_content_type: str | None = None


class AsyncHTTPWorker:
    def __init__(self, timeout: float = 3.0, verify_ssl: bool = True):
        self.client = httpx.AsyncClient(
            timeout=timeout, verify=verify_ssl,
            follow_redirects=False, trust_env=False,
        )
        self._lock = asyncio.Lock()

    async def request(self, url: str, method: str = "GET",
                      payload: str = "", content_type: str = "text/html",
                      preview: bool = False, hostname: str = "") -> HTTPResult:
        target = urlsplit(url)
        if (target.scheme not in ("http", "https")
                or target.hostname not in ("127.0.0.1", "::1")
                or target.username is not None or target.password is not None):
            raise ValueError("Prototype requires a loopback endpoint")
        if method not in ("GET", "POST"):
            raise ValueError("Unsupported method")
        if content_type not in ("text/html", "application/json"):
            raise ValueError("Unsupported content type")
        body = payload.encode("utf-8") if method == "POST" else b""
        headers = {"Content-Type": content_type} if body else {}
        extensions = {}
        if hostname:
            if hostname.lower() != "localhost":
                raise ValueError("Prototype supports only localhost as hostname")
            default_port = 443 if target.scheme == "https" else 80
            headers["Host"] = hostname if target.port in (None, default_port) else f"{hostname}:{target.port}"
            extensions["sni_hostname"] = hostname
        async with self._lock:
            start = perf_counter()
            try:
                response = await self.client.request(
                    method, url, content=body, headers=headers, extensions=extensions
                )
                response_type = response.headers.get("content-type")
                media = (response_type or "").split(";", 1)[0].strip().lower()
                is_text = (media.startswith("text/") or
                           media in ("application/json", "application/xml",
                                     "application/javascript") or
                           media.endswith(("+json", "+xml")))
                response_preview = None
                if preview:
                    if is_text:
                        response_preview = response.content[:1024].decode(
                            response.encoding or "utf-8", errors="replace")
                    else:
                        response_preview = (
                            f"Binary or unknown content ({len(response.content)} bytes)"
                        )
                return HTTPResult(
                    response.status_code,
                    round((perf_counter() - start) * 1000, 2),
                    len(body), len(response.content),
                    response_preview=response_preview,
                    response_content_type=response_type,
                )
            except httpx.RequestError as exc:
                return HTTPResult(
                    None, round((perf_counter() - start) * 1000, 2),
                    0, 0, str(exc),
                )

    async def close(self):
        await self.client.aclose()
