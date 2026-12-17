import { copyFileSync, mkdirSync, readdirSync } from "node:fs";

const assets = new URL("../momentrt_studio/assets/", import.meta.url);
const source = new URL("./src/", import.meta.url);
mkdirSync(assets, { recursive: true });
copyFileSync(new URL("./index.html", import.meta.url), new URL("index.html", assets));
for (const name of readdirSync(source)) {
  if (/\.(js|css|svg)$/.test(name)) copyFileSync(new URL(name, source), new URL(name, assets));
}
