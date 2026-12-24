// Only explicit refreshes read sibling repositories. CI verifies local pins.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const here = fileURLToPath(new URL(".", import.meta.url));
const refresh = process.argv.includes("--refresh");
const pins = resolve(here, "shared.json");
const manifest = refresh ? {} : JSON.parse(readFileSync(pins, "utf8"));
for (const project of ["Scientific-Renderer", "Scientific-Studio"]) {
  const root = resolve(here, "../..", project);
  const name = project.toLowerCase();
  if (refresh) {
    const metadata = readFileSync(resolve(root, "pyproject.toml"), "utf8");
    const version = metadata.match(/^version = "([^"]+)"/m)[1];
    manifest[project] = {version, files: {}};
  }
  const {files} = manifest[project];
  const output = project === "Scientific-Studio" ? "src/scientific-studio.js" : "../momentrt_studio/assets/studio-renderer.js";
  if (refresh) {
    execFileSync(process.execPath, [resolve(root, "frontend/build.mjs"), resolve(here, output)], {stdio:"inherit"});
    files[output] = "";
  }
  assert.deepEqual(Object.keys(files), [output]);
  for (const path of Object.keys(files)) {
    const hash = createHash("sha256").update(readFileSync(resolve(here, path))).digest("hex");
    if (refresh) files[path] = hash;
    else assert.equal(files[path], hash, "Shared file differs from its pin: " + path);
  }
}
if (refresh) writeFileSync(pins, JSON.stringify(manifest, null, 2) + "\n");
