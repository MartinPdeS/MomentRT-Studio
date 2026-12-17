"use strict";
function matrixPanel(box, tab) {
  const { result, model } = tab;
  const nav = box.querySelector(".analysisTools");
  const detectors = Object.keys(result.readings);
  if (model.sources.length === 1) result.matrix = [{ readings: result.readings, energy: result.energy }];
  if (!result.matrix) {
    const run = button(nav, result.measuring ? "Cancel matrix" : "Run matrix", async () => {
      if (result.measuring) {
        result.matrixController?.abort();
        return;
      }
      result.measuring = true;
      result.matrixController = new AbortController();
      run.textContent = "Cancel matrix";
      try {
        const batch = await evaluate({ model, controller: result.matrixController }, "matrix");
        if (result !== tab.result || !tabs.includes(tab)) return;
        if (!batch.valid) throw Error(batch.report);
        result.matrix = batch.matrix;
      } catch (error) {
        if (error.name !== "AbortError") notify(error.message);
      } finally {
        result.measuring = false;
        delete result.matrixController;
        if (current === tab) dashboard();
      }
    });
    box.insertAdjacentHTML(
      "beforeend",
      "<p>Measure all sources on one mesh. All sources reuse one prepared solver. Each column represents one detector.</p>",
    );
    return;
  }
  button(nav, tab.matrixPercent ? "Show µW" : "Show %", () => {
    tab.matrixPercent = !tab.matrixPercent;
    dashboard();
  });
  const table = document.createElement("table"),
    head = table.createTHead().insertRow(),
    body = table.createTBody();
  head.insertCell().textContent = tab.matrixPercent ? "Coupling (%)" : "Power (µW)";
  detectors.forEach((name, i) =>
    button(head.insertCell(), name, () => chooseDetector(i), (result.detector ?? "D1") === name),
  );
  const csv = ["source,detector,power_uW,coupling_percent"];
  const peak = Math.max(...result.matrix.flatMap((row) => Object.values(row.readings).map(Math.abs)));
  result.matrix.forEach((reading, i) => {
    const row = body.insertRow();
    row.insertCell().textContent = "S" + (i + 1);
    detectors.forEach((name, j) => {
      const cell = row.insertCell(),
        power = reading.readings[name],
        percent = (100 * power) / reading.energy.incoming_power;
      csv.push(["S" + (i + 1), name, power, percent].join(","));
      const control = button(cell, String(+(tab.matrixPercent ? percent : power).toPrecision(5)), () =>
        chooseDetector(j),
      );
      control.style.backgroundColor = "rgba(34,170,215," + (0.08 + (0.45 * Math.abs(power)) / (peak || 1)) + ")";
      control.title = power.toPrecision(5) + " µW · " + percent.toPrecision(4) + "% of S" + (i + 1);
    });
  });
  box.append(table);
  for (const [index, row] of result.matrix.entries()) {
    if (!row.report?.includes("Warning:")) continue;
    const details = document.createElement("details");
    details.innerHTML = "<summary>Source " + (index + 1) + " · sampling and solver diagnostics</summary><pre></pre>";
    details.lastChild.textContent = row.report;
    box.append(details);
  }
  button(nav, "Matrix CSV", () => download("matrix.csv", csv.join("\n"), "text/csv")).className = "exportStart";
}
