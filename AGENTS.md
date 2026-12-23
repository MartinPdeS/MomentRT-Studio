# Repository instructions

- Use `~/Desktop/GitRepositories/git-repo_venv/bin/python` for local installs, tests and examples unless another environment is requested. Invoke pip through that interpreter. Flag dependency conflicts before changing the shared environment.
- Prefer editable development installs. Verify the import path from outside the checkout with `PYTHONPATH` unset.
- Use descriptive names, keyword arguments in examples and NumPy-style docstrings for public Python APIs. Document units and array shapes where relevant.
- Keep single-use logic inline. Preserve reusable APIs and required callbacks. Show setup, inputs with units, execution and results in reading order.
- Edit the browser interface in `frontend/index.html` and `frontend/src/`. Run `make frontend` and include the corresponding generated assets.
- Edit `readme.yml` and run `make readme` to update `README.rst`.
- Run the relevant tests and `git diff --check`. Use `make browser` for changes to the interactive simulation path.
