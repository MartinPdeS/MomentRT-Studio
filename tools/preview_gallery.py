"""Render native 3D model and solution previews from the local Studio server."""

from __future__ import annotations
import json
from pathlib import Path
import subprocess
import sys
from playwright.sync_api import sync_playwright
from momentrt_studio.studio import evaluate


root = Path(__file__).resolve().parents[1]
server = subprocess.Popen([sys.executable, "-m", "momentrt_studio", "--port", "0", "--no-browser"], stdout=subprocess.PIPE, text=True)
shots = {}
try:
    url = server.stdout.readline().strip().removeprefix("MomentRT Studio at ")
    assert url.startswith("http://127.0.0.1:")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 1200, "height": 740})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url)
        for entry in json.loads((root / "examples/catalog.json").read_text()):
            model = entry["model"]
            name = model["name"]
            page.evaluate("model=>openProject(model)", model)
            page.evaluate("document.getElementById('views').style.cssText='height:360px;flex:none;width:700px;'")
            pair = {}
            for mode in ("geometry", "solution"):
                if mode == "solution":
                    data = evaluate(project={**model, "view": "volume"}, action="solve")
                    grid = {k: data["grid"][k] for k in ("values", "shape", "nodalMinimum")}
                    page.evaluate(
                        """grid=>{
                      current.view="solve";
                      current.result={grid};
                      scene.show(current,grid);
                    }""",
                        grid,
                    )
                page.wait_for_function("scene.tab===current && scene.canvas.width>0")
                page.wait_for_timeout(80)
                pair[mode] = page.evaluate("""() => {
                  scene.draw();
                  const source=scene.canvas;
                  const t=document.createElement("canvas");
                  t.width=560;t.height=290;
                  const c=t.getContext("2d");
                  c.fillStyle="#10161e";c.fillRect(0,0,t.width,t.height);
                  const h=source.height*.97,w=h*t.width/t.height;
                  for (const layer of [scene.volume, source]){
                    if (!layer.hidden && layer.width>0) c.drawImage(layer,(layer.width-w)/2,(layer.height-h)/2,w,h,0,0,t.width,t.height);
                  }
                  const data=c.getImageData(0,0,t.width,t.height).data;
                  if(!data.some((v,i)=>i%4!==3 && v>100))throw Error("Empty viewport");
                  return t.toDataURL("image/webp",.93);
                }""")
            assert not errors, errors
            shots[name] = dict(model=model, **pair)
            page.evaluate("document.querySelector('#tabs .row button:last-child').click()")
            print(name, flush=True)
        browser.close()
    (root / "frontend/src/gallery-views.js").write_text("const galleryViews = " + json.dumps(shots, separators=(",", ":"), allow_nan=False) + ";\n")
finally:
    server.terminate()
    server.wait(timeout=10)
