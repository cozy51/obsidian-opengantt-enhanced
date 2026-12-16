// Prints the CHANGELOG.md section for a version (used as the GitHub release notes).
import fs from "node:fs";

const version = process.argv[2];
const text = fs.readFileSync("CHANGELOG.md", "utf8");
const start = text.search(new RegExp(`^## \\[?${version.replace(/\./g, "\\.")}\\]?`, "m"));
if (start < 0) { console.log(`OpenGantt Enhanced ${version}`); process.exit(0); }
const rest = text.slice(start);
const next = rest.slice(3).search(/^## /m);
console.log((next < 0 ? rest : rest.slice(0, next + 3)).trim());
