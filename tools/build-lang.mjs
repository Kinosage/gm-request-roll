// node tools/build-lang.mjs  -> gera lang/*.json a partir de scripts/strings.js
import { STRINGS } from "../scripts/strings.js";
import { writeFileSync } from "node:fs";
for (const [lang, map] of Object.entries(STRINGS)) {
  const out = {};
  for (const [k, v] of Object.entries(map)) {
    const parts = k.split("."); let o = out;
    parts.slice(0, -1).forEach(p => { o[p] = (typeof o[p] === "object" ? o[p] : {}); o = o[p]; });
    if (typeof o[parts.at(-1)] !== "object") o[parts.at(-1)] = v;
  }
  writeFileSync(new URL(`../lang/${lang}.json`, import.meta.url), JSON.stringify(out, null, 2) + "\n");
}
console.log("ok");
