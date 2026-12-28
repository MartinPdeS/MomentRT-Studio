"""Reproduce the solved example studies in the packaged local browser."""

from __future__ import annotations
import json
from pathlib import Path
import subprocess
import sys
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
server = subprocess.Popen([sys.executable, "-m", "momentrt_studio", "--port", "0", "--no-browser"], stdout=subprocess.PIPE, text=True)
try:
    url = server.stdout.readline().strip().removeprefix("MomentRT Studio at ")
    assert url.startswith("http://127.0.0.1:")
    snapshots = {}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--enable-unsafe-swiftshader"])
        page = browser.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url)
        page.locator("#libraryModes").get_by_text("Studies", exact=True).click()
        for card in page.locator(".model").all():
            card.click()
            page.click("#startStudy")
            page.wait_for_function("!current.study.running", timeout=600000)
            name, rows, expected = page.evaluate("[current.model.name,current.study.rows,current.study.samples.length]")
            assert len(rows) == expected > 0 and all(r["valid"] for r in rows), name
            assert not errors, errors
            snapshots[name] = rows
            print(name, len(rows), flush=True)
            page.click("#back")
        browser.close()
    entries = json.loads((root / "examples/catalog.json").read_text())
    payload = {e["model"]["name"]: dict(model=e["model"], study=e["study"], rows=snapshots[e["model"]["name"]]) for e in entries if "study" in e}
    (root / "frontend/src/gallery-runs.js").write_text("const savedRuns = " + json.dumps(payload, separators=(",", ":"), allow_nan=False) + ";\n")
finally:
    server.terminate()
    server.wait(timeout=10)
