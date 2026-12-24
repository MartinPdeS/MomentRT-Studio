"use strict";

// Disk radius remains the geometry shared by picking, meshing and saved projects.
// The presence of NA distinguishes a fiber from a full-hemisphere disk.
const fiberExamples = [
  [
    "Single-fiber reflectance",
    "Fibers",
    "Launch and collect through one core. Check the near-source P1 approximation carefully.",
    {
      baseScattering: 4, contactStep: 0.2,
      sources: [{ x: 0, y: 0, radius: 0.8, power: 1, efficiency: 0.8, na: 0.5, couplingIndex: 1.4 }],
      detectors: [{ x: 0, y: 0, radius: 0.8, na: 0.5, couplingIndex: 1.4 }],
    },
  ],
  [
    "Six around one",
    "Fibers",
    "Six launch fibers surround one receiver. Compare the six paths in Matrix.",
    {
      contactStep: 0.25,
      sources: Array.from({ length: 6 }, (_, index) => {
        const angle = index * Math.PI / 3;
        return { x: 1.65 * Math.cos(angle), y: 1.65 * Math.sin(angle), radius: 0.45,
          power: 0.2, efficiency: 0.8, na: 0.22, couplingIndex: 1.4 };
      }),
      detectors: [{ x: 0, y: 0, radius: 0.5, na: 0.39, couplingIndex: 1.4 }],
    },
  ],
  [
    "Collection NA",
    "Fibers",
    "Two receivers share an aperture. Double NA to collect four times the Lambertian power.",
    {
      detectors: [0.22, 0.44].map((na) => ({ x: 1, y: 0, radius: 0.65, na, couplingIndex: 1.4 })),
    },
  ],
  [
    "Tilted Gaussian",
    "Fibers",
    "Rotate S1 toward either receiver in P3. Compare D1 and D2 before and after reversing the azimuth.",
    {
      solver: "P3", step: 0.65, contactStep: 0.45, baseScattering: 2,
      sources: [{ x: 0, y: 0, radius: 0.65, power: 1, efficiency: 0.9, na: 0.5, couplingIndex: 1.4,
        coreIndex: 1.46, tilt: 25, azimuth: 0, beam: 1, sigma: 8 }],
      detectors: [-1.6, 1.6].map(x => ({ x, y: 0, radius: 0.65, na: 0.55, couplingIndex: 1.4, coreIndex: 1.46 })),
    },
  ],
  [
    "Launch cone",
    "Fibers",
    "Sweep S1 numerical aperture in SP3 with fixed coupled power.",
    {
      solver: "SP3",
      sources: [{ x: -1, y: 0, radius: 0.75, power: 1, efficiency: 0.9, na: 0.5, couplingIndex: 1.4 }],
      detectors: [{ x: 1, y: 0, radius: 0.65, na: 0.39, couplingIndex: 1.4 }],
    },
  ],
];

const fiberParameters = {
  sourceNA: { type: "sources", key: "na", label: "S1 launch NA", series: "0.22, 0.39, 0.5" },
  detectorNA: { type: "detectors", key: "na", label: "D1 collection NA", series: "0.22, 0.39, 0.5" },
  efficiency: { type: "sources", key: "efficiency", label: "S1 coupling", series: "50, 75, 100" },
};

function fiberAngle(item) {
  return Math.asin(item.na / item.couplingIndex);
}

function fiberOptions(type) {
  const keys = ["tilt", "azimuth", "coreIndex"];
  if (type === "sources") keys.push("beam", "sigma", "centerWeight", "middleWeight", "edgeWeight");
  return keys;
}

function contactPicker(fields, item, type, tab) {
  const label = document.createElement("label");
  label.textContent = "Contact";
  const picker = document.createElement("select");
  picker.id = "contactType";
  picker.add(new Option("Disk", "disk"));
  picker.add(new Option("Optical fiber", "fiber"));
  picker.value = "na" in item ? "fiber" : "disk";
  picker.disabled = tab.busy;
  picker.onchange = () => {
    remember();
    if (picker.value === "fiber") {
      item.na = 0.22;
      item.couplingIndex = tab.model.sample === "Skin" ? 1.4 : tab.model.index;
      if (type === "sources") item.efficiency = 1;
    } else {
      for (const key of fiberOptions(type)) delete item[key];
      delete item.na;
      delete item.couplingIndex;
      delete item.efficiency;
    }
    edited();
  };
  label.append(picker);
  fields.append(label);
}

function fiberSummary(fields, item, type, solver) {
  const launch = type === "sources";
  const angle = fiberAngle(item);
  const tab = current;
  const details = document.createElement("details");
  details.innerHTML = "<summary>Direction &amp; interface" + (launch ? " · emission" : "") + "</summary>";
  details.open = !!tab.fiberOpen;
  details.ontoggle = () => { if (details.isConnected) tab.fiberOpen = details.open; };
  const labels = {
    tilt: "Tilt", azimuth: "Azimuth", coreIndex: "Core index · 0 off",
    beam: "Emission", sigma: "Angular σ", centerWeight: "Axis radiance",
    middleWeight: "Half-angle radiance", edgeWeight: "Rim radiance",
  };
  for (const key of fiberOptions(type)) {
    if (key === "sigma" && item.beam !== 1 || key.endsWith("Weight") && item.beam !== 2) continue;
    const label = document.createElement("label");
    label.dataset.setting = key;
    label.textContent = labels[key];
    const input = document.createElement(key === "beam" ? "select" : "input");
    if (key === "beam") ["Uniform", "Gaussian", "Custom"].forEach((name, i) => input.add(new Option(name, i)));
    else Object.assign(input, { type: "text", inputMode: "decimal" });
    const initial = item[key] ?? (key === "sigma" ? 5 : key.endsWith("Weight") ? 1 : 0);
    input.value = initial;
    input.disabled = tab.busy;
    input.onchange = () => {
      const value = Number(input.value);
      const error = fiberSettingError(key, value, item);
      if (!input.value || !Number.isFinite(value) || error) {
        input.value = initial;
        return notify(error || "Enter a finite number.");
      }
      remember();
      tab.fiberOpen = true;
      item[key] = value;
      edited();
    };
    label.append(quantityInput(input, inputUnits[key]));
    details.append(label);
  }
  const help = document.createElement("p");
  help.textContent = "Tilt into the sample from vertical. Azimuth runs from +X toward +Y. A positive core index enables single-pass Fresnel loss." +
    (launch && item.beam === 2 ? " Enter relative radiance at 0%, 50% and 100% of the cone angle." : "");
  details.append(help);
  fields.append(details);
  const panel = document.createElement("section");
  panel.className = "fiberSummary";
  const metrics = document.createElement("div");
  metrics.className = "metrics";
  const data = [
    [launch ? "Launch half-angle" : "Acceptance half-angle", (angle * 180 / Math.PI).toFixed(2) + "°"],
    launch
      ? [item.coreIndex ? "Before Fresnel" : "Injected power", +(item.power * item.efficiency).toPrecision(5) + " mW"]
      : ["Collection", solver === "P1" ? "Lambertian" : "Angular"],
  ];
  for (const [label, value] of data) {
    const cell = document.createElement("div");
    const number = document.createElement("b");
    number.textContent = value;
    cell.append(label, number);
    metrics.append(cell);
  }
  const note = document.createElement("p");
  note.textContent = !launch
    ? "Near-source collection can differ substantially from Monte Carlo even on a converged mesh."
    : solver === "P1"
      ? "P1 uses injected power only. Choose SP3 or P3 to model the launch angle."
      : solver === "SP3" ? "SP3 resolves polar moments only. Choose P3 for azimuthal steering." : "P3 projects the launch profile onto angular moments.";
  panel.append(metrics, note);
  fields.append(panel);
}

// A short frustum shows the envelope of rays from the finite core. Clip
// the guide at the sample walls and omit the unbounded 90-degree case.
function drawFiberCone(scene, item, color, opacity) {
  const { width, depth } = scene.tab.model;
  const tilt = (item.tilt ?? 0) * Math.PI / 180;
  const azimuth = (item.azimuth ?? 0) * Math.PI / 180;
  if (tilt + fiberAngle(item) >= Math.PI / 2) return;
  const tangent = Math.tan(tilt + fiberAngle(item));
  if (!Number.isFinite(tangent) || tangent <= 0 || item.na >= item.couplingIndex) return;
  const margin = width / 2 - Math.max(Math.abs(item.x), Math.abs(item.y)) - item.radius;
  const height = Math.min(depth * 0.48, margin / tangent);
  if (!(height > 0)) return;
  const rings = [0, height].map((z) => {
    const angle = fiberAngle(item);
    return Array.from({ length: 33 }, (_, i) => {
      const t = i * Math.PI / 16;
      const dx = Math.sin(tilt) * Math.cos(angle) + Math.cos(tilt) * Math.sin(angle) * Math.cos(t);
      const dy = Math.sin(angle) * Math.sin(t);
      const dz = Math.cos(tilt) * Math.cos(angle) - Math.sin(tilt) * Math.sin(angle) * Math.cos(t);
      const x = item.radius * Math.cos(t) + z * dx / dz;
      const y = item.radius * Math.sin(t) + z * dy / dz;
      return scene.project(item.x + x * Math.cos(azimuth) - y * Math.sin(azimuth),
        item.y + x * Math.sin(azimuth) + y * Math.cos(azimuth), z);
    });
  });
  const [near, far] = rings;
  scene.ctx.save();
  scene.ctx.globalAlpha = 0.12 * opacity;
  for (let i = 0; i < 32; i++) scene.path([near[i], near[i + 1], far[i + 1], far[i]], color);
  scene.ctx.globalAlpha = 0.62 * opacity;
  for (let i = 0; i < 32; i += 4) scene.path([near[i], far[i]], null, color);
  scene.ctx.setLineDash([4, 3]);
  scene.path(far, null, color, 1.4);
  scene.ctx.restore();
}

function fiberSettingError(key, value, item) {
  if (key === "tilt" && (value < 0 || value >= 90)) return "Use 0 ≤ tilt < 90°.";
  if (key === "beam" && ![0, 1, 2].includes(value)) return "Choose an emission profile.";
  if (key === "sigma" && value <= 0) return "Enter a positive angular width.";
  if (key === "coreIndex" && value < 0) return "Use a positive index or 0 to disable Fresnel loss.";
  if (key.endsWith("Weight") && (value < 0 || !["centerWeight", "middleWeight", "edgeWeight"].some(
    name => (name === key ? value : item[name] ?? 1) > 0))) return "Use nonnegative weights with at least one positive value.";
  if (key === "efficiency" && !(value > 0 && value <= 1)) return "Coupling must be above 0% and at most 100%.";
  if ((key === "na" && !(value > 0 && value <= item.couplingIndex)) ||
      (key === "couplingIndex" && value < item.na)) return "Use 0 < NA ≤ coupling index.";
  if (["radius", "power"].includes(key) && value <= 0) return "Enter a positive value.";
}
