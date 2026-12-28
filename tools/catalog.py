"""Recompute the gallery or test its detector baselines on the current solver."""

from __future__ import annotations
import argparse
import json
from pathlib import Path
import numpy as np
import MomentRT
from momentrt_studio.studio import evaluate

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--refresh", action="store_true", help="Replace fields and detector baselines after review")
args = parser.parse_args()
entries = json.loads((root / "examples/catalog.json").read_text())
target = root / "frontend/src/gallery-data.js"
prefix = "const opticalLibrary = "
baseline = {} if args.refresh else {e["model"]["name"]: e for e in json.loads(target.read_text()[len(prefix) :].strip().removesuffix(";"))}
output = []
failures = []
for entry in entries:
    model = entry["model"]
    name = model["name"]
    data = evaluate(project={**model, "view": "volume"}, action="solve")
    grid = data["grid"]
    field = np.asarray(grid["values"]).reshape(grid["shape"])
    energy = data["energy"]
    readings = data["readings"]
    balance = abs(energy["residual_power"]) / energy["incoming_power"]
    if not (np.isfinite(field).all() and np.isfinite(grid["nodal"]).all() and balance <= 1e-6 and 0 <= data["linearResidual"] <= 1e-8 and readings and all(np.isfinite(v) and v >= 0 for v in readings.values())):
        raise ValueError(f"{name} failed numerical checks")
    # Keep signed physical values. The client handles display scaling.
    surface = field[:, :, 0].T
    section = field[:, field.shape[1] // 2, :].T
    output.append(dict(**entry, engine=MomentRT.__version__, readings=readings, balance=balance, residual=data["linearResidual"], minimum=min(grid["nodal"]), surface=surface.round(7).tolist(), section=section.round(7).tolist()))
    if args.refresh:
        status = "SOLVED"
    else:
        saved = baseline[name]
        powers = saved["readings"]
        passed = saved["model"] == model and powers.keys() == readings.keys() and all(np.isclose(v, powers[k], rtol=0.01, atol=1e-8) for k, v in readings.items())
        status = "PASS" if passed else "FAIL"
        if not passed:
            failures.append(name)
    print(status, name, "negative nodes" if min(grid["nodal"]) < 0 else "", flush=True)
if args.refresh:
    target.write_text(prefix + json.dumps(output, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + ";\n")
elif failures or len(entries) != len(baseline):
    raise SystemExit(f"Gallery regression: {failures}")
