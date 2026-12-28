"use strict";

const inclusionParameters = {
  sphereSizeX: "sizeX",
  sphereSizeY: "sizeY",
  sphereSizeZ: "sizeZ",
  sphereRadius: "radius",
  sphereDepth: "z",
  sphereAbsorption: "absorption",
  sphereScattering: "scattering",
};
const studyDefaults = {
  ...Object.fromEntries(Object.entries(fiberParameters).map(([key, spec]) => [key, spec.series])),
  solver: "P1, SP3, P3",
  step: "0.75, 0.6, 0.5",
  distance: "1.6, 2, 2.4",
  power: "0.5, 1, 2",
  baseAbsorption: "0.01, 0.02, 0.05",
  baseScattering: "0.5, 1, 2",
  sphereSizeX: "0.6, 1, 1.4",
  sphereSizeY: "0.6, 1, 1.4",
  sphereSizeZ: "0.4, 0.6, 0.8",
  sphereRadius: "0.3, 0.5, 0.7",
  sphereDepth: "1, 1.5, 2",
  sphereAbsorption: "0.05, 0.25, 0.5",
  sphereScattering: "0.5, 1, 2",
  detectorRadius: "0.3, 0.5, 0.7",
  sourceRadius: "0.3, 0.5, 0.7",
};
function sweepLabels(axis){
  if(typeof axis[0]!=="number")return axis.map(String);
  for(let digits=3;digits<=10;digits++){
    const labels=axis.map(v=>String(+v.toPrecision(digits)));
    if(new Set(labels).size===axis.length)return labels;
  }
  return axis.map(String);
}
function sweepAxis(key, text, spacing) {
  const parts = text.split(",").map((s) => s.trim());
  if (
    parts.length > 12 ||
    parts.some((s) => !s || (key === "solver" ? !choices.solver.includes(s) : !Number.isFinite(+s) || +s < 0))
  )
    throw Error("Enter 1–12 values for each axis. Solver options are P1, SP3 and P3.");
  if (key === "solver") return parts;
  if (spacing === "List") return parts.map(Number);
  const [start, end, count] = parts.map(Number);
  if (
    parts.length !== 3 ||
    !Number.isInteger(count) ||
    count < 2 ||
    count > 12 ||
    start === end ||
    (spacing === "Log" && Math.min(start, end) <= 0)
  )
    throw Error("Enter distinct endpoints and a count of 2–12. Log endpoints must be positive.");
  return Array.from(
    { length: count },
    (_, i) =>
      +(
        spacing === "Log" ? start * (end / start) ** (i / (count - 1)) : start + ((end - start) * i) / (count - 1)
      ).toPrecision(10),
  );
}
// Remeasure the same boundary field only at identical transport settings.
async function measureStudyPoint(model, study, solutions) {
  const axes = [study.key, study.secondKey];
  if (model.adapt !== "Detector" && axes.some(key => ["power", "efficiency"].includes(key))) {
    // At fixed geometry the detector signal is linear in each injected power.
    const reference = physicalModel(model);
    const factors = reference.sources.map(source => {
      const factor = source.power * (source.efficiency ?? 1);
      if (!(factor > 0) || source.efficiency > 1) throw Error("Use positive power and coupling up to 100%.");
      source.power = 1;
      if ("efficiency" in source) source.efficiency = 1;
      return factor;
    });
    const key = JSON.stringify(reference);
    if (!solutions.has(key)) {
      const batch = await evaluate({ model: reference, controller: study.controller }, "matrix");
      if (!batch.valid) return batch;
      solutions.set(key, batch.matrix);
    }
    const rows = solutions.get(key);
    const combine = field => Object.fromEntries(Object.keys(rows[0][field]).map(name =>
      [name, rows.reduce((sum, row, i) => sum + factors[i] * row[field][name], 0)]));
    return { valid: true, readings: combine("readings"), energy: combine("energy"), report: "Shared source responses at fixed geometry." };
  }
  if (!axes.includes("detectorNA") || model.adapt === "Detector") return evaluate({ model, controller: study.controller }, "measure");
  const index = study.detectors ?? 0;
  const detector = model.detectors[index];
  const { na, couplingIndex } = detector;
  if (!(na > 0 && na <= couplingIndex)) throw Error("Use 0 < detector NA ≤ coupling index.");
  const name = "D" + (index + 1);
  const reference = physicalModel(model);
  const apertures = study.key === "detectorNA" ? study.x : study.y;
  reference.detectors[index].na = apertures[0];
  const key = JSON.stringify(reference);
  let baseline = solutions.get(key);
  if (!baseline) {
    baseline = await evaluate({ model: reference, apertures, controller: study.controller }, "measure", name);
    if (!baseline.valid || !baseline.readings) return baseline;
    solutions.set(key, baseline);
  }
  const reading = baseline.collection[apertures.indexOf(na)];
  const report = baseline.report.replace(
    new RegExp("^Detector " + name + ": [^(]+", "m"),
    "Detector " + name + ": " + reading + " µW ",
  );
  return {
    ...baseline,
    report: report + "\n" + name + " · collection at NA " + na,
    readings: { ...baseline.readings, [name]: reading },
  };
}

function studyModel(model, study, row) {
  const copy = structuredClone(model);
  for (const [key, value] of [
    [study.key, row.value],
    [study.secondKey, row.second],
  ]) {
    if (!key) continue;
    if (Object.hasOwn(fiberParameters, key)) {
      const spec = fiberParameters[key];
      const contact = copy[spec.type][study[spec.type] ?? 0];
      if (!contact || !("na" in contact)) throw Error("Select an optical fiber before running this study.");
      contact[spec.key] = Number(value) / (key === "efficiency" ? 100 : 1);
    } else if (key === "distance") {
      copy.detectors[0].x = copy.sources[0].x + Number(value);
      copy.detectors[0].y = copy.sources[0].y;
    } else if (key === "power") copy.sources[study.sources ?? 0].power = Number(value);
    else if (key.startsWith("sphere")) {
      if (!copy.spheres.length) throw Error("Add an inclusion first.");
      const target = copy.spheres[study.spheres ?? 0];
      const field = inclusionParameters[key];
      if (!target || !Object.hasOwn(target, field))
        throw Error("Choose a study parameter that matches the inclusion shape.");
      target[field] = Number(value);
    } else if (key === "detectorRadius" || key === "sourceRadius") {
      const type = key === "detectorRadius" ? "detectors" : "sources";
      copy[type][study[type] ?? 0].radius = Number(value);
    } else if (Object.hasOwn(studyDefaults, key)) copy[key] = key === "solver" ? value : Number(value);
  }
  return copy;
}
function studyNavigation(panel,host,refresh) {
  const samples = current.studyView === "Samples";
  panel.classList.toggle("samples",samples);
  const showView = view => {
    $("studySetup").setAttribute("aria-expanded","false");
    current.studyView=view;
    refresh();
    panel.scrollTop=0;
  };
  ScientificStudio.mountStudyTabs(host, {
    dashboard:!samples,
    items:[
      {label:"Dashboard",action:()=>showView("Dashboard")},
      {label:"Samples",action:()=>showView("Samples")},
      {label:"Python",action:showPython,help:"Show Python for the base model."},
      {label:"Runs",action:()=>{current.dock="Queue";updateActivity()}},
    ],
  });
}
function renderStudy() {
  const study = (current.study ??= {
    key: "solver",
    series: studyDefaults.solver,
    spacing: "List",
    secondKey: "",
    seriesB: "",
    spacingB: "List",
    metric: "coupling",
    mapDetector: "D1",
    rows: [],
  });
  const optimizing=study.kind==="optimization";
  const runningStudy=!!study.running;
  $("startControl").hidden = optimizing || runningStudy;
  $("optimize").hidden = !optimizing || runningStudy;
  $("cancelDesign").hidden = !optimizing || !runningStudy;
  $("pauseStudy").hidden = $("stopStudy").hidden = optimizing || !runningStudy;
  studyNavigation($("study"),$("studyNavigation"),renderStudy);
  $("studyKind").value=optimizing?"optimization":"sweep";
  $("studyKind").disabled=!!study.running;
  showChoices($("studyKind"));
  $("studyControls").classList.toggle("optimizing",optimizing);
  $("study").classList.toggle("optimizing",optimizing);
  $("designBoard").hidden=$("designForm").hidden=!optimizing;
  $("heading").textContent=optimizing?"Optimization":"Parameter study";
  if(optimizing){
    renderPlan(study);
    renderOptimization(study);
    return;
  }
  const { key, secondKey, rows, metric, running } = study;
  $("studyTargets").replaceChildren();
  for (const [type, parameters] of Object.entries({
    sources: ["sourceRadius", "power"],
    detectors: ["detectorRadius"],
    spheres: Object.keys(inclusionParameters),
  })) {
    const list = current.model[type];
    const fiberKeys = Object.keys(fiberParameters).filter((k) => fiberParameters[k].type === type);
    parameters.push(...fiberKeys);
    const needsFiber = fiberKeys.includes(key) || fiberKeys.includes(secondKey);
    const compatible = list.map((item) => {
      if (type !== "spheres") return !needsFiber || "na" in item;
      return [key, secondKey].every((k) => !inclusionParameters[k] || Object.hasOwn(item, inclusionParameters[k]));
    });
    let index = study[type] ?? 0;
    if (!compatible[index] && compatible.includes(true)) index = study[type] = compatible.indexOf(true);
    const prefix = type === "spheres" ? "I" : type[0].toUpperCase();
    for (const select of [$("parameter"), $("secondKey")])
      for (const option of select.options)
        if (parameters.includes(option.value)) {
          let target = index;
          if (fiberKeys.includes(option.value)) {
            if (!list[index] || !("na" in list[index])) target = list.findIndex((item) => "na" in item);
            option.hidden = option.disabled = target < 0;
          }
          if (type === "spheres") {
            const property = inclusionParameters[option.value];
            if (!Object.hasOwn(list[index] ?? {}, property))
              target = list.findIndex((item) => Object.hasOwn(item, property));
            option.hidden = option.disabled =
              target < 0 ||
              (select.id === "secondKey" &&
                !list.some(
                  (item) =>
                    Object.hasOwn(item, property) &&
                    (!inclusionParameters[key] || Object.hasOwn(item, inclusionParameters[key])),
                ));
          }
          option.textContent = option.textContent.replace(/^[ISD]\d+ /, prefix + (Math.max(0, target) + 1) + " ");
        }
    if (list.length < 2 || !parameters.some((k) => k === key || k === secondKey)) continue;
    const label = document.createElement("label"),
      picker = document.createElement("select");
    label.textContent = types[type];
    list.forEach((item, i) => picker.add(new Option(prefix + (i + 1) + (item.label ? " · " + item.label : ""), i)));
    for (const [i, option] of [...picker.options].entries()) option.disabled = !compatible[i];
    picker.value = index;
    picker.disabled = !!running;
    picker.onchange = () => {
      study[type] = +picker.value;
      study.rows = [];
      study.status = "";
      renderStudy();
    };
    label.append(picker);
    $("studyTargets").append(label);
  }
  const detectors = current.model.detectors.map((_, i) => "D" + (i + 1));
  if (!detectors.includes(study.mapDetector)) study.mapDetector="D1";
  $("mapDetector").replaceChildren(...detectors.map((name) => new Option(name, name)));
  $("parameter").value = key;
  $("secondKey").value = secondKey;
  for (const id of ["series", "spacing", "seriesB", "spacingB", "mapDetector", "metric"]) $(id).value = study[id];
  for (const option of $("secondKey").options) option.disabled = option.hidden || option.value === key;
  $("axisB").hidden = !secondKey;
  $("spacing").parentElement.hidden = key === "solver";
  $("spacingB").parentElement.hidden = secondKey === "solver";
  const unitA = inputUnits[inclusionParameters[key] ?? key] ?? "";
  const unitB = inputUnits[inclusionParameters[secondKey] ?? secondKey] ?? "";
  $("seriesUnit").textContent = unitA;
  $("seriesBUnit").textContent = unitB;
  $("seriesLabel").textContent = study.spacing === "List" ? "Values" : "From, to, n";
  $("labelB").textContent = study.spacingB === "List" ? "Values" : "From, to, n";
  for (const id of ["secondKey", "parameter", "series", "seriesB", "spacing", "spacingB", "startStudy"])
    $(id).disabled = !!running || !!current.busy;
  $("pauseStudy").disabled = $("stopStudy").disabled = !running || !!study.stop;
  $("pauseStudy").textContent = study.paused ? "Resume" : "Pause";
  $("studyCSV").disabled = !rows.length;
  $("playStudy").hidden = running || rows.length < 2;
  $("studySVG").hidden = $("studyPNG").hidden = !rows.length;
  $("saveSweep").disabled = !!running;
  $("progress").textContent =
    study.status ||
    ([key, secondKey].includes("detectorNA")
      ? current.model.adapt === "Detector" ? "Adaptive sweeps refine each detector configuration separately." : "Collection NA changes acceptance only. Studio reuses the field for each fixed model."
      : [key, secondKey].includes("sourceNA") && current.model.solver === "P1" && !current.model.sources[study.sources ?? 0]?.coreIndex
        ? "P1 uses injected power only. Choose SP3 or P3 for a launch NA sweep."
        : "Select a parameter to sweep. Add a second axis for a detector response map.");
  for(const id of ["metric","spacing","spacingB","mapDetector"]) showChoices($(id));
  $("runs").replaceChildren();
  renderPlan(study);
  $("chart").hidden = !rows.length;
  if (!rows.length) {
    return;
  }
  const label = $("parameter").selectedOptions[0].textContent + (unitA ? " (" + unitA + ")" : "");
  const labelB = $("secondKey").selectedOptions[0].textContent + (unitB ? " (" + unitB + ")" : "");
  const axisTitles = secondKey ? [label, labelB] : [label];
  const table = document.createElement("table");
  const head = table.createTHead().insertRow();
  const meshSweep = key === "step" && !secondKey;
  const columns = meshSweep ? detectors.flatMap((name) => [name, "Δ " + name + " (%)"]) : detectors;
  if (meshSweep) {
    const note = document.createElement("p");
    note.textContent =
      "Δ compares each power with the preceding row. Use decreasing mesh sizes and check the contact spacing.";
    $("runs").append(note);
  }
  for (const name of [...axisTitles, ...columns, "Diagnostics", ""]) {
    const th = document.createElement("th");
    th.textContent = name;
    head.append(th);
  }
  const body = table.createTBody();
  for (const [index, row] of rows.entries()) {
    const tr = body.insertRow();
    tr.onclick = event=>{ if (!event.target.closest("button,details")) highlightRun(index); };
    tr.insertCell().textContent = row.value;
    if (secondKey) tr.insertCell().textContent = row.second;
    for (const name of detectors) {
      const value = row[metric][name];
      tr.insertCell().textContent = value == null ? "—" : +value.toPrecision(5) + (metric === "power" ? " µW" : "%");
      if (meshSweep) {
        const previous = rows[index - 1]?.power[name];
        const change = tr.insertCell();
        change.textContent =
          previous && row.power[name] != null
            ? +((100 * (row.power[name] - previous)) / previous).toPrecision(4) + "%"
            : "—";
      }
    }
    const details = document.createElement("details"),
      summary = document.createElement("summary"),
      pre = document.createElement("pre");
    summary.textContent = !row.valid ? "Unresolved" : row.report.includes("Warning:") ? "Warnings" : "Report";
    pre.textContent = row.report;
    details.append(summary, pre);
    tr.insertCell().append(details);
    const inspect = button(tr.insertCell(), "View 3D", () => {
      const model = studyModel(current.model, study, row);
      model.name += " · " + [row.value, row.second].filter((v) => v != null).join(" / ");
      model.view = "volume";
      openProject(model);
      compute("solve");
    });
    inspect.disabled = !row.valid;
  }
  $("runs").append(table);
  const ink = getComputedStyle(document.documentElement);
  const traces = secondKey
    ? [
        {
          type: "heatmap",
          x: study.x,
          y: study.y,
          z: study.y.map((b) =>
            study.x.map((a) => rows.find((r) => r.value === a && r.second === b)?.[metric][study.mapDetector] ?? null),
          ),
          colorscale: "Viridis",
          hoverongaps: false,
          colorbar: { title: { text: metric === "power" ? "µW" : "%" } },
        },
      ]
    : detectors.map((name) => ({
        name,
        x: rows.map((r) => r.value),
        y: rows.map((r) => r[metric][name] ?? null),
        type: key === "solver" ? "bar" : "scatter",
        mode: "lines+markers",
        marker: { size: 8 },
      }));
  Plotly.react(
    "chart",
    traces,
    {
      paper_bgcolor: "transparent",
      plot_bgcolor: "transparent",
      font: { color: ink.getPropertyValue("--ink") },
      margin: { t: 28, b: 52, l: 74, r: 18 },
      legend: { orientation: "h", y: 1.04 },
      xaxis: {
        title: { text: label,standoff:9 }, automargin:true,
        tickmode: secondKey ? "array" : "auto",
        tickvals: study.x,
        ticktext: sweepLabels(study.x),
        type: study.spacing === "Log" ? "log" : key === "solver" ? "category" : "linear",
        gridcolor: ink.getPropertyValue("--line"),
      },
      yaxis: {
        title: { text: secondKey ? labelB : $("metric").selectedOptions[0].textContent, standoff: 9 }, automargin:true,
        tickmode: secondKey ? "array" : "auto",
        tickvals: secondKey ? study.y : undefined,
        ticktext: secondKey ? sweepLabels(study.y) : undefined,
        type: study.spacingB === "Log" && secondKey ? "log" : secondKey === "solver" ? "category" : "linear",
        gridcolor: ink.getPropertyValue("--line"),
      },
    },
    { responsive: true, displayModeBar: false },
  );
  const chart = $("chart");
  chart.removeAllListeners?.("plotly_click");
  chart.on("plotly_click", (e) => {
    const point = e.points[0];
    const index = secondKey
      ? rows.findIndex((r) => String(r.value) === String(point.x) && String(r.second) === String(point.y))
      : point.pointNumber;
    if (index >= 0) highlightRun(index);
  });
  $("studyCSV").onclick = () =>
    download(
      "study.csv",
      [
        [...axisTitles, ...detectors.flatMap((name) => [name + "_uW", name + "_coupling_percent"])].join(","),
        ...rows.map((row) =>
          [
            row.value,
            ...(secondKey ? [row.second] : []),
            ...detectors.flatMap((name) => [row.power[name], row.coupling[name]]),
          ].join(","),
        ),
      ].join("\n"),
      "text/csv",
    );
}
new ResizeObserver(() => {
  if ($("chart").data && $("chart").clientWidth) Plotly.Plots.resize($("chart"));
}).observe($("chart"));
for (const [key, title] of Object.entries({
  baseScattering: "Background μs′",
  sphereSizeX: "I1 box size X",
  sphereSizeY: "I1 box size Y",
  sphereSizeZ: "I1 box size Z",
  sphereRadius: "I1 radius",
  sphereDepth: "I1 depth",
  sphereAbsorption: "I1 μa",
  sphereScattering: "I1 μs′",
  detectorRadius: "D1 radius",
  sourceRadius: "S1 radius",
}))
  $("parameter").add(new Option(title, key));
for (const [key, spec] of Object.entries(fiberParameters)) $("parameter").add(new Option(spec.label, key));
for (const option of $("parameter").options) $("secondKey").append(option.cloneNode(true));
for (const id of ["parameter", "secondKey", "series", "seriesB", "spacing", "spacingB", "metric", "mapDetector"]) {
  $(id).oninput = () => {
    const study = current.study;
    const key = id === "parameter" ? "key" : id;
    study[key] = $(id).value;
    if (!["metric", "mapDetector"].includes(id)) {
      study.rows = [];
      study.status = "";
      if (id === "parameter" || id === "secondKey") {
        if (
          study.secondKey === study.key ||
          (inclusionParameters[study.key] &&
            inclusionParameters[study.secondKey] &&
            !current.model.spheres.some(
              (item) =>
                Object.hasOwn(item, inclusionParameters[study.key]) &&
                Object.hasOwn(item, inclusionParameters[study.secondKey]),
            ))
        )
          study.secondKey = "";
        const suffix = id === "parameter" ? "" : "B";
        study["spacing" + suffix] = "List";
        study["series" + suffix] = studyDefaults[study[key]] ?? "";
      }
      if (id.startsWith("spacing")) {
        const suffix = id === "spacing" ? "" : "B";
        const values = studyDefaults[suffix ? study.secondKey : study.key].split(", ");
        study["series" + suffix] = study[id] === "List" ? values.join(", ") : [values[0], values.at(-1), 5].join(", ");
      }
    }
    renderStudy();
  };
}
$("pauseStudy").onclick = () => {
  const s = current.study;
  s.paused = !s.paused;
  if (!s.paused) s.resume?.();
  renderStudy();
};
$("stopStudy").onclick = () => {
  const s = current.study;
  s.stop = true;
  s.controller?.abort();
  s.paused = false;
  s.resume?.();
  renderStudy();
};
$("saveSweep").onclick = () => {
  if(current.study.kind==="optimization"){
    try{
      download("optimization.json",JSON.stringify({momentrt:3,model:current.model,study:studyDefinition(current.study)},null,2),"application/json");
    }catch(error){notify(error.message)}
    return;
  }
  const { resume, controller, samples, ...study } = current.study;
  download("study.json", JSON.stringify({ momentrt: 3, model: current.model, study }), "application/json");
};
$("loadSweep").onclick = () => $("sweepFile").click();
$("sweepFile").onchange = async () => {
  const file = $("sweepFile").files[0];
  $("sweepFile").value = "";
  if (!file) return;
  try {
    if (file.size > 8000000) throw Error();
    const { study: s, model } = JSON.parse(await file.text());
    if(s.kind==="optimization"){
      const plan=studyDefinition(s);
      const previous=current;
      importText(JSON.stringify({model,momentrt:3}));
      if(current===previous) throw Error();
      current.study={...plan,rows:[]};
      select("Studies");return;
    }
    for (const type of Object.keys(types))
      if (s[type] != null && (!Number.isInteger(s[type]) || s[type] < 0 || s[type] >= model[type].length))
        throw Error();
    if (
      !Object.hasOwn(studyDefaults, s.key) ||
      (s.secondKey && (!Object.hasOwn(studyDefaults, s.secondKey) || s.secondKey === s.key)) ||
      !["power", "coupling"].includes(s.metric) ||
      !Array.isArray(s.rows) ||
      s.rows.length > 144
    )
      throw Error();
    for (const spacing of [s.spacing, s.spacingB]) if (!["Linear", "Log", "List"].includes(spacing)) throw Error();
    const x = sweepAxis(s.key, s.series, s.spacing),
      y = s.secondKey ? sweepAxis(s.secondKey, s.seriesB, s.spacingB) : [null];
    for (const row of s.rows) {
      if (!x.includes(row.value) || !y.includes(row.second) || typeof row.report !== "string") throw Error();
      for (const group of [row.power, row.coupling])
        if (!group || Object.values(group).some((v) => !Number.isFinite(v))) throw Error();
    }
    const previous = current;
    importText(JSON.stringify({ model, momentrt: 3 }));
    if (previous === current) throw Error();
    if (model.meshType !== "Tetrahedral") {
      s.rows = [];
      notify("Mesh converted to tetrahedra. Rerun this study to refresh its results.");
    }
    current.study = {
      ...s,
      x,
      y,
      running: false,
      paused: false,
      stop: false,
      status: "Loaded " + s.rows.length + " runs · View 3D recomputes a selected configuration.",
    };
    select("Studies");
  } catch {
    notify("Choose a valid Studio study JSON file.");
  }
};
$("startStudy").onclick = async () => {
  const tab = current,
    s = tab.study,
    baseModel = structuredClone(tab.model);
  try {
    s.x = sweepAxis(s.key, s.series, s.spacing);
    s.y = s.secondKey ? sweepAxis(s.secondKey, s.seriesB, s.spacingB) : [null];
    if (s.secondKey)
      for (const axis of [s.x, s.y])
        if (
          new Set(axis).size !== axis.length ||
          (typeof axis[0] === "number" && axis.some((v, i) => i && (v - axis[i - 1]) * (axis.at(-1) - axis[0]) <= 0))
        )
          throw Error("Use distinct, ordered values for a response map.");
    for (const [key, values] of [[s.key, s.x], [s.secondKey, s.y]]) {
      if (!Object.hasOwn(fiberParameters, key)) continue;
      const spec = fiberParameters[key];
      const item = baseModel[spec.type][s[spec.type] ?? 0];
      if (!item || !("na" in item)) throw Error("Select an optical fiber for this study.");
      for (const value of values) {
        const error = fiberSettingError(spec.key, key === "efficiency" ? value / 100 : value, item);
        if (error) throw Error(error);
      }
      if (key === "sourceNA") {
        const solvers = s.key === "solver" ? s.x : s.secondKey === "solver" ? s.y : [baseModel.solver];
        if (!item.coreIndex && solvers.every((solver) => solver === "P1"))
          throw Error("P1 uses coupled power only. Select SP3 or P3 to study launch NA.");
      }
    }
    if ([s.key, s.secondKey].some((k) => k?.startsWith("sphere")) && !baseModel.spheres.length)
      throw Error("Add an inclusion first.");
    if ([s.key, s.secondKey].some((k) => k?.startsWith("base")) && baseModel.sample === "Skin")
      throw Error("Choose a custom sample to vary background coefficients.");
  } catch (error) {
    $("progress").textContent = error.message;
    return;
  }
  Object.assign(s, { running: true, paused: false, stop: false, rows: [], selected:null,pinned:false });
  s.controller = new AbortController();
  const solutions = new Map();
  const total = s.x.length * s.y.length;
  recordEvent(tab,"Study started · "+total+" samples");
  let elapsed = 0;
  try {
    for (const second of s.y)
      for (const value of s.x) {
        if (s.paused && !s.stop) {
          s.status = "Paused after " + s.rows.length + " runs";
          if (current === tab && tab.group === "Studies") renderStudy();
          await new Promise((resolve) => (s.resume = resolve));
        }
        if (s.stop || tab.study !== s || !tabs.includes(tab)) return;
        const model = studyModel(baseModel, s, { value, second });
        s.status =
          "Solving " +
          (s.rows.length + 1) +
          " of " +
          total +
          (s.rows.length
            ? " · About " + Math.ceil((elapsed / 1000 / s.rows.length) * (total - s.rows.length)) + " s remaining"
            : "");
        if (current === tab && tab.group === "Studies") renderStudy();
        const start = performance.now();
        let result;
        try {
          result = await measureStudyPoint(model, s, solutions);
        } catch (error) {
          result = { report: error.message };
        }
        if (s.stop || tab.study !== s || !tabs.includes(tab)) return;
        elapsed += performance.now() - start;
        const power = result.readings ?? {},
          coupling = {};
        if (result.energy?.incoming_power > 0)
          for (const [name, reading] of Object.entries(power))
            coupling[name] = (100 * reading) / result.energy.incoming_power;
        s.rows.push({ value, second, power, coupling, valid: !!result.valid, report: result.report ?? "No report" });
        recordEvent(tab,"Sample "+s.rows.length+" / "+total+" · "+(result.valid?"Solved":"Check model"));
        if(!s.pinned)s.selected=s.rows.length-1;
      }
  } finally {
    s.status =
      (s.stop ? "Stopped · " : "") +
      s.rows.length +
      " of " +
      total +
      " runs" +
      (solutions.size ? " · " + solutions.size + (Array.isArray(solutions.values().next().value)
        ? (solutions.size === 1 ? " source batch" : " source batches")
        : (solutions.size === 1 ? " transport solve" : " transport solves")) : "") +
      " · Check sampling warnings. View 3D recomputes a selected run.";
    s.running = false;
    recordEvent(tab,s.status);
    delete s.controller;
    s.resume = null;
    if (current === tab && tab.study === s && tab.group === "Studies") renderStudy();
  }
};
function highlightRun(index) {
  const rows = $("runs").querySelectorAll("tbody tr");
  rows.forEach((row, i) => row.classList.toggle("picked", i === index));
  current.study.selected=index;
  current.study.pinned=true;
  renderSample(current.study);
  const row = current.study.rows[index];
  if (!row) return;
  Plotly.relayout($("chart"), {
    shapes: current.study.secondKey
      ? []
      : [
          {
            type: "line",
            x0: row.value,
            x1: row.value,
            y0: 0,
            y1: 1,
            yref: "paper",
            line: { color: "#f5ae45", width: 2 },
          },
        ],
    annotations: [
      {
        x: row.value,
        y: row.second ?? 1,
        yref: current.study.secondKey ? "y" : "paper",
        text: "Run " + (index + 1),
        showarrow: true,
        ay: 28,
        ax: 0,
        bgcolor: "#253247",
        font: { color: "white" },
      },
    ],
  });
}
let playback;
$("playStudy").onclick = () => {
  if (playback) {
    clearInterval(playback);
    playback = null;
    $("playStudy").textContent = "Play";
    return;
  }
  const study = current.study,
    rows = study.rows;
  let index = 0;
  $("playStudy").textContent = "Stop";
  playback = setInterval(() => {
    if (current?.group !== "Studies" || current.study !== study || rows !== study.rows || index >= rows.length) {
      $("playStudy").onclick();
      return;
    }
    highlightRun(index++);
  }, 700);
};
for (const format of ["png", "svg"]) $("study" + format.toUpperCase()).onclick = () => exportPlot($("chart"), format);

// Only definitions travel with a model. Run data stays in its own study file.
function studyDefinition(s) {
  if(s?.kind==="optimization")return designDefinition(s);
  if (!s || !Object.hasOwn(studyDefaults,s.key) ||
      (s.secondKey && (!Object.hasOwn(studyDefaults,s.secondKey)||s.key===s.secondKey)) ||
      !["power","coupling"].includes(s.metric)) throw Error("Invalid study axes");
  const plan={worst:s.worst===true,title:String(s.title||"Detector response").slice(0,60),metric:s.metric,
    mapDetector:/^D([1-9]|1[0-6])$/.test(s.mapDetector)?s.mapDetector:"D1",
    goal:["Minimize","Match"].includes(s.goal)?s.goal:"Maximize",
    target:Number.isFinite(s.target)?s.target:0,preview:["field","depth"].includes(s.preview)?s.preview:"top"};
  for(const [key,suffix] of [["key",""],["secondKey","B"]]){
    plan[key]=s[key]||"";
    const text=plan["series"+suffix]=String(s["series"+suffix]||"");
    const spacing=plan["spacing"+suffix]=s["spacing"+suffix]||"List";
    if(!["Linear","Log","List"].includes(spacing)||text.length>360) throw Error("Check spacing and values");
    if(plan[key]) sweepAxis(plan[key],text,spacing);
  }
  for(const type of Object.keys(types))if(Number.isInteger(s[type])&&s[type]>=0&&s[type]<16)plan[type]=s[type];
  return plan;
}

function renderPlan(s) {
  $("studyName").textContent=s.title||"Detector response";
  $("planTitle").value=s.title||"";
  $("goal").value=s.goal||"Maximize";
  $("goalTarget").value=s.target??0;
  $("worstLabel").hidden=!s.secondKey;
  $("worstCase").checked=!!s.worst;
  $("worstCase").onchange=()=>{s.worst=$("worstCase").checked;renderSample(s)};
  $("targetLabel").firstChild.textContent=s.metric==="power"?"Target µW":"Target %";
  $("targetLabel").hidden=s.goal!=="Match";
  $("sampleView").value=s.preview||"top";
  for(const id of ["freshPlan","keepPlan","loadSweep","planTitle"]) $(id).disabled=!!s.running;
  $("planList").replaceChildren();
  for(const [i,p] of current.plans.entries()){
    const item=document.createElement("div");
    button(item,p.title,()=>{current.study={...structuredClone(p),rows:[]};renderStudy()}).disabled=!!s.running;
    const remove=button(item,"×",()=>{current.plans.splice(i,1);current.dirty=true;render()});
    remove.disabled=!!s.running;
    remove.title="Remove "+p.title;
    $("planList").append(item);
  }
  if(s.kind==="optimization")return;
  try{
    const x=sweepAxis(s.key,s.series,s.spacing);
    const y=s.secondKey?sweepAxis(s.secondKey,s.seriesB,s.spacingB):[null];
    s.samples=y.flatMap(second=>x.map(value=>({value,second})));
    const n=s.samples.length;
    $("planSummary").textContent=[current.model.name,current.model.solver,n+" samples",s.rows.length+" recorded",s.rows.filter(r=>!r.valid).length+" unresolved"].join("   ·   ");
    $("emptyResponse").textContent=(s.secondKey?"Response map":"Response curve")+" · "+$("parameter").selectedOptions[0].textContent+(s.secondKey?" × "+$("secondKey").selectedOptions[0].textContent:"");
    const preview=document.createElement("div");
    preview.className="sampleGrid";
    preview.style.gridTemplateColumns="repeat("+x.length+",1fr)";
    for(const [i,row] of s.samples.entries()){
      const cell=button(preview,String(i+1),()=>{s.selected=i;renderSample(s)});
      cell.title=[row.value,row.second].filter(v=>v!=null).join(" / ");
    }
    $("emptyResponse").append(preview);
  }catch(error){
    s.samples=[];
    $("planSummary").textContent=error.message;
    $("emptyResponse").textContent="Check the parameter values.";
  }
  $("emptyResponse").hidden=!!s.rows.length;
  renderSample(s);
}

function renderSample(s) {
  if(current.dock==="Diagnostics")updateActivity();
  const idx=Math.min(s.selected??0,Math.max(0,s.samples.length-1));
  const row=s.rows[idx]||s.samples[idx];
  const image=$("studyImage"),detail=$("studyDetail"),best=$("studyBest");
  for (const el of [image,detail,best,$("activePoint")])el.replaceChildren();
  for(const [i,r] of s.samples.entries())$("activePoint").add(new Option("#"+(i+1)+"   ·   "+[r.value,r.second].filter(v=>v!=null).join(" / "),i));
  $("activePoint").value=String(idx);
  $("previousPoint").disabled=idx<=0;
  $("nextPoint").disabled=idx>=s.samples.length-1;
  $("usePoint").disabled=true;
  document.querySelectorAll(".sampleGrid button").forEach((el,i)=>el.setAttribute("aria-pressed",String(i===idx)));
  if(!row)return;
  let m;
  try {m=studyModel(current.model,s,row)} catch(e){image.textContent=e.message;return}
  $("usePoint").disabled=false;
  $("usePoint").onclick=()=>openProject({...m,name:m.name+" · #"+(idx+1)});
  const z=s.preview==="depth";
  if(s.preview==="field"){
    const cache=(current.studyFields??=new Map());
    const key=JSON.stringify(m);
    if(cache.has(key))image.append(opticalPreview(cache.get(key),true));
    else {
      const load=button(image,"Solve this section",async()=>{
        load.disabled=true;
        load.textContent="Solving…";
        try{
          const data=await evaluate({model:m},"solve");
          if(!data.grid)throw Error(data.report||"No section available");
          const [nx,ny,nz]=data.grid.shape;
          const section=Array.from({length:nz},(_,k)=>Array.from({length:nx},(_,i)=>data.grid.values[(i*ny+Math.floor(ny/2))*nz+k]));
          if(cache.size>=144)cache.delete(cache.keys().next().value);
          cache.set(key,{section,model:m});
          if(load.isConnected)image.replaceChildren(opticalPreview(cache.get(key),true));
        }catch(e){load.disabled=false;load.textContent="Retry section";notify(e.message)}
      });
    }
  }else{
    image.append(modelProjection(m,z));
  }
  const measurement=s.metric==="power"?" µW":"%";
  const line=(parent,title,value)=>{
    const el=document.createElement("div"),valueLabel=document.createElement("b");
    valueLabel.textContent=value;
    el.append(title,valueLabel);
    parent.append(el);
  };
  line(detail,"Sample "+(idx+1),s.rows[idx]?(row.valid?"Solved":"Unresolved"):"Planned");
  for(const [key,id,val] of [[s.key,"parameter",row.value],[s.secondKey,"secondKey",row.second]])
    if(key)line(detail,$(id).selectedOptions[0]?.textContent||key,val+" "+(inputUnits[inclusionParameters[key]??key]||""));
  for (const [id,value] of Object.entries(row[s.metric]||{}))line(detail,id,+value.toPrecision(5)+measurement);
  const target=s.target??0;
  const candidates=s.rows.map((r,i)=>({i,val:r[s.metric][s.mapDetector],valid:r.valid})).filter(c=>c.valid&&Number.isFinite(c.val));
  const score=c=>s.goal==="Match"?Math.abs(c.val-target):s.goal==="Minimize"?c.val:-c.val;
  let pick;
  if(s.secondKey && s.worst){
    const worst=[];
    for(const x of s.x||[]){
      const column=candidates.filter(c=>s.rows[c.i].value===x);
      if(column.length===s.y.length)worst.push(column.sort((a,b)=>score(b)-score(a))[0]);
    }
    pick=worst.sort((a,b)=>score(a)-score(b))[0];
    line(best,"Best worst case",s.mapDetector);
    if(pick)line(best,$("parameter").selectedOptions[0].textContent,s.rows[pick.i].value);
  }else{
    pick=candidates.sort((a,b)=>score(a)-score(b))[0];
    line(best,"Best sampled result",s.mapDetector);
  }
  line(best,s.goal==="Match"?"Closest to "+target+measurement:s.goal||"Maximize",pick?+pick.val.toPrecision(5)+measurement:"Awaiting data");
  if(pick)button(best,"Inspect sample "+(pick.i+1),()=>highlightRun(pick.i));
  else line(best,"Channel",m.sources.length+" source"+(m.sources.length===1?"":"s")+" · "+m.detectors.length+" detector"+(m.detectors.length===1?"":"s"));
}

$("keepPlan").onclick=()=>{
  try{
    const p=studyDefinition(current.study);
    const i=current.plans.findIndex(old=>old.title===p.title);
    if(i<0&&current.plans.length>=12)throw Error("Keep up to 12 studies in a project.");
    if(i>=0&&!confirm("Replace "+p.title+"?"))return;
    current.plans[i<0?current.plans.length:i]=p;
    current.dirty=true;render();
  }catch(e){notify(e.message)}
};
$("freshPlan").onclick=()=>{current.study=null;renderStudy()};
$("planTitle").oninput=()=>{current.study.title=$("planTitle").value;$("studyName").textContent=current.study.title||"Detector response"};
for(const [id,key] of [["sampleView","preview"],["goal","goal"],["goalTarget","target"]]){
  $(id).onchange=()=>{
    current.study[key]=key==="target"?Number($(id).value):$(id).value;
    renderSample(current.study);
    $("targetLabel").hidden=current.study.goal!=="Match";
  };
}
$("activePoint").onchange=()=>{
  current.study.pinned=true;
  const idx=+$("activePoint").value;
  if(current.study.rows[idx])highlightRun(idx);
  else {current.study.selected=idx;renderSample(current.study)}
};
for(const [id,delta] of [["previousPoint",-1],["nextPoint",1]])$(id).onclick=()=>{
  $("activePoint").selectedIndex+=delta;$("activePoint").onchange();
};
