MomentRT Studio
===============

Run ``python -m momentrt_studio`` to open the local editor. Use
``--no-browser --port 8050`` to start the server without opening a window.
Open the printed loopback address in a WebGL-enabled browser. Stop the
server with Ctrl+C.

Choose a contact example, edit the sample and disks, inspect the fitted
mesh, then select **Validate** and **Run simulation**. The inspector
reports detector power, sampled areas, energy balance and model limitations.
Inspect the fluence plot and repeat with smaller mesh steps before
interpreting the readings. Studio caps FEM nodes at 25,000 for P1, 9,000
for SP3 and 3,500 for P3 to bound interactive solves.

Editor workspace
----------------

Use the left navigation to edit the sample, contacts, inclusions and solver.
On compact screens these controls move above the viewport. **Views** opens
the geometry, mesh, supported solution fields and camera presets. Solve first
to enable the field options. Hover over a control or focus it with Tab for
help in the status bar.

Select **Console** to follow solver stages and study samples, or **Diagnostics**
to inspect the active model or selected study sample. Drag the top edge to
resize the floating panel. Select the same tab again to close it.

In **Queue**, select **Add snapshot**, change the model and add another
snapshot. **Run queue** solves the captured configurations in order and
opens numbered project tabs without switching away from your work. A failed
solve stops the queue. Stopping leaves pending snapshots available until
you close or reload the page. Save any projects you want to keep.

Explore the library
-------------------

Use **Models** to search 33 experiments by name, solver or material. Each card
shows D1 power in microwatts for the original settings. **Best view** selects a preview
for each example. Switch to a common 3D view, geometry projection or fluence
plane to compare models. The surface and center section use
individual inverse hyperbolic sine scales. Cyan pixels mark negative samples.
A negative nodal minimum can be outside the displayed plane. Check mesh and
boundary resolution before interpreting such a solution. Starred models are
stored locally in this browser.

The **Checks** list records the default simulations. Its balance check uses
absolute input minus absorbed and escaping power, divided by input power,
with a limit of 1e-6. The relative linear residual limit is 1e-8. A separate
check flags any negative fluence node. In a solved model select **Checks**
to set tolerances, compare open projects by detector number and export a
JSON record. A detector change compares to the named gallery baseline even
after edits. Use consistent apertures, units and sources in comparisons.
Neither algebraic check measures mesh error or experimental agreement.

Study workflow
--------------

Select **Studies** on the home screen. Open a card to design a new run,
or choose **Inspect saved run** to review completed samples offline.
The editor **Model** menu also lists attached studies. **Keep in project**
stores up to 12 named definitions. **Run study** stays in the same workspace.
Open the parameter details while running to inspect the ranges.
Use **Save study** to retain the results of one run.

.. figure:: images/absorber-study.png
   :alt: Depth map, sample and detector response for a buried absorber

   Eight depths and five absorption coefficients give 40 samples.

Select a cell, a table row or a sample number to inspect it. Top and depth
views project all contacts and inclusions onto a plane. Select **Fluence
section** and solve only the samples you need. A central XZ section is
cached in this project tab for each exact model. **Open sample in editor**
creates a separate editable model.

Choose **Maximize**, **Minimize** or **Match** for one detector. Match uses
absolute deviation from a target in the plotted units. For two axes,
**Robust** compares each first-axis value under its least favorable
second-axis setting. It excludes incomplete columns. The result is a
choice among sampled configurations, without continuous optimization or
an uncertainty guarantee.

Saved optical studies
---------------------

Choose **Browse studies** on the home page. Select a card to configure
a new run or **Inspect saved run** to review its stored results.
Use **Dashboard** for plots and **Samples** for tables. **Start run**
recomputes the study. Optimization studies use **Optimize**.
Select **Back to 3D editor** to inspect the model. Editing the physical
model clears cached results.

* **Find the hidden absorber** uses eight channels to recover six changes
  across a 6 × 3 mm section. The expected peak is +0.003 inverse mm in
  the shallow right bin. Select **Open synthetic target** to inspect the
  forward model. The generator also solves a zero-contrast control to
  check whether the mesh change alone biases the synthetic data.
* **Steer a beam through tissue** compares opposite receivers under
  tilted illumination. Inspect the P3 warnings before comparing the
  channel ratio. Reverse the source azimuth and repeat the measurement.
* **One amplifier, four distances** drives a 1.8 V converter. Read the
  output table, then reduce gain from 150 to 10 kΩ. Observe which
  quantities change downstream of the photodiode.
* **When a small residual misleads** demonstrates an unresolved 2%
  power target despite a small algebraic residual. Inspect the separate
  angular comparison before changing mesh settings.
* **Separate two absorbing layers** uses a second forward simulation
  to create four observations. Check whether constraining changes to
  be nonnegative prevents recovery of the negative base change.
* **Oxygen in the optical spectrum** explores a perfused tissue model.
  Compare 660 and 850 nm before and after changing oxygen saturation.
* **Fit a detector with adjoints** matches 38 µW by varying absorption.
  Check the gradient and inspect the resulting model on a finer mesh.
* **Design a dermis-sensitive probe** tests three offsets per design.
  Inspect the trade-off between footprint and sensitivity. Feasibility
  covers the selected design constraints. Negative fluence still needs
  investigation before drawing physical conclusions.

These are simulations. The inverse problems use synthetic measurements
from the same transport model, without random noise added. The supplied
RMS values determine the fit weights. They do not establish experimental
accuracy. Run ``make flagships`` in a development checkout to regenerate
the examples with the installed MomentRT engine and Playwright.

Optical laboratory
------------------

Open **Contact sensor** and choose **Lab**. Each tab keeps its inputs
during the session. Model edits invalidate the analysis. Export the
analysis JSON to retain the model, settings and numerical tables.
Lab inputs and reports are separate from saved study plans.

**Accuracy.** Start with three solves and a spacing divisor of 1.4.
Each pass refines global and contact mesh targets with automatic detector
refinement disabled. Two consecutive changes for every detector must
stay within the absolute floor plus the chosen percentage of the previous
power. The finest solve must pass all checks. Optional reference powers
use the same test against measurements. Percent error is undefined for
a zero reference and nonzero prediction.

The second solver runs at the initial mesh targets. Compare its readings
separately. Mesh convergence cannot establish the validity of an angular
approximation. Consult the independent
`sensor validation study <https://github.com/MartinPdeS/MomentRT/blob/master/docs/source/sensor_validation.rst>`__
for Monte Carlo comparisons.

**Materials.** Try perfused dermis at 850 nm. Vary blood volume,
oxygenation, hydration or the scattering law. Blood and water options
use absorption from the mixture endpoints with user-defined scattering.
For measured data, supply a source and numeric rows without a header.
Columns are wavelength (nm), absorption and reduced scattering (both
inverse mm), then anisotropy. These illustrative rows interpolate to
0.15 and 0.75 inverse mm at 850 nm.

.. code-block:: text

   800, 0.10, 1.0, 0.7
   900, 0.20, 0.5, 0.9

The thirteen literature entries use numerical ranges from
`Table 1 of the photon diode study <https://pmc.ncbi.nlm.nih.gov/articles/PMC4918570/#t001>`__.
They combine sources near the 830 nm experiment, including 850 nm liver
absorption. Studio divides the inverse cm entries by ten to obtain
inverse mm. The low, midpoint and high choices are illustrative.
The index and anisotropy are assumptions. Opening a uniform copy replaces
layers and inclusions with a single monochromatic material.

**Instrument.** Set response to 0.5 A/W and filter transmission to 0.9.
Read each detector at 100 Hz, then lower the current limit to 1 µA to
inspect saturation. RMS current combines independent shot and white
read noise. Maximum bandwidth at target SNR assumes white noise and
excludes quantization. The ideal unipolar converter uses a DC-coupled
transimpedance stage including dark current.

**Reconstruction.** With P1, enter one pair per detector in D1 order.
For Contact sensor, try 38, 0.01 for a 38 µW observation with
0.01 µW RMS noise. Loading the baseline gives a zero-change control.
Regional fits use noise-weighted linear absorption sensitivities
and a scaled quadratic penalty. The nonnegative option constrains the
change. Studio re-solves physically admissible regional fits for uniform
and layered projects, including their inclusions. Inspect the residuals
in noise units before opening the recovered copy.

**XZ bins** groups tetrahedra by centroid across the full Y extent.
Total variation penalizes differences between adjacent bins. A single
detector cannot determine nine independent changes. Check rank and
singular values before interpreting a map. Binned and fixed skin fits
show linear predictions only.

**Compare.** Solve two tabs with equal width, depth and display shape.
Select a section, position and reference. Zoom the paired plots together
or view current minus reference. Relative maps divide by the absolute
reference and mask zero denominators. These are interpolated fluence
maps. Export SVG or a 3000 by 1700 pixel PNG.

Optimize a sensor
-----------------

Open a model and choose **Studies → Optimization**. Select a detector,
a response and a goal. Select design variables and set the bounds.
The search starts at the current values clipped to those bounds. The
budget counts attempted designs, including invalid placements. The step
limit is a percentage of each variable's range.

**Explore then refine** samples a deterministic Halton sequence before
local refinement. The sampled Pareto front keeps feasible trials for
which no other trial improves the objective or span without worsening
the other. Select a trial to inspect it. For fixed-mesh absorption fits,
**Check gradient** runs two more solves outside the search budget and
compares the adjoint derivative with a centered difference.

**Fit a detector reading.** Open **Contact sensor**. Clear **S1 distance**
and enable **Base μa**. Select **Match** for collected power and enter
38 µW. Choose **Optimize**. With the default mesh the initial response is
about 38.37 µW. Inspect the reported derivative and the fit before choosing
**Open best design**. The new tab contains the nominal model. Solve it
again with a finer mesh to assess discretization error. This example uses
a synthetic target and a single free coefficient.

**Design a skin probe.** Open **Skin at 850 nm**. The default objective
maximizes dermal sensitivity minus the weighted epidermal sensitivity.
Each term is the negative derivative of log detector power with respect
to regional absorption, expressed in mm. Set a minimum received power
of 1 µW, a maximum span of 6 mm and a placement tolerance of 0.05 mm.
Try a separation range from 2 to 3.5 mm. Studio tests the nominal distance
and both offsets along the ray from S1 to the detector. For coincident
contacts the direction is positive x. The footprint is the largest
edge-to-edge span across all contact pairs, including diameters.
Every placement must meet both constraints. The search ranks designs by
their worst response or largest absolute target error. It cannot certify
untested offsets. Check warnings about negative fluence before interpreting
any numerical optimum.

**Use a measured spectrum.** Choose a uniform sample without inclusions.
Enable **Wavelength** and set bounds within your table. For a test with
650–950 nm bounds, use these illustrative synthetic rows::

   650, 0.01, 1.1
   950, 0.10, 1.3

Each row gives wavelength in nm, absorption and reduced scattering in
inverse mm. Studio linearly interpolates both coefficients with refractive
index and anisotropy held fixed. This excludes simultaneous optimization
of base absorption. The skin preset is defined only at 850 nm.

**How the search works.** For base absorption alone with P1, a fixed mesh
and zero placement uncertainty, a projected adjoint step follows the
signed derivative. Matching uses a bounded Newton step. Other cases use
a bounded coordinate search. It tests both directions and halves the step
when no improvement is found. The skin objectives use P1 adjoints for
regional sensitivity, with derivative-free geometry updates. These are
local searches. Compare multiple initial designs and verify the solution
independently. A budget stop does not establish convergence.

Select a trial number to inspect its geometry. **Save study** exports the
optimization definition and original model. **Keep in project** attaches
the definition to the project. **Export trials CSV** records each tested
placement of successful designs and flags invalid designs. The result
reports the best feasible trial observed so far.

Project files
-------------

**Save JSON** downloads the project settings for reopening or dropping
onto the workspace. Older projects saved in this browser remain accessible
on the home screen at the same address. Use **Save material** to keep an absorption and reduced
scattering pair locally at the active wavelength.

Edits update the geometry without launching a solve. **Run simulation**
starts a calculation with stage updates in the status bar. **Cancel**
stops the current simulation worker. After physical edits, **Previous
solution** opens the last solved settings and results in a separate tab.
Press Ctrl+K or Command+K to search for objects and actions. Use the arrow
keys to highlight a match, Enter to select it or Escape to cancel.

Use Ctrl or Command with C and V to copy an object between tabs, S to save JSON, Z to undo
and Shift+Z to redo. Ctrl+Enter or Command+Enter runs the simulation.

Editing the scene
~~~~~~~~~~~~~~~~~

Use the top tabs to edit objects, inspect the mesh or configure the
solver. On narrow screens, the tabs wrap onto two rows.
Select **Sample** to return to the system view. Choose **Layered** under
**Medium** to add the upper layer.

Use **Add** in the **Sources**, **Detectors** or **Inclusions** tab.
Choose an object in the list. Its colored dot toggles visibility and
its menu offers renaming, duplication, copying and deletion. Select a disk or inclusion and drag
it in the x-y plane. Set the center depth of an inclusion in its inspector. The
top face is z = 0 and positive z points into the sample. All sources
share one wavelength. Disk sources specify incoming diffuse power.
Disk detectors accept the full outward hemisphere. Overlapping
apertures may count the same escaping power.

The system view shows construction geometry. Later inclusions take precedence where objects overlap.
Visibility switches affect the drawing only. Drag empty space to orbit,
scroll to zoom or click **Z** in the camera toolbar for placement. Double-click an object
to center it or right-click to hide it. Use **Iso** to reset the camera.
New models open in perspective with the floor grid and domain outline
visible. Use the camera toolbar to toggle each setting. In **Sample**,
click a source, detector or inclusion in the viewport to select it while
keeping the sample settings open. The camera icon saves the rendered canvas as a PNG. Drag the right viewport edge
to resize the inspector. Use the diagonal arrows above the viewport to hide or show it. Undo and redo apply to edits.
Use **Select** to hide handles. Select a single source, detector or
inclusion to reveal **Move** for position handles and **Scale** for size
handles. **Snap** toggles the last alignment mode. Use its arrow to
choose **Axes & contacts** or **Grid**.
Command-click (Ctrl-click on other platforms) also selects **Scale**.
Choose **Measure** and click two object centers for their separation.
A third center adds the angle at the second point and the triangle area.
Press Escape to return to **Move**.

On the tetrahedral mesh, expand **Section** to look inside. Angle and
tilt rotate the cutting plane. Offset moves it through the projected
model width. Collapse the control to restore the complete mesh.
These controls leave the simulation mesh unchanged.

The bottom bar shows status, mesh counts, contextual help and the
solver and medium. Hover over a control or focus it with Tab for help.
Use a decimal point when entering quantities.

The browser can restore unsaved settings on the next visit. Version 1
projects open with contacts at y = 0. Projects saved with a Cartesian grid open with a
fitted tetrahedral mesh at the original global spacing, with local and
adaptive refinement off. Recheck convergence after conversion. Imported
studies retain their settings and require a new run to populate results. New saves use version 3.

Optical fibers
~~~~~~~~~~~~~~

In **Sources** or **Detectors**, switch **Contact** from **Disk** to
**Optical fiber**. The disk radius becomes half the core diameter.
Enter a numerical aperture (NA) and the refractive index immediately
outside the core. The index initially follows the sample and can be
edited independently. The half-angle is arcsin(NA / coupling index).
Open **Direction & interface** to tilt a guide into the sample. Azimuth
runs from +X toward +Y. The receiver collects rays traveling back toward
its core. The guide stops at the walls and disappears for cones crossing
the horizon. The disk stays in the surface plane.

* **Uniform**, **Gaussian** and **Custom** set relative launch radiance.
  Gaussian width is the angular standard deviation. Custom values sample
  the axis, halfway to the rim and the rim itself.
* Set a positive **Core index** for unpolarized single-pass Fresnel loss
  after coupling efficiency. Zero disables it. Directions and profiles
  are specified in the sample. The model omits reflected-light feedback.
* P1 uses coupled power and Lambertian collection. For a normal axis
  without Fresnel losses, doubling NA quadruples the accepted fraction.
  SP3 integrates polar moments and P3 includes azimuthal dependence.
  Try **Tilted Gaussian** and change the azimuth from 0 to 180 degrees.
* **Matrix** shares a prepared operator across all emitters. Fixed-mesh
  power sweeps reuse linear source responses. Collection NA sweeps
  remeasure the same boundary field at each fixed transport configuration.
* Near-source predictions can have large angular truncation errors.
  In the MomentRT slab benchmark at 1.25 mm separation and NA 0.39,
  P3 predicted twice the Monte Carlo power even on the finest grid.

Adaptive refinement
~~~~~~~~~~~~~~~~~~~

With **P1** and **Tetrahedral**, choose **Mesh → Refinement → Detector**.
Choose all detectors or a single receiver, target change in percent and maximum passes.
**Run simulation** starts refinement around contacts, material boundaries
and regions that affect the monitored reading. **Results → Convergence**
shows the relative change in collected power, maximum contact area error
and stopping reason. Toggle **Power** for the measured values.

Two consecutive changes must meet the target with sampled area errors
within 5%. Each pass checks the combined power and every individual
source at the selected detectors. The two-pass estimate is the largest
relative change across those channels over the last two transitions.
This measures spatial sensitivity. It cannot certify transport accuracy.
The scan also stops if progress stalls, at the pass limit or before
exceeding 25,000 nodes. Inspect the stopping reason before using the result.

Exploring inclusions
~~~~~~~~~~~~~~~~~~~~

In **Inclusions**, add an object and choose **Sphere** or **Box** under
**Geometry**. X, Y and Z locate its center. For an axis-aligned box,
enter the full side lengths in **Size X**, **Size Y** and **Size Z**.
To lengthen a box at one end, open **Extend end face**, enter a positive
distance in millimeters and choose **Deeper +Z** or **Shallower −Z**.
The opposite face stays fixed.
Switching from sphere to box uses the diameter for all three dimensions.
Switching back fits a sphere inside the shortest side. Use **Undo** to
recover the previous dimensions.

The examples use illustrative optical properties. Compare **Along the probe**
with **Across the probe** to change the orientation of a buried bar while
holding its volume fixed. Compare **Shallow patch** with **Deep patch** to
move the same absorber from 0.65 to 2.1 mm depth. Check convergence before
attributing small differences to the changes in geometry.

* In **Split barrier**, choose **Slice** and set Z to 1 mm to inspect the gap.
* In **Two contrasts**, select the XZ plane at Y = 0 to see both the
  absorbing sphere and the scattering block.
* In **Layered target**, view the block below the upper layer from **Y**.
* In **Four-path probe** under **Arrays**, run **Matrix** to compare each
  source and detector pair.

Choosing a mesh
~~~~~~~~~~~~~~~

New simulations use a conforming tetrahedral mesh with a global target
of 0.5 mm. The default local target is 0.35 mm near both sources and
detectors. Select **Mesh** to adjust the targets or limit refinement to
one contact type. The distance (initially 0.3 mm) controls the fine
neighborhood and transition around the disk. OptiFEM uses an enclosing
ball. The actual edge lengths vary. Keep local size at or below global
size when running mesh studies.

Choose **Coarse**, **Medium**, **Fine** or **Extra Fine** to update the mesh preview.
The table gives global and contact targets in millimeters. Only the
global target applies when refinement is off.

======  ===========  ===========  ===========  ===========
Solver  Coarse       Medium       Fine         Extra Fine
======  ===========  ===========  ===========  ===========
P1      0.75 / 0.45  0.50 / 0.35  0.35 / 0.20  0.25 / 0.15
SP3     0.75 / 0.45  0.50 / 0.35  0.43 / 0.27  0.35 / 0.20
P3      0.90 / 0.60  0.65 / 0.45  0.50 / 0.35  0.45 / 0.30
======  ===========  ===========  ===========  ===========

Extra Fine increases solve time and memory use, especially for full P3.
It leaves the refinement regions and the 3D display spacing unchanged.

Enter other sizes for a **Custom** mesh. Use **+** for finer contact
resolution and **−** for coarser resolution. Studio checks the new
spacing before replacing the current mesh. If the mesh exceeds the
solver budget, try a smaller change.

Check the node count against
the solver limit, especially for complex geometries. Compare detector
readings across resolutions to check convergence. **Display grid**
controls interpolation for viewing results. Changing the mesh does
not start a solve.

The wireframe shows up to 25,000 edges from the generated mesh. Statistics
use every element. Select **Top face** to inspect all boundary triangles
under the source and detector disks. Select **3D edges** to return to the
wireframe. Drag to orbit and scroll to zoom. **Z** looks down through
the entire mesh. **Y** shows the depth profile and the orbit button resets
the view. Switching to the top face and back preserves the 3D camera.
The shared Three.js viewer loads locally on demand. If it cannot start,
Studio falls back to the Plotly mesh preview.

The mean ratio is 12 (3 V)^(2/3) divided by the sum of
the six squared edge lengths for volume V. It ranges from zero for a
degenerate element to one for a regular tetrahedron. Shape quality alone
cannot establish convergence.

Inspecting results
~~~~~~~~~~~~~~~~~~

Choose **Fluence** under **Results**. Use **Surface** to inspect the outer
faces, **Slice** to sample interior planes or **Clip** to expose the inside
of the block. **Isosurface** places a level slider below the color scale. Drag it to
sweep the active scale, enter a value in field units or clear the value
to restore the scale midpoint. Enable
**Three levels** to compare contours. **Volume** combines samples along
the viewing ray. Switching views keeps the solution and camera.
In **Plot settings**, choose a palette and scale, or enable **Oblique plane**
to define a cut by its normal and offset. When flux data are available,
**Streamlines** switches to the vector field without another solve.

The default volume uses WebGL 2 with floating-point linear texture
filtering. **Display step** sets the maximum spacing of a separate grid
(default 0.25 mm, at most 100,000 samples and 256 per axis). Studio uses
the original tetrahedral basis functions to interpolate fluence onto
this grid. The renderer uses trilinear filtering between samples. The
default asinh scale maps each value F to asinh(100 F / max(abs(F)))
before color normalization, retaining the sign of negative values.
Linear scaling is available for all fields. Log scaling requires
strictly positive values. Hover over a surface, slice or clip to inspect the interpolated
display value at the visible point. Volume and isosurface readouts
refer to the sample face at z = 0. The Plotly fallback uses linear scaling. The Flux view shares the camera and depth convention of the volume.
Select **Y** to put the contact face at the top and positive depth
downward. Select a source under **Region** to restrict arrows to a band
around its y coordinate. Other sources remain active.

Arrowheads show projected flux direction. Dots indicate vectors nearly
parallel to the viewing axis. Color represents the full magnitude in W/m²
on an asinh scale. Arrow length is for legibility. Studio samples actual
element centers without averaging across interfaces, retaining stronger
arrows where projections overlap. Hover to read signed Cartesian components.
The flux CSV includes all spatially sampled vectors before display thinning.

After a solve, choose **Fluence** or **Flux** in the **Results** tab. The energy panel distinguishes injected, absorbed and escaping power.
The **Detector coupling** table in the **Results** inspector shows each
aperture's collected power in µW and its percentage of total injected power
across all active sources. These fractions can overlap for overlapping apertures.
Select a detector row to highlight it in 3D and choose it for the adjoint
and absorption sensitivity. The bar lengths compare the magnitudes of
collected powers with the strongest reading. The **Share** column uses
total injected power as its denominator.

**Raw data** exports the active field as CSV independently of the chart
or comparison on screen. Expand **Diagnostics** for sampling warnings,
mesh counts, residuals and the full report.

Ordinary fluence depth profiles evaluate the original FEM field at
101 depths beneath each source center with all sources active. In Fluence, **Raw data** writes the original nodal coordinates in mm
and fluence in W/m². Inspect sampling warnings and the full report.

The **Studies** tab varies one or two parameters, including the solver and mesh size.
Use the units inside the values box. Enter up to 12 comma-separated values and select **Run study**. Switch
between coupling and collected power without repeating the solves.
The CSV contains both quantities for every detector. Results stay with
the open project until you change its model or study inputs. Separation
places D1 along +x from S1 at the same y. Other contacts remain active.
Each estimate is independent. A failed level remains unresolved. Compare
sampled areas and detector power on successively finer grids before
drawing conclusions. The study chart alone cannot certify convergence.

Detector sensitivity
~~~~~~~~~~~~~~~~~~~~

Run **Off-center absorber** and compare D1 and D2 against **Symmetric
control**. Both experiments place identical detectors 2 mm from the source.
The first adds an absorbing sphere on the D2 side. Refine the mesh to check
how much of the difference comes from discretization.

After a P1 solve, select **Adjoint** or **Absorption sensitivity** in Results and choose
a detector row in the inspector. Studio repeats the solve on demand with
adjoint support. Both views share the same detector calculation.
Try **Deep banana** with the **Y** camera button for a side view.

* **Adjoint** shows the dimensionless response to a unit source at each
  node. The CSV exports the original FEM values.
* **Absorption sensitivity** shows signed fractional absorption loss density in mm⁻²
  for all active sources. Each tetrahedron contributes its negative
  detector power derivative divided by detected power and element volume.
  Multiply by volume and a small absorption increase in mm⁻¹, then sum
  to estimate fractional power loss. Positive values indicate a decrease
  in power. Normalization requires positive power.

The term “banana” describes the shape of the sensitivity map in some geometries. Studio averages
the element densities onto nodes by volume for display and interpolates
tetrahedral fields onto the display grid. The sensitivity CSV contains the original
centroids, volumes and signed densities. On a diverging scale, blue indicates
negative values and orange indicates positive values.

Seeing the effect of inclusions
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

In **Off-center absorber**, run the simulation and choose **Inclusions**
under **Results → Material effects**. This requests a
reference solve. The inspector compares the field at each inclusion
center with and without all inclusions. Center values use trilinear
interpolation on the display grid. Change is the signed difference
divided by the magnitude of the reference, shown as a percentage.
A dash indicates an undefined percentage.

Select **I1** to open the nearest XZ section. The dotted outline
shows the inclusion’s intersection with that plane. In Fluence, the
detector table replaces the dB column with the change in collected
power. Choose **Original** to return to the original readings.
For **Adjoint** and **Absorption sensitivity**, select D2 to
inspect the detector nearest the absorber. The sphere lies on the y = 0
plane, so mirror symmetry across that plane is expected.

The volume shows the original field minus a reference field computed
without the inclusions, retaining the mesh, layer stack and contacts.
Blue indicates a decrease and orange an increase. Each banana is normalized
by its own detected power before subtraction. Hover values and the legend
follow the displayed difference. Measurements and raw field CSV exports
still describe the original simulation. The comparison is available in
the 3D volume views. Turning it off restores the original field.


Seeing the effect of layers
~~~~~~~~~~~~~~~~~~~~~~~~~~~

Run **Layered target**, then select **Layers** under **Results → Material effects**.
Only applicable comparisons appear. Choose **Original** to restore the
solved field. The first comparison solves a reference on the same mesh.
Switching back to that comparison reuses the saved reference.
The field shows the original solution minus a reference that replaces
all layers with the background material. For **Skin at 850 nm**, the
reference uses hypodermis throughout the sample. In both cases the
reference keeps the inclusion materials, fitted mesh, source settings,
detectors and boundaries. Use **Inclusions** to make the opposite
comparison with the layers intact and the inclusions removed.

Blue shows a decrease and orange an increase. The detector table shows
the percentage change in collected power. The field table samples each
layer at its midpoint depth and X = Y = 0 by interpolation on the display
grid. Each row samples the combined effect of all layers at that point.
It does not estimate an individual layer's contribution. Select a row to
open the nearest XY section. For thin layers, check mesh convergence before
interpreting the difference.

**Layers** also works in **Adjoint** and **Absorption sensitivity**
for P1. Each sensitivity field uses its own detected power for normalization.
Select **Original** to return to the original field.

Editing and inspecting experiments
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Select an object to expose its axis handles. Drag **R** to change its
radius. Both inclusion shapes have a depth handle. The distance labels show
center-to-center separation in mm. In **Arrange & align**, select object
IDs or Shift-click objects of the same kind. Mirror the selection or
space three or more centers evenly along an axis. Snap to the global mesh
spacing or to axes and contact coordinates. In **Detectors**, **Create
array** replaces the selected aperture with a centered circular or
rectangular array. Inspect positions and overlaps before solving.

Click **X**, **Y** or **Z** in the floating toolbar to align the camera. In a
volume result, drag the handles on the bottom histogram or click either
limit to enter a value. Double-click the color ramp to reset. In **Slice**,
choose X, Y or Z and play or step through the sampled planes. The position
is in millimetres. Clear **Three planes** to isolate the active slice.
Signed differences use a symmetric
scale with zero centered. Use the same palette and limits to compare runs.
**Isosurface** shows the first crossing of a threshold along each viewing
ray, in the legend units. Open **Plot settings** at the right of the toolbar and use **Scale** and **Palette** to adjust the colors. The mesh overlay uses the preview edges.

In **Flux**, **Streamlines** estimates directions by inverse-distance
weighting nearby sampled vectors and stepping along their normalized
direction. This display can blend directions at material interfaces and
miss fine structure. The original flux arrows and CSV retain sampled
element values.

Open **Mesh** to see node and tetrahedron counts under **Mesh statistics**.
After solving, open **Diagnostics** for the solve time,
available linear residual, absolute energy imbalance relative to input
and warning count. Timing covers the simulation
run only. The **Python** button opens a downloadable script that rebuilds
the active physical setup and runs it using the MomentRT API. The script
requires MomentRT in the target environment.

Profiles and comparisons
~~~~~~~~~~~~~~~~~~~~~~~~

Drag the divider above the lower charts to resize them, or collapse the
panel with its arrow. Detector coupling in dB is ten times the base-10
logarithm of collected power divided by total injected power. Select a
detector in the volume, coupling table or chart to highlight it.
**Separation** plots the response of the active detectors against their
distance from one selected source. All sources still contribute.

Choose **Matrix** to see individual source contributions. For multiple
sources, select **Run matrix** to reuse the same prepared system for all
emitters. **Cancel matrix** interrupts the calculation. Each cell reports collected µW
or the percentage of that row's injected power. Select a cell to highlight
its detector. **Matrix CSV** includes both units.

Open a layer or inclusion comparison and click its linked name to inspect an XY, XZ or YZ section. For tetrahedral models,
Studio interpolates nodal values directly inside each intersected
tetrahedron, including for layer and inclusion effects. The mesh and
contact steps set the sampling density, capped at 481 points per axis.
The 3D display step does not limit these sections. Finer sampling cannot
recover features unresolved by the mesh. Differences between separate projects use their existing display grids.
Its 3D outline and hover marker track the chosen plane in volume mode.
The bottom panel starts collapsed. Click a tab to open it. It groups power and detector measurements on the left
and field profiles on the right. **Energy** shows absolute power and
the absorbed and escaping shares of injected power. Drag the divider to
resize a chart. Each tab remembers its height within the open project.
The arrow collapses the panel. In **Line**, choose **Draw line** and
pick two positions on the top surface. Set Z₁ and Z₂ to change the
endpoint depths. Escape cancels the selection. Hover over the
graph to locate a sample in 3D. **Normalize** divides each curve by its
peak magnitude. The log axis requires positive values. Charts support
PNG and SVG export.

**Line** samples between arbitrary endpoints in mm. **Radial** averages
64 equally spaced angles at each radius around a center at fixed depth.
These profiles and the depth profiles of the adjoint, sensitivity and
difference fields use trilinear interpolation on the display grid.
Flux profiles use the corresponding fluence.

To compare solvers, inclusions or mesh resolutions, open a copy, change
the desired parameters and solve both projects. In a volume view, choose a
reference under **Compare** below the volume. Sample dimensions must match. **Split**
links the cameras and uses shared color limits. **Difference** subtracts
the reference interpolated onto the active display grid. **Relative**
divides this difference by the reference and multiplies by 100. It requires
nonzero reference values. Sensitivity comparisons use the same detector
ID in each project. Check that the selected contacts correspond. CSV
exports of fields retain the original data. Use **Inclusions**
for a reference computed on the same fitted mesh.

Study maps and archives
~~~~~~~~~~~~~~~~~~~~~~~

Choose **List**, **Linear** or **Log** spacing. For generated values,
enter start, end and count separated by commas. Logarithmic endpoints
must be positive. **Also vary** adds a second axis, with up to 12 values
per axis. **Map** selects the detector shown. Pause and stop take effect
after the active solve. For a convergence study, refine the global size,
check the contact sizes, and compare successive detector powers and
diagnostics. Single-axis mesh sweeps show the percentage change in each
detector power relative to the preceding row. The chart cannot establish convergence on its own.

**Save study** downloads the project, study configuration, completed
readings and reports. **Open study** restores them in a new tab.
**View 3D** reruns a selected parameter combination in a separate project.
Study archives omit the large field arrays. Use **Play** to step through
the chart and table without recomputing. Available parameters include
inclusion size, depth and coefficients, background coefficients and disk
radii. When several objects of a kind exist, choose the target in the
study inspector. The separation sweep uses S1 and D1.

Geometry in Results
~~~~~~~~~~~~~~~~~~~

Open **Plot settings** in the viewport toolbar to show or hide layers, inclusions,
sources, detectors and the mesh overlay. **All geometry** toggles the
whole list. **Opacity** starts at 30% for each result and adjusts the
visible geometry, including mesh edges. Labels stay readable as you
lower the opacity. Layers appear as outlines so the field stays visible.
Choose **Y** to see the layer depths.
The overlays show the original design. They do not mask the solved field or change detector readings.
Visibility choices carry across results for the same solve. Split views
have separate controls for the active and reference projects.

Moment solver and verification
------------------------------

Open **Solver** and choose the simplified or full family. Set angular order
3, 5 or 7 independently of linear or quadratic spatial interpolation.
Use **Two-level Schwarz** to see relative residuals as the solve runs.
Mesh statistics show the base node limit for the selected method.
Higher orders and quadratic elements reduce the interactive budget.

Choose **Mesh → Refinement → Detector** to track one or all receivers.
P1 uses adjoint indicators. Higher moments use detector-weighted field
variation. Under **Analyze → Verification**, compare the maximum detector
change and aperture error with the requested target and 5% area limit.
Two consecutive accepted changes are required. The linear residual chart
shows the last solve. LU and GMRES supply a final value only.
Export JSON preserves the solved model and convergence history.
Check angular order separately against an independent reference.
