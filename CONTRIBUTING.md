# Contributing to MomentRT Studio

Use Python 3.12 or newer, Node.js 22, npm and GNU Make. From the repository root, select the Python interpreter for your development environment.

```sh
make editable PYTHON=python
python -m pre_commit install
make check PYTHON=python
```

The makefile uses the shared GitRepositories environment when present and falls back to `python3`. Set `PYTHON` to override it. The editable install includes development tools and installs the frontend dependencies. To work with a sibling checkout of the solver, check that it satisfies the MomentRT constraint in `pyproject.toml` and install it with `python -m pip install -e ../MomentRT`.

## Test a change

- Run `make test` for Python tests or `make coverage` for branch coverage and an HTML report in `htmlcov/`.
- Edit `frontend/index.html` or `frontend/src/`, then run `make frontend`. Commit the updated files in `momentrt_studio/assets/` with the sources. The wheel ships these files so users can launch Studio without Node.js.
- Run `python -m playwright install chromium` once, then `make browser` to solve a contact model on a temporary local server. Other Studio sessions can stay open.
- Run `make benchmark` to check the six-source matrix speedup. Report the machine and solver version with timing results.
- Run `make check` for Ruff, frontend consistency, pytest and the Sphinx build. Open `build/docs/index.html` to review the guide.

## Documentation and packaging

Update `readme.yml` and run `make readme` with the maintenance package pinned in the release extra. Include the generated `README.rst`. Run `make release-check` to verify the README and release metadata. Run `make build` to build and validate the source archive and wheel.

## Pull requests

Explain how to reproduce the issue and list the checks you ran. Include screenshots for interface changes. For numerical changes, include the model inputs with units, the reference result and the tolerance used for comparison. Add user-visible changes under Unreleased in `CHANGELOG.md`.

### Shared browser code

Scientific-Renderer owns camera controls, GPU layers and viewport disposal.
Scientific-Studio owns quantities, dimensional expressions, theme preferences
and choice presentation. Keep model conventions and view state in this app.

Normal builds use pinned files and need no sibling checkouts. To refresh,
place both repositories alongside this one and run `npm ci --prefix frontend`
in each library. Run `node frontend/sync-shared.mjs --refresh` here, followed
by `make frontend`, `make check` and `make browser`. Review the changes to
`frontend/shared.json` and the generated files together.

## Maintain the optical gallery

Edit `examples/catalog.json` to change a model or its optional study. Give each model a unique name. Studio uses that name to associate detector baselines, native previews and saved study rows with the model.

Set each entry’s `preview` for **Best view**. Use `solution` for volumetric fluence, `geometry` for the native 3D model, `surface` for the solved XY surface or `section` for the central XZ fluence. Use `top` and `depth` for geometry projections when source spacing or inclusion depth is the main point. These projections include objects outside the central plane.

1. Run `make gallery-check` before updating references. It solves every model and compares detector powers in µW using a relative tolerance of 1% and an absolute tolerance of 1e-8 µW. Investigate differences before accepting a new baseline.
2. Run `make gallery` with Chromium available after reviewing the changes. This replaces the reference readings and signed sections, captures geometry and solution views, reruns the studies and builds the packaged assets. Review changes in both `frontend/src/` and `momentrt_studio/assets/`.
3. Run `make gallery-check`, `make check` and `make browser`. In Studio, open **Checks** and expand the changed models to inspect their signed minima, power balance and detector readings. Open **Studies** and inspect the saved samples against their parameter definitions.

The regression checks require finite fields, finite nonnegative detector powers, relative power imbalance at most 1e-6 and linear residual at most 1e-8. A negative nodal fluence is reported separately. A repeatable solution can still fail that physical check. Inspect mesh refinement, source resolution and transport approximation before using the readings quantitatively. Agreement with a stored run does not establish agreement with experimental measurements.
