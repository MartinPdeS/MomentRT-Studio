"use strict";

const designVariables = {
  separation: "S1 distance (mm)",
  radius: "Detector radius (mm)",
  power: "S1 power (mW)",
  absorption: "Base μa (mm⁻¹)",
  wavelength: "Wavelength (nm)",
};
const responseUnits = { power: "µW", coupling: "%", dermis: "mm", selectivity: "mm" };
const designInputs = {
  designMetric: "response",
  designGoal: "goal",
  designDetector: "detector",
  designPenalty: "penalty",
  designTarget: "target",
  minSignal: "minimum",
  maxSpan: "span",
  positionError: "offset",
  designTolerance: "tolerance",
  designBudget: "budget",
  designSearch: "search",
};

function designDefinition(s) {
  const plan = {
    kind: "optimization",
    title: String(s.title || "Sensor optimization").slice(0, 60),
    variables: {},
  };
  for (const key of Object.values(designInputs)) plan[key] = s[key];
  plan.search ??= "Local";
  if (
    !["Local", "Explore then refine"].includes(plan.search) ||
    !Object.hasOwn(responseUnits, s.response) ||
    !["Maximize", "Minimize", "Match"].includes(s.goal) ||
    !Number.isInteger(s.detector) ||
    s.detector < 0 ||
    s.detector >= 16
  )
    throw Error("Choose a detector and response.");
  if (
    ![s.target, s.minimum, s.span, s.offset, s.penalty, s.tolerance, s.budget].every(Number.isFinite) ||
    Math.min(s.minimum, s.offset, s.penalty) < 0 ||
    s.span <= 0 ||
    s.tolerance < 0.001 ||
    s.tolerance > 20 ||
    !Number.isInteger(s.budget) ||
    s.budget < 3 ||
    s.budget > 144
  )
    throw Error("Check constraints, target and search limits.");
  for (const key of Object.keys(designVariables)) {
    const v = s.variables?.[key];
    if (!v) continue;
    if (
      !Number.isFinite(v.low) ||
      !Number.isFinite(v.high) ||
      v.high <= v.low ||
      v.low < 0 ||
      (["power", "radius"].includes(key) && !v.low)
    )
      throw Error("Check bounds for " + designVariables[key]);
    plan.variables[key] = { low: v.low, high: v.high };
  }
  if (!Object.keys(plan.variables).length) throw Error("Select at least one design variable.");
  if (plan.variables.wavelength) {
    if (plan.variables.absorption)
      throw Error("Choose wavelength or base absorption. The spectrum sets both coefficients.");
    const table = String(s.spectrum ?? "").trim();
    if (table.length > 1600) throw Error("Use a spectrum of at most 1600 characters.");
    const points = table.split(/\r?\n/).map((line) =>
      line
        .trim()
        .split(/[,\s]+/)
        .map(Number),
    );
    if (
      points.length < 2 ||
      points.some(
        (p, i) =>
          p.length !== 3 ||
          !p.every(Number.isFinite) ||
          p[0] <= 0 ||
          p[1] < 0 ||
          p[2] <= 0 ||
          (i && p[0] <= points[i - 1][0]),
      )
    )
      throw Error("Provide increasing wavelengths with nonnegative absorption and positive reduced scattering.");
    if (points[0][0] > plan.variables.wavelength.low || points.at(-1)[0] < plan.variables.wavelength.high)
      throw Error("The spectrum must cover the whole wavelength range.");
    plan.spectrum = table;
  }
  return plan;
}

function designValues(m, index) {
  const d = m.detectors[index],
    a = m.sources[0];
  return {
    separation: Math.hypot(d.x - a.x, d.y - a.y),
    radius: d.radius,
    power: a.power,
    absorption: m.baseAbsorption,
    wavelength: m.wavelength,
  };
}

function sensorModel(base, index, x, shift = 0) {
  const m = structuredClone(base),
    d = m.detectors[index],
    a = m.sources[0];
  const length = Math.hypot(d.x - a.x, d.y - a.y);
  const distance = (x.separation ?? length) + shift;
  if (distance < 0) throw Error("Placement offset exceeds separation.");
  if (x.separation != null || shift) {
    d.x = a.x + (length ? (d.x - a.x) / length : 1) * distance;
    d.y = a.y + (length ? (d.y - a.y) / length : 0) * distance;
  }
  d.radius = x.radius ?? d.radius;
  a.power = x.power ?? a.power;
  m.baseAbsorption = x.absorption ?? m.baseAbsorption;
  if (x.wavelength != null) {
    m.wavelength = x.wavelength;
    m.baseAbsorption = x.spectralAbsorption;
    m.baseScattering = x.spectralScattering;
  }
  return m;
}

function designLoss(s, value) {
  return s.goal === "Match" ? Math.abs(value - s.target) : s.goal === "Minimize" ? value : -value;
}

function betterDesign(a, b) {
  return a.valid && (!b?.valid || a.violation < b.violation || (a.violation === b.violation && a.loss < b.loss));
}

// Work on a unit box. Each poll tests both directions before contracting the step.
// On fixed-mesh absorption problems, use the adjoint to choose the descent direction.
async function searchDesign(plan, initial, trial, signal) {
  const keys = Object.keys(plan.variables);
  let point = keys.map((k) => {
    const { low, high } = plan.variables[k];
    return Math.min(1, Math.max(0, (initial[k] - low) / (high - low)));
  });
  const spectrum = plan.spectrum?.split(/\r?\n/).map((line) =>
    line
      .trim()
      .split(/[,\s]+/)
      .map(Number),
  );
  const cache = new Map();
  let best = null,
    step = 0.25;
  while (step * 100 >= plan.tolerance) {
    const first = !cache.size;
    const proposals = first ? [point] : [];
    if (first && plan.search === "Explore then refine") {
      // Deterministic Halton points reserve at least half the budget for refinement.
      for (let n = 1; n <= Math.floor(plan.budget / 2); n++) {
        proposals.push(
          keys.map((_, i) => {
            const base = [2, 3, 5, 7, 11][i];
            let integer = n,
              weight = 1 / base,
              value = 0;
            while (integer) {
              value += weight * (integer % base);
              integer = Math.floor(integer / base);
              weight /= base;
            }
            return value;
          }),
        );
      }
    }
    if (best || cache.size) {
      for (const [i, key] of keys.entries()) {
        let directions = [1, -1];
        if (best?.gradient != null && !best.violation) {
          const sign =
            plan.goal === "Match" ? Math.sign(best.value - plan.target) : plan.goal === "Maximize" ? -1 : 1;
          const direction = -Math.sign(sign * best.gradient);
          if (!direction) return "Stationary response";
          if ((direction > 0 && point[i] === 1) || (direction < 0 && point[i] === 0))
            return plan.goal === "Match" ? "Bound reached · target unmet" : "Projected gradient zero at bound";
          directions = [direction];
          if (plan.goal === "Match") {
            const { low, high } = plan.variables[key];
            const delta = (plan.target - best.value) / (best.gradient * (high - low));
            if (Math.abs(delta) < step) directions = [delta / step];
          }
        }
        for (const direction of directions) {
          const next = point.slice();
          next[i] = Math.max(0, Math.min(1, point[i] + step * direction));
          proposals.push(next);
        }
      }
    }
    if (!first && !best) {
      proposals.unshift(
        keys.map(() => 0),
        keys.map(() => 0.5),
        keys.map(() => 1),
      );
    }
    let next = point;
    for (const candidate of proposals) {
      signal.throwIfAborted();
      const id = candidate.map((v) => v.toFixed(12)).join(",");
      if (cache.has(id)) continue;
      if (cache.size >= plan.budget) return "Design budget reached";
      const x = Object.fromEntries(
        keys.map((k, i) => {
          const { low, high } = plan.variables[k];
          return [k, low + (high - low) * candidate[i]];
        }),
      );
      if (spectrum) {
        x.wavelength = Math.max(
          plan.variables.wavelength.low,
          Math.min(plan.variables.wavelength.high, x.wavelength),
        );
        const i = spectrum.findIndex((p, j) => j > 0 && p[0] >= x.wavelength);
        const a = spectrum[i - 1],
          b = spectrum[i],
          t = (x.wavelength - a[0]) / (b[0] - a[0]);
        x.spectralAbsorption = (1 - t) * a[1] + t * b[1];
        x.spectralScattering = (1 - t) * a[2] + t * b[2];
      }
      const row = await trial(x);
      signal.throwIfAborted();
      cache.set(id, row);
      if (betterDesign(row, best)) {
        best = row;
        next = candidate;
      }
      if (
        best &&
        !best.violation &&
        plan.goal === "Match" &&
        best.loss <= 1e-8 * Math.max(1, Math.abs(plan.target))
      )
        return "Target reached";
    }
    if (!first && next === point) step /= 2;
    point = next;
  }
  return "Step limit reached";
}

async function evaluateDesign(tab, s, x, adjoint) {
  const name = "D" + (s.detector + 1);
  const scenarios = [];
  for (const shift of s.offset ? [0, -s.offset, s.offset] : [0]) {
    s.controller.signal.throwIfAborted();
    const model = sensorModel(tab.model, s.detector, x, shift);
    const contacts = [...model.sources, ...model.detectors];
    let span = 0;
    for (const a of contacts) {
      if (Math.max(Math.abs(a.x), Math.abs(a.y)) + a.radius > model.width / 2 + 1e-9)
        throw Error("Contact outside sample at " + shift + " mm offset.");
      for (const b of contacts) span = Math.max(span, Math.hypot(a.x - b.x, a.y - b.y) + a.radius + b.radius);
    }
    const layer = ["dermis", "selectivity"].includes(s.response);
    const result = await evaluate(
      { model, controller: s.controller },
      layer || adjoint ? "design" : "measure",
      name,
    );
    if (!result.valid) throw Error(result.report || "Invalid model");
    const power = result.readings[name],
      regions = result.lossLengths;
    const dermis = regions?.Dermis,
      epidermis = regions?.Epidermis;
    const value = layer
      ? dermis - (s.response === "selectivity" ? s.penalty * epidermis : 0)
      : s.response === "power"
        ? power
        : (100 * power) / result.energy.incoming_power;
    const gradient = adjoint ? -value * regions.Background : null;
    if (!Number.isFinite(value) || !Number.isFinite(power) || (adjoint && !Number.isFinite(gradient)))
      throw Error("Unresolved response or derivative.");
    scenarios.push({
      shift,
      power,
      span,
      value,
      loss: designLoss(s, value),
      gradient,
      dermis,
      epidermis,
      negative: result.negativeFluence,
      report: result.report,
      linearResidual: result.linearResidual,
      adjointResidual: result.adjointResidual,
    });
  }
  const worst = scenarios.reduce((a, b) => (a.loss >= b.loss ? a : b));
  const minPower = Math.min(...scenarios.map((t) => t.power)),
    span = Math.max(...scenarios.map((t) => t.span));
  const violation =
    Math.max(0, span / s.span - 1) + Math.max(0, (s.minimum - minPower) / Math.max(s.minimum, 1e-12));
  return {
    ...worst,
    valid: true,
    x,
    scenarios,
    minPower,
    span,
    violation: violation < 1e-10 ? 0 : violation,
    negative: scenarios.some((t) => t.negative),
  };
}

function showDesign(s) {
  const m = current.model;
  const rows = s.rows;
  const best = rows.reduce((b, r) => (betterDesign(r, b) ? r : b), null);
  const feasible = best?.violation === 0;
  const row = rows[s.selected] ?? best ?? rows.at(-1);
  s.inspected = rows.indexOf(row);
  const unit = responseUnits[s.response];
  const format = (value) => (Number.isFinite(value) ? String(+value.toPrecision(6)) : "—");
  $("traceTitle").title = "Running best among designs satisfying all constraints";
  $("designCaption").textContent =
    (row ? "Design " + (rows.indexOf(row) + 1) : "Starting model") +
    " · " +
    (row?.x.wavelength ?? m.wavelength) +
    " nm";
  $("designImage").replaceChildren(modelProjection(row ? sensorModel(m, s.detector, row.x) : m, false));
  $("designStatus").textContent =
    (s.status || "Set bounds and select Optimize.") + " · " + rows.length + " / " + s.budget + " designs";
  $("designResult").textContent = feasible
    ? "Best feasible · #" +
      (rows.indexOf(best) + 1) +
      " · " +
      format(best.value) +
      " " +
      unit +
      (s.offset ? " at " + best.shift + " mm offset" : "")
    : rows.length
      ? "No feasible design found"
      : "No designs evaluated";
  $("openDesign").disabled = !feasible;
  $("openDesign").onclick = () =>
    openProject({ ...sensorModel(m, s.detector, best.x), name: m.name + " · optimized" });
  const pareto = $("pareto");
  pareto.replaceChildren();
  const candidates = rows
    .filter((r) => r.valid && !r.violation)
    .sort((a, b) => a.span - b.span || a.loss - b.loss);
  let minimum = Infinity;
  for (const candidate of candidates) {
    if (candidate.loss >= minimum) continue;
    minimum = candidate.loss;
    if (!pareto.childNodes.length) pareto.append("Size / objective · sampled Pareto front");
    const i = rows.indexOf(candidate);
    button(
      pareto,
      "#" + (i + 1) + " · " + format(candidate.span) + " mm · " + format(candidate.value) + " " + unit,
      () => {
        s.selected = i;
        showDesign(s);
      },
      candidate === row,
    );
  }
  if (row?.valid && !row.violation && row !== best)
    button(pareto, "Open selected", () =>
      openProject({ ...sensorModel(m, s.detector, row.x), name: m.name + " · trial " + (s.inspected + 1) }),
    );
  if (row?.gradient != null && !s.running) {
    const tab = current;
    const verify = button(pareto, "Check gradient", async () => {
      verify.disabled = true;
      const h = Math.min(1e-5, row.x.absorption / 2);
      if (!(h > 0)) {
        verify.textContent = "Central check needs positive μa";
        return;
      }
      try {
        const check = { ...s, controller: new AbortController() };
        const plus = await evaluateDesign(tab, check, { ...row.x, absorption: row.x.absorption + h }, false);
        const minus = await evaluateDesign(tab, check, { ...row.x, absorption: row.x.absorption - h }, false);
        const central = (plus.value - minus.value) / (2 * h);
        const error =
          Math.abs(row.gradient - central) / Math.max(1e-15, Math.abs(row.gradient), Math.abs(central));
        row.verification =
          "Central difference " +
          format(central) +
          " · h " +
          format(h) +
          " mm⁻¹ · relative discrepancy " +
          format(100 * error) +
          "%";
      } catch (e) {
        row.verification = e.message;
      }
      if (tab === current && tab.study === s && tab.group === "Studies") showDesign(s);
    });
  }
  $("designNotice").textContent = [
    current.feature?.page === "Optimization" ? current.feature.guide : "",
    row?.verification ?? "",
    row?.report && !row.valid ? row.report : "",
    row?.negative || best?.negative
      ? "Negative nodal fluence. Check mesh resolution before interpreting this design."
      : "",
    row?.gradient != null ? "Adjoint derivative " + format(row.gradient) + " " + unit + " per mm⁻¹" : "",
    row?.dermis != null ? "Dermis " + format(row.dermis) + " mm · Epidermis " + format(row.epidermis) + " mm" : "",
    s.offset ? "Response uses the worst tested offset. Opening a design uses its nominal placement." : "",
    rows.length ? "Check mesh convergence independently." : "",
  ]
    .filter(Boolean)
    .join(" ");
  const trace = $("designTrace");
  trace.replaceChildren();
  const values = [];
  let incumbent;
  for (const [i, r] of rows.entries()) {
    if (!r.violation && betterDesign(r, incumbent)) incumbent = r;
    if (incumbent) values.push([i, s.goal === "Match" ? incumbent.loss : incumbent.value]);
  }
  $("traceTitle").textContent =
    (s.goal === "Match" ? "Best absolute error" : "Best feasible response") + " · " + unit;
  if (values.length) {
    const series = values.map((pair) => pair[1]),
      lo = Math.min(...series),
      hi = Math.max(...series);
    const coords = values.map(([i, v]) => [
      16 + (448 * i) / Math.max(1, rows.length - 1),
      lo === hi ? 87 : 155 - (133 * (v - lo)) / (hi - lo),
    ]);
    trace.innerHTML =
      '<svg viewBox="0 0 480 185" aria-label="Best response by evaluated design" role="img"><path stroke="var(--line)" d="M16 20h448M16 88h448M16 156h448"/><polyline fill="none" stroke="var(--blue)" stroke-width="2.5" points="' +
      coords.map((p) => p.join(",")).join(" ") +
      '"/><circle fill="var(--blue)" cx="' +
      coords.at(-1)[0] +
      '" cy="' +
      coords.at(-1)[1] +
      '" r="4"/></svg>';
    trace.append(
      "Range " + format(lo) + (hi === lo ? "" : " – " + format(hi)) + " " + unit + " · Designs 1–" + rows.length,
    );
  } else trace.textContent = "The best response is plotted after the first feasible design.";
  const table = $("designTable");
  table.replaceChildren();
  if (rows.length) {
    const grid = document.createElement("table"),
      header = grid.createTHead().insertRow();
    const keys = Object.keys(s.variables);
    for (const label of [
      "Design",
      ...keys.map((k) => designVariables[k]),
      "Response (" + unit + ")",
      "Min µW",
      "Span (mm)",
      "Status",
    ]) {
      const th = document.createElement("th");
      th.textContent = label;
      header.append(th);
    }
    const body = grid.createTBody();
    for (let i = rows.length - 1; i >= 0; i--) {
      const r = rows[i],
        tr = body.insertRow();
      button(
        tr.insertCell(),
        "#" + (i + 1),
        () => {
          s.selected = i;
          showDesign(s);
          updateActivity();
        },
        r === row,
      );
      for (const v of [...keys.map((k) => r.x[k]), r.value, r.minPower, r.span])
        tr.insertCell().textContent = format(v);
      tr.insertCell().textContent = !r.valid
        ? "Invalid"
        : r.violation
          ? "Constraint"
          : r === best
            ? "Best"
            : "Feasible";
    }
    table.append(grid);
  }
  $("designExport").disabled = !rows.length;
  $("designMetricLabel").textContent =
    "D" +
    (s.detector + 1) +
    " · " +
    s.goal +
    " " +
    {
      power: "collected power",
      coupling: "coupling",
      dermis: "dermal sensitivity",
      selectivity: "dermis − " + s.penalty + " × epidermis",
    }[s.response] +
    (s.goal === "Match" ? " to " + s.target + " " + unit : "");
}

function renderOptimization(s) {
  const m = current.model;
  const menu = $("designDetector");
  menu.replaceChildren();
  m.detectors.forEach((d, i) => menu.add(new Option("D" + (i + 1), i)));
  for (const [id, key] of Object.entries(designInputs)) {
    $(id).value = s[key] ?? "Local";
    $(id).disabled = !!s.running;
  }
  const canLayer = m.sample === "Skin" && m.solver === "P1";
  for (const option of $("designMetric").options)
    option.disabled = ["dermis", "selectivity"].includes(option.value) && !canLayer;
  $("designTarget").disabled = !!s.running || s.goal !== "Match";
  $("designPenalty").disabled = !!s.running || s.response !== "selectivity";
  $("designTargetLabel").hidden = s.goal !== "Match";
  $("designTargetLabel").firstChild.textContent = "Target (" + responseUnits[s.response] + ")";
  $("penaltyLabel").hidden = s.response !== "selectivity";
  $("spectrumBox").hidden = !s.variables.wavelength;
  $("spectrum").disabled = !!s.running;
  $("spectrum").value = s.spectrum ?? "";
  const variables = $("variableRows");
  variables.replaceChildren();
  const initial = designValues(m, Math.min(s.detector, m.detectors.length - 1));
  for (const [key, name] of Object.entries(designVariables)) {
    const box = document.createElement("div"),
      label = document.createElement("label"),
      toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.checked = !!s.variables[key];
    toggle.dataset.variable = key;
    toggle.disabled = !!s.running || (key === "absorption" && m.sample === "Skin" && !toggle.checked);
    if (key === "wavelength" && !toggle.checked && (m.sample !== "Uniform" || m.spheres.length)) continue;
    label.append(toggle, name);
    box.append(label);
    toggle.onchange = () => {
      if (toggle.checked) {
        const v = initial[key] || 0.1;
        s.variables[key] = { low: +(v * 0.6).toPrecision(6), high: +(v * 1.4).toPrecision(6) };
      } else delete s.variables[key];
      resetDesign(s);
    };
    if (toggle.checked) {
      for (const side of ["low", "high"]) {
        const input = document.createElement("input");
        input.type = "number";
        input.step = "any";
        input.min = "0";
        input.required = true;
        input.setAttribute("aria-label", name + (side === "low" ? " minimum" : " maximum"));
        input.value = s.variables[key][side];
        input.disabled = !!s.running;
        input.onchange = () => {
          s.variables[key][side] = input.valueAsNumber;
          resetDesign(s);
        };
        const field = document.createElement("label");
        field.className = "bound";
        field.append(side === "low" ? "Minimum" : "Maximum", input);
        box.append(field);
      }
    }
    variables.append(box);
  }
  s.adjoint =
    m.solver === "P1" &&
    m.sample !== "Skin" &&
    m.adapt !== "Detector" &&
    !s.offset &&
    s.variables.absorption != null &&
    Object.keys(s.variables).length === 1;
  $("designMethod").textContent =
    (s.adjoint
      ? "Projected adjoint gradient · fixed mesh"
      : "Bounded pattern search" +
        (["selectivity", "dermis"].includes(s.response) ? " · P1 regional adjoints" : "")) +
    ". " +
    (canLayer ? "Skin properties fixed at 850 nm." : "Dermal objectives require Skin and P1.");
  $("designCost").textContent =
    "Up to " +
    s.budget * (s.offset ? 3 : 1) +
    " model evaluations. Step limit is relative to each variable range.";
  for (const id of ["designDetector", "designGoal", "designMetric"]) showChoices($(id));
  $("cancelDesign").disabled = !s.running;
  $("optimize").disabled = !!s.running || !!current.busy;
  $("saveSweep").disabled = !!s.running;
  showDesign(s);
}
function resetDesign(s) {
  s.rows = [];
  s.selected = null;
  s.status = "";
  renderOptimization(s);
  updateActivity();
}
$("studyKind").onchange = () => {
  const tab = current;
  if (tab.study.running) return;
  const opt = $("studyKind").value === "optimization";
  const previous = tab.study;
  if (tab.otherStudy && (tab.otherStudy.kind === "optimization") === opt) tab.study = tab.otherStudy;
  else if (opt) {
    const m = tab.model,
      v = designValues(m, 0),
      length = v.separation || m.width / 4;
    tab.study = {
      kind: "optimization",
      title: m.sample === "Skin" && m.solver === "P1" ? "Dermal selectivity" : "Sensor optimization",
      response: m.sample === "Skin" && m.solver === "P1" ? "selectivity" : "power",
      goal: "Maximize",
      detector: 0,
      target: 1,
      penalty: 1,
      minimum: 0,
      span: Math.ceil(m.width * Math.SQRT2 * 1000) / 1000,
      offset: 0,
      budget: 16,
      tolerance: 1,
      rows: [],
      variables: { separation: { low: +(length * 0.6).toPrecision(5), high: +(length * 1.4).toPrecision(5) } },
    };
  } else tab.study = null;
  tab.otherStudy = previous;
  renderStudy();
  updateActivity();
};
for (const [id, key] of Object.entries(designInputs)) {
  $(id).onchange = () => {
    const s = current.study;
    s[key] = ["response", "goal", "search"].includes(key)
      ? $(id).value
      : $(id).value === ""
        ? NaN
        : Number($(id).value);
    resetDesign(s);
  };
}
$("spectrum").onchange = () => {
  const s = current.study;
  s.spectrum = $("spectrum").value;
  resetDesign(s);
};
$("cancelDesign").onclick = () => current.study.controller?.abort();
$("designExport").onclick = () => {
  const s = current.study,
    keys = Object.keys(s.variables);
  const csv = [
    [
      "design",
      ...keys,
      "offset_mm",
      "power_uW",
      "span_mm",
      "dermis_mm",
      "epidermis_mm",
      "response_" + responseUnits[s.response],
      "feasible",
      "negative_fluence",
    ],
  ];
  s.rows.forEach((r, i) => {
    for (const t of r.scenarios ?? [{}])
      csv.push([
        i + 1,
        ...keys.map((k) => r.x[k]),
        t.shift,
        t.power,
        t.span,
        t.dermis,
        t.epidermis,
        t.value,
        r.valid && !r.violation,
        t.negative,
      ]);
  });
  download("optimization.csv", csv.map((r) => r.join(",")).join("\n"), "text/csv");
};
$("designForm").onsubmit = async (event) => {
  event.preventDefault();
  const tab = current,
    s = tab.study;
  if (s.running || tab.busy) return;
  let plan;
  try {
    plan = designDefinition(s);
    if (!tab.model.detectors[s.detector]) throw Error("Select an existing detector.");
    if (
      ["dermis", "selectivity"].includes(s.response) &&
      (tab.model.sample !== "Skin" || tab.model.solver !== "P1")
    )
      throw Error("Choose Skin and P1 for dermal objectives.");
    if (s.variables.wavelength && (tab.model.sample !== "Uniform" || tab.model.spheres.length))
      throw Error("Spectral interpolation requires a uniform sample without inclusions.");
    if (s.variables.absorption && tab.model.sample === "Skin") throw Error("Skin has fixed optical properties.");
  } catch (e) {
    $("designStatus").textContent = e.message;
    return;
  }
  s.rows = [];
  s.selected = null;
  s.running = true;
  s.controller = new AbortController();
  const signal = s.controller.signal;
  s.status = "Optimizing";
  renderStudy();
  recordEvent(tab, "Optimization started");
  try {
    s.status = await searchDesign(
      plan,
      designValues(tab.model, s.detector),
      async (x) => {
        let row;
        try {
          row = await evaluateDesign(tab, s, x, s.adjoint);
        } catch (e) {
          if (signal.aborted || e instanceof TypeError) throw e;
          row = { valid: false, x, report: e.message };
        }
        signal.throwIfAborted();
        s.rows.push(row);
        if (current === tab && tab.group === "Studies" && tab.study === s) showDesign(s);
        recordEvent(
          tab,
          "Design " +
            s.rows.length +
            " · " +
            (row.valid
              ? row.value.toPrecision(5) +
                " " +
                responseUnits[s.response] +
                (row.violation ? " · constraint violated" : "")
              : row.report),
        );
        return row;
      },
      signal,
    );
  } catch (e) {
    s.status = signal.aborted ? "Stopped" : e.message;
  } finally {
    s.running = false;
    delete s.controller;
    recordEvent(tab, s.status);
    if (tab === current && tab.study === s && tab.group === "Studies") renderStudy();
  }
};
