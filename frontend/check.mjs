import "./sync-shared.mjs";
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
  assert.deepEqual(
    readdirSync(assets).sort(),
    [...expected, "studio-renderer.js"].sort(),
    "Unexpected or missing bundled assets",
  );
  for (const name of expected) {
    const original = new URL(name, name === "index.html" ? import.meta.url : source);
    assert(
      readFileSync(original).equals(readFileSync(new URL(name, assets))),
      "Run npm run build to update " + name,
    );
  }
}

const library = JSON.parse(readFileSync(new URL("../examples/catalog.json", import.meta.url), "utf8"));
const compiled = new Script(
  readFileSync(new URL("gallery-data.js", source), "utf8") + ";JSON.stringify(opticalLibrary)",
).runInNewContext();
const runs = JSON.parse(
  new Script(
    readFileSync(new URL("gallery-runs.js", source), "utf8") + ";JSON.stringify(savedRuns)",
  ).runInNewContext(),
);
assert.equal(new Set(library.map((entry) => entry.model.name)).size, library.length);
assert.equal(Object.keys(runs).length, library.filter((e) => e.study).length);
assert.deepEqual(
  JSON.parse(compiled).map(({ model, hint, group, study, preview }) => ({
    preview,
    model,
    hint,
    group,
    ...(study ? { study } : {}),
  })),
  library,
  "Run make gallery after editing model definitions",
);
for (const { model, study } of library.filter((e) => e.study)) {
  const snapshot = runs[model.name];
  assert.deepEqual(snapshot.model, model);
  assert.deepEqual(snapshot.study, study);
  assert.ok(
    snapshot.rows.length && snapshot.rows.every((r) => r.valid && Object.values(r.power).every(Number.isFinite)),
  );
}
const captures = JSON.parse(
  new Script(
    readFileSync(new URL("gallery-views.js", source), "utf8") + ";JSON.stringify(galleryViews)",
  ).runInNewContext(),
);
for (const { model, preview } of library) {
  assert.ok(["solution", "geometry", "surface", "section", "top", "depth"].includes(preview), model.name);
  const capture = captures[model.name];
  assert.deepEqual(capture.model, model);
  assert.notEqual(capture.geometry, capture.solution);
  for (const key of ["geometry", "solution"]) assert.ok(capture[key].startsWith("data:image/webp;base64,"));
}
