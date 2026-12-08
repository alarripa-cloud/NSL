import asyncio
import shutil
import ssl
import subprocess
import tempfile
import unittest
from pathlib import Path

from engine.httpworker_async import AsyncHTTPWorker


@unittest.skipUnless(shutil.which("openssl"), "OpenSSL required")
class TLSIntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def test_tls_sni(self):
        with tempfile.TemporaryDirectory() as directory:
            cert = Path(directory) / "cert.pem"
            key = Path(directory) / "key.pem"
            await asyncio.to_thread(
                subprocess.run,
                ["openssl", "req", "-x509", "-newkey", "rsa:2048",
                 "-nodes", "-keyout", str(key), "-out", str(cert),
                 "-days", "1", "-subj", "/CN=localhost",
                 "-addext", "subjectAltName=DNS:localhost"],
                check=True, capture_output=True,
            )
            observed = []
            server_context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            server_context.load_cert_chain(cert, key)
            server_context.set_servername_callback(
                lambda sock, name, context: observed.append(name)
            )

            async def handle(reader, writer):
                try:
                    await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 3)
                    writer.write(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n"
                                 b"Connection: close\r\n\r\nOK")
                    await writer.drain()
                finally:
                    writer.close()
                    await writer.wait_closed()

            server = await asyncio.start_server(
                handle, "127.0.0.1", 0, ssl=server_context
            )
            async with server:
                port = server.sockets[0].getsockname()[1]
                context = ssl.create_default_context(cafile=str(cert))
                worker = AsyncHTTPWorker(verify_ssl=context)
                try:
                    result = await worker.request(
                        f"https://127.0.0.1:{port}/", hostname="localhost"
                    )
                    self.assertIsNone(result.error)
                    self.assertEqual(result.status, 200)
                    self.assertEqual(observed, ["localhost"])
                finally:
                    await worker.close()


if __name__ == "__main__":
    unittest.main()
