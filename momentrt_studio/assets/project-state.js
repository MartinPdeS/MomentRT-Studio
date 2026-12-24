"use strict";
function normalize(input) {
  const { sourceX, detectorX, sourceRadius, detectorRadius, power, ...model } = structuredClone(input);
  // Older grids ignored any saved contact refinement. Preserve the global target.
  if (!("meshType" in model) || model.meshType === "Cartesian")
    Object.assign(model, {
      meshType: "Tetrahedral",
      refine: "None",
      adapt: "Manual",
      contactStep: base.contactStep,
      contactDistance: base.contactDistance,
      displayStep: model.displayStep ?? base.displayStep,
    });
  if (model.meshType !== "Tetrahedral") throw Error("Unknown mesh type.");
  for (const key of ["adapt","monitor","targetError","maxPasses"]) model[key] ??= base[key];
  model.compute ??= base.compute;
  model.workers ??= base.workers;
  model.sources ??= [{ x: sourceX, y: 0, radius: sourceRadius, power }];
  model.detectors ??= [{ x: detectorX, y: 0, radius: detectorRadius }];
  model.spheres ??= [];
  return model;
}
function remember() {
  current.undo.push(structuredClone(current.model));
  if (current.undo.length > 60) current.undo.shift();
  current.redo = [];
}
function edited() {
  current.selected.clear();
  current.thresholds = {};
  current.line = null;
  current.sourceIndex = 0;
  current.comparison = null;
  current.plots = {};
  current.study?.controller?.abort();
  current.study?.resume?.();
  current.result?.matrixController?.abort();
  current.study = null;
  current.view = current.group === "Mesh" ? "mesh" : "system";
  if (current.result?.grid)
    current.previous = { result: current.result, model: current.solvedModel, plots: current.solvedPlots };
  current.result = null;
  current.dirty = true;
  current.state = current.previous ? "Results outdated" : "Edited";
  render();
  display(current.view);
}
function restore(from, to) {
  if (!current || current.busy || !current[from].length) return;
  current[to].push(current.model);
  const previous = current.model;
  current.model = current[from].pop();
  current.model.view = previous.view;
  if (
    JSON.stringify({ ...physicalModel(previous), name: "" }) ===
    JSON.stringify({ ...physicalModel(current.model), name: "" })
  ) {
    current.dirty = true;
    render();
    scene.draw();
    return;
  }
  if (current.selection) {
    current.index = Math.max(0, Math.min(current.index, current.model[current.selection].length - 1));
  } else if (current.group !== "Mesh") {
    current.group = "Sample";
    current.selection = null;
  }
  current.hidden.clear();
  edited();
}
function physicalModel(model) {
  const project = { ...model };
  for (const type of Object.keys(types))
    project[type] = model[type].map((item) => Object.fromEntries(objectKeys(type, item).map((k) => [k, item[k]])));
  return project;
}
