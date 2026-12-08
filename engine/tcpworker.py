"""Single-connection TCP diagnostics."""
import errno
import socket
from dataclasses import dataclass
from ipaddress import ip_address
from math import isfinite
from time import perf_counter


@dataclass
class TCPResult:
    ip: str
    port: int
    status: str
    latency_ms: float
    error: str | None = None


class TCPWorker:
    def __init__(self, timeout: float = 1.0):
        if not isfinite(timeout) or timeout <= 0:
            raise ValueError("Timeout must be positive and finite")
        self.timeout = timeout

    def connect(self, ip: str, port: int) -> TCPResult:
        address = ip_address(ip)
        if not isinstance(port, int) or isinstance(port, bool) or not 1 <= port <= 65535:
            raise ValueError("Invalid TCP port")

        family = socket.AF_INET6 if address.version == 6 else socket.AF_INET
        endpoint = (str(address), port)
        start = perf_counter()
        status = "open"
        error = None

        try:
            with socket.socket(family, socket.SOCK_STREAM) as sock:
                sock.settimeout(self.timeout)
                sock.connect(endpoint)
        except OSError as exc:
            error = str(exc)
            if isinstance(exc, TimeoutError) or exc.errno == errno.ETIMEDOUT:
                status = "timeout"
            elif exc.errno == errno.ECONNREFUSED:
                status = "refused"
            elif exc.errno in (errno.ENETUNREACH, errno.EHOSTUNREACH):
                status = "unreachable"
            else:
                status = "error"

        return TCPResult(
            str(address), port, status,
            round((perf_counter() - start) * 1000, 2),
            error,
        )
