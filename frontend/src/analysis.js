"use strict";
// Validation and the solved report can describe the same contact. Keep
// its measured error in the inspector and leave both reports intact.
function resultWarnings(report = "") {
  const warnings = [...new Set(report.match(/^Warning:.*$/gm))];
  const measured = new Set();
  const contact = /^Warning: (source|detector '?D[0-9]+'?) sampled area differs from geometric area by (.+)$/i;
  for (const warning of warnings) {
    const match = warning.match(contact);
    if (match && /^\d/.test(match[2])) measured.add(match[1].toLowerCase().replaceAll("'", ""));
  }
  return warnings.filter((warning) => {
    const match = warning.match(contact);
    return !match || !match[2].startsWith("more than") || !measured.has(match[1].toLowerCase().replaceAll("'", ""));
  });
}
function statusLine() {
  const { model, plots, result } = current;
  $("simulationStatus").classList.toggle("busy", !!current.busy);
  const stats = plots.stats;
  $("nodeCount").textContent = (stats?.nodes.toLocaleString("en-US") ?? "—") + " nodes";
  $("cellCount").textContent = (stats?.elements.toLocaleString("en-US") ?? "—") + " tetrahedra";
  $("modelName").textContent = model.solver + " · " + model.sample;
  updateActivity();
  $("previous").hidden = !current.previous || !!result?.grid;
}
$("closeReport").onclick = () => $("reportDialog").close();
$("python").onclick = async () => {
  const tab = current;
  const model = structuredClone(tab.model);
  let constructors;
  try {
    const response = await fetch("/contacts.py");
    if (!response.ok) throw Error();
    constructors = await response.text();
  } catch {
    return notify("Could not load the contact model. Check the Studio server.");
  }
  if (tab !== current) return;
  const code = `"""Reproduce this contact experiment with MomentRT."""
from __future__ import annotations
import numpy as np
import MomentRT
from MomentRT.models.skin import ShimojoThreeLayer850nm

${constructors}
# Positions, radii and mesh sizes in mm. Optical coefficients in inverse mm.
project = ${JSON.stringify(physicalModel(model), null, 4)}
units = MomentRT.ureg
width = project["width"]
origin = (-width / 2, -width / 2, 0) * units.mm
size = (width, width, project["depth"]) * units.mm
${
  model.sample === "Skin"
    ? "sample = ShimojoThreeLayer850nm(origin=origin, size=size)"
    : `sample = MomentRT.StructuredMedium(origin=origin, size=size)
for region in ${model.sample === "Uniform" ? '["base"]' : '["base", "layer"]'}:
    material = MomentRT.Material(
        phase_function=MomentRT.HenyeyGreenstein(),
        absorption=project[region + "Absorption"] / units.mm,
        reduced_scattering=project[region + "Scattering"] / units.mm,
        anisotropy=project["anisotropy"],
        refractive_index=project["index"],
    )
    if region == "base":
        sample.add_background(material=material)
    else:
        sample.add_layer(name="Upper layer", thickness=project["thickness"] * units.mm, material=material)`
}
for index, inclusion in enumerate(project["spheres"], start=1):
    center = tuple(inclusion[axis] for axis in "xyz") * units.mm
    name = f"Inclusion {index}"
    material = MomentRT.Material(
        phase_function=MomentRT.HenyeyGreenstein(),
        absorption=inclusion["absorption"] / units.mm,
        reduced_scattering=inclusion["scattering"] / units.mm,
        anisotropy=project["anisotropy"],
        refractive_index=${model.sample === "Skin" ? "1.4" : 'project["index"]'},
    )
    if "sizeX" in inclusion:
        extent = tuple(inclusion[key] for key in ("sizeX", "sizeY", "sizeZ")) * units.mm
        sample.add_structures(MomentRT.Box(origin=center - extent / 2, size=extent, name=name, material=material))
    else:
        sample.add_structures(MomentRT.Sphere(center=center, radius=inclusion["radius"] * units.mm, name=name, material=material))

sources, detectors = build_contacts(project=project, sample=sample)
mesh = MomentRT.TetrahedralMesh.from_sample(
    sample=sample,
    resolution=project["step"] * units.mm,
)
${
  model.refine !== "None"
    ? `mesh.refine_near(
    objects=${model.refine === "Both" ? "[*sources, *detectors.values()]" : model.refine === "Sources" ? "sources" : "list(detectors.values())"},
    resolution=project["contactStep"] * units.mm,
    distance=project["contactDistance"] * units.mm,
)`
    : ""
}
boundaries = MomentRT.Boundaries.uniform(
    condition=MomentRT.RobinBoundary(effective_reflectance=project["reflectance"]),
)
simulation = MomentRT.Simulation(
    medium=sample,
    mesh=mesh,
    source=sources[0] if len(sources) == 1 else MomentRT.SurfaceSourceGroup(sources=sources),
    detectors=detectors,
    solver=MomentRT.${choices.solver.includes(model.solver) ? model.solver : "P1"}(boundaries=boundaries${model.solver === "P1" ? ", retain_adjoint=True, workers=project['workers']" + (model.compute && model.compute !== "direct" ? ", linear_solver='cg', backend=project['compute'], precision='mixed' if project['compute'] == 'metal' else 'float64'" : "") : ""}),
)
report = simulation.validate()
if not report.valid:
    raise ValueError(report.summary())
if project["adapt"] == "Detector" and project["solver"] == "P1":
    scan = simulation.run_adaptive(detector=f"D{project['monitor'] or 1}", all_detectors=project["monitor"] == 0, per_source=True, tolerance=project["targetError"]/100,
                                   max_iterations=project["maxPasses"], max_nodes=25000, refine_interfaces=True)
    result = scan.result
else:
    result = simulation.run()
print(result.summary())
for name, detector in result.detectors.items():
    coupling = detector.collected_power / result.energy_balance["incoming_power"]
    print(f"{name} coupling = {coupling.to('').magnitude:.6%}")
${
  model.solver === "P1"
    ? `sensitivity = result.sensitivity(detector="${current.result?.detector ?? "D1"}")
adjoint = sensitivity.adjoint
`
    : ""
}`;
  $("reportTitle").textContent = "Python · " + model.name;
  $("reportBody").textContent = code;
  $("downloadCode").hidden = false;
  $("downloadCode").onclick = () => download("experiment.py", code, "text/x-python");
  $("reportDialog").showModal();
};

// The display grid spans the full sample, with z varying fastest.
function sampleGrid(grid, x, y, z) {
  const [nx, ny, nz] = grid.shape;
  const indices = [x * (nx - 1), y * (ny - 1), z * (nz - 1)];
  if (indices.some((v, i) => !Number.isFinite(v) || v < -1e-8 || v > grid.shape[i] - 1 + 1e-8)) return null;
  const [i, j, k] = indices.map((v, a) => Math.max(0, Math.min(grid.shape[a] - 2, Math.floor(v))));
  const [u, v, w] = [indices[0] - i, indices[1] - j, indices[2] - k];
  let value = 0;
  for (let a = 0; a < 2; a++)
    for (let b = 0; b < 2; b++) {
      const offset = ((i + a) * ny + j + b) * nz + k;
      value += (a ? u : 1 - u) * (b ? v : 1 - v) * ((1 - w) * grid.values[offset] + w * grid.values[offset + 1]);
    }
  return value;
}
function chooseDetector(index) {
  if (!current.result?.grid) return;
  current.result.detector = "D" + (index + 1);
  if (["adjoint", "banana"].includes(current.view)) select("Results", 0, true, current.view);
  else {
    render();
    if (scene.peer?.tab) scene.peer.tab.result.detector = current.result.detector;
    scene.draw();
  }
}
const profileChart = document.createElement("div");
profileChart.id = "profile";
new ResizeObserver(() => {
  if (profileChart.data && profileChart.clientWidth && profileChart.clientHeight) Plotly.Plots.resize(profileChart);
}).observe(profileChart);
function plotAnalysis(box, key) {
  const tab = current,
    { model, result } = tab;
  const traces = [];
  let locate;
  const nav = box.querySelector(".analysisTools");
  let xTitle = "",
    yTitle = "",
    note = "";
  const detector = result.detector ?? "D1";

  const profile = profileChart;
  if (key === "Convergence") {
    const { detector, cells, channels, estimatedError, changes, areaErrors, target, stop } = result.convergence;
    const power = tab.plotPower;
    button(nav, "Power", () => { tab.plotPower = !power; dashboard(); }, !!power);
    const series = power ? Object.entries(channels) : [
      ["Max change", changes], ["Max area error", areaErrors], ["Power target", cells.map(() => target)],
    ];
    for (const [name, y] of series) traces.push({ name, x: cells, y, mode: "lines+markers" });
    xTitle = "Tetrahedra";
    yTitle = power ? "Power (µW)" : "Relative (%)";
    const change = estimatedError;
    note = detector + " · " + stop + " · " + cells.length + " passes · " +
      (change == null ? "No change estimate" : "Two-pass estimate " + +change.toPrecision(3) + "%") + " · Area limit 5%";
  } else if (["Coupling", "Separation"].includes(key)) {
    const series = [tab];
    if (tab.comparison?.result?.grid) series.push(tab.comparison);
    for (const project of series) {
      const readings = project.result.readings;
      const source = project.model.sources[tab.sourceIndex ?? 0] ?? project.model.sources[0];
      const names = Object.keys(readings);
      traces.push({
        name: project.model.name,
        type: key === "Coupling" ? "bar" : "scatter",
        mode: "markers+text",
        text: names,
        textposition: key === "Coupling" ? "none" : "top center",
        x: key === "Coupling" ? names : project.model.detectors.map((d) => Math.hypot(d.x - source.x, d.y - source.y)),
        y: names.map((n) => (100 * readings[n]) / project.result.energy.incoming_power),
        marker: {
          size: 11,
          color: project !== tab ? "#af9bf9" : names.map((n) => (n === detector ? "#4ae4c8" : "#388deb")),
        },
      });
    }
    if (key === "Separation") {
      const sources = document.createElement("select");
      sources.setAttribute("aria-label", "Distance from source");
      model.sources.forEach((s, i) => sources.add(new Option("Distance from S" + (i + 1), i)));
      sources.value = tab.sourceIndex ?? 0;
      sources.onchange = () => {
        tab.sourceIndex = +sources.value;
        dashboard();
      };
      nav.append(sources);
      note = "All sources active · distances use the selected source center.";
      xTitle = "Separation (mm)";
    }
    yTitle = "Coupling (%)";
  } else {
    const grid = analysisGrid(tab);
    if (!grid) return;
    const { width, depth } = model;
    yTitle = (grid.effect ? "Δ " : "") + (grid.unit ?? "W/m²");
    const coordinates = (tab.line ??= [-width / 2, 0, depth / 4, width / 2, 0, depth / 4]);
    const controls = document.createElement("div");
    controls.className = "profileControls";
    if (key === "Line" || key === "Radial") {
      for (const [i, name] of ["X₁", "Y₁", "Z₁", "X₂", "Y₂", "Z₂"].entries()) {
        if (key === "Radial" && i > 2) break;
        const label = document.createElement("label");
        label.textContent = name;
        const input = document.createElement("input");
        input.inputMode = "decimal";
        input.value = coordinates[i];
        input.onchange = () => {
          if (input.value.trim() && Number.isFinite(+input.value)) coordinates[i] = +input.value;
          dashboard();
        };
        label.append(quantityInput(input, "mm"));
        controls.append(label);
      }
      if (key === "Line" && scene.field && !$("stage").hidden)
        button(
          controls,
          tab.drawLine ? "Cancel line" : "Draw line",
          () => {
            tab.drawLine = !tab.drawLine;
            tab.lineStart = null;
            dashboard();
            scene.draw();
          },
          tab.drawLine,
        );
      nav.prepend(controls);
    }
    const [x, y, z, endX, endY, endZ] = coordinates;
    const radius = width / 2 - Math.max(Math.abs(x), Math.abs(y));
    const length =
      key === "Line" ? Math.hypot(endX - x, endY - y, endZ - z) : key === "Radial" ? Math.max(0, radius) : depth;
    const distances = Array.from({ length: 101 }, (_, i) => (length * i) / 100);
    const locations = key === "Depth" ? model.sources : [{ x, y }];
    locate = (i, f) =>
      key === "Depth"
        ? [locations[i].x, locations[i].y, f * depth]
        : key === "Line"
          ? [x + f * (endX - x), y + f * (endY - y), z + f * (endZ - z)]
          : [x + radius * f, y, z];
    for (const [index, point] of locations.entries()) {
      const values = distances.map((d, i) => {
        if (key === "Radial") {
          let sum = 0;
          for (let a = 0; a < 64; a++) {
            const angle = (a * Math.PI) / 32;
            const val = sampleGrid(
              grid,
              0.5 + (x + d * Math.cos(angle)) / width,
              0.5 + (y + d * Math.sin(angle)) / width,
              z / depth,
            );
            if (val === null) return null;
            sum += val;
          }
          return sum / 64;
        }
        const f = i / 100;
        return key === "Line"
          ? sampleGrid(
              grid,
              0.5 + (x + f * (endX - x)) / width,
              0.5 + (y + f * (endY - y)) / width,
              (z + f * (endZ - z)) / depth,
            )
          : sampleGrid(grid, 0.5 + point.x / width, 0.5 + point.y / width, f);
      });
      if (key === "Depth" && grid === result.grid) {
        const [nx, ny, nz] = grid.shape;
        const offset =
          (Math.round((point.x / width + 0.5) * (nx - 1)) * ny + Math.round((point.y / width + 0.5) * (ny - 1))) * nz;
        const profile = result.profiles?.[index] ?? grid.values.slice(offset, offset + nz);
        traces.push({
          name: "S" + (index + 1),
          x: profile.map((v, i) => (depth * i) / (profile.length - 1)),
          y: profile,
          mode: "lines+markers",
        });
      } else traces.push({ name: key === "Depth" ? "S" + (index + 1) : key, x: distances, y: values, mode: "lines" });
      if (tab.comparison && tab.compareMode === "Split" && scene.peer?.field && key !== "Radial") {
        const reference = scene.peer.field;
        traces.push({
          name: tab.comparison.model.name + " · " + (index + 1),
          x: distances,
          y: distances.map((d, i) => {
            const [a, b, c] = locate(index, i / 100);
            return sampleGrid(reference, a / width + 0.5, b / width + 0.5, c / depth);
          }),
          mode: "lines",
          line: { dash: "dot" },
        });
      }
    }
    xTitle = (key === "Line" ? "Distance" : key === "Radial" ? "Radius" : "Depth") + " (mm)";
    note =
      "Display-grid interpolation · coordinates in mm" +
      (key === "Radial" ? " · mean over 64 angles at fixed depth" : "");
  }
  if (key === "Depth" && tab.view === "solve" && !result.effect && !tab.comparison)
    note = result.profiles
      ? "FEM interpolation below each source center"
      : "Nearest display-grid column below each source";
  const nonpositive = traces.some((t) => t.y.some((v) => v != null && v <= 0));
  const log = !nonpositive && !!tab.logCharts;
  const axis = button(
    nav,
    "Log Y",
    () => {
      tab.logCharts = !log;
      dashboard();
    },
    log,
  );
  axis.disabled = nonpositive;
  if (nonpositive) axis.title = "Log requires positive values";
  if (key !== "Convergence") button(
    nav,
    "Normalize",
    () => {
      tab.normalized = !tab.normalized;
      dashboard();
    },
    tab.normalized,
  );
  if (key !== "Convergence" && tab.normalized) {
    for (const trace of traces) {
      const peak = Math.max(...trace.y.map((v) => Math.abs(v)));
      if (peak) trace.y = trace.y.map((v) => (v === null ? null : v / peak));
    }
    yTitle = "Fraction of peak magnitude";
  }
  button(nav, "PNG", () => exportPlot(profile, "png")).className = "exportStart";
  button(nav, "SVG", () => exportPlot(profile, "svg"));
  box.append(profile);
  const color = getComputedStyle(document.documentElement).getPropertyValue("--ink");
  Plotly.react(
    profile,
    traces,
    {
      margin: { l: 78, r: 16, b: 42, t: 20 },
      paper_bgcolor: "transparent",
      plot_bgcolor: "transparent",
      font: { size: 11, color },
      xaxis: {
        title: { text: xTitle },
        gridcolor: getComputedStyle(document.documentElement).getPropertyValue("--line"),
      },
      hovermode: "x unified",
      yaxis: {
        type: log ? "log" : "linear",
        title: { text: yTitle },
        gridcolor: getComputedStyle(document.documentElement).getPropertyValue("--line"),
      },
    },
    { responsive: true, displayModeBar: false },
  );
  if (locate)
    linkCursor(profile, (p) =>
      locate(
        tab.compareMode === "Split" && tab.comparison ? Math.floor(p.curveNumber / 2) : p.curveNumber,
        p.pointNumber / (p.data.x.length - 1),
      ),
    );
  if (["Coupling", "Separation"].includes(key))
    profile.on("plotly_click", (e) => {
      const p = e.points[0];
      if (p.curveNumber === 0) chooseDetector(p.pointNumber);
    });
  if (note) {
    const small = document.createElement("small");
    small.textContent = note;
    box.append(small);
  }
}
$("splitter").onpointerdown = (e) => $("splitter").setPointerCapture(e.pointerId);
$("splitter").onpointermove = (e) => {
  if (!$("splitter").hasPointerCapture(e.pointerId)) return;
  current.collapsed = false;
  const height = Math.max(
    current.panel === "Energy" ? 128 : 220,
    Math.min($("viewport").clientHeight * 0.62, $("viewport").getBoundingClientRect().bottom - e.clientY),
  );
  (current.panelHeights ??= {})[current.panel] = height;
  $("dashboard").style.height = height + "px";
  if ($("profile")?.data) Plotly.Plots.resize($("profile"));
};
function geometryTools(fields, type, index) {
  const tab = current,
    m = tab.model,
    list = m[type],
    active = list[index];
  const section = document.createElement("details");
  section.open = !!tab.arranging;
  section.ontoggle = () => (tab.arranging = section.open);
  section.innerHTML =
    '<summary>Arrange & align</summary><div class="tools"></div>';
  const picked = tab.selectedType === type ? tab.selected : new Set();
  tab.selectedType = type;
  tab.selected = picked;
  picked.add(index);
  const tools = section.querySelector(".tools");
  list.forEach((item, i) =>
    button(
      tools,
      type[0].toUpperCase().replace("S", type === "spheres" ? "I" : "S") + (i + 1),
      () => {
        if (picked.has(i) && i !== index) picked.delete(i);
        else picked.add(i);
        render();
        scene.draw();
      },
      picked.has(i),
    ),
  );
  const actions = document.createElement("div");
  actions.className = "tools";
  section.append(actions);
  for (const axis of ["x", "y"]) {
    button(actions, "Mirror " + axis.toUpperCase(), () => {
      remember();
      for (const i of picked) list[i][axis] *= -1;
      edited();
    });
    button(actions, "Space " + axis.toUpperCase(), () => {
      const objects = [...picked].map((i) => list[i]).sort((a, b) => a[axis] - b[axis]);
      const start = objects[0][axis],
        distance = objects.at(-1)[axis] - start;
      remember();
      objects.forEach((obj, i) => (obj[axis] = start + (i * distance) / (objects.length - 1)));
      edited();
    }).disabled = picked.size < 3;
  }
  if (type === "detectors") {
    section.insertAdjacentHTML(
      "beforeend",
      '<label>Pattern<select id="pattern"><option>Circle</option><option>Rectangle</option></select></label><label>Count<input id="count" type="number" value="4" min="2" max="16"></label><label>Radius / pitch<span class="quantity"><input inputmode="decimal" id="pitch" value="1.8"><span>mm</span></span></label><p>Replace the selected detector with an array centered at x = y = 0.</p>',
    );
    button(section, "Create array", () => {
      const n = +$("count").value,
        p = +$("pitch").value,
        c = Math.ceil(Math.sqrt(n)),
        r = Math.ceil(n / c);
      if (!(p > 0 && Number.isInteger(n) && n >= 2 && n + list.length <= 17))
        return notify("Use a positive spacing and at most 16 detectors.");
      const items = Array.from({ length: n }, (_, i) => {
        const angle = (i * 2 * Math.PI) / n;
        const [x, y] =
          $("pattern").value === "Circle"
            ? [p * Math.cos(angle), p * Math.sin(angle)]
            : [p * ((i % c) - (c - 1) / 2), p * (Math.floor(i / c) - (r - 1) / 2)];
        return { ...active, x: +x.toFixed(6), y: +y.toFixed(6) };
      });
      if (items.some((d) => Math.max(Math.abs(d.x), Math.abs(d.y)) + d.radius > m.width / 2))
        return notify("Reduce the pitch or radius to fit the sample.");
      remember();
      list.splice(index, 1, ...items);
      picked.clear();
      edited();
    });
  }
  for (const element of section.querySelectorAll("button,input,select")) if (tab.busy) element.disabled = true;
  fields.append(section);
  fields.insertAdjacentHTML(
    "beforeend",
    "<h5>Appearance</h5><label>Color<input type='color' id='objectColor'></label>",
  );
  const color = $("objectColor");
  color.value = objectColor(type, active);
  color.disabled = !!tab.busy;
  if (active.color)
    button(color.parentElement, "Reset", () => {
      remember();
      delete active.color;
      tab.dirty = true;
      render();
      scene.draw();
    }).disabled = !!tab.busy;
  color.onchange = () => {
    remember();
    active.color = color.value;
    tab.dirty = true;
    render();
    scene.draw();
  };
  const label = document.createElement("label");
  label.innerHTML = 'Opacity<input type="range" min="0" max="100">';
  const range = label.lastChild;
  range.value = (active.opacity ?? 1) * 100;
  range.disabled = !!tab.busy;
  let changed = false;
  range.onchange = () => {
    changed = false;
    render();
  };
  range.oninput = () => {
    if (!changed) {
      remember();
      changed = true;
    }
    active.opacity = range.value / 100;
    tab.dirty = true;
    scene.draw();
  };
  fields.append(label);
}
function comparisonTools(menu) {
  const tab = current;
  const candidates = tabs.filter(
    (t) =>
      t !== tab &&
      t.result?.grid &&
      t.model.width === tab.model.width &&
      t.model.depth === tab.model.depth &&
      (!["banana", "adjoint"].includes(tab.view) || t.model.solver === "P1"),
  );
  if (!candidates.includes(tab.comparison)) tab.comparison = null;
  if (!candidates.length) return;
  const compare = document.createElement("label");
  compare.innerHTML = 'Compare<select id="compare" aria-label="Compare"><option value="">Off</option></select>';
  const select = compare.lastChild;

  candidates.forEach((t, i) =>
    select.add(new Option(t.model.name + " · " + t.model.solver, i, false, t === tab.comparison)),
  );
  select.onchange = () => {
    tab.comparison = select.value === "" ? null : candidates[+select.value];
    tab.compareMode = "Split";
    tab.result.effect = false;
    render();
    $("compare")?.focus({ preventScroll: true });
    display(tab.view);
  };
  menu.append(compare);

  if (tab.comparison) {
    const label = document.createElement("label");
    label.innerHTML =
      "Display<select id='compareMode' aria-label='Comparison display'><option>Split</option><option>Difference</option><option>Relative</option></select>";
    label.lastChild.value = tab.compareMode;
    label.lastChild.onchange = () => {
      tab.compareMode = label.lastChild.value;
      render();
      $("compareMode")?.focus({ preventScroll: true });
      display(tab.view);
    };
    menu.append(label);
  }
}
Object.assign(infoDescriptions, {
  python: "Show and download an editable Python script that rebuilds this experiment with the MomentRT API.",
  diagnostics:
    "Open the full solver report. Energy balance and linear residuals alone cannot establish mesh convergence.",
  cube: "Select an axis for a straight-on view. Click between axes to reset.",
  legend: "Drag the upper or lower half of the vertical scale to change its limits. Double-click to reset.",
  splitter: "Drag up or down to change the height of the result charts.",
  "Arrange & align": "Shift-click objects of the same kind or select their IDs here to mirror or evenly space them.",
  Snap: "Align positions with the center axes, other contacts or multiples of the global mesh size.",
  "Object opacity": "Set how transparent this object looks. The optical model stays unchanged.",
  pattern: "Place detector centers around a circle or in rows and columns.",
  pitch: "Set the circle radius or the distance between neighboring grid positions in millimeters.",
  count: "Choose how many detectors to create. A project can contain up to 16.",
  "Create array":
    "Replace the active detector with a centered array of matching apertures. Other detectors stay in place.",
  "Mesh overlay": "Draw the preview edges over the current field. The mesh preview can omit edges on fine meshes.",
  isoValue:
    "Enter a threshold in the physical units of the displayed field. Leave blank for the midpoint of the color scale.",
  compare: "Choose another solved project with the same sample dimensions. Both views use a shared scale.",
  compareMode:
    "Compare side by side or subtract the reference. Relative change divides that difference by the reference.",
  palette: "Change the color ramp. Signed differences use a fixed diverging ramp centered at zero.",
  flowMode:
    "Follow estimated streamlines through nearby sampled flux vectors, or inspect individual vectors with arrows.",
  Coupling: "Compare detector power as a percentage of total injected power. Select a bar to highlight that aperture.",
  Separation: "Plot coupling against distance from a source. Other sources remain active.",
  Line: "Enter the two endpoints in millimeters to sample the displayed field along a straight line.",
  Radial: "Choose a center and depth in millimeters. The profile averages 64 directions at each radius.",
  spacing: "Use a list or generate evenly spaced values in linear or logarithmic coordinates.",
  spacingB: "Choose how to space the values on the vertical axis of the map.",
  secondKey: "Add a second parameter. Studio solves every pair and maps one detector at a time.",
  seriesB: "Use a comma-separated list or enter start, end and number of samples for generated values.",
  mapDetector: "Select a detector to show its response over both study parameters.",
  pauseStudy: "Pause after the current solve finishes, or continue the remaining runs.",
  saveSweep: "Save the project settings, study values, detector readings and diagnostics together as JSON.",
  loadSweep: "Reopen a saved study and its detector results in a new project.",
  "View 3D": "Recompute this row in a new project with the 3D volume display.",
});

function geometryPanel(menu, tab) {
  const panel = document.createElement("section");
  panel.className = "geometryPanel";
  panel.innerHTML = "<h3>Layers &amp; objects<span></span></h3>";
  const split =
    tab.compareMode === "Split" &&
    tab.comparison?.result?.grid &&
    tab.view !== "flux" &&
    (tab.view !== "solve" || tab.model.view === "volume");
  const allChecks = [];
  for (const project of split ? [tab, tab.comparison] : [tab]) {
    const state = overlayState(project),
      m = project.model;
    const entries = sampleLayers(m).map(({ name, start, end, id, color }) => ({
      id,
      name,
      color,
      detail: start + "–" + end + " mm",
    }));
    for (const type of ["spheres", "sources", "detectors"]) {
      m[type].forEach((item, i) =>
        entries.push({
          id: type + i,
          name: item.label || types[type] + " " + (i + 1),
          color: objectColor(type, item),
          detail: type === "spheres" ? "z " + item.z + " mm" : "Ø " + +(2 * item.radius).toPrecision(4) + " mm",
        }),
      );
    }
    if (
      (tab.view !== "solve" || tab.model.view === "volume") &&
      project.plots.mesh?.data.some((t) => t.name?.toLowerCase().includes("edge"))
    )
      entries.push({ id: "mesh", name: "Mesh overlay", color: "#65abdf", detail: "Edges" });
    const group = document.createElement("div");
    group.className = "geometryList";
    const redraw = () => {
      if (tab !== current) return;
      if (tab.panel === "Section") dashboard();
      if ($("plot").hidden) scene.draw();
      else display(tab.view);
    };
    const master = document.createElement("label");
    master.innerHTML = '<input type="checkbox" data-info="overlay"><strong></strong>';
    master.lastChild.textContent = split ? (project === tab ? "Active" : "Reference") + " · " + m.name : "All geometry";
    group.append(master);
    const opacity = document.createElement("label");
    opacity.className = "overlayOpacity";
    opacity.innerHTML =
      'Opacity<input type="range" min="5" max="100" step="5" aria-label="Object opacity" data-info="overlayOpacity"><output></output>';
    const range = opacity.querySelector("input");
    range.value = Math.round(state.opacity * 100);
    opacity.lastChild.value = range.value + "%";
    range.oninput = () => {
      state.opacity = range.valueAsNumber / 100;
      opacity.lastChild.value = range.value + "%";
      if ($("plot").hidden) scene.draw();
    };
    range.onchange = () => {
      if (!$("plot").hidden) display(tab.view);
    };
    group.append(opacity);
    const checks = [];
    const sync = () => {
      panel.querySelector("h3 span").textContent =
        allChecks.filter((check) => check.checked).length + " / " + allChecks.length;
      const count = checks.filter((check) => check.checked).length;
      master.firstChild.checked = count === entries.length;
      master.firstChild.indeterminate = count > 0 && count < entries.length;
    };
    for (const { id, name, color, detail } of entries) {
      const label = document.createElement("label");
      label.innerHTML = '<input type="checkbox" data-info="overlay"><i></i><span></span><small></small>';
      const check = label.firstChild;
      if (id === "mesh") check.dataset.info = "Mesh overlay";
      check.checked = !state.hidden.has(id);
      check.setAttribute("aria-label", name);
      label.querySelector("i").style.background = color;
      label.querySelector("span").textContent = name;
      label.lastChild.textContent = detail;
      check.onchange = () => {
        if (check.checked) state.hidden.delete(id);
        else state.hidden.add(id);
        sync();
        redraw();
      };
      checks.push(check);
      group.append(label);
    }
    master.firstChild.onchange = () => {
      checks.forEach((check, i) => {
        check.checked = master.firstChild.checked;
        const id = entries[i].id;
        if (check.checked) state.hidden.delete(id);
        else state.hidden.add(id);
      });
      sync();
      redraw();
    };
    allChecks.push(...checks);
    sync();
    panel.append(group);
  }
  menu.append(panel);
}
Object.assign(infoDescriptions, {
  overlayOpacity:
    "Adjust the transparency of visible geometry and mesh edges. Labels and the solved field stay unchanged.",
  overlay: "Toggle a geometry guide. The solved field, active materials and detector readings stay unchanged.",
});

// Keep the field traces and slider indices intact in Plotly's optional views.
function appendPlotGeometry(tab, data) {
  const m = tab.model,
    state = overlayState(tab);
  const a = m.width / 2;
  for (const trace of data) {
    if (!trace.legendgroup?.startsWith("momentrt-overlay-")) continue;
    const index = Number(trace.legendgroup.split("-").at(-1));
    const key = index < m.sources.length ? "sources" + index : "detectors" + (index - m.sources.length);
    trace.visible = !state.hidden.has(key);
    trace.opacity = state.opacity;
  }
  for (const layer of sampleLayers(m)) {
    if (state.hidden.has(layer.id)) continue;
    const x = [-a, a, a, -a, -a, a, a, -a],
      y = [-a, -a, a, a, -a, -a, a, a],
      z = [layer.start, layer.start, layer.start, layer.start, layer.end, layer.end, layer.end, layer.end];
    const path = [0, 1, 2, 3, 0, 4, 5, 6, 7, 4, null, 1, 5, null, 2, 6, null, 3, 7];
    const coords = [x, y, z].map((axis) => path.map((i) => (i === null ? null : axis[i])));
    data.push({
      type: "scatter3d",
      mode: "lines",
      x: coords[0],
      y: coords[1],
      z: coords[2],
      name: layer.name,
      showlegend: true,
      hoverinfo: "skip",
      opacity: state.opacity,
      line: { color: layer.color, width: 2 },
    });
  }
  m.spheres.forEach((sphere, i) => {
    if (state.hidden.has("spheres" + i)) return;
    if (sphere.sizeX !== undefined) {
      const corners = boxCorners(sphere);
      const triangles = boxFaces.flatMap(([a, b, c, d]) => [
        [a, b, c],
        [a, c, d],
      ]);
      data.push({
        type: "mesh3d",
        name: sphere.label || "Inclusion " + (i + 1),
        color: objectColor("spheres", sphere),
        opacity: state.opacity,
        showlegend: true,
        hoverinfo: "skip",
        x: corners.map((p) => p[0]),
        y: corners.map((p) => p[1]),
        z: corners.map((p) => p[2]),
        i: triangles.map((t) => t[0]),
        j: triangles.map((t) => t[1]),
        k: triangles.map((t) => t[2]),
      });
      return;
    }
    const { x, y, z, radius } = sphere;
    const theta = Array.from({ length: 49 }, (_, k) => (k * Math.PI) / 24);
    const latitudes = theta.slice(0, 25);
    data.push({
      type: "surface",
      x: latitudes.map((t) => theta.map((u) => x + radius * Math.sin(t) * Math.cos(u))),
      y: latitudes.map((t) => theta.map((u) => y + radius * Math.sin(t) * Math.sin(u))),
      z: latitudes.map((t) => theta.map(() => z + radius * Math.cos(t))),
      colorscale: [
        [0, objectColor("spheres", sphere)],
        [1, objectColor("spheres", sphere)],
      ],
      opacity: state.opacity,
      name: sphere.label || "Inclusion " + (i + 1),
      showlegend: true,
      showscale: false,
      hoverinfo: "skip",
    });
  });
}
function contrastSummary(panel, tab, original, baseline) {
  const { model, result, view } = tab;
  const fieldName = { solve: "Fluence", adjoint: "Adjoint", banana: "Absorption sensitivity" }[view];
  const unit = original.unit ?? "W/m²";
  const layers = result.effect === "layers";
  const reference = baseline[view === "solve" ? "grid" : view];
  panel.innerHTML = `<h5>${layers ? "Layer" : "Inclusion"} effect</h5><table><caption></caption><thead><tr><th>${layers ? "Layer" : "Center"}</th><th>Without</th><th>With</th><th>Change</th></tr></thead><tbody></tbody></table>`;
  panel.querySelector("caption").textContent = fieldName + (unit === "dimensionless" ? "" : " (" + unit + ")");
  const body = panel.querySelector("tbody");
  const samples = layers
    ? sampleLayers(model).map(({ name, start, end }) => ({
        name,
        label: name === "Upper layer" ? "Upper" : name === "Background" ? "Base" : name,
        x: 0,
        y: 0,
        z: (start + end) / 2,
      }))
    : model.spheres.map((item, index) => ({
        ...item,
        name: item.label || "inclusion " + (index + 1),
        label: "I" + (index + 1),
      }));
  for (const { x, y, z, label, name } of samples) {
    const row = body.insertRow();
    const coordinates = [0.5 + x / model.width, 0.5 + y / model.width, z / model.depth];
    const jump = button(row.insertCell(), label + " ↗", () => {
      tab.axis = layers ? 2 : 1;
      tab.section = [...coordinates];
      tab.panel = "Section";
      tab.collapsed = false;
      dashboard();
    });
    jump.title = "Section through " + name + " · z = " + +z.toPrecision(4) + " mm";
    jump.dataset.info = layers ? "layerSection" : "centerSection";
    const before = sampleGrid(reference, ...coordinates),
      after = sampleGrid(original, ...coordinates);
    for (const value of [before, after]) row.insertCell().textContent = value === null ? "—" : +value.toPrecision(4);
    showChange(row.insertCell(), before, after);
  }
  const note = document.createElement("small");
  note.textContent = layers
    ? "Layer midpoints at X = Y = 0. Reference uses " +
      (model.sample === "Skin" ? "hypodermis" : "the background material") +
      (model.spheres.length ? " and keeps all inclusions." : ".")
    : "Interpolated centers · All inclusions removed for reference";
  panel.append(note);
  if (baseline.readings) {
    const table = $("fields").querySelector(".coupling table");
    const header = table.tHead.rows[0].cells[3];
    header.textContent = "Change";
    header.title = layers
      ? "Power change from the reference without layer contrast"
      : "Power change from the no-inclusion reference";
    for (const row of table.tBodies[0].rows) {
      const name = row.dataset.detector;
      showChange(row.cells[3], baseline.readings[name], result.readings[name]);
    }
  }
}
function showChange(cell, before, after) {
  if (before === null || after === null || before === 0) {
    cell.textContent = "—";
    return;
  }
  const change = (100 * (after - before)) / Math.abs(before);
  cell.textContent =
    (change > 0 ? "+" : "") +
    (change !== 0 && Math.abs(change) < 0.01 ? change.toExponential(1) : +change.toFixed(2)) +
    "%";
  cell.title = "Change relative to the reference magnitude · " + before.toPrecision(6) + " → " + after.toPrecision(6);
  cell.className = change < 0 ? "decrease" : change > 0 ? "increase" : "";
}
const activityButtons = { Console: "consoleTab", Diagnostics: "diagnostics", Queue: "queueTab" };
const pendingModels = [];
let queueIndex = 0;
let queuedTab = null,
  queueRunning = false;
function recordEvent(tab, message) {
  const lines = (tab.events ??= []);
  lines.push({time:new Date().toLocaleTimeString(),message});
  if (lines.length > 500) lines.shift();
  if (current === tab || current?.dock === "Queue") updateActivity();
}
function updateActivity() {
  if (!current) return;
  const { dock, study, model, result } = current;
  const report = current.lastReport ?? result;
  const selected = current.group === "Studies" ? study?.rows?.[study.selected ?? study.inspected ?? 0] : null;
  const warnings = resultWarnings(selected?.report ?? report?.report);
  const issue = !!current.lastError || report?.valid === false || selected?.valid === false;
  $("diagnostics").textContent = "Diagnostics" + (warnings.length ? " · " + warnings.length : issue ? " !" : "");
  $("diagnostics").classList.toggle("issue", issue || !!warnings.length);
  $("queueTab").textContent =
    "Queue" + (queueRunning ? " · Running" : pendingModels.length ? " · " + pendingModels.length : "");
  for (const [name, id] of Object.entries(activityButtons))
    $(id).setAttribute("aria-pressed", String(name === dock));
  $("activityDock").hidden = !dock;
  if (!dock) return;
  $("dockTitle").textContent = dock;
  $("dockModel").textContent = dock === "Queue" ? "Session queue" : (current.queueIndex ? "#"+current.queueIndex+" · " : "") + model.name;
  const body = $("dockBody"),
    action = $("dockAction");

  const offset = body.dataset.dock===dock ? body.scrollTop : 0;
  body.dataset.dock=dock;
  body.replaceChildren();
  const text = document.createElement("pre");
  if (dock === "Console") {
    action.textContent = "Clear";
    action.onclick = () => {
      current.events = [];
      updateActivity();
    };
    if(!current.events?.length) body.textContent="Validate a model, run a simulation or start a study to see progress here.";
    for(const entry of (current.events??[]).slice().reverse()){
      const line=document.createElement("div"),time=document.createElement("time");
      line.className="eventLine";time.textContent=entry.time;
      line.append(entry.message,time);body.append(line);
    }
    body.scrollTop=offset;
  } else if (dock === "Diagnostics") {
    action.textContent = "Validate model";
    action.disabled = !!current.busy || !!study?.running;
    action.onclick = () => compute("validate");
    const summary = document.createElement("div");
    summary.className = "diagnosticSummary";
    const metrics = selected ?? result;
    for (const value of [
      model.solver + " · " + model.sample,
      selected && "Sample " + ((study.selected ?? study.inspected ?? 0) + 1),
      metrics?.compute,
      metrics?.solveSeconds != null && metrics.solveSeconds.toFixed(3) + " s",
      metrics?.linearResidual != null && "Linear residual " + metrics.linearResidual.toExponential(2),
      metrics?.energy?.incoming_power > 0 &&
        "Energy error " +
          ((100 * Math.abs(metrics.energy.residual_power)) / metrics.energy.incoming_power).toPrecision(3) +
          "%",
      metrics?.grid?.nodalMinimum < 0 && "Negative fluence",
      study?.rows?.length &&
        current.group === "Studies" &&
        study.rows.filter((r) => !r.valid).length + " unresolved of " + study.rows.length,
    ]) {
      if (!value) continue;
      const item = document.createElement("span");
      item.textContent = value;
      summary.append(item);
    }
    text.textContent = [
      current.lastError,
      current.previous && !result?.grid && "Previous results are outdated.",
      selected?.report || report?.report || "Validate the current configuration to check the model.",
      !selected && report !== result && result?.grid && result.report,
    ]
      .filter(Boolean)
      .join("\n");
    body.append(summary, text);
    body.scrollTop = offset;
  } else {
    action.textContent = "Add snapshot";
    action.onclick = () => {
      pendingModels.push(structuredClone(current.model));
      recordEvent(current, "Added model snapshot to queue");
    };
    const bar = document.createElement("div");
    bar.className = "tools";
    body.append(bar);
    button(bar, queueRunning ? "Stop queue" : "Run queue", async () => {
      if (queueRunning) {
        queueRunning = false;
        queuedTab?.controller?.abort();
        return;
      }
      queueRunning = true;
      try {
        while (pendingModels.length && queueRunning) {
          const model = pendingModels.shift();
          queuedTab = openProject(model, [], true);
          queuedTab.queueIndex = ++queueIndex;
          if (current) renderTabs();
          await compute("solve", queuedTab);
          if (queuedTab.state !== "Solved") {
            if (tabs.includes(queuedTab)) recordEvent(queuedTab, "Queue stopped");
            break;
          }
        }
      } finally {
        queuedTab = null;
        queueRunning = false;
        if (current) updateActivity();
      }
    }).disabled = !queueRunning && !pendingModels.length;
    const hint = document.createElement("small");
    hint.textContent = queuedTab
      ? queuedTab.model.name + " · " + queuedTab.state
      : "Each snapshot runs in a separate project tab. Closing the page clears the queue.";
    bar.append(hint);
    for (const [i, m] of pendingModels.entries()) {
      const row = document.createElement("div");
      row.className = "tools";
      row.append(i + 1 + "   " + m.name + " · " + m.solver + " · " + m.wavelength + " nm");
      button(row, "Remove", () => {
        pendingModels.splice(i, 1);
        updateActivity();
      });
      body.append(row);
    }
  }
  if (dock !== "Diagnostics") action.disabled = false;
}
for (const [name, id] of Object.entries(activityButtons))
  $(id).onclick = () => {
    current.dock = current.dock === name ? null : name;
    updateActivity();
  };
$("closeDock").onclick = () => {
  current.dock = null;
  updateActivity();
};
const dockGrip = $("dockGrip");
function resizeDock(size) {
  const height = Math.round(Math.max(125, Math.min(innerHeight * 0.43, size)));
  $("activityDock").style.height = height + "px";
  localStorage.setItem("mrt-dock-height", height);
}
resizeDock(Number(localStorage.getItem("mrt-dock-height")) || 204);
dockGrip.onpointerdown = (e) => dockGrip.setPointerCapture(e.pointerId);
dockGrip.onpointermove = (e) => {
  if (dockGrip.hasPointerCapture(e.pointerId))
    resizeDock($("activityDock").getBoundingClientRect().bottom - e.clientY);
};
dockGrip.onkeydown = (e) => {
  if (!["ArrowUp", "ArrowDown"].includes(e.key)) return;
  e.preventDefault();
  resizeDock($("activityDock").offsetHeight + (e.key === "ArrowUp" ? 16 : -16));
};
$("viewChoices").onbeforetoggle = (e) => {
  if (e.newState !== "open") return;
  const menu = $("viewChoices"),
    anchor = $("viewPresets").getBoundingClientRect();
  menu.replaceChildren();
  menu.style.left = Math.max(6, Math.min(innerWidth - 262, anchor.left)) + "px";
  menu.style.top = anchor.bottom + 5 + "px";
  for (const [title, choices] of [
    [
      "Model",
      [
        ["system", "Geometry"],
        ["mesh", "Mesh"],
      ],
    ],
    [
      "Fields",
      [
        ["solve", "Fluence"],
        ["flux", "Flux"],
        ["adjoint", "Adjoint"],
        ["banana", "Sensitivity"],
      ],
    ],
    [
      "Camera",
      [
        ["iso", "Isometric"],
        ["top", "Top"],
        ["front", "Front"],
        ["back", "Back"],
        ["left", "Left"],
        ["right", "Right"],
      ],
    ],
  ]) {
    const label = document.createElement("strong");
    label.textContent = title;
    menu.append(label);
    for (const [key, name] of choices) {
      const choice = button(
        menu,
        name,
        () => {
          menu.hidePopover();
          if (title === "Camera" && !$("meshViewport").hidden)
            meshDisplay.rig.focus({iso:"iso",top:"z",front:"y",right:"x"}[key]);
          else if (title === "Camera") scene.reset(key);
          else select(key === "system" ? "Sample" : key === "mesh" ? "Mesh" : "Results", 0, true, key);
        },
        title !== "Camera" && current.view === key && current.group !== "Studies",
      );
      if (title === "Camera") choice.disabled = current.group === "Studies" ||
          ($("meshViewport").hidden ? $("stage").hidden : !["iso","top","front","right"].includes(key));
      if (title === "Fields")
        choice.disabled =
          !current.result?.grid ||
          (key === "flux" && !current.plots.flux) ||
          (["banana", "adjoint"].includes(key) && current.model.solver !== "P1");
    }
  }
};
function groupSettings(fields, group) {
  const sections = {
    Sample: [
      ["Domain", "name sample width depth"],
      ["Optical properties", "baseAbsorption baseScattering index anisotropy"],
      ["Surface layer", "thickness layerAbsorption layerScattering"],
    ],
    Mesh: [
      ["Element size", "step refine contactStep contactDistance"],
      ["Adaptivity", "adapt monitor targetError maxPasses"],
      ["Field sampling", "displayStep"],
    ],
    Solver: [
      ["Transport", "solver reflectance"],
      ["Computation", "compute workers"],
    ],
    Source: [
      ["Illumination", "wavelength power"],
      ["Aperture", "radius na couplingIndex efficiency"],
    ],
    Detector: [["Collection", "radius na couplingIndex"]],
  };
  for (const [name, keys] of sections[group] ?? []) {
    const labels = Array.from(fields.children).filter((el) => keys.split(" ").includes(el.dataset.setting));
    if (!labels.length) continue;
    const card = document.createElement("details");
    card.className = "settingsCard";
    const key=group+"."+name;
    const tab=current;
    card.open=tab.cardState?.[key]??true;
    card.ontoggle=()=>{if(card.isConnected)(tab.cardState??={})[key]=card.open};
    const title = document.createElement("summary");
    title.textContent = name;
    card.append(title);
    labels[0].before(card);
    card.append(...labels);
  }
}
