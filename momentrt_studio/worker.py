"""Isolate interruptible Studio solves from the local HTTP server."""

from __future__ import annotations
import json
from multiprocessing.connection import Connection
from plotly.utils import PlotlyJSONEncoder
import momentrt_studio.studio


def run_simulation(*, channel: Connection) -> None:
    """Process serialized requests on an isolated worker until its parent closes.

    Parameters
    ----------
    channel : Connection
        Duplex pipe carrying one request at a time and progress or result frames.
    """
    with channel:
        while True:
            try:
                request = channel.recv()
            except EOFError:
                return
            try:
                result = momentrt_studio.studio.evaluate(**request, progress=lambda stage: channel.send_bytes(json.dumps({"stage": stage}).encode()))
                encoded = json.dumps({"result": result}, cls=PlotlyJSONEncoder).encode()
                del result
            except Exception as error:
                encoded = json.dumps({"error": str(error)}).encode()
            channel.send_bytes(encoded)
            del encoded
