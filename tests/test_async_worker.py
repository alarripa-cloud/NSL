import unittest

import httpx

from engine.httpworker_async import AsyncHTTPWorker


class WorkerTests(unittest.IsolatedAsyncioTestCase):
    async def make_worker(self, handler):
        worker = AsyncHTTPWorker()
        await worker.close()
        worker.client = httpx.AsyncClient(
            transport=httpx.MockTransport(handler),
            follow_redirects=False, trust_env=False,
        )
        self.addAsyncCleanup(worker.close)
        return worker

    async def test_get_preview(self):
        def handler(request):
            self.assertEqual(request.method, "GET")
            self.assertEqual(request.content, b"")
            return httpx.Response(200, text="hello")
        worker = await self.make_worker(handler)
        result = await worker.request("http://127.0.0.1:8888/", preview=True)
        self.assertEqual(result.status, 200)
        self.assertEqual(result.body_bytes_received, 5)
        self.assertEqual(result.response_preview, "hello")
        self.assertIsNone(result.error)

    async def test_post_json(self):
        def handler(request):
            self.assertEqual(request.method, "POST")
            self.assertEqual(request.headers["content-type"], "application/json")
            self.assertEqual(request.content, b'{"ok":true}')
            return httpx.Response(201)
        worker = await self.make_worker(handler)
        result = await worker.request("http://127.0.0.1:8888/",
                                      method="POST", payload='{"ok":true}',
                                      content_type="application/json")
        self.assertEqual(result.status, 201)
        self.assertEqual(result.body_bytes_sent, 11)
        self.assertIsNone(result.response_preview)

    async def test_binary_preview(self):
        worker = await self.make_worker(lambda request: httpx.Response(
            200, content=b"GIF", headers={"content-type": "image/gif"}))
        result = await worker.request("http://127.0.0.1:8888/", preview=True)
        self.assertEqual(result.response_preview, "Binary or unknown content (3 bytes)")

    async def test_transport_error(self):
        def handler(request):
            raise httpx.ConnectError("Connection failed", request=request)
        worker = await self.make_worker(handler)
        result = await worker.request("http://127.0.0.1:8888/")
        self.assertIsNone(result.status)
        self.assertEqual(result.error, "Connection failed")

    async def test_host_and_sni_parameters(self):
        def handler(request):
            self.assertEqual(request.headers["host"], "localhost:8889")
            self.assertEqual(request.extensions["sni_hostname"], "localhost")
            return httpx.Response(200)
        worker = await self.make_worker(handler)
        result = await worker.request("https://127.0.0.1:8889/",
                                      hostname="localhost")
        self.assertEqual(result.status, 200)


if __name__ == "__main__":
    unittest.main()
