"""Single-request HTTP diagnostics for a local laboratory."""
from dataclasses import dataclass
from time import perf_counter
from urllib.parse import urlsplit
import httpx


@dataclass
class HTTPResult:
    status: int | None
    latency_ms: float
    body_bytes_sent: int
    body_bytes_received: int
    error: str | None = None


class HTTPWorker:
    def __init__(self, timeout: float = 3.0):
        self.client = httpx.Client(timeout=timeout, follow_redirects=False, trust_env=False)

    def request(self, url: str, method: str = 'GET', payload: str = '', content_type: str = 'text/html') -> HTTPResult:
        target = urlsplit(url)
        if target.scheme not in ('http', 'https') or target.hostname not in ('127.0.0.1', '::1') or target.username or target.password:
            raise ValueError('V1 prototype requires a loopback endpoint')
        if method not in ('GET', 'POST'):
            raise ValueError('Unsupported method')
        if content_type not in ('text/html', 'application/json'):
            raise ValueError('Unsupported content type')
        body = payload.encode('utf-8') if method == 'POST' else b''
        headers = {'Content-Type': content_type} if body else {}
        start = perf_counter()
        try:
            response = self.client.request(method, url, content=body, headers=headers)
            return HTTPResult(response.status_code, (perf_counter()-start)*1000, len(body), len(response.content))
        except httpx.RequestError as exc:
            return HTTPResult(None, (perf_counter()-start)*1000, 0, 0, str(exc))

    def close(self):
        self.client.close()
