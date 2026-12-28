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
The lower-right toolbar controls perspective, axes, grid and the domain
frame. The camera icon saves the rendered canvas as a PNG. Drag the right viewport edge
to resize the inspector. Use the diagonal arrows above the viewport to hide or show it. Undo and redo apply to edits.
Select **Move** for position handles or **Scale** for size handles.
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

* In **Split barrier**, set **Section** to XY at 1 mm to inspect the gap.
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

Choose **Fluence** under **Results** and use the selector above the scene
to switch between **Volume**, **Single isosurface**, **Isosurfaces** and
**Slices** without another solve. Slices show the three central display
grid planes. Volume and single isosurface are also available for the
adjoint and absorption sensitivity. Set the single threshold beside the
selector in the legend units, or leave it blank for the scale midpoint.

The default volume uses WebGL 2 with floating-point linear texture
filtering. **Display step** sets the maximum spacing of a separate grid
(default 0.25 mm, at most 100,000 samples and 256 per axis). Studio uses
the original tetrahedral basis functions to interpolate fluence onto
this grid. The renderer uses trilinear filtering between samples. The
default asinh scale maps each value F to asinh(100 F / max(abs(F)))
before color normalization, retaining the sign of negative values.
Linear scaling is available for all fields. Log scaling requires
strictly positive values. Hover over the top surface to inspect the nearest
display sample at z = 0. The Plotly fallback uses linear scaling. The Flux view shares the camera and depth convention of the volume.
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

In **Off-center absorber**, run the simulation and enable **Inclusion
effect** next to **Volume** in the Results toolbar. This requests a
reference solve. The inspector compares the field at each inclusion
center with and without all inclusions. Center values use trilinear
interpolation on the display grid. Change is the signed difference
divided by the magnitude of the reference, shown as a percentage.
A dash indicates an undefined percentage.

Select **I1** to open the nearest XZ section. The dotted outline
shows the inclusion’s intersection with that plane. In Fluence, the
detector table replaces the dB column with the change in collected
power. Toggle the effect off to return to the original readings.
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

Run **Layered target**, then select **Layer effect** beside **Volume**.
The field shows the original solution minus a reference that replaces
all layers with the background material. For **Skin at 850 nm**, the
reference uses hypodermis throughout the sample. In both cases the
reference keeps the inclusion materials, fitted mesh, source settings,
detectors and boundaries. Use **Inclusion effect** to make the opposite
comparison with the layers intact and the inclusions removed.

Blue shows a decrease and orange an increase. The detector table shows
the percentage change in collected power. The field table samples each
layer at its midpoint depth and X = Y = 0 by interpolation on the display
grid. Each row samples the combined effect of all layers at that point.
It does not estimate an individual layer's contribution. Select a row to
open the nearest XY section. For thin layers, check mesh convergence before
interpreting the difference.

**Layer effect** also works in **Adjoint** and **Absorption sensitivity**
for P1. Each sensitivity field uses its own detected power for normalization.
Select the active effect again to return to the original field.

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
volume result, drag the upper or lower half of the vertical color scale to
narrow the range. Double-click to reset. Signed differences use a symmetric
scale with zero centered. The palette menu uses five color stops per ramp.
**Single isosurface** shows the first crossing of a threshold along each viewing
ray, in the legend units. Use **Scale** and **Palette** in the upper-right
plot toolbar to adjust the colors. The mesh overlay uses the preview edges.

In **Flux**, **Streamlines** estimates directions by inverse-distance
weighting nearby sampled vectors and stepping along their normalized
direction. This display can blend directions at material interfaces and
miss fine structure. The original flux arrows and CSV retain sampled
element values.

The status bar shows mesh counts and, after solving, the solve time,
available linear residual, absolute energy imbalance relative to input
and warning count. Select it for the report. Timing covers the simulation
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

**Section** displays an XY, XZ or YZ plane. For tetrahedral models,
Studio interpolates nodal values directly inside each intersected
tetrahedron, including for layer and inclusion effects. The mesh and
contact steps set the sampling density, capped at 481 points per axis.
The 3D display step does not limit these sections. Finer sampling cannot
recover features unresolved by the mesh. Differences between separate projects use their existing display grids.
Its 3D outline and hover marker track the chosen plane in volume mode.
The bottom panel groups power and detector measurements on the left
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
exports of fields retain the original data. Use **Inclusion effect**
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

Open **Scene** in the viewport toolbar to show or hide layers, inclusions,
sources, detectors and the mesh overlay. **All geometry** toggles the
whole list. **Opacity** starts at 30% for each result and adjusts the
visible geometry, including mesh edges. Labels stay readable as you
lower the opacity. Layers appear as outlines so the field stays visible.
Choose **Y** to see the layer depths.
The overlays show the original design. They do not mask the solved field or change detector readings.
Visibility choices carry across results for the same solve. Split views
have separate controls for the active and reference projects.
