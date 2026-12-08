import unittest
import tempfile
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from engine import main_async


class ControllerTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(main_async.app)

    def test_health(self):
        self.assertEqual(self.client.get("/health").json(),
                         {"status": "ok", "engine": "async"})

    def test_invalid_destination(self):
        response = self.client.post("/diagnostic", json={
            "url": "http://127.0.0.1:9999/"
        })
        self.assertEqual(response.status_code, 400)

    def test_invalid_timeout(self):
        self.assertEqual(self.client.post("/diagnostic", json={
            "timeout": 10
        }).status_code, 422)

    def test_missing_authorization(self):
        with patch.object(main_async, "AUTHORIZED_DESTINATIONS", frozenset()):
            self.assertEqual(self.client.post("/diagnostic", json={
                "url": "http://127.0.0.1:8888/"
            }).status_code, 400)

    def test_configuration_loading(self):
        cases = [
            ("{", frozenset()),
            ("{}", frozenset()),
            ('{"diagnostics":{"authorized_destinations":["invalid"]}}', frozenset()),
            ('{"diagnostics":{"authorized_destinations":["127.0.0.1"]}}', frozenset({"127.0.0.1"})),
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "config.json"
            with patch.object(main_async, "CONFIG_PATH", path):
                self.assertEqual(main_async.load_local_destinations(), frozenset())
                for content, expected in cases:
                    with self.subTest(content=content):
                        path.write_text(content, encoding="utf-8")
                        self.assertEqual(main_async.load_local_destinations(), expected)

    def test_resolve_authorized_localhost(self):
        with patch.object(main_async, "AUTHORIZED_DESTINATIONS",
                          frozenset({"127.0.0.1"})):
            response = self.client.post("/resolve", json={"hostname": "localhost"})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), {
                "hostname": "localhost", "addresses": ["127.0.0.1"]
            })

    def test_resolve_without_authorization(self):
        with patch.object(main_async, "AUTHORIZED_DESTINATIONS", frozenset()):
            response = self.client.post("/resolve", json={"hostname": "localhost"})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["addresses"], [])

    def test_invalid_hostname(self):
        self.assertEqual(self.client.post("/resolve", json={
            "hostname": "example.com"
        }).status_code, 400)


if __name__ == "__main__":
    unittest.main()
