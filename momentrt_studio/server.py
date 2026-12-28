"""Launch the loopback-only MomentRT Studio server."""

from __future__ import annotations
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import inspect
import json
import multiprocessing
from multiprocessing.connection import Connection
from typing import Any
from pathlib import Path
from threading import Lock
import webbrowser
from plotly.utils import PlotlyJSONEncoder
from plotly.offline import get_plotlyjs
import OptiFEM
import momentrt_studio.contacts
import momentrt_studio.studio
import momentrt_studio.worker


class StudioHandler(BaseHTTPRequestHandler):
    """Serve bundled resources and serialize local simulations."""

    assets = {
        "/": ("text/html", "index.html"),
        "/logo-dark.svg": ("image/svg+xml", "logo-dark.svg"),
        "/logo-light.svg": ("image/svg+xml", "logo-light.svg"),
        "/radiance.svg": ("image/svg+xml", "radiance.svg"),
        "/studio.css": ("text/css", "studio.css"),
        "/project-state.js": ("text/javascript", "project-state.js"),
        "/simulation-api.js": ("text/javascript", "simulation-api.js"),
        "/sections.js": ("text/javascript", "sections.js"),
        "/matrix.js": ("text/javascript", "matrix.js"),
        "/scientific-studio.js": ("text/javascript", "scientific-studio.js"),
        "/gallery-runs.js": ("text/javascript", "gallery-runs.js"),
        "/gallery-views.js": ("text/javascript", "gallery-views.js"),
        "/gallery.js": ("text/javascript", "gallery.js"),
        "/gallery-data.js": ("text/javascript", "gallery-data.js"),
        "/studio.js": ("text/javascript", "studio.js"),
        "/studies.js": ("text/javascript", "studies.js"),
        "/fibers.js": ("text/javascript", "fibers.js"),
        "/controls.js": ("text/javascript", "controls.js"),
        "/flagships.js": ("text/javascript", "flagships.js"),
        "/lab.js": ("text/javascript", "lab.js"),
        "/optimization.js": ("text/javascript", "optimization.js"),
        "/analysis.js": ("text/javascript", "analysis.js"),
        "/mesh-display.js": ("text/javascript", "mesh-display.js"),
        "/studio-renderer.js": ("text/javascript", "studio-renderer.js"),
        "/viewport.js": ("text/javascript", "viewport.js"),
    }
    computation = Lock()
    worker = None
    channel: Connection | None = None
    completed = 0

    @classmethod
    def close_worker(cls) -> None:
        """Release native allocations and stop interrupted transport jobs."""
        if cls.channel is not None:
            cls.channel.close()
            cls.channel = None
        if cls.worker is not None:
            if cls.worker.is_alive():
                cls.worker.terminate()
            cls.worker.join(timeout=2)
            if cls.worker.is_alive():
                cls.worker.kill()
                cls.worker.join()
            cls.worker.close()
            cls.worker = None
        cls.completed = 0

    def respond(self, *, payload: bytes, mime: str, status: int = 200) -> None:
        """Write a response with explicit content length.

        Parameters
        ----------
        payload : bytes
            Encoded response body.
        mime : str
            Media type.
        status : int
            HTTP status code.
        """
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self) -> None:
        """Serve the editor and local Plotly runtime."""
        if self.path == "/backends.json":
            devices = ["cpu", "direct"]
            if hasattr(OptiFEM, "available_backends"):
                devices.extend(["auto", *(name for name in OptiFEM.available_backends() if name != "cpu")])
            self.respond(payload=json.dumps(devices).encode(), mime="application/json")
        elif self.path == "/contacts.py":
            # The standalone export embeds the same constructors as the solver.
            self.respond(payload=inspect.getsource(momentrt_studio.contacts.build_contacts).encode(), mime="text/plain")
        elif self.path == "/plotly.js":
            self.respond(payload=get_plotlyjs().encode(), mime="text/javascript")
        elif self.path in self.assets:
            mime, filename = self.assets[self.path]
            self.respond(payload=(Path(__file__).parent / "assets" / filename).read_bytes(), mime=mime)
        else:
            self.send_error(404)

    def stream_solution(self, *, request: dict[str, Any]) -> None:
        """Stream a cancellable computation using the server's serialized worker.

        Parameters
        ----------
        request : dict
            Whitelisted evaluation arguments in Studio units.
        """
        self.send_response(200)
        self.send_header("Content-Type", "application/x-ndjson")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        cls = type(self)
        try:
            if cls.worker is None or not cls.worker.is_alive() or cls.completed >= 24:
                cls.close_worker()
                context = multiprocessing.get_context("spawn")
                cls.channel, child = context.Pipe()
                with child:
                    cls.worker = context.Process(target=momentrt_studio.worker.run_simulation, kwargs={"channel": child}, daemon=True)
                    cls.worker.start()
            assert cls.channel is not None
            cls.channel.send(request)
            while True:
                # A disconnected client interrupts native work on the next heartbeat.
                frame = cls.channel.recv_bytes() if cls.channel.poll(0.25) else b""
                self.wfile.write(frame + b"\n")
                if frame and not frame.startswith(b'{"stage":'):
                    cls.completed += 1
                    return
        except (EOFError, OSError):
            cls.close_worker()

    def do_POST(self) -> None:
        """Accept only same-origin JSON simulation requests."""
        host = f"127.0.0.1:{self.connection.getsockname()[1]}"
        if self.path != "/evaluate" or self.headers.get("Host") != host or self.headers.get("Origin") != "http://" + host or self.headers.get_content_type() != "application/json":
            self.send_error(403)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 32768:
                raise ValueError("Invalid project size.")
            request = json.loads(self.rfile.read(length))
            arguments = dict(
                project=request["project"],
                action=request["action"],
                detector=request.get("detector", "D1"),
                active_source=request.get("activeSource"),
                apertures=request.get("apertures"),
                reference=request.get("reference", False),
            )
            with self.computation:
                if request.get("stream") is True and request["action"] in ("solve", "matrix", "measure", "sensitivity", "design"):
                    self.stream_solution(request=arguments)
                    return
                result = momentrt_studio.studio.evaluate(**arguments)
                payload = json.dumps(result, cls=PlotlyJSONEncoder).encode()
        except Exception as error:
            self.respond(payload=json.dumps({"error": str(error)}).encode(), mime="application/json", status=400)
            return
        self.respond(payload=payload, mime="application/json")


def main() -> None:
    """Parse launch options and serve the local application until interrupted."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8050)
    parser.add_argument("--no-browser", action="store_true")
    arguments = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", arguments.port), StudioHandler) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"MomentRT Studio at {url}", flush=True)
        if not arguments.no_browser:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            StudioHandler.close_worker()
