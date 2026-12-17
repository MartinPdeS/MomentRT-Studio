"use strict";
function analysisGrid(tab) {
  if (tab.view === "flux") return tab.result.grid;
  if (tab.view === "solve" && tab.model.view !== "volume") return tab.result.grid;
  if (scene.tab === tab && scene.field && scene.fieldView === tab.view && !$("stage").hidden) return scene.field;
  return tab.view === "solve" ? tab.result.grid : null;
}
function linkCursor(chart, position) {
  chart.on("plotly_hover", (event) => {
    if (!scene.field) return;
    scene.marker = position(event.points[0]);
    scene.draw();
  });
  chart.on("plotly_unhover", () => {
    scene.marker = null;
    scene.draw();
  });
}
// Restrict the linear tetrahedral basis to a plane. Only test pixels in
// the projected bounds of cells crossing the plane, including shared faces.
function tetrahedralSection(result, values, axis, offset, a, b, x, y) {
  const { nodes, tetrahedra } = result;
  const rows = y.map(() => Array(x.length).fill(null));
  const dx = x[1] - x[0], dy = y[1] - y[0];
  const tolerance = 1e-8;
  for (let k = 0; k < tetrahedra.length; k += 4) {
    const first = nodes[tetrahedra[k]], second = nodes[tetrahedra[k + 1]],
      third = nodes[tetrahedra[k + 2]], fourth = nodes[tetrahedra[k + 3]];
    if (offset < Math.min(first[axis], second[axis], third[axis], fourth[axis]) - tolerance ||
        offset > Math.max(first[axis], second[axis], third[axis], fourth[axis]) + tolerance) continue;
    const vertices = [first, second, third, fourth];
    const columns = vertices.map((p) => (p[a] - x[0]) / dx);
    const lines = vertices.map((p) => (p[b] - y[0]) / dy);
    const left = Math.max(0, Math.ceil(Math.min(...columns) - tolerance));
    const right = Math.min(x.length - 1, Math.floor(Math.max(...columns) + tolerance));
    const top = Math.max(0, Math.ceil(Math.min(...lines) - tolerance));
    const bottom = Math.min(y.length - 1, Math.floor(Math.max(...lines) + tolerance));
    // Rows of the inverse edge matrix are the three barycentric gradients.
    const edges = vertices.slice(1).map((p) => [p[a] - first[a], p[b] - first[b], p[axis] - first[axis]]);
    const gradients = edges.map((_, i) => {
      const u = edges[(i + 1) % 3], v = edges[(i + 2) % 3];
      return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    });
    const determinant = gradients[0].reduce((sum, component, i) => sum + component * edges[0][i], 0);
    if (!determinant) continue;
    const [g, h, l] = gradients.map((row) => row.map((component) => component / determinant));
    const dz = offset - first[axis];
    for (let j = top; j <= bottom; j++) {
      const v = y[j] - first[b];
      for (let i = left; i <= right; i++) {
        if (rows[j][i] !== null) continue;
        const u = x[i] - first[a];
        const w1 = g[0] * u + g[1] * v + g[2] * dz;
        const w2 = h[0] * u + h[1] * v + h[2] * dz;
        const w3 = l[0] * u + l[1] * v + l[2] * dz;
        const w0 = 1 - w1 - w2 - w3;
        if (Math.min(w0, w1, w2, w3) < -tolerance) continue;
        rows[j][i] = w0 * values[tetrahedra[k]] + w1 * values[tetrahedra[k + 1]] +
          w2 * values[tetrahedra[k + 2]] + w3 * values[tetrahedra[k + 3]];
      }
    }
  }
  return rows;
}
function sectionPanel(box, tab) {
  const grid = analysisGrid(tab);
  if (!grid) return;
  const { width, depth } = tab.model;
  const nav = box.querySelector(".analysisTools"),
    profile = profileChart;
  const axis = tab.axis ?? 2,
    other = [0, 1, 2].filter((i) => i !== axis);
  const [a, b] = other;
  const plane = document.createElement("select");
  plane.setAttribute("aria-label", "Section plane");
  plane.dataset.info = "Section plane";
  ["YZ", "XZ", "XY"].forEach((value, i) => plane.add(new Option(value, i)));
  plane.value = axis;
  plane.onchange = () => {
    tab.axis = +plane.value;
    dashboard();
  };
  const slider = document.createElement("input"),
    readout = document.createElement("output");
  slider.type = "range";
  slider.min = 0;
  const direct = grid.nodal && tab.result.tetrahedra;
  let shape = grid.shape;
  if (direct) {
    // Oversample the FEM basis in 2D without increasing the 3D texture budget.
    const { step, refine, contactStep } = tab.model;
    const spacing = refine === "None" ? step : Math.min(step, contactStep ?? step);
    const longest = Math.max(width, depth);
    const pitch = Math.max(longest / 480, Math.min(longest / 128, spacing / 12));
    shape = [width, width, depth].map((length) => 2 * Math.ceil(length / (2 * pitch)) + 1);
  }
  slider.max = shape[axis] - 1;
  slider.setAttribute("aria-label", "Section index");
  slider.dataset.info = "Section index";
  const indices = (tab.section ??= [0.5, 0.5, 0.5]);
  slider.value = Math.round(indices[axis] * slider.max);
  nav.append(plane, slider, readout);
  button(nav, "PNG", () => exportPlot(profile, "png")).className = "exportStart";
  button(nav, "SVG", () => exportPlot(profile, "svg"));
  box.append(profile);
  const axes = shape.map((n, i) =>
    Array.from({ length: n }, (_, k) => (i === 2 ? (depth * k) / (n - 1) : width * (k / (n - 1) - 0.5))),
  );
  const names = ["X", "Y", "Z"];
  const coords = [0, 0, 0];
  const color = getComputedStyle(document.documentElement).getPropertyValue("--ink");
  slider.oninput = () => {
    indices[axis] = slider.valueAsNumber / +slider.max;
    coords[axis] = axes[axis][slider.valueAsNumber];
    readout.textContent = names[axis] + " " + +coords[axis].toFixed(3) + " mm";
    const z = direct
      ? tetrahedralSection(tab.result, grid.nodal, axis, coords[axis], a, b, axes[a], axes[b])
      : axes[b].map((_, j) =>
          axes[a].map((_, i) => {
            const ijk = [];
            ijk[axis] = slider.valueAsNumber;
            ijk[a] = i;
            ijk[b] = j;
            return grid.values[(ijk[0] * grid.shape[1] + ijk[1]) * grid.shape[2] + ijk[2]];
          }),
        );
    if (scene.field && scene.tab === tab && !$("stage").hidden) {
      scene.draw();
    }
    const shapes = [];
    const hidden = overlayState(tab).hidden;
    tab.model.spheres.forEach((sphere, i) => {
      if (hidden.has("spheres" + i)) return;
      const center = [sphere.x, sphere.y, sphere.z];
      const offset = Math.abs(coords[axis] - center[axis]);
      const box = sphere.sizeX !== undefined;
      const half = box
        ? [sphere.sizeX / 2, sphere.sizeY / 2, sphere.sizeZ / 2]
        : [sphere.radius, sphere.radius, sphere.radius];
      if (offset > half[axis]) return;
      if (!box) half.fill(Math.sqrt(sphere.radius ** 2 - offset ** 2));
      for (const [color, lineWidth] of [
        ["#0a1422", 3],
        ["#ffffff", 1.5],
      ])
        shapes.push({
          type: box ? "rect" : "circle",
          x0: center[a] - half[a],
          x1: center[a] + half[a],
          y0: center[b] - half[b],
          y1: center[b] + half[b],
          line: { color, width: lineWidth, dash: "dot" },
        });
    });
    const sectionUnit = (grid.effect ? "Δ " : "") + (grid.unit ?? "W/m²");
    Plotly.react(
      profile,
      [
        {
          type: "heatmap",
          x: axes[a],
          y: axes[b],
          z,
          colorscale: grid.signed
            ? [
                [0, "#2bcaff"],
                [0.25, "#2189c1"],
                [0.5, "#262838"],
                [0.75, "#ff821a"],
                [1, "#fffabf"],
              ]
            : "Viridis",
          zmid: grid.signed ? 0 : undefined,
          colorbar: { title: { text: sectionUnit }, thickness: 12 },
          hovertemplate:
            names[a] +
            " %{x:.3g} mm · " +
            names[b] +
            " %{y:.3g} mm<br>%{z:.5g} " +
            (grid.unit ?? "W/m²") +
            "<extra></extra>",
        },
      ],
      {
        shapes,
        margin: { l: 65, t: 8, b: 38, r: 70 },
        font: { color, size: 11 },
        paper_bgcolor: "transparent",
        plot_bgcolor: "transparent",
        xaxis: { title: { text: names[a] + " (mm)" }, constrain: "domain" },
        yaxis: {
          title: { text: names[b] + " (mm)" },
          autorange: b === 2 ? "reversed" : true,
          scaleanchor: "x",
          constrain: "domain",
        },
      },
      { responsive: true, displayModeBar: false },
    );
  };
  slider.oninput();
  linkCursor(profile, (p) => {
    coords[a] = p.x;
    coords[b] = p.y;
    return [...coords];
  });
}
