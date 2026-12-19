import assert from "node:assert/strict";
import { parseYaml } from "./yaml.mjs";
import { buildTasks, readMarkers, readBlockOptions } from "../src/model.js";
import { sampleYaml, blankYaml, fence, blockForCursor, localToday } from "../src/sample.js";
import { setLocale } from "../src/i18n.js";

const today = new Date(Date.UTC(2026, 11, 19));
const iso = (d) => d && d.toISOString().slice(0, 10);

for (const lang of ["ja", "en"]) {
  setLocale(lang);
  // the sample is valid YAML that draws tasks, children, actuals, a milestone, tags and a marker
  const doc = parseYaml(sampleYaml(today));
  assert.equal(readBlockOptions(doc).scale, "day");
  const tasks = buildTasks(doc.rows, today);
  assert.equal(tasks.length, 6, lang);
  assert.equal(tasks[0].depth, 0);
  assert.equal(tasks[1].depth, 1);
  assert.ok(tasks.every((x) => x.name && x.name !== "Untitled"), lang);
  assert.equal(iso(tasks[1].datePlannedStart), "2026-12-12");
  assert.equal(readMarkers(doc.markers).length, 1);
  assert.equal(iso(readMarkers(doc.markers)[0].date), "2027-01-09");
  assert.ok(tasks.some((x) => x.tags?.length), "a task has tags");

  // the empty chart has one task starting today
  const blank = buildTasks(parseYaml(blankYaml(today)).rows, today);
  assert.equal(blank.length, 1);
  assert.equal(iso(blank[0].datePlannedStart), "2026-12-19");
}

assert.equal(fence("rows: []", "gantt-enhanced"), "```gantt-enhanced\nrows: []\n```\n");
// on an empty line the block is inserted as is; next to text it gets lines of its own
assert.equal(blockForCursor("B\n", "", ""), "B\n");
assert.equal(blockForCursor("B\n", "text", ""), "\n\nB\n");
assert.equal(blockForCursor("B\n", "", "after"), "B\n\n");
assert.equal(iso(localToday(new Date(2026, 0, 2, 23, 30))), "2026-01-02");
console.log("sample ok");
