# Changelog

## [Unreleased]

## [0.14.0] - 2026-12-30

- Link viewport probes to profiles, analyze curves and export figures. Crop scalar grids, adjust ray sampling, inspect isosurface crossings and calculate derived fields.

## [0.13.0] - 2026-12-30

- Add an optional second 3D camera and use shared interactive charts for convergence, depth, line and radial profiles.

## [0.12.0] - 2026-12-29

- Choose angular orders 3, 5 and 7, quadratic spatial elements and two-level Schwarz in the moment solver inspector. Refine the mesh using monitored detectors.
- Open Verification to inspect detector changes, footprint errors and solver residuals. Export evidence with the solved configuration. Requires MomentRT 0.21.x.

## [0.11.2] - 2026-12-29

- Use the shared 3D plot settings and camera controls. Inspect oblique sections, mesh intersections, labeled contours and animated flux paths.
- Probe a linked section, set manual color limits, control individual geometry guides and export annotated views.

- Compare layer and inclusion effects from the Results sidebar and restore the original field with one click.

## [0.11.1] - 2026-12-29

- Explore sampled fields with surface, clip, slice, volume and isosurface views. Adjust the isosurface threshold below the color scale.
- Use compact switches in plot settings. Open the analysis panel on demand and inspect sections from layer and inclusion comparisons.

## [0.11.0] - 2026-12-28

- Use the shared editor footer and move node and tetrahedron counts to Mesh statistics.
- Explore fluence slices with axis playback and one or three planes. Adjust color limits on the bottom histogram.
- Share projection controls, plot settings and navigation with OptiFEM Studio.

- Show the active editor settings directly in the inspector. Search model commands from the top bar or with Ctrl/⌘ K.

- Keep inspector visibility independent of window width and place its toggle at the lower edge.

- Share the viewport toolbar and field view selector across both Studios.

- Keep editor navigation on the left at every window size.

- Keep component selection in Sample and place camera controls in the upper left. Use Results for fields.

- Use shared Undo and Redo controls. Find validation under Checks and local exports under Python and Publish.

- Show a single optional floor grid beneath 3D models. Keep orientation axes in the corner.
- Use Graphite & Copper in the editor and gallery, with one camera toolbar for geometry and mesh views.
- Place all 20 studies in one gallery. Use the shared theme, study navigation and top-right run actions.

- Use shared workspace controls, with keyboard navigation and a two-row mobile toolbar.

## [0.10.0] - 2026-12-28

- Explore eight editable flagship experiments with saved results, model-specific previews and reproducible synthetic targets.

- Add the optical laboratory for mesh verification, spectra, photodiode readout, absorption reconstruction and synchronized field comparisons. Require MomentRT 0.20.x.
- Explore bounded designs with Halton samples, inspect sampled Pareto trade-offs and check adjoints with central differences.

- Optimize sensor designs within bounds using power, coupling and P1 tissue sensitivity objectives. Test placement uncertainty, constrain power and footprint, and export trials.
- Fit fixed-mesh P1 background absorption using an adjoint derivative. Interpolate user-supplied spectra for uniform samples.

## [0.9.0] - 2026-12-28

- Organize the editor around model, compute and analysis tools with collapsible inspector cards, floating camera controls and mesh presets.
- Review live progress and diagnostics in the viewport. Queue independent snapshots for sequential solves.
- Support MomentRT 0.19.x and 0.20.x.
- Browse 33 searchable optical models with native geometry and solved views, signed sections, favorites and numerical checks.
- Inspect 167 saved samples in 12 studies. Keep named study definitions with projects, preview designs, rank target and worst-case detector responses and solve selected sections on demand.
- Navigate model components from the model tree, compare detector readings between tabs and export numerical checks with custom tolerances.

## [0.8.1] - 2026-12-25

- Update the bundled Scientific Renderer to 0.3.0.

## [0.8.0] - 2026-12-25

- Search objects and commands with Ctrl/Cmd+K. Share mesh icons and PNG export with OptiFEM Studio.

- Inspect arbitrary cross sections of the tetrahedral mesh without rebuilding it.

## [0.7.1] - 2026-12-24

- Use pinned Scientific-Renderer and Scientific-Studio bundles. Display injected power using automatic SI prefixes.

## [0.7.0] - 2026-12-24

- Align the viewport and responsive status bar with OptiFEM Studio. Add corner camera controls and PNG export.
- Move the inspector to the right and keep mesh counts, diagnostics and contextual help in the footer.
- Add separate move, scale and measurement tools, box face extensions and per-project camera settings.
- Show short choices directly, use decimal points in quantity fields and display the selected solver's equations.
- Preview mesh sizing changes before applying them so rejected refinements preserve the current mesh.

## [0.6.0] - 2026-12-24

- Use fitted tetrahedral meshes for every simulation. Older Cartesian projects open with a conversion notice and require a new solve.
- Display physical units inside input fields, including study parameters and geometry coordinates.

## [0.5.0] - 2026-12-24

- Use the shared Three.js renderer for tetrahedral mesh previews. Preserve the camera and reuse GPU buffers when switching between 3D edges and the top face.

## [0.4.1] - 2026-12-23

- Document the browser workflow in the generated README and add software citation metadata.
- Check bundled browser assets against the frontend sources and separate CI checks.
- Write browser smoke test diagnostics in UTF-8 on Windows.

## [0.4.0] - 2026-12-18

- Share transport systems across Matrix columns and reuse fixed-geometry responses in Studies.
- Add fiber direction, launch profile and interface controls, plus a tilted Gaussian example.
- Track adaptive mesh convergence across source and detector channels and report stopping conditions.
- Support cancellation of Matrix and Studies computations and detect available compute backends.
- Require MomentRT 0.19.x.

## [0.3.0] - 2026-12-17

- Add fiber launch and collection settings, cone guides and four fiber examples. Studio now requires MomentRT 0.18.x.
- Sweep launch NA, collection NA and coupling efficiency. Reuse the transport solution when only detector acceptance changes.
- Add Extra Fine mesh presets and direct section sampling up to 481 points per axis. Raise the P3 mesh limit to 3,500 nodes.
- Share contact construction with standalone Python exports and separate the study and fiber controls into dedicated modules.

## [0.2.1] - 2026-12-17

- Sample Section plots directly from the tetrahedral solution so mesh refinement reveals finer detail in fluence, adjoint, absorption sensitivity and material effects.
- Remove a selected object with Delete or Backspace. Undo restores it, and the last source and detector stay protected.

## [0.2.0] - 2026-12-17

- Extract the MomentRT browser editor, loopback server and simulation worker into a standalone application.
- Bundle the frontend in the Python wheel and add the MomentRT-Studio launcher on port 8050.
- Add axis-aligned box inclusions and eight examples for comparing orientation, depth, material contrast and contact layouts.
- Compare layer contrast against the background material with the same fitted mesh and inclusions.

[Unreleased]: https://github.com/MartinPdeS/MomentRT-Studio/compare/v0.14.0...HEAD
[0.14.0]: https://github.com/MartinPdeS/MomentRT-Studio/releases/tag/v0.14.0
[0.13.0]: https://github.com/MartinPdeS/MomentRT-Studio/releases/tag/v0.13.0
[0.12.0]: https://github.com/MartinPdeS/MomentRT-Studio/releases/tag/v0.12.0
[0.11.2]: https://github.com/MartinPdeS/MomentRT-Studio/releases/tag/v0.11.2
[0.11.1]: https://github.com/MartinPdeS/MomentRT-Studio/releases/tag/v0.11.1
[0.11.0]: https://github.com/MartinPdeS/MomentRT-Studio/releases/tag/v0.11.0
[0.10.0]: https://github.com/MartinPdeS/MomentRT-Studio/releases/tag/v0.10.0
[0.9.0]: https://github.com/MartinPdeS/MomentRT-Studio/releases/tag/v0.9.0
[0.8.1]: https://github.com/MartinPdeS/MomentRT-Studio/releases/tag/v0.8.1
[0.8.0]: https://github.com/MartinPdeS/MomentRT-Studio/releases/tag/v0.8.0
[0.7.1]: https://github.com/MartinPdeS/MomentRT-Studio/releases/tag/v0.7.1
[0.7.0]: https://github.com/MartinPdeS/MomentRT-Studio/releases/tag/v0.7.0
[0.6.0]: https://github.com/MartinPdeS/MomentRT-Studio/releases/tag/v0.6.0
[0.5.0]: https://github.com/MartinPdeS/MomentRT-Studio/releases/tag/v0.5.0
[0.4.1]: https://github.com/MartinPdeS/MomentRT-Studio/releases/tag/v0.4.1
[0.4.0]: https://github.com/MartinPdeS/MomentRT-Studio/releases/tag/v0.4.0
[0.3.0]: https://github.com/MartinPdeS/MomentRT-Studio/releases/tag/v0.3.0
[0.2.1]: https://github.com/MartinPdeS/MomentRT-Studio/releases/tag/v0.2.1
[0.2.0]: https://github.com/MartinPdeS/MomentRT-Studio/releases/tag/v0.2.0
