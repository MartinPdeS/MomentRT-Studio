// Updates are explicit. CI and end users never need the other Studio checkout.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const source = resolve(process.argv[2] ?? fileURLToPath(new URL("../../OptiFEM-Studio/frontend/renderer/", import.meta.url)));
const target = fileURLToPath(new URL("../momentrt_studio/assets/studio-renderer.js", import.meta.url));
const { name, version } = JSON.parse(readFileSync(resolve(source, "package.json")));
if (name !== "@martinpdes/studio-renderer") throw Error("Expected the Studio renderer package");
execFileSync(process.execPath, [resolve(source, "build.mjs"), target], { stdio: "inherit" });
const sha256 = createHash("sha256").update(readFileSync(target)).digest("hex");
writeFileSync(new URL("./renderer.json", import.meta.url), JSON.stringify({ name, version, sha256 }, null, 2) + "\n");
