"""Single-request HTTP diagnostics for a local laboratory."""
from dataclasses import dataclass
from time import perf_counter
from urllib.parse import urlsplit
import httpx
import re


@dataclass
class HTTPResult:
    status: int | None
    latency_ms: float
    body_bytes_sent: int
    body_bytes_received: int
    error: str | None = None
    response_preview: str | None = None


class HTTPWorker:
    def __init__(self, timeout: float = 3.0, verify_ssl: bool = True):
        self.client = httpx.Client(timeout=timeout, verify=verify_ssl, follow_redirects=False, trust_env=False)

    def request(self, url: str, method: str = 'GET', payload: str = '', content_type: str = 'text/html', preview: bool = False, hostname: str = '') -> HTTPResult:
        target = urlsplit(url)
        if target.scheme not in ('http', 'https') or target.hostname not in ('127.0.0.1', '::1', '192.168.0.42') or target.username or target.password:
            raise ValueError('Destination is not an authorized local endpoint')
        if method not in ('GET', 'POST'):
            raise ValueError('Unsupported method')
        if content_type not in ('text/html', 'application/json'):
            raise ValueError('Unsupported content type')
        body = payload.encode('utf-8') if method == 'POST' else b''
        headers = {'Content-Type': content_type} if body else {}
        extensions = {}
        if hostname:
            if len(hostname) > 253 or not re.fullmatch(r"[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?", hostname):
                raise ValueError('Invalid hostname')
            default_port = 443 if target.scheme == 'https' else 80
            headers['Host'] = hostname if target.port in (None, default_port) else f'{hostname}:{target.port}'
            extensions['sni_hostname'] = hostname
        start = perf_counter()
        try:
            response = self.client.request(method, url, content=body, headers=headers, extensions=extensions)
            return HTTPResult(response.status_code, round((perf_counter()-start)*1000, 2), len(body), len(response.content), response_preview=response.content[:1024].decode('utf-8', errors='replace') if preview else None)
        except httpx.RequestError as exc:
            return HTTPResult(None, round((perf_counter()-start)*1000, 2), 0, 0, str(exc))

    def close(self):
        self.client.close()
