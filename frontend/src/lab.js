"use strict";

// Table 1, https://pmc.ncbi.nlm.nih.gov/articles/PMC4918570/
// Literature ranges in cm^-1, converted to mm^-1 when applied.
const tissueRanges = {
  Liver: [0.6, 1, 6.58],
  Prostate: [0.002, 0.7, 4, 9.5],
  Aorta: [3.16, 3.16, 7.07],
  Muscle: [0.2, 0.3, 8.13],
  "Small bowel": [0.05, 0.2, 8.8],
  "White matter": [0.75, 1.15, 9.41],
  Breast: [0.068, 0.102, 9.84],
  Brain: [0.4, 0.4, 10.7],
  "Stomach wall": [2, 2, 11.68],
  Fat: [0.02, 0.02, 13.09],
  Bone: [0.2, 0.2, 15.93],
  Skin: [0.25, 0.25, 22.39],
  "Dermis reference": [3, 3, 23.53],
};
const labPages = {
  Accuracy: [
    "Mesh convergence",
    "Refine global and contact spacing together. Every detector must meet the relative change target twice in succession. A pass covers the sampled meshes and numerical checks only.",
    "Check accuracy",
  ],
  Materials: [
    "Optical material library",
    "Explore absorption and reduced scattering. Open a homogeneous copy to use the chosen coefficients. The original model stays intact.",
    "Sample material",
  ],
  Instrument: [
    "Detector electronics",
    "Convert monochromatic power into photocurrent at the model wavelength. Noise includes signal and dark-current shot noise plus independent white read noise.",
    "Read detectors",
  ],
  Reconstruction: [
    "Absorption reconstruction",
    "Estimate regional Δμa with a P1 adjoint and noise-weighted Tikhonov regularization. Use small changes around this model. Verify the resulting powers with a new forward solve.",
    "Reconstruct",
  ],
  Compare: [
    "Field comparison",
    "Inspect a solved fluence grid in physical coordinates. Select a second solved tab on the same display grid to compare with a shared scale.",
    "Draw slices",
  ],
};
function labNode(parent, tag, text, cls = "") {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  parent.append(el);
  return el;
}
function labNumber(v) {
  return typeof v === "number" ? String(+v.toPrecision(6)) : (v ?? "—");
}
function labTable(root, headers, rows) {
  const table = labNode(labNode(root, "div", "", "labFrame"), "table", "");
  const header = table.insertRow();
  for (const h of headers) labNode(header, "th", h);
  for (const values of rows) {
    const row = table.insertRow();
    for (const v of values) row.insertCell().textContent = labNumber(v);
  }
  button(root, "Export CSV", () =>
    download(
      "measurements.csv",
      [headers, ...rows].map((row) => row.map((v) => JSON.stringify(v ?? "")).join(",")).join("\n"),
      "text/csv",
    ),
  );
}
function labChart(root, traces, x, y, options = {}) {
  const plot = labNode(root, "div", "", options.coloraxis ? "labChart large" : "labChart");
  const style = getComputedStyle(root);
  const axis = { gridcolor: style.getPropertyValue("--line").trim(), automargin: true, zeroline: false };
  const layout = {
    margin: { l: 65, t: 34, b: 54, r: 34 },
    paper_bgcolor: "transparent",
    plot_bgcolor: "transparent",
    font: { color: style.color, size: 12 },
    colorway: ["#ef995a", "#39bbae", "#a28cff", "#6ba8ef"],
    xaxis: { ...axis, title: { text: x } },
    yaxis: { ...axis, title: { text: y } },
    legend: { orientation: "h" },
    ...options,
  };
  plot.ready = Plotly.newPlot(plot, traces, layout, { responsive: false, displaylogo: false, scrollZoom: true });
  plot.sizing = new ResizeObserver(() => {
    if (plot.isConnected && plot.clientWidth && plot.data) Plotly.Plots.resize(plot);
  });
  plot.sizing.observe(plot);
  const tools = labNode(root, "div", "", "labTools");
  for (const format of ["svg", "png"])
    button(tools, format.toUpperCase(), () =>
      Plotly.downloadImage(plot, {
        filename: "momentrt",
        format,
        width: 1500,
        height: 850,
        scale: format === "png" ? 2 : 1,
      }),
    );
}
function labRows(raw, cols) {
  const rows = raw
    .trim()
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .split(/\s*[,;]\s*|\s+/)
        .map((v) => (v === "" ? NaN : Number(v))),
    );
  if (rows.some((r) => r.length !== cols || !r.every(Number.isFinite)))
    throw Error("Each line needs " + cols + " numeric values.");
  return rows;
}
function renderLab() {
  const tab = current,
    m = tab.model,
    lab = (tab.lab ??= { page: "Accuracy", data: {}, inputs: {} }),
    page = lab.page;
  const root = $("lab"),
    controls = $("labControls");
  for (const plot of root.querySelectorAll(".labChart")) {
    plot.sizing.disconnect();
    plot.ready.then(() => Plotly.purge(plot));
  }
  root.replaceChildren();
  controls.replaceChildren();
  const nav = labNode(root, "nav", "");
  const caseStudy = tab.group === "Studies";
  root.classList.toggle("caseStudy",caseStudy);
  root.classList.remove("samples");
  if (caseStudy) {
    nav.remove();
    studyNavigation(root,$("studyNavigation"),renderLab);
  } else for (const key of Object.keys(labPages))
    button(
      nav,
      key,
      () => {
        lab.page = key;
        renderLab();
      },
      key === page,
    );
  const [title, description, action] = labPages[page];
  $("heading").textContent = page;
  labNode(root, "h2", title);
  labNode(root, "p", description);
  const values = (lab.inputs[page] ??= {});
  const busy = !!tab.labController;
  const out = labNode(root, "div", "");
  const note = (text, cls) => labNode(out, "p", text, cls);
  const field = (key, label, initial, choices = null) => {
    const line = labNode(controls, "label", label);
    values[key] ??= initial;
    const el = labNode(line, choices ? "select" : "input", "");
    if (key === "peer") el.dataset.native = "true";
    if (choices) for (const option of choices) el.add(new Option(option, option));
    else if (typeof initial === "number") {
      el.type = "number";
      el.step = "any";
    }
    el.value = values[key];
    el.disabled = busy;
    el.oninput = () => {
      values[key] = el.type === "number" ? el.valueAsNumber : el.value;
      delete lab.data[page];
      for (const plot of out.querySelectorAll(".labChart")) {
        plot.sizing.disconnect();
        plot.ready.then(() => Plotly.purge(plot));
      }
      out.replaceChildren();
    };
    if (choices) el.onchange = renderLab;
    return values[key];
  };
  const area = (key, label, initial) => {
    labNode(controls, "p", label);
    const el = labNode(controls, "textarea", "");
    el.setAttribute("aria-label", label);
    el.value = values[key] ??= initial;
    el.disabled = busy;
    el.oninput = () => {
      values[key] = el.value;
      delete lab.data[page];
      for (const plot of out.querySelectorAll(".labChart")) {
        plot.sizing.disconnect();
        plot.ready.then(() => Plotly.purge(plot));
      }
      out.replaceChildren();
    };
  };
  const peers = tabs.filter(
    (t) =>
      t !== tab &&
      t.result?.grid &&
      t.model.width === m.width &&
      t.model.depth === m.depth &&
      String(t.result.grid.shape) === String(tab.result?.grid?.shape),
  );
  const references = peers.map((t) => "Tab " + (tabs.indexOf(t) + 1) + " · " + t.model.name);
  if (page === "Accuracy") {
    field("target", "Change (%)", 2);
    field("passes", "Max solves", 3);
    field("ratio", "Step divisor", 1.4);
    field("floor", "Absolute floor (µW)", 1e-8);
    field("angular", "Compare solver", "Off", ["Off", ...["P1", "SP3", "P3"].filter((s) => s !== m.solver)]);
    field("residual", "Max residual", 1e-8);
    field("area", "Max area error (%)", 2);
    area("ref", "Optional reference µW · one per detector", "");
  } else if (page === "Instrument") {
    field("response", "Response (A/W)", 0.5);
    field("transmission", "Filter fraction", 0.9);
    field("dark", "Dark (nA)", 1);
    field("density", "Read (pA/√Hz)", 2);
    field("bandwidth", "Bandwidth (Hz)", 100);
    field("saturation", "Limit (µA)", 50);
    field("snr", "Required SNR", 100);
    field("gain", "Gain (kΩ)", 10);
    field("adc", "ADC range (V)", 3.3);
    field("bits", "ADC bits", 16);
  } else if (page === "Reconstruction") {
    if (field("basis", "Estimate", "Regions", ["Regions", "XZ bins"]) === "XZ bins") {
      field("nx", "X bins", 3);
      field("nz", "Depth bins", 3);
      field("tv", "Total variation", 0.01);
      labNode(
        controls,
        "p",
        "Each bin spans Y. Tetrahedra are assigned by centroid. Adjacent X and Z bins share a smoothing penalty.",
      );
    }
    field("scale", "Prior (mm⁻¹)", 0.01);
    field("strength", "Regularization", 0.1);
    field("bound", "Change", "Signed", ["Signed", "Nonnegative"]);
    area(
      "powers",
      "Power, RMS noise (µW) · D1 onward",
      Object.values(tab.result?.readings ?? {})
        .map((v) => v + ", 0.01")
        .join("\n"),
    );
    button(controls, "Load baseline powers", () => run(true)).disabled = busy || tab.busy;
  } else if (page === "Materials") {
    const kind = field("material", "Material", "Perfused dermis", [
      "Perfused dermis",
      "Epidermis",
      "Dermis",
      "Blood",
      "Water absorption",
      "Intralipid",
      "Measured",
      ...Object.keys(tissueRanges),
    ]);
    if (tissueRanges[kind]) {
      field("range", "Range point", "Midpoint", ["Low", "Midpoint", "High"]);
      labNode(
        controls,
        "p",
        "830 nm study context. Mixed sources, including liver absorption at 850 nm. Index and g are user assumptions.",
      );
    } else field("nm", "Wavelength (nm)", m.wavelength);
    field("index", "Index", m.index ?? 1.4);
    if (kind === "Measured") {
      field("source", "Source", "");
      area("raw", "nm, μa, μs′ (mm⁻¹), g", "");
    }
    if (kind === "Epidermis") field("melanin", "Melanin fraction", 0.03);
    if (kind === "Intralipid") field("concentration", "Concentration (%)", 1);
    if (["Dermis", "Perfused dermis"].includes(kind)) field("water", "Hydration", 0.65);
    if (kind === "Perfused dermis") field("blood", "Blood fraction", 0.03);
    if (["Perfused dermis", "Blood"].includes(kind)) {
      field("oxygen", "Oxygen saturation", 0.8);
      field("hb", "Hemoglobin (g/L)", 150);
    }
    if (["Perfused dermis", "Blood", "Water absorption"].includes(kind)) {
      field("mu500", "μs′ 500 (mm⁻¹)", 2);
      field("exponent", "Scattering power", 1.2);
    }
    if (tissueRanges[kind] || ["Perfused dermis", "Blood", "Water absorption"].includes(kind))
      field("g", "Anisotropy", 0.9);
  } else {
    field("plane", "Section", "XY", ["XY", "XZ", "YZ"]);
    field("slice", "Position (%)", 50);
    if (!references.includes(values.peer)) values.peer = "None";
    if (field("peer", "Reference", "None", ["None", ...references]) !== "None")
      field("mode", "View", "Shared", ["Shared", "Difference", "Relative (%)"]);
    field("palette", "Palette", "Viridis", ["Viridis", "Cividis", "Inferno", "Turbo"]);
  }
  const run = async (baseline = false) => {
    const controller = new AbortController();
    tab.labController = controller;
    lab.running = page;
    const v = { ...values };
    const data = (lab.data[page] = {});
    const refresh = () => {
      if (current === tab && !$("lab").hidden && tab.lab === lab) renderLab();
    };
    const solve = async (model, method = "measure") => {
      const r = await evaluate({ model, controller }, method, "D1");
      if (!r.readings) throw Error(r.report || "No detector readings.");
      return r;
    };
    try {
      refresh();
      if (Object.values(v).some((x) => typeof x === "number" && !Number.isFinite(x)))
        throw Error("Fill in each numeric setting.");
      if (page === "Accuracy") {
        if (
          !Number.isInteger(v.passes) ||
          v.passes < 3 ||
          v.passes > 8 ||
          v.target <= 0 ||
          v.ratio <= 1 ||
          v.floor < 0
        )
          throw Error("Choose 3–8 solves, positive tolerance, divisor > 1 and a nonnegative floor.");
        if (v.residual < 0 || v.area < 0) throw Error("Check tolerances must be nonnegative.");
        const ref = v.ref.trim() ? labRows(v.ref, 1).flat() : null;
        if (ref && (ref.length !== m.detectors.length || ref.some((x) => x < 0)))
          throw Error("Supply one nonnegative reference per detector.");
        data.levels = [];
        let previous,
          streak = 0;
        for (let i = 0; i < v.passes; i++) {
          const factor = v.ratio ** i,
            model = { ...m, adapt: "Manual", step: m.step / factor, contactStep: m.contactStep / factor };
          const r = await solve(model),
            powers = Object.values(r.readings);
          const ratios = (other) =>
            powers.map((p, j) => (other[j] === 0 ? (p === 0 ? 0 : null) : Math.abs((p - other[j]) / other[j])));
          const delta = previous ? ratios(previous) : [],
            error = ref ? ratios(ref) : [];
          const meets = (other) =>
            powers.every((p, j) => Math.abs(p - other[j]) <= v.floor + (Math.abs(other[j]) * v.target) / 100);
          streak = previous && meets(previous) ? streak + 1 : 0;
          const checks = {
            ...r.verification,
            "Linear residual": r.linearResidual == null ? null : r.linearResidual <= v.residual,
          };
          for (const [name, error] of Object.entries(r.footprintErrors))
            checks[name + " footprint"] = 100 * error <= v.area;
          data.levels.push({
            step: model.step,
            powers,
            delta,
            error,
            residual: r.linearResidual,
            checks,
            areas: r.footprintErrors,
          });
          data.pass =
            streak >= 2 &&
            (!ref || meets(ref)) &&
            !!r.verification &&
            Object.values(checks).every((x) => x === true);
          data.model = model;
          previous = powers;
          refresh();
          if (data.pass) break;
        }
        if (v.angular !== "Off") {
          const other = await solve({ ...m, solver: v.angular, adapt: "Manual" });
          data.angular = Object.entries(other.readings).map(([name, value], i) => {
            const base = data.levels[0].powers[i];
            return [name, base, value, value - base, base ? (100 * (value - base)) / base : null];
          });
          data.angularChecks = other.verification;
        }
      } else if (page === "Materials") {
        if (!(v.index > 0) || Math.abs(v.g ?? 0) >= 1) throw Error("Use positive index and |g| < 1.");
        if (tissueRanges[v.material]) {
          const [a, b, c, d = c] = tissueRanges[v.material],
            t = ["Low", "Midpoint", "High"].indexOf(v.range) / 2;
          data.selected = [830, (a + t * (b - a)) / 10, (c + t * (d - c)) / 10, v.g];
          data.source =
            "Table 1 · PMC4918570 · approximate values in the 830 nm study context, not a spectral fit.";
          data.rows = [data.selected];
        } else {
          if (v.material === "Measured") v.table = labRows(v.raw, 4);
          const res = await fetch("/evaluate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "spectrum", project: { oxygen: 0, hb: 150, ...v, raw: undefined } }),
            signal: controller.signal,
          });
          const response = await res.json();
          if (!res.ok) throw Error(response.error);
          Object.assign(data, response);
        }
      } else if (page === "Compare") {
        if (!tab.result?.grid) throw Error("Run the model first.");
        if (v.slice < 0 || v.slice > 100) throw Error("Use a position from 0 to 100%.");
        data.ready = true;
      } else {
        if (page === "Reconstruction" && m.solver !== "P1")
          throw Error("Choose P1 in Solver to compute regional adjoints.");
        if (baseline) {
          const result = await solve(m);
          values.powers = Object.values(result.readings)
            .map((p) => p + ", 0.01")
            .join("\n");
          delete lab.data[page];
        } else {
          if (page === "Reconstruction") {
            if (v.basis === "XZ bins") v.shape = [v.nx, v.nz];
            v.measurements = labRows(v.powers, 2);
            v.positive = v.bound === "Nonnegative";
          }
          if (
            page === "Instrument" &&
            (!(v.gain > 0 && v.adc > 0 && v.snr > 0) || !Number.isInteger(v.bits) || v.bits < 1 || v.bits > 32)
          )
            throw Error("Choose positive gain, range and SNR and 1–32 ADC bits.");
          const result = await solve({ ...m, lab: v }, page === "Instrument" ? "measure" : "design");
          data.failed = Object.entries(result.verification ?? {})
            .filter(([, ok]) => ok !== true)
            .map(([k]) => k);
          data.rows = result.instrument;
          data.fit = result.recovery;
          if (data.fit && !data.fit.shape && m.sample !== "Skin") {
            const recovered = structuredClone(m);
            recovered.name += " · recovered";
            const physical = data.fit.regions.every((name, i) => {
              const delta = data.fit.changes[i];
              if (name === "Background") return (recovered.baseAbsorption += delta) >= 0;
              if (name === "Upper layer") return (recovered.layerAbsorption += delta) >= 0;
              const inclusion = recovered.spheres[Number(name.split(" ")[1]) - 1];
              return inclusion && (inclusion.absorption += delta) >= 0;
            });
            if (physical) {
              data.model = recovered;
              const check = await solve(recovered);
              data.forward = data.fit.channels.map(([name, , observed, predicted], i) => [
                name,
                predicted,
                check.readings[name],
                (check.readings[name] - observed) / v.measurements[i][1],
              ]);
              data.failed.push(
                ...Object.entries(check.verification ?? {})
                  .filter(([, ok]) => ok !== true)
                  .map(([name]) => "Recovered " + name),
              );
            } else
              data.error = "Recovered coefficients are nonphysical. Reduce the change or increase regularization.";
          }
        }
      }
      if (!controller.signal.aborted)
        recordEvent(tab, page + " · " + (page === "Accuracy" && !data.pass ? "target unresolved" : "completed"));
    } catch (e) {
      data.error = e.name === "AbortError" ? "Stopped" : e.message;
    } finally {
      tab.labController = null;
      lab.running = null;
      refresh();
    }
  };
  ScientificStudio.mountSolve($("labActions"), {
    id:"labRun", label:caseStudy ? "Start run" : action, busy, blocked:!!tab.busy,
    action:()=>busy ? tab.labController?.abort() : run(),
  });
  const d = lab.data[page];
  if (tab.feature?.page === page) {
    const feature = tab.feature;
    const guide = labNode(root, "section", "", "caseGuide");
    labNode(guide, "strong", feature.name + (d?.saved ? " · Saved run · MomentRT " + feature.engine : ""));
    labNode(guide, "p", feature.guide);
    if (feature.truth)
      button(guide, "Open synthetic target", () =>
        openProject({ ...feature.truth, name: feature.name + " · target" }),
      );
    root.insertBefore(guide, out);
  }
  if (lab.running === page) note("Computing…");
  if (d?.error) note(d.error, "labWarn");
  if (!d) {
    if (page === "Materials")
      labTable(
        out,
        ["Literature · 830 nm context", "μa range (cm⁻¹)", "μs′ (cm⁻¹)"],
        Object.entries(tissueRanges).map(([name, [a, b, c, f]]) => [
          name,
          a === b ? a : a + " – " + b,
          f ? c + " – " + f : c,
        ]),
      );
    else if (page === "Compare" && !tab.result?.grid) note("Run the model to enable slice inspection.");
    else note(m.name + " · " + m.solver + " · " + m.wavelength + " nm · " + m.detectors.length + " detector(s)");
    return;
  }
  if (d.failed?.length) note("Unverified forward solution · " + d.failed.join(", "), "labWarn");
  if (d.levels?.length) {
    const levels = d.levels,
      last = levels.at(-1),
      channels = last.powers.map((_, j) => "D" + (j + 1));
    note(
      d.pass
        ? "✓ Numerical targets met"
        : "Targets unresolved · " + levels.length + " of " + values.passes + " solves",
      d.pass ? "labPass" : "labWarn",
    );
    labChart(
      out,
      channels.map((name, j) => ({
        name,
        x: levels.map((r) => r.step),
        y: levels.map((r) => r.powers[j]),
        mode: "lines+markers",
      })),
      "Mesh size (mm)",
      "Collected power (µW)",
    );
    labTable(
      out,
      [
        "Step (mm)",
        ...channels.map((name) => name + " (µW)"),
        "Max change (%)",
        "Max ref. error (%)",
        "Residual",
        "Area error (%)",
      ],
      levels.map((r) => [
        r.step,
        ...r.powers,
        r.delta.length && !r.delta.includes(null) ? 100 * Math.max(...r.delta) : null,
        r.error.length && !r.error.includes(null) ? 100 * Math.max(...r.error) : null,
        r.residual,
        100 * Math.max(...Object.values(r.areas)),
      ]),
    );
    labTable(
      out,
      ["Finest mesh check", "Status"],
      Object.entries(last.checks ?? {}).map(([key, v]) => [
        key,
        v === null ? "Unavailable" : v ? "✅ Pass" : "❌ Fail",
      ]),
    );
    if (d.angular) {
      note(
        "Solver comparison at the initial mesh targets. Differences include angular approximation and discretization. This comparison does not set the mesh pass status.",
      );
      const failures = Object.entries(d.angularChecks ?? {})
        .filter(([, ok]) => !ok)
        .map(([key]) => key);
      if (failures.length) note("Unverified comparison · " + failures.join(", "), "labWarn");
      labTable(out, ["Channel", m.solver + " (µW)", values.angular + " (µW)", "Δ (µW)", "Δ (%)"], d.angular);
    }
    button(out, "Open finest mesh", () => openProject({ ...d.model, name: m.name + " · refined" }));
  } else if (d.selected) {
    const [nm, a, s, g] = d.selected;
    note(d.source);
    if (tissueRanges[values.material]) {
      const link = labNode(out, "a", "Literature ranges · Table 1");
      link.href = "https://pmc.ncbi.nlm.nih.gov/articles/PMC4918570/#t001";
      link.target = "_blank";
    }
    if (d.rows.length > 1)
      labChart(
        out,
        [1, 2].map((j) => ({
          x: d.rows.map((r) => r[0]),
          y: d.rows.map((r) => r[j]),
          name: j === 1 ? "μa" : "μs′",
          mode: "lines",
        })),
        "Wavelength (nm)",
        "Coefficient (mm⁻¹)",
      );
    labTable(out, ["nm", "μa (mm⁻¹)", "μs′ (mm⁻¹)", "g"], [d.selected]);
    button(out, "Open uniform sample", () =>
      openProject({
        ...m,
        name: values.material + " · " + nm + " nm",
        sample: "Uniform",
        spheres: [],
        baseAbsorption: a,
        baseScattering: s,
        index: values.index,
        anisotropy: g,
        wavelength: nm,
      }),
    );
    if (d.rows.length > 1)
      button(out, "Export spectrum", () =>
        download("spectrum.csv", d.rows.map((row) => row.join(",")).join("\n"), "text/csv"),
      );
  } else if (d.rows) {
    labChart(
      out,
      [
        {
          type: "bar",
          x: d.rows.map((r) => r[0]),
          y: d.rows.map((r) => r[2]),
          marker: { color: d.rows.map((r) => (r[6] ? "#ed6253" : "#32b6ab")) },
        },
      ],
      "Channel",
      "Photocurrent (µA)",
    );
    labTable(
      out,
      ["Channel", "µW", "Signal (µA)", "Shot (pA)", "RMS (pA)", "SNR", "State"],
      d.rows.map((r) => [...r.slice(0, 6), r[6] ? "Saturated" : "In range"]),
    );
    note(
      "DC-coupled transimpedance · includes dark offset. Maximum bandwidth assumes white noise before digitization.",
    );
    labTable(
      out,
      ["Channel", "Output (V)", "ADC code", "Clipping", "Max Hz at target SNR"],
      d.rows.map(([name, , signal, , , snr, sat]) => {
        const voltage = ((signal + values.dark / 1000) * values.gain) / 1000;
        const full = 2 ** values.bits - 1;
        return [
          name,
          voltage,
          sat ? null : Math.min(full, Math.round((full * voltage) / values.adc)),
          sat ? "Diode" : voltage >= values.adc ? "ADC" : "No",
          snr == null || voltage >= values.adc ? null : values.bandwidth * (snr / values.snr) ** 2,
        ];
      }),
    );
  } else if (d.fit) {
    const f = d.fit;
    note(
      (f.converged ? "Converged" : "Iteration limit") +
        " · rank " +
        f.rank +
        " / " +
        f.regions.length +
        " · scaled singular values " +
        f.singular.map(labNumber).join(", ") +
        (f.rank < f.regions.length ? "\nUnderdetermined. The prior affects which solution is returned." : ""),
      f.rank < f.regions.length || !f.converged ? "labWarn" : "labPass",
    );
    if (f.shape) {
      const [nx, nz] = f.shape,
        [[x0, z0], [x1, z1]] = f.bounds;
      const z = Array.from({ length: nz }, (_, j) => f.changes.slice(j * nx, (j + 1) * nx));
      labChart(
        out,
        [
          {
            type: "heatmap",
            x0: x0 + (x1 - x0) / (2 * nx),
            dx: (x1 - x0) / nx,
            y0: z0 + (z1 - z0) / (2 * nz),
            dy: (z1 - z0) / nz,
            z,
            coloraxis: "coloraxis",
          },
        ],
        "X (mm)",
        "Depth (mm)",
        {
          coloraxis: {
            colorscale: [
              [0, "#46a7ff"],
              [0.5, "#273545"],
              [1, "#ff9742"],
            ],
            cmid: 0,
            colorbar: { title: { text: "Δμa mm⁻¹" } },
          },
          yaxis: { autorange: "reversed", scaleanchor: "x", title: { text: "Depth (mm)" } },
        },
      );
    } else labChart(out, [{ type: "bar", x: f.regions, y: f.changes }], "Region", "Δμa (mm⁻¹)");
    labTable(
      out,
      ["Region", "Δμa (mm⁻¹)"],
      f.regions.map((name, j) => [name, f.changes[j]]),
    );
    labTable(out, ["Channel", "Baseline (µW)", "Observed (µW)", "Linear fit (µW)", "Residual (σ)"], f.channels);
    if (d.forward) {
      labTable(out, ["Channel", "Linear (µW)", "Re-solved (µW)", "Residual (σ)"], d.forward);
      if (d.forward.some((r) => Math.abs(r[3]) > 3))
        note("Forward discrepancy exceeds 3σ. Revisit the prior, measurement noise and linearization.", "labWarn");
      button(out, "Open recovered model", () => openProject(d.model));
    }
  } else if (d.ready && tab.result?.grid) {
    const ref = peers[references.indexOf(values.peer)],
      a = tab.result.grid,
      b = ref?.result.grid;
    const axes = [..."XYZ"].map((key, i) => ({
      key,
      n: a.shape[i],
      length: i === 2 ? m.depth : m.width,
      start: i === 2 ? 0 : -m.width / 2,
    }));
    const [u, v, w] = [...values.plane, ...[..."XYZ"].filter((k) => !values.plane.includes(k))].map((k) =>
      axes.find((axis) => axis.key === k),
    );
    const coords = (q) => Array.from({ length: q.n }, (_, i) => q.start + (i * q.length) / (q.n - 1));
    const k = Math.round((values.slice * (w.n - 1)) / 100);
    note(w.key + " = " + labNumber(coords(w)[k]) + " mm · interpolated display grid");
    const slice = (g) =>
      coords(v).map((_, j) =>
        coords(u).map((_, i) => {
          const p = { [u.key]: i, [v.key]: j, [w.key]: k };
          return g.values[(p.X * a.shape[1] + p.Y) * a.shape[2] + p.Z];
        }),
      );
    const first = slice(a),
      second = b && slice(b),
      diff = b && values.mode !== "Shared",
      relative = diff && values.mode === "Relative (%)";
    const grids = !b
      ? [first]
      : !diff
        ? [first, second]
        : [
            first.map((row, j) =>
              row.map((x, i) => {
                const y = second[j][i];
                return relative ? (y === 0 ? null : (100 * (x - y)) / Math.abs(y)) : x - y;
              }),
            ),
          ];
    const traces = grids.map((z, i) => ({
      type: "heatmap",
      x: coords(u),
      y: coords(v),
      z,
      coloraxis: "coloraxis",
      xaxis: i ? "x2" : "x",
      hoverongaps: false,
      name: i ? "Reference" : "Current",
    }));
    const paired = grids.length === 2;
    note(
      paired
        ? "Current (left) · reference (right) · common color limits"
        : diff
          ? "Current minus reference" + (relative ? " · divided by |reference| · zeros masked" : "")
          : "Current model",
    );
    const x = { title: { text: u.key + " (mm)" }, constrain: "domain", range: [u.start, u.start + u.length] };
    const caption = w.key + " = " + labNumber(coords(w)[k]) + " mm";
    const titles = paired
      ? ["Current · " + caption, "Reference · " + caption]
      : [(relative ? "Relative change" : diff ? "Difference" : "Fluence") + " · " + caption];
    d.section = {
      axis: w.key,
      position: coords(w)[k],
      horizontal: u.key,
      vertical: v.key,
      unit: relative ? "%" : "W/m²",
      x: coords(u),
      y: coords(v),
      titles,
      grids,
    };
    if (ref) d.reference = ref.model;
    else delete d.reference;
    labChart(out, traces, "", v.key + " (mm)", {
      annotations: titles.map((text, i) => ({
        text,
        xref: "paper",
        yref: "paper",
        x: paired ? (i ? 0.765 : 0.235) : 0.5,
        y: 1,
        xanchor: "center",
        yanchor: "bottom",
        showarrow: false,
      })),
      coloraxis: {
        colorscale: diff ? "RdBu" : values.palette,
        reversescale: !!diff,
        cmid: diff ? 0 : undefined,
        colorbar: { title: { text: relative ? "%" : "W/m²" } },
      },
      xaxis: { ...x, domain: paired ? [0, 0.47] : [0, 1] },
      ...(paired ? { xaxis2: { ...x, domain: [0.53, 1], matches: "x" } } : {}),
      yaxis: {
        title: { text: v.key + " (mm)" },
        scaleanchor: "x",
        constrain: "domain",
        range: v.key === "Z" ? [v.start + v.length, v.start] : [v.start, v.start + v.length],
      },
    });
  }
  if (!busy)
    button(out, "Export analysis JSON", () =>
      download(
        "momentrt-lab.json",
        JSON.stringify({ model: m, page, settings: values, result: d }, null, 2),
        "application/json",
      ),
    );
}
