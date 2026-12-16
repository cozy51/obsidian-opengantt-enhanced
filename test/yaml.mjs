// Loads the bundled js-yaml (a UMD file) for tests, as a stand-in for Obsidian's parseYaml.
import fs from "node:fs";
const src = fs.readFileSync(new URL("../vendor/js-yaml.min.js", import.meta.url), "utf8");
const mod = { exports: {} };
new Function("exports", "module", src)(mod.exports, mod);
export const parseYaml = (s) => mod.exports.load(s);
