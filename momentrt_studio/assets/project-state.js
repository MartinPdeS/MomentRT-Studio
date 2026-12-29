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
  for (const key of ["angular","basis","momentSolver"]) model[key] ??= base[key];
  model.compute ??= base.compute;
  model.workers ??= base.workers;
  model.sources ??= [{ x: sourceX, y: 0, radius: sourceRadius, power }];
  model.detectors ??= [{ x: detectorX, y: 0, radius: detectorRadius }];
  model.spheres ??= [];
  return model;
}
function remember() {
  current.edits.record(structuredClone(current.model));
}
function edited(meshPreview = null) {
  current.selected.clear();
  current.measurePoints = [];
  current.thresholds = {};
  current.line = null;
  current.sourceIndex = 0;
  current.comparison = null;
  current.plots = meshPreview ?? {};
  current.study?.controller?.abort();
  current.study?.resume?.();
  current.result?.matrixController?.abort();
  current.study = null;
  current.otherStudy = null;
  current.view = current.group === "Mesh" ? "mesh" : "system";
  if (current.result?.grid)
    current.previous = { result: current.result, model: current.solvedModel, plots: current.solvedPlots };
  current.lastReport = null;
  current.lastError = "";
  current.labController?.abort();
  current.lab = null;
  current.feature = null;
  current.result = null;
  current.dirty = true;
  current.state = current.previous ? "Results outdated" : "Edited";
  render();
  display(current.view);
}
function restore(redo) {
  if (!current || current.busy) return;
  const previous = current.model;
  const next = current.edits.step(previous, redo);
  if (!next) return;
  current.model = next;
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

// Build a candidate mesh before mutating project history or retiring a solution.
async function previewSizing(changes) {
  const tab = current;
  if (tab.busy) return;
  const previous = tab.state;
  const candidate = {...tab.model, ...changes};
  if (candidate.refine !== "None") candidate.contactStep = Math.min(candidate.step, candidate.contactStep);
  tab.busy = true;
  tab.state = "Meshing…";
  render();
  try {
    const data = await evaluate({model:candidate}, "mesh");
    if (current !== tab || tab.group !== "Mesh") return;
    if (!data.figure || !data.stats) throw Error("No mesh available for this resolution.");
    remember();
    tab.model = candidate;
    tab.busy = false;
    edited({mesh:data.figure,stats:data.stats,surface:data.surface,cellData:data.cellData});
  } catch (error) {
    if (current === tab) notify(error.message);
  } finally {
    if (tab.busy) {
      tab.busy = false;
      tab.state = previous;
      if (current === tab) render();
    }
  }
}
