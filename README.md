# MomentRT Studio

Build a light transport model, inspect the tetrahedral mesh and compare detector readings in a local browser workspace. Start with **Off-center absorber** to see how an inclusion affects fluence, the adjoint field and absorption sensitivity.

Studio contains the browser interface, local Python server and simulation worker. [MomentRT](https://github.com/MartinPdeS/MomentRT) provides the numerical solvers. This checkout targets MomentRT 0.17.x.

## Run locally

Use Python 3.12 or newer. Install from PyPI with `python -m pip install MomentRT-Studio`
or from Anaconda with `conda install -c martinpdes -c conda-forge momentrt-studio`.

Launch the editor in the same environment.

~~~sh
MomentRT-Studio
~~~

Open [127.0.0.1:8050](http://127.0.0.1:8050) in a WebGL-enabled browser. For another port, use `python -m momentrt_studio --no-browser --port 8051`. The server binds to loopback for single-user use. Press Ctrl+C to stop it.

Open an example, select **Mesh** to inspect the resolution and click **Run simulation**. The [Studio guide](https://github.com/MartinPdeS/MomentRT-Studio/blob/master/docs/index.rst) explains model setup, field plots, detector comparisons and numerical limitations. Save projects as JSON before switching computers or browser origins.

## Development

~~~sh
python -m pip install -e ".[test,docs]"
python -m pytest
python -m sphinx -W -b html docs build/docs
python -m playwright install chromium
python tests/browser_smoke.py
~~~

The browser check starts a temporary server on a free loopback port and solves a contact model. It leaves other Studio sessions running.

Edit the interface in `frontend/index.html` and `frontend/src/`. Run the following commands after a frontend change.

~~~sh
cd frontend
npm ci
npm test
npm run build
~~~

Keep the generated files in `momentrt_studio/assets/` alongside frontend changes. The wheel includes these assets so users can run Studio without Node.js.

## License

Extracted from the MomentRT development checkout under the [MIT license](https://github.com/MartinPdeS/MomentRT-Studio/blob/master/LICENSE).

Author · Martin Poinsinet de Sivry-Houle
