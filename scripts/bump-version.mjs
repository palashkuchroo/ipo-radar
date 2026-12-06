// Stamps a new ?v= on every CSS/JS link so browsers never mix old and new files.
// Run after changing anything in assets/:  node scripts/bump-version.mjs
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const v = new Date().toISOString().replace(/\D/g, "").slice(0, 12);
const files = ["index.html", "ipo.html", "assets/home.js", "assets/detail.js", "assets/company.js"];
for (const f of files) {
  const p = path.join(ROOT, f);
  const s = (await readFile(p, "utf8"))
    .replace(/((?:href|src)="assets\/[a-z]+\.(?:css|js))(\?v=\d+)?"/g, `$1?v=${v}"`)
    .replace(/(from "\.\/[a-z]+\.js)(\?v=\d+)?"/g, `$1?v=${v}"`);
  await writeFile(p, s);
}
console.log("version", v);
