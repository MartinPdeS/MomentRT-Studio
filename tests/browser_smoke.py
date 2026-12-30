"""Open the installed editor and solve a contact model on a free loopback port."""

from __future__ import annotations
import json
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
        page = browser.new_page(locale="nl-NL")
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url)
        page.locator("#filters").get_by_text("Inclusions", exact=True).click()
        page.locator(".model").filter(has_text="Two contrasts").click()
        page.wait_for_selector("#editor", timeout=5000)
        page.locator("#sections").get_by_text("Sources", exact=True).click()
        assert page.locator("#fields .objectRow").count() > 0
        assert not page.locator("#modelTree, #treeHeader, #inspectorScroll > h3:visible").count()
        page.get_by_role("button", name="Search model commands", exact=True).click()
        page.locator("#query").wait_for()
        page.keyboard.press("Escape")
        page.keyboard.press("Control+k")
        page.locator("#query").fill("2 inclusion")
        page.keyboard.press("Enter")
        assert page.evaluate("current.selection === 'spheres' && current.index === 1")
        page.keyboard.press("Control+k")
        page.locator("#query").fill("sample")
        page.keyboard.press("Enter")
        assert page.evaluate("current.group === 'Sample'")
        edge = page.locator(".grip")
        edge.hover()
        start = edge.bounding_box()
        initial = page.locator("#inspector").bounding_box()["width"]
        page.mouse.down()
        page.mouse.move(start["x"] + start["width"]/2 - 60, start["y"] + start["height"]/2, steps=4)
        page.mouse.up()
        for width, height in [(800, 844), (390, 844), (1280, 720)]:
            page.set_viewport_size({"width": width, "height": height})
            bounds = page.locator("#inspector").bounding_box()
            assert bounds["width"] == initial + 60
            assert bounds["y"] == page.locator("#viewport").bounding_box()["y"]
            assert edge.is_visible()
            page.wait_for_function("""() => {
                const rect = id => document.getElementById(id).getBoundingClientRect();
                const toolbar = document.querySelector("#viewActions .viewport-tools").getBoundingClientRect();
                const stage = rect("views"), footer = rect("statusbar");
                return Math.abs(footer.bottom - innerHeight) <= 1 &&
                    rect("cube").left > stage.right - 100 &&
                    toolbar.bottom <= stage.bottom &&
                    toolbar.top >= stage.top && toolbar.top <= stage.top + 12 &&
                    toolbar.left <= stage.left + 12 && toolbar.right < rect("cube").left &&
                    rect("infoView").bottom <= footer.bottom &&
                    document.querySelector("#statusbar").classList.contains("studio-footer") && !document.querySelector("#statusbar #meshCounts");
            }""", timeout=5000)
        edge.dblclick()
        assert page.locator("#inspector").bounding_box()["width"] == initial
        assert page.locator("#fields .settingsCard").count() >= 2
        assert not page.locator(".partList").count()
        assert "Model components" not in page.inner_text("#inspector")
        assert page.evaluate("current.grid && current.frame && scene.perspective > 0")
        # Wait for the resized canvas to reproject the model before picking a contact.
        page.wait_for_function("""() => scene.canvas.width === Math.floor(scene.container.clientWidth * scene.ratio)
            && scene.canvas.height === Math.floor(scene.container.clientHeight * scene.ratio)""")
        for kind in ("sources", "detectors"):
            position = page.evaluate("""kind => {
                const {x,y,z=0}=current.model[kind][0];
                const [px,py]=scene.project(x,y,z);
                return {x:px,y:py};
            }""",kind)
            page.locator("#drawing").click(position=position)
            assert page.evaluate("current.samplePart.type") == kind
            assert page.locator('#sections [aria-pressed=true]').inner_text() == "Sample"
            assert page.evaluate("current.view === 'system' && current.selection === null")
            assert page.locator("#fields .settingsCard").count() >= 2
        page.click('#viewActions [data-axis="x"]')
        page.wait_for_function("scene.az === 0 && scene.el === 0")
        assert page.locator("#perspective").get_attribute("aria-checked") == "true"
        page.click("#perspective")
        assert page.locator("#perspective").get_attribute("aria-checked") == "false"
        page.click("#perspective")
        page.click('#viewActions [data-axis="z"]')
        page.wait_for_function("scene.el === Math.PI / 2")
        page.click('#viewActions [data-axis="iso"]')
        page.wait_for_function("scene.el === 0.56")
        page.click("#consoleTab")
        assert page.is_visible("#activityDock")
        page.click("#queueTab")
        page.click("#dockAction")
        assert page.evaluate("pendingModels.length === 1 && pendingModels[0] !== current.model")
        page.locator("#dockBody").get_by_text("Remove", exact=True).click()
        page.click("#closeDock")
        views = page.get_by_role("button", name="Views and layers", exact=True)
        assert page.is_hidden("#alternate")
        views.click()
        page.get_by_text("Add 3D view", exact=True).click()
        page.keyboard.press("Escape")
        page.wait_for_function("scene.other?.el === Math.PI/2 && scene.other.canvas.width > 300")
        divider = page.get_by_role("separator", name="Resize views")
        divider.press("ArrowRight")
        assert divider.get_attribute("aria-valuenow") == "55"
        page.locator("#alternate .drawing").hover()
        page.mouse.wheel(0, -120)
        page.wait_for_function("scene.other.zoom !== scene.zoom")
        views.click()
        page.get_by_label("Link cameras", exact=True).check()
        assert page.evaluate("scene.other.zoom === scene.zoom && scene.other.el === scene.el")
        page.get_by_text("Remove second view", exact=True).click()
        page.keyboard.press("Escape")
        assert page.is_hidden("#alternate")
        page.click("#gridSwitch")
        assert not page.evaluate("current.grid")
        page.click("#gridSwitch")
        page.click("#frameSwitch")
        assert page.evaluate("current.frame === false")
        page.click("#frameSwitch")
        page.click("#inspectorToggle")
        assert not page.locator("#inspector").is_visible()
        page.click("#inspectorToggle")
        with page.expect_download() as image:
            page.click("#captureView")
        assert image.value.path().read_bytes().startswith(b"\x89PNG")
        page.locator("#sections").get_by_text("Solver", exact=True).click()
        assert page.locator(".transportEquation strong").inner_text() == "Diffusion"
        page.locator("[data-setting=solver]").get_by_role("button", name="SP3", exact=True).click()
        assert "Two coupled moments" in page.locator(".transportEquation").inner_text()
        page.click("#undo")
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
        assert page.locator("#inclusionShape").is_hidden()
        page.get_by_text("Extend end face", exact=True).click()
        page.get_by_text("Deeper +Z", exact=True).click()
        assert page.evaluate("current.model.spheres[1].sizeZ") == 1.21
        assert page.evaluate("current.model.spheres[1].z") == 1.055
        page.click("#undo")
        for mode in ("Grid", "Axes & contacts", "Off"):
            page.get_by_label("Snap to", exact=True).select_option(mode)
            assert page.evaluate("current.snap") == mode
            assert page.locator(".snap-choice").get_attribute("data-active") == str(mode != "Off").lower()
        tools = page.get_by_role("group", name="Geometry tools")
        assert tools.locator("[data-tool]").evaluate_all("nodes=>nodes.map(n=>n.dataset.tool)") == [
            "select", "move", "scale", "snap", "measure",
        ]
        tools.get_by_role("button", name="Select", exact=True).click()
        assert page.evaluate("!scene.objects.some(item=>item.handle)")
        for mode in ("Axes & contacts", "Off"):
            tools.get_by_role("button", name="Snap", exact=True).click()
            assert page.evaluate("current.snap") == mode
        page.locator("[data-tool=scale]").click()
        handle = page.evaluate("""() => {
            const {px,py,dx,dy} = scene.objects.find(o=>o.handle==='sizeX');
            const rect=scene.canvas.getBoundingClientRect();
            return [rect.left+px,rect.top+py,dx,dy];
        }""")
        x, y, dx, dy = handle
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + 12 * dx, y + 12 * dy, steps=4)
        page.mouse.up()
        assert page.evaluate("current.model.spheres[1].sizeX") > 1.1
        assert page.evaluate("current.model.spheres[1].sizeY") == 1.1
        page.click("#undo")
        page.locator("[data-tool=measure]").click()
        for kind, index in [("sources", 0), ("detectors", 0), ("spheres", 1)]:
            screen = page.evaluate("""([kind,index])=>{
                const {x,y,z=0}=current.model[kind][index];
                const [px,py]=scene.project(x,y,z);
                return {x:px,y:py};
            }""", [kind,index])
            page.locator("#drawing").click(position=screen)
        assert page.evaluate("current.measurePoints.length") == 3
        page.keyboard.press("Escape")
        assert page.locator("[data-tool=move]").get_attribute("aria-pressed") == "true"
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
        page.locator("#inclusionShape + .shortChoices").get_by_role("button", name="Sphere", exact=True).click()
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
        assert page.evaluate("""() => {
            const boundary = current.plots.mesh.data.find(t=>t.name==='Sample boundary');
            const faceCount = meshColumn(boundary.i).length;
            return !meshDisplay.interior.visible && meshDisplay.wire.visible &&
                meshDisplay.wire.geometry.attributes.position.count === 3*faceCount &&
                meshDisplay.surfaces.filter(object=>object.isMesh).length === 2;
        }""")
        grid = page.get_by_role("button", name="Floor grid")
        assert page.evaluate("meshDisplay.floor.every(line => line.visible)")
        grid.click()
        assert page.evaluate("meshDisplay.floor.every(line => !line.visible)")
        grid.click()
        assert "Tetrahedra" in page.inner_text("#meshSummary")
        assert "Nodes" in page.inner_text("#meshSummary")
        assert "tetrahedra" not in page.inner_text("#statusbar").lower()
        assert "nodes" not in page.inner_text("#statusbar").lower()
        choices = page.get_by_role("group", name="Mesh view", exact=True)
        camera = page.locator(".studio-mesh-row .viewport-tools").bounding_box()
        assert camera["y"] == choices.bounding_box()["y"]
        assert camera["x"] + camera["width"] <= choices.bounding_box()["x"]
        choices.get_by_role("button", name="Section").click()
        page.wait_for_function("meshDisplay.interior.visible && !meshDisplay.wire.visible")
        page.click('#meshSection [data-normal="Y"]')
        page.get_by_label("Plane position").fill("20")
        assert page.evaluate("meshDisplay.wire.material.clippingPlanes[0].normal.y === 1")
        assert page.locator("#meshSection button").all_text_contents() == ["X", "Y", "Z"]
        assert page.locator("#meshSection input").count() == 1
        page.click('#meshSection [data-normal="Z"]')
        assert page.evaluate("meshDisplay.wire.material.clippingPlanes[0].normal.z === 1")
        choices.get_by_role("button", name="Full mesh").click()
        assert page.locator(".studio-mesh-row .viewport-tools").bounding_box() == camera
        page.wait_for_function("meshDisplay.wire.material.clippingPlanes.length === 0")
        page.evaluate("window.meshBuffer = meshDisplay.wire.geometry.attributes.position")
        page.fill("[data-setting=step] input", "0.01")
        page.keyboard.press("Enter")
        page.wait_for_function("!current.busy")
        assert page.evaluate("current.model.step") != 0.01
        assert page.evaluate("window.meshBuffer === meshDisplay.wire.geometry.attributes.position")
        assert mesh.is_visible()
        page.click('#viewActions [data-axis="z"]')
        page.wait_for_function("meshDisplay.rig.pose.eye.z === 2.4")
        mesh.hover()
        page.mouse.wheel(0, -120)
        page.wait_for_function("meshDisplay.viewport.camera.zoom > 1")
        pose = page.evaluate("meshDisplay.rig.pose")
        choices.get_by_role("button", name="Top face").click()
        page.wait_for_selector("#plot .scatterlayer")
        choices.get_by_role("button", name="Full mesh").click()
        mesh.wait_for()
        assert page.evaluate("meshDisplay.rig.pose") == pose
        assert page.evaluate("window.meshBuffer === meshDisplay.wire.geometry.attributes.position")
        page.click('#viewActions [data-axis="iso"]')
        page.wait_for_function("meshDisplay.rig.pose.eye.x > 0 && Math.abs(meshDisplay.viewport.camera.zoom - 1) < 1e-12")
        metrics = page.get_by_role("group", name="Mesh display")
        for label, mode in (("Quality", "quality"), ("Cell size", "size")):
            metrics.get_by_text(label, exact=True).click()
            page.wait_for_function("key => meshDisplay.metric?.mode === key", arg=mode)
            assert page.locator("#meshLegend").is_visible()
            assert page.evaluate("meshDisplay.metric.values.length === current.plots.stats.elements")
            assert page.evaluate("meshDisplay.metric.facecolor.length === meshDisplay.metric.triangles.length")
        choices.get_by_role("button", name="Section").click()
        page.wait_for_function("meshDisplay.slice?.geometry.attributes.position.count > 0")
        choices.get_by_role("button", name="Top face").click()
        page.wait_for_function("document.getElementById('plot').data.some(t=>t.fill==='toself' && t.line.width===0)")
        choices.get_by_role("button", name="Full mesh").click()
        metrics.get_by_text("Elements", exact=True).click()
        page.wait_for_function("meshDisplay.metric === null")
        assert not page.locator("#meshLegend").count()
        extra_fine = page.locator("#meshPresets").get_by_text("Extra Fine", exact=True)
        extra_fine.click()
        page.wait_for_function("!current.busy")
        assert extra_fine.get_attribute("aria-pressed") == "true"
        assert page.input_value("[data-setting=step] input") == "0.25"
        assert page.input_value("[data-setting=contactStep] input") == "0.15"
        page.click("#undo")
        assert extra_fine.get_attribute("aria-pressed") == "false"
        page.locator("#run").click()
        page.wait_for_selector("#state:text-is('Solved')", timeout=95000)
        field_views = page.get_by_role("group", name="Field view", exact=True)
        settings = page.get_by_role("button", name="Plot settings", exact=True)
        axis = page.locator("#cube .orientation-axes line").first
        assert axis.evaluate("line => getComputedStyle(line).stroke === getComputedStyle(line).color")
        assert field_views.locator("button svg").count() == 5 + int(page.evaluate("!!current.result.flux"))
        settings.click()
        page.select_option("#palette", "Viridis")
        page.select_option("#colorScale", "linear")
        page.get_by_label("Close plot settings", exact=True).click()
        legend = page.locator("#legend .live-scale")
        assert legend.locator("rect").count() == 60
        assert legend.bounding_box()["y"] >= page.locator("#views").bounding_box()["y"] + page.locator("#views").bounding_box()["height"] - 1
        legend.get_by_label("Upper color limit").fill("800")
        assert page.evaluate("scene.range[1] < scene.max")
        ticks = legend.inner_text()
        camera = page.evaluate("[scene.az, scene.el, scene.zoom]")
        page.evaluate("window.originalField = scene.field")
        assert page.get_by_role("button", name="Show results", exact=True).is_visible()
        assert not page.locator("#dashboard nav").get_by_text("Section", exact=True).count()
        frames = set()
        for label in ("Surface", "Isosurface", "Slice", "Clip", "Volume"):
            control = field_views.get_by_role("button", name=label, exact=True)
            control.click()
            assert control.get_attribute("aria-pressed") == "true"
            assert page.is_visible("#isoBox") == (label == "Isosurface")
            if label == "Isosurface":
                slider = page.get_by_role("slider", name="Threshold", exact=True)
                slider.fill("0.4")
                assert page.input_value("#isoValue")
                page.fill("#isoValue", "")
            settings.click()
            assert page.is_visible("#sliceBox") == (label == "Slice")
            if label == "Slice":
                page.get_by_label("Three planes").uncheck()
            elif label == "Clip":
                oblique = page.get_by_label("Oblique plane")
                oblique.check()
                page.locator("#slicePlayback").get_by_label("Plane position").fill("650")
                assert page.evaluate("current.fieldPlots.solve.offset") == 0.65
                if not oblique.is_visible(): settings.click()
                oblique.uncheck()
            elif label == "Isosurface":
                switch = page.get_by_label("Three levels")
                assert switch.bounding_box()["height"] <= 18
                switch.check()
            assert page.is_visible("#camera") and page.is_visible("#colorTools") and page.is_hidden("#plot")
            assert legend.is_visible() and legend.inner_text() == ticks
            assert page.input_value("#palette") == "Viridis" and page.input_value("#colorScale") == "linear"
            assert page.evaluate("[scene.az, scene.el, scene.zoom]") == camera
            assert page.evaluate("scene.field === window.originalField && scene.gridRenderer.gl.getError() === 0")
            page.keyboard.press("Escape")
            if label == "Slice":
                player = page.locator("#slicePlayback")
                player.get_by_role("button", name="X", exact=True).click()
                player.get_by_label("Plane position").fill("0")
                player.get_by_role("button", name="Play", exact=True).click()
                page.wait_for_function("scene.slicePlanes[0] > 0")
                player.get_by_role("button", name="Pause", exact=True).click()
            elif label != "Clip":
                assert page.locator("#slicePlayback").is_hidden()
            frames.add(page.locator("#volume").screenshot())
        assert len(frames) == 5
        page.evaluate("delete window.originalField")
        legend.locator(".scale-range").dblclick()
        assert page.evaluate("scene.range") is None
        settings.click()
        page.select_option("#palette", "Marine")
        page.select_option("#colorScale", "asinh")
        page.locator(".field-objects summary").first.click()
        assert page.get_by_role("checkbox", name="Inclusion 1").is_checked()
        assert page.get_by_role("checkbox", name="Inclusion 2").is_checked()
        first = page.get_by_role("checkbox", name="Inclusion 1")
        first.uncheck()
        assert not first.is_checked()
        first.check()
        opacity = page.locator("#plot-settings").get_by_label("Object opacity", exact=True)
        opacity.fill("0.45")
        assert opacity.input_value() == "0.45"
        page.keyboard.press("Escape")
        page.get_by_text("Field calculator", exact=True).click()
        page.get_by_text("Show derived field", exact=True).click()
        page.wait_for_function("scene.field?.unit === 'dimensionless' && scene.max === 1")
        page.get_by_text("Field calculator", exact=False).first.click()
        page.get_by_text("Restore original field", exact=True).click()
        page.wait_for_function("scene.field === current.result.grid")
        views.click()
        page.get_by_text("Clipping box & sampling", exact=True).click()
        page.get_by_label("Crop scalar grid").check()
        page.get_by_label("Crop X min").fill("24")
        page.get_by_label("Ray sampling").select_option("224")
        assert page.evaluate("scene.gridPlot.bounds[0] === .24 && scene.gridPlot.steps === 224")
        page.get_by_label("Crop scalar grid").uncheck()
        page.get_by_text("Add 3D view", exact=True).click()
        page.get_by_label("Link cameras", exact=True).uncheck()
        page.keyboard.press("Escape")
        page.wait_for_function("scene.other.field === scene.field && scene.other.gridRenderer.gl.getError() === 0")
        for name in ("Depth", "Line", "Radial"):
            page.locator("#dashboard nav").get_by_text(name, exact=True).click()
            chart = page.get_by_label(name + " profile", exact=True)
            if name == "Depth":
                field_views.get_by_role("button", name="Surface", exact=True).click()
                # Choose a rendered sample clear of object labels and geometry handles.
                position = page.evaluate("""() => {
                    for(let y=65; y<scene.canvas.clientHeight-20; y+=6)
                      for(let x=20; x<scene.canvas.clientWidth-20; x+=6)
                        if(scene.gridRenderer.pick(x,y) && !scene.hit({offsetX:x,offsetY:y}))return {x,y};
                }""")
                assert position
                page.locator("#drawing").hover(position=position)
                chart.locator("[data-hover]").wait_for(timeout=5000)
                page.mouse.move(2, 2)
                chart.locator("[data-hover]").wait_for(state="hidden", timeout=5000)
            chart.press("ArrowRight")
            assert page.evaluate("scene.marker?.every(Number.isFinite) && scene.other.marker === scene.marker")
            chart.press("Escape")
            assert page.evaluate("!scene.marker && !scene.other.marker")
        views.click()
        page.get_by_text("Remove second view", exact=True).click()
        page.keyboard.press("Escape")
        with page.expect_download() as profile_download:
            page.locator("#dashboard").get_by_text("CSV", exact=True).click()
        assert profile_download.value.suggested_filename == "radial.csv"
        page.locator("#dashboard nav").get_by_text("Energy", exact=True).click()
        assert page.get_by_role("button", name="Collapse results", exact=True).is_visible()
        assert not errors, errors
        print(page.locator("#statusbar").inner_text())
        for warning in page.locator(".resultChecks .warning").all_text_contents():
            print(warning)
        page.click("#back")
        page.locator(".model").filter(has_text="Layered target").first.click()
        page.click("#run")
        page.wait_for_selector("#state:text-is('Solved')", timeout=95000)
        effects = page.locator("#inspector #materialEffects")
        assert effects.get_by_role("button", name="Original").get_attribute("aria-pressed") == "true"
        assert not page.locator("#plot-settings [data-effect]").count()
        for label in ("Layers", "Inclusions", "Original", "Layers"):
            choice = effects.get_by_role("button", name=label, exact=True)
            choice.click()
            assert choice.get_attribute("aria-pressed") == "true"
            if label == "Original":
                assert not effects.locator("#contrastSummary").count()
                assert not page.evaluate("current.result.effect")
                continue
            effects.locator("#contrastSummary tbody tr").first.wait_for(timeout=95000)
            assert "Change" in page.inner_text(".coupling")
            assert page.evaluate("current.result.effect") == label.lower()
        page.locator("#contrastSummary button").first.click()
        assert page.input_value('[aria-label="Section plane"]') == "2"
        assert not errors, errors
        page.click("#back")
        page.locator("#filters").get_by_text("Fibers", exact=True).click()
        page.locator(".model").filter(has_text="Collection NA").click()
        page.locator("#sections").get_by_text("Detectors", exact=True).click()
        assert page.input_value("#contactType") == "fiber"
        assert page.input_value("[data-setting=coreDiameter] input") == "1.3"
        page.locator("#contactType + .shortChoices").get_by_role("button", name="Disk", exact=True).click()
        assert page.input_value("[data-setting=radius] input") == "0.65"
        page.click("#undo")
        assert page.input_value("#contactType") == "fiber"
        page.click("#redo")
        assert page.input_value("[data-setting=radius] input") == "0.65"
        page.click("#undo")
        assert page.input_value("#contactType") == "fiber"
        page.click("#publish")
        assert page.locator("#publishResults").is_disabled()
        with page.expect_download() as image:
            page.click("#publishImage")
        assert image.value.path().read_bytes().startswith(b"\x89PNG")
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
        adaptive = page.locator("#meshPresets").get_by_text("Adaptive", exact=True)
        adaptive.click()
        assert adaptive.get_attribute("aria-pressed") == "true"
        assert page.input_value("[data-setting=adapt] select") == "Detector"
        page.fill("[data-setting=maxPasses] input", "3")
        page.keyboard.press("Enter")
        page.click("#run")
        page.wait_for_selector("#state:text-is('Solved')", timeout=95000)
        page.locator(".analysisHeader").get_by_text("Convergence", exact=True).click()
        assert page.evaluate("current.result.convergence.cells.length") == 3
        page.locator("#sections").get_by_text("Verification", exact=True).click()
        dialog=page.get_by_role("dialog",name="Verification",exact=True)
        assert dialog.is_visible()
        assert dialog.locator("#qualityRows tr").count()==4
        dialog.get_by_label("Verification chart").select_option("linear")
        assert dialog.locator("#qualityRows tr").count()>=2
        dialog.get_by_label("Close verification").click()
        assert not dialog.is_visible()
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
        page.click("#returnModel")
        page.locator("#sections").get_by_text("Mesh", exact=True).click()
        page.locator("[data-setting=adapt] select + .shortChoices").get_by_role("button", name="Manual", exact=True).click()
        page.locator("#sections").get_by_text("Studies", exact=True).click()
        page.select_option("#parameter", "power")
        page.fill("#series", "0.1, 0.2, 0.3")
        page.click("#startStudy")
        page.wait_for_selector("#progress:has-text('1 source batch')", timeout=95000)
        powers = page.evaluate("current.study.rows.map(row => row.power.D1)")
        assert len(powers) == 3 and powers[2] > powers[0]
        assert abs(2 * powers[1] - powers[0] - powers[2]) < 1e-10
        assert not errors, errors
        page.click("#back")
        page.locator("#libraryModes").get_by_text("Studies", exact=True).click()
        page.locator("article").filter(has_text="Absorber depth").locator(".snapshot").click()
        page.wait_for_selector("#chart .main-svg")
        page.locator("#studyNavigation").get_by_text("Samples").click()
        assert page.is_visible("#runs") and not page.is_visible("#studyBoard")
        assert page.locator("#runs tbody tr").count() == 40
        page.locator("#studyNavigation").get_by_text("Dashboard").click()
        page.select_option("#sampleView", "depth")
        page.check("#worstCase")
        page.locator("#studyBest button").click()
        assert page.input_value("#activePoint") == "39"
        page.click("#keepPlan")
        page.locator("#planList").get_by_role("button", name=page.input_value("#planTitle"), exact=True).wait_for()
        with page.expect_download() as save:
            page.click("#save")
        saved = save.value.path()
        assert json.loads(saved.read_text())["plans"][0]["worst"]
        count = page.evaluate("tabs.length")
        page.set_input_files("#file", saved)
        page.wait_for_function(f"tabs.length === {count+1}")
        assert page.evaluate("current.plans[0].worst")
        page.click("#run")
        page.wait_for_selector("#state:text-is('Solved')", timeout=95000)
        page.click("#consoleTab")
        assert "Solved" in page.inner_text("#dockBody")
        page.click("#diagnostics")
        assert "Linear residual" in page.inner_text("#dockBody")
        page.click("#closeDock")
        page.locator(".analysisHeader").get_by_text("Checks", exact=True).click()
        page.wait_for_selector(".numericalChecks")
        assert "D1 change from gallery" in page.inner_text(".numericalChecks")
        page.locator(".analysisTools input").first.fill("0")
        page.keyboard.press("Tab")
        assert page.locator('.numericalChecks [data-state="✗"]').count()
        page.click("#back")
        page.locator("#libraryModes").get_by_text("Models", exact=True).click()
        assert page.input_value("[aria-label='Preview plane']") == "auto"
        assert page.locator('#gallery [data-preview="depth"] canvas').count() > 0
        assert page.locator('#gallery [data-preview="solution"] img').count() > 0
        page.fill("#findExperiment", "Deep banana")
        assert page.locator("#gallery .model").count() == 1
        assert page.locator('#gallery [data-preview="section"] canvas').count() == 1
        page.select_option("[aria-label='Preview plane']", "geometry")
        page.locator("#gallery img").evaluate("img=>img.decode()")
        page.select_option("[aria-label='Preview plane']", "section")
        assert page.locator("#gallery canvas").count() == 1
        page.fill("#findExperiment", "Contact sensor")
        page.locator("#gallery .model").first.click()
        page.locator("#sections").get_by_text("Lab", exact=True).click()
        page.locator("#lab nav").get_by_text("Instrument").click()
        page.click("#labRun")
        page.wait_for_selector("#lab table")
        assert "In range" in page.inner_text("#lab")
        page.locator("#lab nav").get_by_text("Reconstruction").click()
        page.fill("#labControls textarea", "38,0.01")
        page.click("#labRun")
        page.wait_for_selector("#lab table")
        assert "Re-solved" in page.inner_text("#lab")
        page.locator("#labControls").get_by_role("button", name="XZ bins").click()
        page.click("#labRun")
        page.wait_for_selector("#lab table")
        assert "Underdetermined" in page.inner_text("#lab")
        assert page.evaluate('document.querySelector("#lab .labChart").data[0].z.length') == 3
        page.locator("#lab nav").get_by_text("Materials").click()
        page.click("#labRun")
        page.wait_for_selector("#lab .labChart")
        page.locator("#sections").get_by_text("Studies", exact=True).click()
        page.get_by_role("button", name="Optimization", exact=True).click()
        assert not page.is_visible("#sampleTools")
        page.uncheck("[data-variable=separation]")
        page.check("[data-variable=absorption]")
        page.select_option("#designGoal", "Match")
        page.fill("#designTarget", "38")
        page.press("#designTarget", "Tab")
        page.click("#optimize")
        page.wait_for_function("!current.study.running && current.study.rows.length > 0", timeout=95000)
        assert page.evaluate("current.study.adjoint && current.study.rows.at(-1).loss < 0.00001")
        assert page.locator("#pareto button").count()
        page.locator("#pareto").get_by_text("Check gradient").click()
        page.wait_for_function("current.study.rows.some(r=>r.verification?.includes('Central difference'))")
        page.click("#keepPlan")
        assert page.evaluate("current.plans.at(-1).kind === 'optimization'")
        page.click("#openDesign")
        assert page.evaluate("current.model.baseAbsorption > 0.02 && !current.result")
        assert page.evaluate("""async () => {
          const signal = new AbortController().signal;
          const trials = [];
          const plan = {variables:{radius:{low:0,high:10},separation:{low:0,high:1}},budget:100,tolerance:0.01};
          await searchDesign(plan,{radius:5,separation:0},async x=>{
            const loss = (x.radius-2.5)**2 + (x.separation-1)**2;
            trials.push(loss);
            return {valid:true,loss,violation:0};
          },signal);
          return trials.includes(0) && trials.length<=100;
        }""")
        page.click("#back")
        page.click("#browseStudies")
        assert page.locator("#gallery .model").count() == 20
        assert page.get_by_text("Flagships", exact=True).count() == 0
        for index in range(8):
            page.locator("#gallery .snapshot").nth(12 + index).click()
            assert page.evaluate("current.group === 'Studies'")
            assert page.evaluate("current.feature.name === current.model.name")
            if page.is_visible("#lab"):
                assert page.is_visible("#lab .caseGuide")
                assert page.evaluate("current.lab.data[current.lab.page].saved")
                if index == 0:
                    page.click("#labRun")
                    page.wait_for_function("!current.labController", timeout=95000)
                    assert page.evaluate("Math.abs(current.lab.data.Reconstruction.fit.changes[2] - 0.003) < 0.00005")
            else:
                assert page.evaluate("current.study.rows.length && !current.study.running")
            page.click("#back")
        assert not errors, errors
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
