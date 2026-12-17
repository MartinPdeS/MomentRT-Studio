"""Integration checks for the installed application's loopback server."""

from __future__ import annotations
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
import json
from threading import Thread
from momentrt_studio.server import StudioHandler


def test_local_routes() -> None:
    """Check bundled assets, origin enforcement and the JSON error format."""
    with ThreadingHTTPServer(("127.0.0.1", 0), StudioHandler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        connection = HTTPConnection("127.0.0.1", server.server_port, timeout=10)
        try:
            for path, (mime, _) in StudioHandler.assets.items():
                connection.request("GET", path)
                response = connection.getresponse()
                assert response.status == 200
                assert response.headers.get_content_type() == mime
                assert response.read()

            connection.request("GET", "/backends.json")
            devices = json.loads(connection.getresponse().read())
            assert {"cpu", "direct"} <= set(devices)
            assert len(devices) == len(set(devices))
            connection.request("GET", "/contacts.py")
            response = connection.getresponse()
            assert response.status == 200
            assert response.read().startswith(b"def build_contacts(")

            headers = {"Content-Type": "application/json", "Origin": "https://example.org"}
            connection.request("POST", "/evaluate", body=b"{}", headers=headers)
            response = connection.getresponse()
            assert response.status == 403
            response.read()

            headers["Origin"] = f"http://127.0.0.1:{server.server_port}"
            connection.request("POST", "/evaluate", body=b"{}", headers=headers)
            response = connection.getresponse()
            assert response.status == 400
            assert "error" in json.loads(response.read())
        finally:
            connection.close()
            server.shutdown()
            thread.join()
