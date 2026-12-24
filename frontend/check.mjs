import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Script } from "node:vm";

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
assert.equal(new Set(ids).size, ids.length, "Duplicate element ID");
const source = new URL("./src/", import.meta.url);
const files = readdirSync(source);
for (const [, asset] of html.matchAll(/(?:src|href)="\/([^"]+)"/g)) {
  assert(asset === "plotly.js" || files.includes(asset), "Missing asset " + asset);
}
for (const name of files.filter((file) => file.endsWith(".js"))) {
  new Script(readFileSync(new URL(name, source), "utf8"), { filename: name });
  assert(html.includes('src="/' + name + '"'), "Unreferenced script " + name);
}

if (process.argv.includes("--assets")) {
  const assets = new URL("../momentrt_studio/assets/", import.meta.url);
  const expected = ["index.html", ...files.filter((name) => /\.(js|css|svg)$/.test(name))];
  const renderer = readFileSync(new URL("studio-renderer.js", assets));
  const pin = JSON.parse(readFileSync(new URL("./renderer.json", import.meta.url)));
  assert.equal(createHash("sha256").update(renderer).digest("hex"), pin.sha256, "Renderer differs from frontend/renderer.json");
  assert.deepEqual(readdirSync(assets).sort(), [...expected, "studio-renderer.js"].sort(), "Unexpected or missing bundled assets");
  for (const name of expected) {
    const original = new URL(name, name === "index.html" ? import.meta.url : source);
    assert(readFileSync(original).equals(readFileSync(new URL(name, assets))), "Run npm run build to update " + name);
  }
}
