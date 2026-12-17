# <img src="https://raw.githubusercontent.com/MartinPdeS/MomentRT-Studio/HEAD/frontend/src/radiance.svg" width="36" alt=""> MomentRT Studio

**Build a 3D optical experiment in your browser. See where the light goes and how much reaches each detector.**

[![PyPI](https://img.shields.io/pypi/v/MomentRT-Studio?label=PyPI&color=23679C)](https://pypi.org/project/MomentRT-Studio/)
[![Anaconda](https://img.shields.io/conda/v/martinpdes/momentrt-studio?label=Conda&color=25856C)](https://anaconda.org/martinpdes/momentrt-studio)
[![Check Studio](https://github.com/MartinPdeS/MomentRT-Studio/actions/workflows/check.yml/badge.svg)](https://github.com/MartinPdeS/MomentRT-Studio/actions/workflows/check.yml)
[![Python](https://img.shields.io/badge/Python-3.12%2B-23679C)](https://pypi.org/project/MomentRT-Studio/)

[Studio guide](https://github.com/MartinPdeS/MomentRT-Studio/blob/master/docs/index.rst) · [MomentRT solver](https://github.com/MartinPdeS/MomentRT) · [Release notes](https://github.com/MartinPdeS/MomentRT-Studio/releases)

![Twin illumination with two bright fluence peaks around a central detector and collected power in the left panel](https://raw.githubusercontent.com/MartinPdeS/MomentRT-Studio/HEAD/docs/images/twin-illumination.png)

*Twin illumination · Two 0.5 mW sources flank a single detector. The detector collects 47.544 µW in this run, about 4.75% of the total input.*

## Launch Studio

Use Python 3.12 or newer and a WebGL-enabled browser. The package includes the browser interface and installs [MomentRT](https://github.com/MartinPdeS/MomentRT) for the numerical calculations.

~~~sh
python -m pip install MomentRT-Studio
MomentRT-Studio
~~~

With Conda, install with `conda install -c martinpdes -c conda-forge momentrt-studio` and run the same launcher.

Studio opens [127.0.0.1:8050](http://127.0.0.1:8050). The server and solver run locally on your computer. Press **Ctrl+C** in the terminal to stop the server. To choose another port and open the browser yourself, run `python -m momentrt_studio --no-browser --port 8051`.

## Why do two equally distant detectors disagree?

Open **Inclusions → Two contrasts** in the example gallery. A source sits midway between two identical detectors. Under the surface, an absorbing sphere lies on one side and a strongly scattering block on the other.

| 1 · Inspect the sample | 2 · Check the mesh |
| --- | --- |
| ![Inclusions editor showing a sphere and a box under the three contacts](https://raw.githubusercontent.com/MartinPdeS/MomentRT-Studio/HEAD/docs/images/geometry.png) | ![Tetrahedral mesh with finer elements near the surface contacts](https://raw.githubusercontent.com/MartinPdeS/MomentRT-Studio/HEAD/docs/images/mesh.png) |
| Select either inclusion to inspect its position, shape and optical coefficients. | Open **Mesh** to see how the tetrahedra resolve the contact footprints. Leave the example settings unchanged for this run. |

Select **Run simulation**, then **Results → Fluence → Inclusion effect**. In the lower panel, choose **Section → XZ** and set **Y to 0 mm**. The dotted outlines show where the plane intersects the two objects.

![Inclusion effect with a blue decrease near the sphere, an orange increase near the block and the XZ field section below](https://raw.githubusercontent.com/MartinPdeS/MomentRT-Studio/HEAD/docs/images/inclusion-effect.png)

| Detector | Collected power | Share of 1 mW | Change from the reference |
| --- | ---: | ---: | ---: |
| D1 · sphere side | 11.856 µW | 1.186% | −19.33% |
| D2 · block side | 13.462 µW | 1.346% | −10.46% |

**Both detectors lose power, even though fluence rises in the orange region.** The colors show a local change in the field. Each detector integrates outgoing light over its aperture. Studio removes both inclusions together for the reference solve, so each percentage includes the influence of both objects.

Try deleting just the sphere with **Delete** or **Backspace**, then run again. How much of the difference remains? **Ctrl+Z** or **⌘Z** restores the object.

## Follow the light or follow the detector

| Flux · Twin illumination | Absorption sensitivity · Two contrasts |
| --- | --- |
| ![Flux arrows spreading into the sample from two illuminated disks](https://raw.githubusercontent.com/MartinPdeS/MomentRT-Studio/HEAD/docs/images/flux.png) | ![Sensitivity concentrated between the source and selected detector D1](https://raw.githubusercontent.com/MartinPdeS/MomentRT-Studio/HEAD/docs/images/sensitivity.png) |
| Arrowheads show the projected direction of energy flow. Color shows its magnitude. | Select D1, then D2. The sensitive region shifts with the detector. It shows where a small absorption change affects the reading. |

**Fluence** shows the field produced by the source. **Adjoint** shows how the selected detector responds to a source at each position. Use P1 for the adjoint and absorption sensitivity views.

For tetrahedral models, **Section** samples the solved field directly. The 3D display spacing controls the volume texture. To check a detector prediction, refine the mesh and compare the readings under **Studies**. The examples illustrate model behavior and require independent validation for quantitative use.

## Explore fiber probes

Open **Fibers** in the gallery. **Six around one** places six launch fibers around a central receiver. Use **Matrix** to compare paths, or try **Collection NA** to see how two receivers with identical footprints accept different fractions of light.

Choose **Optical fiber** under **Sources** or **Detectors** to set core diameter, numerical aperture and coupling index. Open **Direction & interface** for tilt, Fresnel loss and launch profiles. Try **Tilted Gaussian** in P3 and reverse the azimuth to swap the stronger detector. Near-source power can differ substantially from Monte Carlo. Studio 0.4 requires MomentRT 0.19.x. GPU options require a device-enabled OptiFEM build. See [optical fibers](https://github.com/MartinPdeS/MomentRT-Studio/blob/master/docs/index.rst#optical-fibers) for the assumptions.

## Take the experiment with you

- **Save JSON** preserves the model for another session or computer.
- **Python** exports a script that rebuilds the setup and runs it with MomentRT.
- **Studies** sweeps one or two parameters. Save the study to keep the tested configurations, readings and reports.
- **CSV** exports numerical data. **PNG** and **SVG** export charts.

See the [Studio guide](https://github.com/MartinPdeS/MomentRT-Studio/blob/master/docs/index.rst) for model assumptions, layer comparisons, detector matrices and export formats.

## Development

~~~sh
python -m pip install -e ../MomentRT -e ".[test,docs]"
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

Created by Martin Poinsinet de Sivry-Houle · [MIT license](https://github.com/MartinPdeS/MomentRT-Studio/blob/master/LICENSE)
