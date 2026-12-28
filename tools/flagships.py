"""Recompute the flagship experiments through Studio and capture their numerical results."""

import copy
import json
from pathlib import Path
import subprocess
import sys
import MomentRT as rt
from playwright.sync_api import sync_playwright
from momentrt_studio.studio import evaluate

root = Path(__file__).resolve().parents[1]
catalog = {e["model"]["name"]: e["model"] for e in json.loads((root / "examples/catalog.json").read_text())}
array = [dict(x=x, y=y, radius=0.43) for y in (-1.6, 1.6) for x in (-2, -0.75, 0.75, 2)]
cases = [
    dict(
        base="Four directions",
        name="Find the hidden absorber",
        page="Reconstruction",
        view="map",
        hint="Can eight channels locate a change in a six-bin image?",
        guide="A separate forward solve increases absorption in the rightmost shallow bin by 0.003 mm⁻¹. Each bin spans Y. Check the rank, then raise the noise or smoothing and watch the recovered contrast change.",
        model=dict(detectors=array, depth=3, step=0.4, contactStep=0.17),
        settings=dict(basis="XZ bins", nx=3, nz=2, tv=0.001, strength=0.002, scale=0.005, bound="Signed"),
    ),
    dict(
        base="Tilted Gaussian",
        name="Steer a beam through tissue",
        page="Instrument",
        view="solution",
        hint="Which receiver sees the tilted Gaussian launch?",
        guide="Compare D1 and D2 for a 25° launch. In Sources reverse the azimuth by 180°, then read the detectors again. Check signed fluence before interpreting P3 power.",
        settings=dict(saturation=100),
    ),
    dict(
        base="Near and far",
        name="One amplifier, four distances",
        page="Instrument",
        view="bars",
        hint="Keep the near channel below clipping without losing the far signal.",
        guide="Look for ADC clipping in the second table. Lower gain from 150 to 10 kΩ and re-read. The optical power and diode noise stay fixed as the digital codes change.",
        model=dict(refine="Both", step=0.35, contactStep=0.15, detectors=[dict(x=x, y=0, radius=0.5) for x in (-1, 0, 1, 2)]),
        settings=dict(gain=150, saturation=100, adc=1.8),
    ),
    dict(
        base="Contact sensor",
        name="When a small residual misleads",
        page="Accuracy",
        view="curve",
        hint="Does a tightly solved system deliver stable optical power?",
        guide="Read the detector change beside the linear residual. The 2% target needs two successive refinements. Compare P1 and SP3 separately at the initial spacing.",
        settings=dict(passes=3, ratio=1.4, angular="SP3", target=2),
    ),
    dict(
        base="Two-layer phantom",
        name="Separate two absorbing layers",
        page="Reconstruction",
        view="depth",
        hint="Recover two absorption changes from four distances.",
        guide="Synthetic observations come from a fresh solve with +0.001 mm⁻¹ in the upper layer and −0.0005 mm⁻¹ in the base. Compare the estimate with those changes, then try the nonnegative constraint. Inspect the re-solved residuals.",
        model=dict(sources=[dict(x=-2, y=0, radius=0.5, power=1)], refine="Both", step=0.35, contactStep=0.15, detectors=[dict(x=x, y=0, radius=0.5) for x in (-1, 0, 1, 2)], thickness=0.8),
        settings=dict(basis="Regions", strength=0.001, scale=0.003),
    ),
    dict(
        base="Contact sensor",
        name="Oxygen in the optical spectrum",
        page="Materials",
        view="spectrum",
        hint="How does oxygenation change the absorption spectrum?",
        guide="Start at 660 nm and change saturation from 0.95 to 0.50. Repeat at 850 nm. Compare μa while keeping the scattering law fixed. Open a uniform sample to simulate the selected wavelength.",
        settings=dict(material="Perfused dermis", nm=660, blood=0.04, oxygen=0.95, water=0.65, hb=150, mu500=2, exponent=1.2, g=0.9, index=1.4),
    ),
    dict(
        base="Contact sensor",
        name="Fit a detector with adjoints",
        page="Optimization",
        view="gradient",
        hint="Which absorption coefficient gives a 38 µW reading?",
        guide="Check gradient runs two independent forward solves. Compare the central difference to the adjoint derivative. Then change the target to 37 µW and optimize again. The fit is specific to this mesh.",
        settings=dict(kind="optimization", title="Recover absorption", response="power", goal="Match", detector=0, target=38, penalty=1, minimum=0, span=6, offset=0, budget=12, tolerance=0.01, search="Local", variables=dict(absorption=dict(low=0.005, high=0.08))),
    ),
    dict(
        base="Skin at 850 nm",
        name="Design a dermis-sensitive probe",
        page="Optimization",
        view="top",
        hint="Balance dermal selectivity, signal and footprint under placement error.",
        guide="Compare the Pareto trials for skin at 850 nm. The objective subtracts epidermal from dermal sensitivity. Each trial tests nominal spacing and ±0.1 mm. Change the minimum signal and optimize again.",
        settings=dict(
            kind="optimization",
            title="Dermal selectivity",
            response="selectivity",
            goal="Maximize",
            detector=0,
            target=1,
            penalty=1,
            minimum=0.5,
            span=5.5,
            offset=0.1,
            budget=16,
            tolerance=1,
            search="Explore then refine",
            variables=dict(separation=dict(low=1.75, high=3.6), radius=dict(low=0.4, high=0.8)),
        ),
    ),
]
server = subprocess.Popen([sys.executable, "-m", "momentrt_studio", "--port", "0", "--no-browser"], stdout=subprocess.PIPE, text=True)
try:
    url = server.stdout.readline().strip().removeprefix("MomentRT Studio at ")
    assert url.startswith("http://127.0.0.1:")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--enable-unsafe-swiftshader"])
        page = browser.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url)
        for case in cases:
            model = {**catalog[case["base"]], **case.get("model", {}), "name": case["name"]}
            case["model"] = model
            case["engine"] = str(rt.__version__)
            mode = case["page"]
            if mode == "Reconstruction":
                truth = copy.deepcopy(model)
                if case["view"] == "map":
                    truth["spheres"] = [dict(x=2, y=0, z=0.75, sizeX=2, sizeY=6, sizeZ=1.5, absorption=model["baseAbsorption"] + 0.003, scattering=model["baseScattering"])]
                else:
                    truth["baseAbsorption"] -= 0.0005
                    truth["layerAbsorption"] += 0.001
                if case["view"] == "map":
                    control = copy.deepcopy(truth)
                    control["spheres"][0]["absorption"] = model["baseAbsorption"]
                    matched = evaluate(project=control, action="measure")
                    baseline = evaluate(project=model, action="measure")
                    assert max(abs(p - baseline["readings"][name]) for name, p in matched["readings"].items()) < 1e-6, "Mesh change exceeds 1% of the assumed RMS noise."
                solved = evaluate(project=truth, action="measure")
                case["truth"] = truth
                case["settings"]["powers"] = "\n".join(f"{p:.12g}, 0.0001" for p in solved["readings"].values())
            page.evaluate(
                """c=>{
              openProject(c.model);
              if(c.page==="Optimization"){
                current.study={...c.settings,rows:[]};select("Studies");
              }else{
                current.lab={page:c.page,data:{},inputs:{[c.page]:c.settings}};
                select("Lab",0,false);
              }
            }""",
                case,
            )
            if mode == "Optimization":
                page.click("#optimize")
                page.wait_for_function("!current.study.running", timeout=600000)
                result = page.evaluate("current.study.rows")
                assert any(r["valid"] and not r["violation"] for r in result), result[:1]
                if case["view"] == "gradient":
                    assert min(r["loss"] for r in result if r["valid"]) < 1e-5
                for row in result:
                    for trial in [row, *row.get("scenarios", [])]:
                        if row["valid"]:
                            trial.pop("report", None)
            else:
                page.click("#labControls .labRun")
                page.wait_for_function("!current.labController", timeout=300000)
                result, case["settings"] = page.evaluate("[current.lab.data[current.lab.page],current.lab.inputs[current.lab.page]]")
                assert result and not result.get("error"), result
                if mode == "Reconstruction":
                    fit = result["fit"]
                    assert fit["converged"] and fit["rank"] == len(fit["changes"]) and not result["failed"]
                    expected = [0, 0, 0.003, 0, 0, 0] if case["view"] == "map" else [-0.0005, 0.001]
                    assert max(abs(x - y) for x, y in zip(fit["changes"], expected, strict=True)) < 0.00005
                if case["view"] == "bars":
                    assert not result["failed"] and result["rows"][0][2] * 0.15 > 1.8 > result["rows"][-1][2] * 0.15
            assert not errors, errors
            case["result"] = result
            print(case["name"], str(result)[:420], flush=True)
            page.click("#back")
        browser.close()
    (root / "frontend/src/flagships.js").write_text("const flagshipCases = " + json.dumps(cases, allow_nan=False, separators=(",", ":")) + ";\n")
finally:
    server.terminate()
    server.wait(timeout=10)
