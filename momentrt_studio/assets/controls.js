"use strict";

// Keep the form value as the single source of truth across dynamic study,
// solver and comparison panels. Only one representation is visible.
function showChoices(menu) {
  const options = [...menu.options].filter(option => !option.disabled && !option.hidden);
  let group = menu.nextElementSibling;
  if (!group?.classList.contains("shortChoices")) group = null;
  const limit = menu.closest("[data-setting=solver],[data-setting=sample]") ? 3 : 2;
  const mode = ScientificStudio.choiceMode(options.length, true, limit);
  if (mode === "empty" || mode === "menu" || !options.includes(menu.selectedOptions[0])) {
    group?.remove();
    menu.classList.remove("compactChoice");
    return;
  }
  const signature = JSON.stringify([menu.value,menu.disabled,...options.map(o=>[o.value,o.text])]);
  if (group?.dataset.signature === signature) return;
  if (!group) {
    group = document.createElement("span");
    group.className = "shortChoices";
    group.setAttribute("role","group");
    group.setAttribute("aria-label", menu.getAttribute("aria-label") || menu.closest("label")?.firstChild?.textContent.trim() || menu.id || "Options");
    menu.after(group);
    menu.classList.add("compactChoice");
  }
  group.dataset.signature = signature;
  group.replaceChildren();
  if (mode === "fixed") {
    group.textContent = options[0].text;
    return;
  }
  for (const option of options) {
    const control = button(group, option.text, event => {
      event.preventDefault();
      if (menu.disabled || option.selected) return;
      menu.value = option.value;
      menu.dispatchEvent(new Event("input",{bubbles:true}));
      menu.dispatchEvent(new Event("change",{bubbles:true}));
      if (menu.isConnected) showChoices(menu);
    });
    control.type = "button";
    control.setAttribute("aria-pressed", String(option.selected));
    control.disabled = menu.disabled;
  }
}
const choiceObserver = new MutationObserver(records => {
  const changed = new Set();
  for (const record of records) {
    const menu = record.target.closest("select");
    if (menu) changed.add(menu);
    for (const node of record.addedNodes) {
      if (node.nodeType !== 1) continue;
      if (node.matches("select")) changed.add(node);
      for (const child of node.querySelectorAll("select")) changed.add(child);
    }
  }
  for (const menu of changed) if (menu.isConnected) showChoices(menu);
});
choiceObserver.observe($("editor"),{childList:true,subtree:true,attributeFilter:["disabled","selected","hidden"]});
document.querySelectorAll("#editor select").forEach(showChoices);

$("snapping").onchange = event => current.snap = event.target.value;
$("gridSwitch").onclick = () => {
  current.grid = !current.grid;
  $("gridSwitch").setAttribute("aria-pressed",String(current.grid));
  scene.draw();
};
for (const control of $("modelTools").querySelectorAll("[data-tool]")) {
  control.onclick = () => {
    current.tool = control.dataset.tool;
    current.measurePoints = [];
    render();
    scene.draw();
  };
}
document.addEventListener("keydown",event=>{
  if (event.key !== "Escape" || $("editor").hidden || $("modelTools").hidden ||
      current.tool === "move" || document.querySelector("dialog[open]")) return;
  current.tool = "move";
  current.measurePoints = [];
  render();
  scene.draw();
});

$("sideView").onclick = () => meshDisplay.rig.focus("x");
$("frameSwitch").onclick = () => {
  current.frame = current.frame === false;
  $("frameSwitch").setAttribute("aria-pressed", String(current.frame));
  scene.draw();
};
$("captureView").onclick = () => {
  const mesh = !$("meshViewport").hidden;
  const host = mesh ? $("meshViewport") : $("views");
  const bounds = host.getBoundingClientRect();
  const sheet = document.createElement("canvas");
  const ratio = Math.min(devicePixelRatio, 2);
  sheet.width = Math.round(bounds.width * ratio);
  sheet.height = Math.round(bounds.height * ratio);
  const context = sheet.getContext("2d");
  context.scale(ratio, ratio);
  const style = getComputedStyle(host);
  context.fillStyle = style.getPropertyValue("--area");
  context.fillRect(0, 0, bounds.width, bounds.height);
  // Read WebGL buffers in the same frame so normal navigation needs no retained buffer.
  if (mesh) meshDisplay.viewport.draw();
  else scene.draw();
  for (const layer of host.querySelectorAll("canvas")) {
    const rect = layer.getBoundingClientRect();
    if (rect.width && rect.height && layer.width && layer.height)
      context.drawImage(layer, rect.left - bounds.left, rect.top - bounds.top, rect.width, rect.height);
  }
  const link = document.createElement("a");
  link.download = current.view + ".png";
  link.href = sheet.toDataURL();
  link.click();
};
