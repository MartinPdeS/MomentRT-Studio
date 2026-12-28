MomentRT-Studio
===============

.. image:: https://raw.githubusercontent.com/MartinPdeS/MomentRT-Studio/HEAD/frontend/src/radiance.svg
   :alt: MomentRT-Studio logo
   :width: 64px

Local browser workspace for light transport simulations with MomentRT

|mps-pypi| |mps-downloads| |mps-pypi-release|

|mps-conda| |mps-conda-downloads| |mps-conda-release|

**Build a 3D optical experiment in your browser. See where the light goes and how much reaches each detector.**

`Studio guide <https://github.com/MartinPdeS/MomentRT-Studio/blob/master/docs/index.rst>`__ · `MomentRT solver <https://github.com/MartinPdeS/MomentRT>`__ · `Release notes <https://github.com/MartinPdeS/MomentRT-Studio/releases>`__

|mps-docs| |mps-python|

.. figure:: https://raw.githubusercontent.com/MartinPdeS/MomentRT-Studio/HEAD/docs/images/twin-illumination.png

   Two 0.5 mW sources flank a single detector. The detector collects 47.544 µW in this run, about 4.75% of the total input.


Installation
------------

Use Python 3.12 or newer and a WebGL-enabled browser. The package includes the browser interface and installs `MomentRT <https://github.com/MartinPdeS/MomentRT>`__ for the numerical calculations.

.. code:: sh

   python -m pip install MomentRT-Studio
   MomentRT-Studio

With Conda, install with ``conda install -c martinpdes -c conda-forge momentrt-studio`` and run the same launcher.

Studio opens `127.0.0.1:8050 <http://127.0.0.1:8050>`__. The server and solver run locally on your computer. Press **Ctrl+C** in the terminal to stop the server. To choose another port and open the browser yourself, run ``python -m momentrt_studio --no-browser --port 8051``.

Why do two equally distant detectors disagree?
----------------------------------------------

Open **Inclusions → Two contrasts** in the example gallery. A source sits midway between two identical detectors. Under the surface, an absorbing sphere lies on one side and a strongly scattering block on the other.

+----------------------------------------------------------------------------------+----------------------------------------------------------------------------------------------------------------------------+
| 1 · Inspect the sample                                                           | 2 · Check the mesh                                                                                                         |
+==================================================================================+============================================================================================================================+
| |Inclusions editor showing a sphere and a box under the three contacts|          | |Tetrahedral mesh with finer elements near the surface contacts|                                                           |
+----------------------------------------------------------------------------------+----------------------------------------------------------------------------------------------------------------------------+
| Select either inclusion to inspect its position, shape and optical coefficients. | Open **Mesh** to see how the tetrahedra resolve the contact footprints. Leave the example settings unchanged for this run. |
+----------------------------------------------------------------------------------+----------------------------------------------------------------------------------------------------------------------------+

Select **Run simulation**, then **Results → Fluence → Inclusion effect**. In the lower panel, choose **Section → XZ** and set **Y to 0 mm**. The dotted outlines show where the plane intersects the two objects.

|Inclusion effect with a blue decrease near the sphere, an orange increase near the block and the XZ field section below|

================ =============== ============= =========================
Detector         Collected power Share of 1 mW Change from the reference
================ =============== ============= =========================
D1 · sphere side 11.856 µW       1.186%        −19.33%
D2 · block side  13.462 µW       1.346%        −10.46%
================ =============== ============= =========================

**Both detectors lose power, even though fluence rises in the orange region.** The colors show a local change in the field. Each detector integrates outgoing light over its aperture. Studio removes both inclusions together for the reference solve, so each percentage includes the influence of both objects.

Try deleting just the sphere with **Delete** or **Backspace**, then run again. How much of the difference remains? **Ctrl+Z** or **⌘Z** restores the object.

.. |Inclusions editor showing a sphere and a box under the three contacts| image:: https://raw.githubusercontent.com/MartinPdeS/MomentRT-Studio/HEAD/docs/images/geometry.png
.. |Tetrahedral mesh with finer elements near the surface contacts| image:: https://raw.githubusercontent.com/MartinPdeS/MomentRT-Studio/HEAD/docs/images/mesh.png
.. |Inclusion effect with a blue decrease near the sphere, an orange increase near the block and the XZ field section below| image:: https://raw.githubusercontent.com/MartinPdeS/MomentRT-Studio/HEAD/docs/images/inclusion-effect.png

Follow the light or follow the detector
---------------------------------------

+------------------------------------------------------------------------------------+----------------------------------------------------------------------------------------------------------------------------------+
| Flux · Twin illumination                                                           | Absorption sensitivity · Two contrasts                                                                                           |
+====================================================================================+==================================================================================================================================+
| |Flux arrows spreading into the sample from two illuminated disks|                 | |Sensitivity concentrated between the source and selected detector D1|                                                           |
+------------------------------------------------------------------------------------+----------------------------------------------------------------------------------------------------------------------------------+
| Arrowheads show the projected direction of energy flow. Color shows its magnitude. | Select D1, then D2. The sensitive region shifts with the detector. It shows where a small absorption change affects the reading. |
+------------------------------------------------------------------------------------+----------------------------------------------------------------------------------------------------------------------------------+

**Fluence** shows the field produced by the source. **Adjoint** shows how the selected detector responds to a source at each position. Use P1 for the adjoint and absorption sensitivity views.

For tetrahedral models, **Section** samples the solved field directly. The 3D display spacing controls the volume texture. To check a detector prediction, refine the mesh and compare the readings under **Studies**. The examples illustrate model behavior and require independent validation for quantitative use.

.. |Flux arrows spreading into the sample from two illuminated disks| image:: https://raw.githubusercontent.com/MartinPdeS/MomentRT-Studio/HEAD/docs/images/flux.png
.. |Sensitivity concentrated between the source and selected detector D1| image:: https://raw.githubusercontent.com/MartinPdeS/MomentRT-Studio/HEAD/docs/images/sensitivity.png

Explore fiber probes
--------------------

Open **Fibers** in the gallery. **Six around one** places six launch fibers around a central receiver. Use **Matrix** to compare paths, or try **Collection NA** to see how two receivers with identical footprints accept different fractions of light.

Choose **Optical fiber** under **Sources** or **Detectors** to set core diameter, numerical aperture and coupling index. Open **Direction & interface** for tilt, Fresnel loss and launch profiles. Try **Tilted Gaussian** in P3 and reverse the azimuth to swap the stronger detector. Near-source power can differ substantially from Monte Carlo. The optical lab requires MomentRT 0.20.x. GPU options require a device-enabled OptiFEM build. See `optical fibers <https://github.com/MartinPdeS/MomentRT-Studio/blob/master/docs/index.rst#optical-fibers>`__ for the assumptions.

How deep is the absorber?
-------------------------

Open **Studies → Absorber depth and contrast → Inspect saved run**. Select **Depth projection** and compare D1 with D2 as the target moves. Each square in the response map is a solved sample. Choose **Robust** to rank depths by their worst response across all five absorption coefficients.

.. image:: https://raw.githubusercontent.com/MartinPdeS/MomentRT-Studio/HEAD/docs/images/absorber-study.png
   :alt: Forty samples of a two-detector response with a depth projection and a response map

The `model library <https://github.com/MartinPdeS/MomentRT-Studio/blob/master/examples/catalog.json>`__ contains 33 models and 12 studies with 167 saved samples. Inspect signed surface and section maps or open **Checks** for numerical diagnostics. The saved readings are simulation baselines. They do not establish accuracy against measured data.

Eight saved optical studies
---------------------------

Choose **Browse studies** on the home page. Select a card to configure a run or **Inspect saved run** to explore existing results. Switch between **Dashboard** and **Samples** to compare plots and measurements.

Start with **Find the hidden absorber**. Eight readings locate an absorption change in a six-bin reconstruction. Inspect the synthetic target, change the smoothing penalty and compare the recovered peak with the original 0.003 mm⁻¹.

Explore tilted beams, amplifier clipping, mesh convergence, two-layer recovery, oxygenation spectra, adjoint fitting and robust probe design in the `study walkthrough <https://github.com/MartinPdeS/MomentRT-Studio/blob/master/docs/index.rst#saved-optical-studies>`__.

Optical laboratory
------------------

Open **Contact sensor → Lab** and check whether the power stabilizes as the mesh gets finer. Compare solvers and enter measured powers to test agreement with an experiment.

- **Materials** samples tissue models, literature ranges and measured spectra.
- **Instrument** estimates photocurrent, noise, saturation and digital readout.
- **Reconstruction** fits absorption changes by region or across an XZ grid. Check the rank before interpreting a map.
- **Compare** links two solved fields with a common color scale and exports signed or relative differences.

Follow the `laboratory walkthrough <https://github.com/MartinPdeS/MomentRT-Studio/blob/master/docs/index.rst#optical-laboratory>`__ for worked inputs and assumptions.

Take the experiment with you
----------------------------

- **Keep in project** attaches named studies. **Save JSON** preserves the model and those definitions for another session or computer.
- **Python** exports a script that rebuilds the setup and runs it with MomentRT.
- **Studies** sweeps one or two parameters. Save the study to keep the tested configurations, readings and reports.
- **Studies → Optimization** searches within bounds for detector power, coupling or skin selectivity. Try **Contact sensor**, vary only base absorption and match 38 µW with the P1 adjoint. See the `optimization examples <https://github.com/MartinPdeS/MomentRT-Studio/blob/master/docs/index.rst#optimize-a-sensor>`__ for placement uncertainty and spectral inputs.
- **CSV** exports numerical data. **PNG** and **SVG** export charts.

See the `Studio guide <https://github.com/MartinPdeS/MomentRT-Studio/blob/master/docs/index.rst>`__ for model assumptions, layer comparisons, detector matrices and export formats.

Citation
--------

Cite the Studio version used in your experiment using the
`software citation <https://github.com/MartinPdeS/MomentRT-Studio/blob/HEAD/CITATION.cff>`__.
Report the MomentRT solver version and mesh settings alongside your results.

Contributing
------------

|mps-ci| |mps-coverage|

For development setup, tests, and pull requests, see the `contributing guide <https://github.com/MartinPdeS/MomentRT-Studio/blob/HEAD/CONTRIBUTING.md>`__.

Contact
-------

For questions, contact `Martin Poinsinet de Sivry-Houle <mailto:martin.poinsinet.de.sivry@gmail.com?subject=MomentRT-Studio>`__.

License
-------

MomentRT-Studio is licensed under `MIT <https://github.com/MartinPdeS/MomentRT-Studio/blob/HEAD/LICENSE>`__.

.. |mps-python| image:: https://img.shields.io/pypi/pyversions/momentrt-studio.svg?style=flat&labelColor=282D35&logoColor=white&label=Python&logo=python&color=505E70
   :height: 22px
   :alt: Supported Python versions
   :target: https://pypi.org/project/momentrt-studio/

.. |mps-pypi| image:: https://img.shields.io/pypi/v/momentrt-studio.svg?style=flat&labelColor=282D35&logoColor=white&label=PyPI&logo=pypi&color=23679C
   :width: 110px
   :height: 22px
   :alt: PyPI version
   :target: https://pypi.org/project/momentrt-studio/

.. |mps-downloads| image:: https://img.shields.io/badge/dynamic/xml?url=https%3A%2F%2Fpepy.tech%2Fbadge%2Fmomentrt-studio&query=%28%2F%2F%2A%5Blocal-name%28%29%3D%27text%27%5D%29%5Blast%28%29%5D%2Ftext%28%29&style=flat&labelColor=282D35&logoColor=white&label=Total+downloads&logo=simpleanalytics&color=23679C
   :width: 165px
   :height: 22px
   :alt: Total PyPI downloads
   :target: https://pepy.tech/projects/momentrt-studio

.. |mps-pypi-release| image:: https://img.shields.io/badge/dynamic/xml?url=https%3A%2F%2Fpypi.org%2Frss%2Fproject%2Fmomentrt-studio%2Freleases.xml&query=substring%28%2Frss%2Fchannel%2Fitem%5B1%5D%2FpubDate%2C+6%2C+11%29&style=flat&labelColor=282D35&logoColor=white&label=Released&logo=pypi&color=23679C
   :width: 167px
   :height: 22px
   :alt: Latest PyPI release date
   :target: https://pypi.org/project/momentrt-studio/#history

.. |mps-docs| image:: https://img.shields.io/github/actions/workflow/status/MartinPdeS/MomentRT-Studio/deploy_documentation.yml?style=flat&labelColor=282D35&logoColor=white&label=Docs&logo=readthedocs
   :height: 22px
   :alt: Documentation
   :target: https://github.com/MartinPdeS/MomentRT-Studio/blob/master/docs/index.rst

.. |mps-ci| image:: https://img.shields.io/github/actions/workflow/status/MartinPdeS/MomentRT-Studio/tests.yml?style=flat&labelColor=282D35&logoColor=white&label=Tests&logo=githubactions
   :height: 22px
   :alt: Tests
   :target: https://github.com/MartinPdeS/MomentRT-Studio/actions/workflows/tests.yml

.. |mps-coverage| image:: https://img.shields.io/badge/dynamic/xml?url=https%3A%2F%2Fraw.githubusercontent.com%2FMartinPdeS%2FMomentRT-Studio%2Fpython-coverage-comment-action-data%2Fbadge.svg&query=%28%2F%2F%2A%5Blocal-name%28%29%3D%27text%27%5D%29%5Blast%28%29%5D%2Ftext%28%29&style=flat&labelColor=282D35&logoColor=white&label=Coverage&logo=codecov&color=505E70
   :height: 22px
   :alt: Test coverage
   :target: https://htmlpreview.github.io/?https://github.com/MartinPdeS/MomentRT-Studio/blob/python-coverage-comment-action-data/htmlcov/index.html

.. |mps-conda| image:: https://img.shields.io/conda/vn/martinpdes/momentrt-studio?style=flat&labelColor=282D35&logoColor=white&label=Conda&logo=anaconda&color=286A50
   :width: 110px
   :height: 22px
   :alt: Conda version
   :target: https://anaconda.org/martinpdes/momentrt-studio

.. |mps-conda-downloads| image:: https://img.shields.io/conda/dn/martinpdes/momentrt-studio?style=flat&labelColor=282D35&logoColor=white&label=Total+downloads&logo=simpleanalytics&color=286A50
   :width: 165px
   :height: 22px
   :alt: Total Conda downloads
   :target: https://anaconda.org/martinpdes/momentrt-studio

.. |mps-conda-release| image:: https://img.shields.io/badge/dynamic/xml?url=https%3A%2F%2Fanaconda.org%2Fmartinpdes%2Fmomentrt-studio%2Fbadges%2Flatest_release_date.svg&query=%28%2F%2F%2A%5Blocal-name%28%29%3D%27text%27%5D%29%5Blast%28%29%5D%2Ftext%28%29&style=flat&labelColor=282D35&logoColor=white&label=Released&logo=anaconda&color=286A50
   :width: 167px
   :height: 22px
   :alt: Latest Conda release date
   :target: https://anaconda.org/martinpdes/momentrt-studio
