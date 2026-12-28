"use strict";
async function evaluate(tab, action, detector, reference = false) {
  // The volume figure supplies the complete grid, level controls and contact
  // overlays for every Fluence display, including projects saved on Slices.
  const project = physicalModel(tab.model);
  if (action === "solve" && !reference) project.view = "volume";
  const stream = !!tab.controller && ["solve", "measure", "matrix", "sensitivity", "design"].includes(action);
  const response = await fetch("/evaluate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: stream ? tab.controller.signal : undefined,
    body: JSON.stringify({ action, project, detector, reference, stream, apertures: tab.apertures, activeSource: tab.activeSource }),
  });
  if (stream && response.ok && response.headers.get("content-type").includes("ndjson")) {
    let buffer = "";
    for await (const part of response.body.pipeThrough(new TextDecoderStream())) {
      const lines = (buffer + part).split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        if (!line) continue;
        const message = JSON.parse(line);
        if (message.error) throw Error(message.error);
        if (message.result) return message.result;
        tab.state = message.stage + "…";
        if(tabs.includes(tab))recordEvent(tab,tab.state);
        if (current === tab) $("state").textContent = tab.state;
      }
    }
    throw Error("Simulation interrupted");
  }
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Simulation failed");
  return data;
}
