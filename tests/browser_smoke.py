"""Open the installed editor and solve a contact model on a free loopback port."""

from __future__ import annotations
import subprocess
import sys
from playwright.sync_api import sync_playwright

# Windows runners can redirect stdout through CP1252, which cannot encode
# the status bar's warning symbol. Keep the captured diagnostics in UTF-8.
sys.stdout.reconfigure(encoding="utf-8")

server = subprocess.Popen(
    [sys.executable, "-m", "momentrt_studio", "--port", "0", "--no-browser"],
    stdout=subprocess.PIPE,
    text=True,
)
try:
    url = server.stdout.readline().strip().removeprefix("MomentRT Studio at ")
    assert url.startswith("http://127.0.0.1:"), url
    with sync_playwright() as runtime:
        browser = runtime.chromium.launch(args=["--enable-unsafe-swiftshader"])
        page = browser.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url)
        page.locator("#filters").get_by_text("Inclusions", exact=True).click()
        page.locator(".model").filter(has_text="Two contrasts").click()
        page.locator("#sections").get_by_text("Solver", exact=True).click()
        assert page.input_value("[data-setting=compute] select") == "cpu"
        assert page.input_value("[data-setting=workers] input") == "6"
        page.locator(".computeGuide summary").click()
        assert page.locator(".computeSample").is_visible()
        page.evaluate("devicesReady")
        for option in ("metal", "cuda", "auto"):
            assert page.locator(f"[data-setting=compute] option[value={option}]").evaluate("(entry) => entry.disabled === !supportedDevices.includes(entry.value)"), option
        if page.evaluate("supportedDevices.includes('auto')"):
            page.select_option("[data-setting=compute] select", "auto")
        page.fill("[data-setting=workers] input", "2")
        page.keyboard.press("Enter")
        assert page.input_value("[data-setting=workers] input") == "2"
        page.locator("#sections").get_by_text("Inclusions", exact=True).click()
        assert page.input_value("#inclusionShape") == "Sphere"
        page.locator(".objectRow").get_by_text("Inclusion 2").click()
        assert page.locator(".coordinates .quantity span").all_text_contents() == ["mm"] * 6
        assert page.locator("[data-setting=absorption] .quantity span").inner_text() == "mm⁻¹"
        assert page.input_value("#inclusionShape") == "Box"
        page.keyboard.down("Delete")
        page.keyboard.down("Delete")
        page.keyboard.up("Delete")
        assert page.locator(".objectRow").count() == 1
        assert page.input_value("#inclusionShape") == "Sphere"
        page.click("#undo")
        page.locator(".objectRow").get_by_text("Inclusion 2").click()
        page.keyboard.press("Backspace")
        assert page.locator(".objectRow").count() == 1
        page.click("#undo")
        page.locator(".objectRow").get_by_text("Inclusion 2").click()
        page.select_option("#inclusionShape", "Sphere")
        assert page.locator("[data-setting=radius] input").input_value() == "0.55"
        page.click("#undo")
        assert page.input_value("#inclusionShape") == "Box"
        page.locator("#sections").get_by_text("Mesh", exact=True).click()
        assert not page.locator("[data-setting=meshType]").count()
        assert page.locator("[data-setting=step] .quantity span").inner_text() == "mm"
        assert page.evaluate('normalize({...current.model, meshType: "Cartesian"}).meshType') == "Tetrahedral"
        mesh = page.get_by_label("Tetrahedral mesh", exact=True)
        mesh.wait_for()
        assert page.evaluate("meshDisplay.viewport.gl.info.render.lines > 0")
        page.evaluate("window.meshBuffer = meshDisplay.wire.geometry.attributes.position")
        page.click("#topView")
        page.wait_for_function("meshDisplay.rig.pose.eye.z === 2.4")
        mesh.hover()
        page.mouse.wheel(0, -120)
        page.wait_for_function("meshDisplay.viewport.camera.zoom > 1")
        pose = page.evaluate("meshDisplay.rig.pose")
        page.click("#meshFace")
        page.wait_for_selector("#plot .scatterlayer")
        page.click("#mesh3D")
        mesh.wait_for()
        assert page.evaluate("meshDisplay.rig.pose") == pose
        assert page.evaluate("window.meshBuffer === meshDisplay.wire.geometry.attributes.position")
        page.click("#iso")
        page.wait_for_function("meshDisplay.rig.pose.eye.x > 0 && Math.abs(meshDisplay.viewport.camera.zoom - 1) < 1e-12")
        extra_fine = page.locator("#meshPresets").get_by_text("Extra Fine", exact=True)
        extra_fine.click()
        assert extra_fine.get_attribute("aria-pressed") == "true"
        assert page.input_value("[data-setting=step] input") == "0.25"
        assert page.input_value("[data-setting=contactStep] input") == "0.15"
        page.click("#undo")
        assert extra_fine.get_attribute("aria-pressed") == "false"
        page.locator("#run").click()
        page.wait_for_selector("#state:text-is('Solved')", timeout=95000)
        page.locator("#sceneButton").click()
        assert page.get_by_role("checkbox", name="Inclusion 1").is_checked()
        assert page.get_by_role("checkbox", name="Inclusion 2").is_checked()
        page.keyboard.press("Escape")
        page.locator("#dashboard nav").get_by_text("Section", exact=True).click()
        page.select_option('[aria-label="Section plane"]', label="XZ")
        page.wait_for_function(
            """() => {
                const shapes = document.getElementById("profile")?.layout?.shapes ?? [];
                return ["circle", "rect"].every(type => shapes.some(shape => shape.type === type));
            }"""
        )
        assert page.evaluate("""() => {
            const {x, y, z} = document.getElementById("profile").data[0];
            const [nx, ny, nz] = current.result.grid.shape;
            return x.length > nx && y.length > nz && z.every(row => row.every(Number.isFinite));
        }""")
        assert not errors, errors
        print(page.locator("#statusbar").inner_text())
        for warning in page.locator(".resultChecks .warning").all_text_contents():
            print(warning)
        page.click("#back")
        page.locator(".model").filter(has_text="Layered target").first.click()
        page.click("#run")
        page.wait_for_selector("#state:text-is('Solved')", timeout=95000)
        for control, title in [("layerEffect", "Layer effect"), ("contrast", "Inclusion effect"), ("layerEffect", "Layer effect")]:
            page.click("#" + control)
            page.wait_for_selector(f'#contrastSummary h5:has-text("{title}")', timeout=95000)
            assert "Change" in page.inner_text(".coupling")
        page.locator("#contrastSummary button").first.click()
        assert page.input_value('[aria-label="Section plane"]') == "2"
        assert not errors, errors
        page.click("#back")
        page.locator("#filters").get_by_text("Fibers", exact=True).click()
        page.locator(".model").filter(has_text="Collection NA").click()
        page.locator("#sections").get_by_text("Detectors", exact=True).click()
        assert page.input_value("#contactType") == "fiber"
        assert page.input_value("[data-setting=coreDiameter] input") == "1.3"
        page.select_option("#contactType", "disk")
        assert page.input_value("[data-setting=radius] input") == "0.65"
        page.click("#undo")
        assert page.input_value("#contactType") == "fiber"
        page.click("#python")
        page.wait_for_selector("#reportDialog[open]")
        assert "def build_contacts(" in page.inner_text("#reportBody")
        page.click("#closeReport")
        page.locator("#sections").get_by_text("Studies", exact=True).click()
        page.select_option("#parameter", "detectorNA")
        page.fill("#series", "0.22, 0.44")
        page.click("#startStudy")
        page.wait_for_selector("#progress:has-text('1 transport solve')", timeout=95000)
        readings = page.evaluate("current.study.rows.map(row => row.power)")
        assert len(readings) == 2
        assert abs(readings[1]["D1"] / readings[0]["D1"] - 4) < 1e-10
        assert readings[1]["D2"] == readings[0]["D2"]
        assert not errors, errors
        page.click("#back")
        page.locator("#filters").get_by_text("Fibers", exact=True).click()
        page.locator(".model").filter(has_text="Six around one").click()
        page.locator("#sections").get_by_text("Sources", exact=True).click()
        page.locator("summary").filter(has_text="Direction").first.click()
        page.select_option("[data-setting=beam] select", "1")
        assert page.locator("[data-setting=tilt] .quantity span").inner_text() == "°"
        page.fill("[data-setting=tilt] input", "10")
        page.keyboard.press("Enter")
        assert page.input_value("[data-setting=sigma] input") == "5"
        page.locator("#sections").get_by_text("Mesh", exact=True).click()
        page.select_option("[data-setting=adapt] select", "Detector")
        page.fill("[data-setting=maxPasses] input", "3")
        page.keyboard.press("Enter")
        page.click("#run")
        page.wait_for_selector("#state:text-is('Solved')", timeout=95000)
        page.wait_for_selector(".analysisHeader button:has-text('Convergence')")
        assert page.evaluate("current.result.convergence.cells.length") == 3
        page.locator(".analysisTools").get_by_text("Power", exact=True).click()
        page.locator(".analysisHeader").get_by_text("Matrix", exact=True).click()
        page.get_by_text("Run matrix", exact=True).click()
        page.wait_for_function("current.result.matrix?.length === 6", timeout=95000)
        page.locator("#sections").get_by_text("Sources", exact=True).click()
        page.fill("[data-setting=tilt] input", "15")
        page.keyboard.press("Tab")
        assert page.evaluate("current.result === null")
        page.locator("#sections").get_by_text("Studies", exact=True).click()
        page.select_option("#parameter", "power")
        assert page.locator("#seriesUnit").inner_text() == "mW"
        page.fill("#series", "0.1, 0.2, 0.3")
        with page.expect_request("**/evaluate"):
            page.click("#startStudy")
        page.click("#stopStudy")
        page.wait_for_function("!current.study.running")
        assert page.evaluate("current.study.rows.length") < 3
        page.locator("#sections").get_by_text("Mesh", exact=True).click()
        page.select_option("[data-setting=adapt] select", "Manual")
        page.locator("#sections").get_by_text("Studies", exact=True).click()
        page.select_option("#parameter", "power")
        page.fill("#series", "0.1, 0.2, 0.3")
        page.click("#startStudy")
        page.wait_for_selector("#progress:has-text('1 source batch')", timeout=95000)
        powers = page.evaluate("current.study.rows.map(row => row.power.D1)")
        assert len(powers) == 3 and powers[2] > powers[0]
        assert abs(2 * powers[1] - powers[0] - powers[2]) < 1e-10
        assert not errors, errors
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
