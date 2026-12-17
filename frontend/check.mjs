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
