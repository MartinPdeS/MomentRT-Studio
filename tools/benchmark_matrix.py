"""Time six fixed-geometry source measurements against a shared Studio matrix."""

from __future__ import annotations
import argparse
import json
import math
import platform
from statistics import median
from time import perf_counter
import numpy as np
import MomentRT
from momentrt_studio.studio import evaluate


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repeats", type=int, default=3)
    parser.add_argument("--min-speedup", type=float, default=0)
    parser.add_argument("--compute", choices=("cpu", "direct", "metal", "cuda"), default="cpu")
    args = parser.parse_args()
    if args.repeats < 1:
        parser.error("Use at least one timed repeat.")
    project = dict(
        sample="Uniform",
        solver="P1",
        width=6,
        depth=4,
        step=0.5,
        baseAbsorption=0.02,
        baseScattering=1,
        index=1.4,
        anisotropy=0.8,
        wavelength=850,
        reflectance=0,
        meshType="Tetrahedral",
        refine="Both",
        contactStep=0.25,
        contactDistance=0.3,
        sources=[
            dict(x=1.65 * math.cos(i * math.pi / 3), y=1.65 * math.sin(i * math.pi / 3), radius=0.45, power=0.2, efficiency=0.8, na=0.22, couplingIndex=1.4) for i in range(6)
        ],
        detectors=[dict(x=0, y=0, radius=0.5, na=0.39, couplingIndex=1.4)],
        compute=args.compute,
        workers=6,
    )
    timings = {"matrix": [], "independent": []}
    for repeat in range(args.repeats + 1):
        for method in list(timings) if repeat % 2 else reversed(timings):
            start = perf_counter()
            if method == "matrix":
                batch = evaluate(project=project, action="matrix")
                powers = [row["readings"]["D1"] for row in batch["matrix"]]
            else:
                reference = [evaluate(project=project, action="measure", active_source=i)["readings"]["D1"] for i in range(6)]
            if repeat:
                timings[method].append(perf_counter() - start)
        np.testing.assert_allclose(powers, reference, rtol=1e-10, atol=0)
    speedup = median(timings["independent"]) / median(timings["matrix"])
    print(json.dumps(dict(system=platform.platform(), version=MomentRT.__version__, backend=args.compute, seconds=timings, speedup=speedup)))
    if speedup < args.min_speedup:
        raise SystemExit("Shared Matrix speedup below the requested floor.")
