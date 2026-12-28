"use strict";
ScientificStudio.mountSearch(document.getElementById("gallerySearch"));
let libraryMode = "Models",
  libraryGroup = "All";
const favorites = new Set(JSON.parse(localStorage.getItem("momentrt-stars") || "[]"));

// Each plane has its own signed asinh transfer function. Cyan marks negative values.
function opticalPreview(entry, section = false) {
  const { model } = entry;
  const pixels = section ? entry.section : entry.surface;
  const canvas = document.createElement("canvas");
  canvas.width = 600;
  canvas.height = 310;
  const c = canvas.getContext("2d");
  const w = model.width,
    depth = model.depth;
  const unit = section ? Math.min(435 / w, 225 / depth) : 244 / w;
  const x = 300 - (w * unit) / 2,
    z = 155 - (depth * unit) / 2;
  const peak = Math.max(...pixels.flat().map(Math.abs)) || 1;
  const palette = [
    [13, 21, 54],
    [41, 43, 117],
    [114, 52, 153],
    [201, 64, 117],
    [249, 116, 76],
    [255, 195, 94],
    [255, 251, 211],
  ];
  const field = document.createElement("canvas");
  field.width = pixels[0].length;
  field.height = pixels.length;
  const ctx = field.getContext("2d");
  pixels.forEach((row, j) =>
    row.forEach((v, i) => {
      const a = (6 * Math.asinh((Math.abs(v) / peak) * 100)) / Math.asinh(100);
      const k = Math.min(5, Math.floor(a)),
        f = a - k;
      const rgb =
        v < 0 ? [0, 150 + 17 * a, 220 + 5 * a] : palette[k].map((lo, n) => lo * (1 - f) + palette[k + 1][n] * f);
      ctx.fillStyle = "rgb(" + rgb.join(",") + ")";
      ctx.fillRect(i, section ? j : field.height - j - 1, 1, 1);
    }),
  );
  c.imageSmoothingQuality = "high";
  c.save();
  if (section) c.translate(x, z);
  else c.setTransform(0.96, 0.43, -0.86, 0.48, 300 - 0.05 * w * unit, 155 - 0.455 * w * unit);
  c.drawImage(field, 0, 0, w * unit, (section ? depth : w) * unit);
  c.lineWidth = 2;
  c.strokeStyle = "#ffffff55";
  c.strokeRect(0, 0, w * unit, (section ? depth : w) * unit);
  if (!section) {
    for (const [contacts, color] of [
      [model.sources, "#fff5c0"],
      [model.detectors, "#75ebff"],
    ]) {
      for (const item of contacts) {
        c.beginPath();
        c.arc((item.x + w / 2) * unit, (w / 2 - item.y) * unit, item.radius * unit, 0, Math.PI * 2);
        c.strokeStyle = color;
        c.lineWidth = 3;
        c.stroke();
      }
    }
  }
  c.restore();
  c.font = "bold 21px system-ui";
  c.fillStyle = "#dbe4fb";
  c.fillText(model.solver, 22, 34);
  c.font = "19px system-ui";
  c.fillStyle = "#b1bfd4";
  c.fillText(section ? "XZ" : "XY", 22, 286);
  c.textAlign = "right";
  c.fillText(model.wavelength + " nm", 578, 286);
  canvas.title =
    "Fluence rate · " +
    (section ? "center section" : "surface") +
    " · peak magnitude " +
    +peak.toPrecision(4) +
    " W/m²";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", canvas.title);
  return canvas;
}

function modelProjection(m, z) {
  const w = m.width,
    h = z ? m.depth : w;
  const canvas = document.createElement("canvas");
  canvas.width = 560;
  canvas.height = 300;
  const c = canvas.getContext("2d");
  const k = Math.min(490 / w, 238 / h);
  c.translate(280, 150 - (h * k) / 2);
  c.fillStyle = "#182c44";
  c.fillRect((-w * k) / 2, 0, w * k, h * k);
  c.strokeStyle = "#4a7190";
  c.strokeRect((-w * k) / 2, 0, w * k, h * k);
  if (z && m.sample === "Layered") {
    c.fillStyle = "#426584";
    c.fillRect((-w * k) / 2, 0, w * k, m.thickness * k);
  }
  for (const [list, color, prefix] of [
    [m.spheres, "#bd86ff", "I"],
    [m.sources, "#ffaf62", "S"],
    [m.detectors, "#5bd9f1", "D"],
  ]) {
    for (const [i, o] of list.entries()) {
      const x = o.x * k,
        y = (z ? (o.z ?? 0) : w / 2 - o.y) * k;
      c.fillStyle = color + "50";
      c.strokeStyle = color;
      c.lineWidth = 2;
      c.beginPath();
      if (z && !o.z) c.rect(x - o.radius * k, -4, 2 * o.radius * k, 8);
      else if (o.radius) c.arc(x, y, o.radius * k, 0, Math.PI * 2);
      else
        c.rect(
          x - (k * o.sizeX) / 2,
          y - (k * (z ? o.sizeZ : o.sizeY)) / 2,
          k * o.sizeX,
          k * (z ? o.sizeZ : o.sizeY),
        );
      c.fill();
      c.stroke();
      c.fillStyle = "#fff";
      c.font = "bold 17px system-ui";
      c.textAlign = "center";
      c.fillText(prefix + (i + 1), x, z && !o.z ? -10 : y + 6);
    }
  }

  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", m.name + (z ? " · depth projection" : " · top projection"));
  return canvas;
}

for (const [id, graphic] of [
  [
    ".launch .new",
    '<path fill="currentColor" fill-opacity=".12" d="M12 35 65 9l53 26v48l-53 26-53-26Z"/><path d="M12 35 65 61l53-26M65 61v48M12 60l53 25 53-25"/><ellipse cx="46" cy="39" rx="14" ry="7" fill="currentColor"/><ellipse cx="85" cy="30" rx="13" ry="6" fill="#6acad0"/>',
  ],
  [
    "#browseStudies",
    '<path d="M9 96H125M9 61H125M9 26H125" opacity=".22"/><path d="M12 93C45 93 47 21 73 21S96 84 121 84" stroke-width="2"/>' +
      [
        [12, 93],
        [37, 78],
        [53, 44],
        [73, 21],
        [92, 47],
        [106, 76],
        [121, 84],
      ]
        .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="currentColor"/>`)
        .join(""),
  ],
  [
    "#browseChecks",
    '<circle cx="65" cy="58" r="44" stroke-dasharray="3 4"/><circle cx="65" cy="58" r="36" fill="currentColor" fill-opacity=".09"/><path d="m43 58 16 15 28-32" stroke-width="4"/>',
  ],
]) {
  document
    .querySelector(id)
    .insertAdjacentHTML(
      "afterbegin",
      `<svg aria-hidden="true" viewBox="0 0 130 116" fill="none" stroke="currentColor">${graphic}</svg>`,
    );
}
function gallery(group) {
  libraryGroup = group;
  const term = $("findExperiment").value.trim().toLowerCase();
  const library = opticalLibrary.filter((e) =>
    libraryMode === "Studies" ? e.study : libraryMode === "Favorites" ? favorites.has(e.model.name) : true,
  );
  if (libraryMode === "Studies")
    library.push(...flagshipCases.map(c => ({...c, group:c.page, savedCase:true})));
  $("libraryModes").querySelector("select")?.remove();
  ScientificStudio.mountFilters($("libraryFilters"),{
    choices:["Models","Studies","Favorites","Checks"], value:libraryMode,
    select:name=>{libraryMode=name;gallery("All")}
  });
  const plane = document.createElement("select");
  plane.setAttribute("aria-label", "Preview plane");
  const views = {
    auto: "Best view",
    solution: "3D fluence",
    geometry: "3D geometry",
    surface: "Surface fluence",
    section: "Depth fluence",
    top: "Top layout",
    depth: "Depth layout",
  };
  for (const [value, label] of Object.entries(views)) plane.add(new Option(label, value));
  plane.value = localStorage.getItem("momentrt-gallery-view") || "auto";
  plane.onchange = () => {
    localStorage.setItem("momentrt-gallery-view", plane.value);
    gallery(group);
  };
  if (libraryMode !== "Checks") $("libraryModes").append(plane);
  $("filters").replaceChildren();
  for (const name of ["All", ...new Set(library.map((e) => e.group))])
    button($("filters"), name, () => gallery(name), group === name);
  const entries = library.filter(
    (e) =>
      (group === "All" || group === e.group) &&
      [e.model.name, e.group, e.model.solver, e.model.sample, e.study?.title, e.hint, e.name]
        .join(" ")
        .toLowerCase()
        .includes(term),
  );
  $("matchCount").textContent = entries.length;
  $("fieldKey").textContent =
    libraryMode === "Checks"
      ? "Saved numerical diagnostics · independent of experimental validation. Expand a row for baseline readings."
      : plane.value === "auto"
        ? "Each example highlights its geometry or solved field. Field scales vary by model. Cyan field pixels indicate negative fluence."
        : ["top", "depth"].includes(plane.value)
          ? "Projected geometry · orange sources, blue detectors and purple inclusions. Objects can overlap in projection."
          : plane.value === "geometry"
            ? "Geometry · open a model to edit its contacts and inclusions."
            : plane.value === "solution"
              ? "3D fluence · captured in Studio with each example’s default settings. Color scales vary by model."
              : "Solved fluence · per-image asinh scale · cyan pixels indicate negative values" +
                (plane.value === "surface"
                  ? " · gold rings emit, blue rings collect"
                  : " · central plane at y = 0");
  $("galleryNote").textContent = entries.length
    ? "Illustrative models · check mesh convergence before interpreting detector powers."
    : "No matches. Try another category or search term.";
  const grid = $("gallery");
  grid.replaceChildren();
  grid.classList.toggle("checks", libraryMode === "Checks");
  if (libraryMode === "Studies") {
    $("fieldKey").textContent = "Configure a study or inspect its saved run. Reconstruction examples use synthetic observations.";
  }
  for (const e of entries) {
    const { model, study, savedCase } = e;
    if (libraryMode === "Checks") {
      const row = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent =
        model.name +
        "    " +
        (e.balance <= 1e-6 ? "✓" : "✗") +
        " Balance    " +
        (e.residual <= 1e-8 ? "✓" : "✗") +
        " Linear residual    " +
        (e.minimum >= 0 ? "✓ Fluence ≥ 0" : "✗ Negative fluence");
      const note = document.createElement("p");
      note.textContent =
        "MomentRT " +
        e.engine +
        " · relative imbalance " +
        e.balance.toExponential(2) +
        " · linear residual " +
        e.residual.toExponential(2) +
        " · nodal minimum " +
        +e.minimum.toPrecision(4) +
        " W/m² · " +
        Object.entries(e.readings)
          .map(([id, v]) => id + " " + +v.toPrecision(5) + " µW")
          .join(" · ");
      row.append(summary, note);
      button(row, "Open model", () => openProject(model));
      grid.append(row);
      continue;
    }
    const shell = document.createElement("article");
    grid.append(shell);
    const openEntry = (inspect) => {
      if (savedCase) {
        const tab = openProject(model, [], true);
        tab.feature = e;
        if (e.page === "Optimization") {
          tab.study = {
            ...structuredClone(e.settings),
            rows: inspect ? structuredClone(e.result) : [],
            status: inspect ? "Saved run · MomentRT " + e.engine : "",
          };
          tab.group = "Studies";
        } else {
          tab.lab = {
            page: e.page,
            inputs: { [e.page]: structuredClone(e.settings) },
            data: inspect ? { [e.page]: { ...structuredClone(e.result), saved: true } } : {},
          };
          tab.group = "Studies";
        }
        activate(tab);
        return;
      }
      openProject(model);
      if (libraryMode === "Studies") {
        current.study = {
          secondKey: "",
          seriesB: "",
          spacingB: "List",
          metric: "power",
          mapDetector: "D1",
          rows: [],
          ...study,
        };
        select("Studies");
      }
    };
    const card = button(shell, "", () => openEntry(false));
    card.className = "model";
    card.style.setProperty("--category", model.solver === "P1" ? "#50d5ce" : "#ffad72");
    const info = document.createElement("small"),
      title = document.createElement("strong"),
      hint = document.createElement("span"),
      foot = document.createElement("span");
    title.textContent = savedCase ? e.name : libraryMode === "Studies" ? study.title : model.name;
    hint.textContent = savedCase ? e.hint :
      libraryMode === "Studies"
        ? model.name + " · " + study.spacing + " sweep" + (study.secondKey ? " · 2 parameters" : "")
        : e.hint;
    foot.className = "benchmark";
    if (savedCase) {
      const r = e.result;
      const round = (value) => Number(value.toPrecision(4));
      card.dataset.preview = e.view;
      info.textContent = e.page + " · " + model.solver;
      if (e.view === "solution") {
        const image = document.createElement("img");
        image.src = galleryViews[e.base].solution;
        image.alt = "P3 fluence from the tilted source";
        card.append(image);
        foot.textContent = "D2 / D1  " + round(r.rows[1][1] / r.rows[0][1]) + "× · Check fluence";
      } else if (e.view === "depth") {
        card.append(modelProjection(model, true));
        foot.textContent = "Upper layer  +" + round(r.fit.changes[1]) + " mm⁻¹";
      } else if (e.view === "top") {
        const feasible = r.filter((row) => row.valid && !row.violation);
        const best = feasible.reduce((a, b) => (a.loss <= b.loss ? a : b));
        card.append(modelProjection(sensorModel(model, e.settings.detector, best.x), false));
        foot.textContent =
          feasible.length +
          " / " +
          r.length +
          " feasible · " +
          (best.negative ? "Check fluence" : "best " + round(best.value) + " mm");
      } else {
        const canvas = document.createElement("canvas");
        canvas.width = 680;
        canvas.height = 360;
        const ctx = canvas.getContext("2d");
        ctx.font = "21px system-ui";
        ctx.fillStyle = "#c6d6e8";
        const text = (label, x, y) => ctx.fillText(label, x, y);
        if (e.view === "gradient") {
          const trials = r.filter((row) => row.valid && !row.violation);
          const best = trials.reduce((a, b) => (a.loss < b.loss ? a : b));
          text("Absolute error  ·  µW", 42, 51);
          const start = trials[0].loss;
          ctx.strokeStyle = "#58d9ba";
          ctx.lineWidth = 5;
          ctx.beginPath();
          let loss = start;
          const path = trials.map((row, i) => {
            loss = Math.min(loss, row.loss);
            return [60 + (560 * i) / Math.max(1, trials.length - 1), 260 - (140 * loss) / (start || 1)];
          });
          for (const [x, y] of path) ctx.lineTo(x, y);
          ctx.stroke();
          path.forEach(([x, y], i) => {
            ctx.beginPath();
            ctx.arc(x, y, 7, 0, Math.PI * 2);
            ctx.fillStyle = "#58d9ba";
            ctx.fill();
            ctx.fillStyle = "#c6d6e8";
            text("#" + (i + 1), x - 10, 315);
          });
          text(String(round(start)), 52, 97);
          text(best.loss.toExponential(2), 515, 235);
          foot.textContent = "μa  " + round(best.x.absorption) + " mm⁻¹ · " + round(best.value) + " µW";
        } else if (e.view === "map") {
          const values = r.fit.changes,
            peak = Math.max(...values.map(Math.abs));
          text("Recovered Δμa  ·  mm⁻¹", 42, 51);
          values.forEach((value, i) => {
            const x = 42 + (i % 3) * 200,
              y = 80 + Math.floor(i / 3) * 104;
            const color = value < 0 ? "70,167,255" : "255,151,66";
            ctx.fillStyle = "rgba(" + color + "," + (0.15 + (0.85 * Math.abs(value)) / peak) + ")";
            ctx.fillRect(x, y, 194, 98);
          });
          ctx.fillStyle = "#c6d6e8";
          text("−3 mm", 42, 324);
          text("X", 330, 324);
          text("+3 mm", 562, 324);
          foot.textContent = "Peak  +" + round(Math.max(...values)) + " mm⁻¹ · rank " + r.fit.rank + " / 6";
        } else if (e.view === "bars") {
          const volts = r.rows.map((row) => ((row[2] + e.settings.dark / 1000) * e.settings.gain) / 1000);
          const peak = Math.max(...volts, e.settings.adc);
          text("Amplifier output  ·  V", 40, 50);
          volts.forEach((voltage, i) => {
            ctx.fillStyle = voltage >= e.settings.adc ? "#ff9866" : "#4fd4c7";
            ctx.fillRect(56 + i * 144, 282 - (voltage / peak) * 190, 94, (voltage / peak) * 190);
            text("D" + (i + 1), 87 + i * 144, 322);
          });
          ctx.fillStyle = "#f1c778";
          const y = 282 - (e.settings.adc / peak) * 190;
          ctx.fillRect(28, y, 510, 2);
          text(e.settings.adc + " V", 550, y + 7);
          foot.textContent = "D1  " + round(volts[0]) + " V · ADC limit " + e.settings.adc + " V";
        } else {
          const spectral = e.view === "spectrum";
          const points = spectral
            ? r.rows.map((row) => [row[0], row[1]])
            : r.levels.map((row) => [row.step, row.powers[0]]).reverse();
          const ys = points.map((p) => p[1]),
            lo = spectral ? 0 : Math.min(...ys),
            hi = Math.max(...ys);
          const left = points[0][0],
            right = points.at(-1)[0];
          text(spectral ? "Absorption  ·  mm⁻¹" : "Detector power  ·  µW", 32, 48);
          for (const [v, y] of [
            [lo, 278],
            [hi, 92],
          ]) {
            ctx.fillStyle = "#354961";
            ctx.fillRect(108, y, 532, 2);
            ctx.fillStyle = "#c6d6e8";
            text(String(round(v)), 25, y + 7);
          }
          text(String(round(left)), 106, 323);
          text(String(right), 584, 323);
          text(spectral ? "Wavelength (nm)" : "Mesh size (mm)", 290, 323);
          ctx.strokeStyle = spectral ? "#f6819c" : "#f5b569";
          ctx.lineWidth = 5;
          ctx.beginPath();
          const path = points.map(([x, y]) => [
            108 + (532 * (x - left)) / (right - left),
            278 - (186 * (y - lo)) / (hi - lo || 1),
          ]);
          for (const [x, y] of path) ctx.lineTo(x, y);
          ctx.stroke();
          if (!spectral)
            for (const [x, y] of path) {
              ctx.beginPath();
              ctx.arc(x, y, 7, 0, Math.PI * 2);
              ctx.fillStyle = ctx.strokeStyle;
              ctx.fill();
            }
          foot.textContent = spectral
            ? "μa  " + round(r.selected[1]) + " mm⁻¹ at " + r.selected[0] + " nm"
            : r.levels.length + " meshes · 2% target " + (r.pass ? "met" : "unresolved");
        }
        canvas.setAttribute("aria-label", foot.textContent);
        card.append(canvas);
      }
      card.append(info, title, hint, foot);
      button(shell, "Inspect saved run", () => openEntry(true)).className="snapshot";
      continue;
    }
    foot.textContent =
      "D1   " +
      +e.readings.D1.toPrecision(4) +
      " µW" +
      (e.minimum < 0 ? "   ·   Negative fluence" : "") +
      (study && libraryMode !== "Studies" ? "   ·   Study" : "");
    const view = plane.value === "auto" ? e.preview : plane.value;
    card.dataset.preview = view;
    const saved = typeof galleryViews === "undefined" ? null : galleryViews[model.name];
    if (saved?.[view] && JSON.stringify(saved.model) === JSON.stringify(model)) {
      const img = document.createElement("img");
      img.src = saved[view];
      img.alt = view === "solution" ? "Simulated fluence · " + model.solver : "Contact geometry";
      img.loading = "lazy";
      card.append(img);
    } else if (view === "top" || view === "depth") card.append(modelProjection(model, view === "depth"));
    else card.append(opticalPreview(e, view === "section"));
    info.textContent = e.group + " · " + views[view];
    info.title = model.sample + " · " + model.solver;
    card.append(info, title, hint, foot);
    if (libraryMode === "Studies") {
      const snapshot = savedRuns[model.name];
      if (
        snapshot &&
        JSON.stringify(snapshot.model) === JSON.stringify(model) &&
        JSON.stringify(snapshot.study) === JSON.stringify(study)
      ) {
        foot.textContent = snapshot.rows.length + " samples · " + model.solver + " · Configure";
        const replay = button(shell, "Inspect saved run", () => {
          card.click();
          const s = current.study;
          s.rows = structuredClone(snapshot.rows);
          s.x = sweepAxis(s.key, s.series, s.spacing);
          s.y = s.secondKey ? sweepAxis(s.secondKey, s.seriesB, s.spacingB) : [null];
          s.status = "Saved example · " + e.engine + " · Run study to recompute";
          renderStudy();
        });
        replay.className = "snapshot";
      }
    }
    const star = button(
      shell,
      favorites.has(model.name) ? "★" : "☆",
      () => {
        if (favorites.has(model.name)) favorites.delete(model.name);
        else favorites.add(model.name);
        localStorage.setItem("momentrt-stars", JSON.stringify([...favorites]));
        gallery(group);
      },
      favorites.has(model.name),
    );
    star.className = "star";
    star.setAttribute("aria-label", "Favorite " + model.name);
  }
}
document.getElementById("findExperiment").oninput = () => gallery(libraryGroup);
