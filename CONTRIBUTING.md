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

### Shared 3D renderer

The mesh adapter in `frontend/src/mesh-display.js` converts millimetres and
positive-down sample depths into centered GPU buffers. Edit the renderer
itself in OptiFEM-Studio/frontend/renderer. After installing the OptiFEM
frontend development dependencies, run `node frontend/sync-renderer.mjs`
here. An optional argument selects a different renderer source directory.
Commit `frontend/renderer.json` and `momentrt_studio/assets/studio-renderer.js`
together. The pin lets `make frontend-check` verify the module independently.
Use `make browser` to test the camera and mesh modes.
