// Checks the version and plugin identity before a build or release:
// package.json, manifest.json and versions.json agree, CHANGELOG.md has a section for the version, and the plugin id is the Enhanced one (not the original's).
import fs from "node:fs";

const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const pkg = read("package.json");
const manifest = read("manifest.json");
const versions = read("versions.json");
const errors = [];
if (manifest.id !== "opengantt-enhanced") errors.push(`manifest id is ${manifest.id}, expected opengantt-enhanced`);
if (manifest.version !== pkg.version) errors.push(`manifest.json ${manifest.version} != package.json ${pkg.version}`);
if (!/^\d+\.\d+\.\d+$/.test(manifest.version)) errors.push(`invalid version ${manifest.version}`);
if (versions[manifest.version] !== manifest.minAppVersion) errors.push(`versions.json has no entry "${manifest.version}": "${manifest.minAppVersion}"`);
if (!fs.readFileSync("CHANGELOG.md", "utf8").includes(`\n## [${manifest.version}]`)) errors.push(`CHANGELOG.md has no section "## [${manifest.version}]"`);
if (errors.length) {
  for (const e of errors) console.error(`check: ${e}`);
  process.exit(1);
}
console.log(`check ok: ${manifest.name} ${manifest.version} (minAppVersion ${manifest.minAppVersion})`);
