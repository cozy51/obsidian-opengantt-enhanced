import assert from "node:assert/strict";
import { parseYaml } from "./yaml.mjs";
import { normalizeYaml } from "../src/model.js";
import { patchSource, canonWithIds, scanDoc, stableJson } from "../src/patch.js";
import { canonicalDoc, ops, emptyRow, rowAt } from "../src/serialize.js";

const parse = (t) => parseYaml(t);
const canon = (t) => canonWithIds(parseYaml(normalizeYaml(t)));
const clone = (v) => JSON.parse(JSON.stringify(v));

const SRC = `title: 開発スケジュール   # project
scale: week
mode: both

rows:
  # phase one
  - label: 構想設計
    plan: [2026-12-17, 2026-12-21]   # first pass

  - label: 詳細設計
    plan: [2026-12-22, 2027-01-08]
    owner: 山田
    children:
      - label: 図面
        plan: [2026-12-22, 5d]
      - label: 検図
        plan: [2027-01-04]

  - label: 部品製作
    plan: [2027-01-12, 2027-01-22]
    fact: [2027-01-12], [2027-01-20]
markers:
  - date: 2027-01-29
    label: 納期
`;

// 1. change one date: only that line changes, its comment stays
{
  const c = canon(SRC);
  rowAt(c.rows, [0]).plan[0] = ["2026-12-18", "2026-12-22"];
  const r = patchSource(SRC, c, parse);
  assert.equal(r.exact, true);
  assert.equal(r.text, SRC.replace("plan: [2026-12-17, 2026-12-21]   # first pass", "plan: [2026-12-18, 2026-12-22]  # first pass"));
}
// 2. rename a nested task, keep duration form
{
  const c = canon(SRC);
  rowAt(c.rows, [1, 0]).label = "図面: 改訂";
  const r = patchSource(SRC, c, parse);
  assert.equal(r.exact, true);
  assert.ok(r.text.includes('      - label: "図面: 改訂"\n        plan: [2026-12-22, 5d]'));
  assert.ok(r.text.includes("# phase one") && r.text.includes("title: 開発スケジュール   # project"));
}
// 3. move a row down, then out of its parent: comments and markers survive
{
  const c = canon(SRC);
  ops.move(c.rows, [0], 1);
  let r = patchSource(SRC, c, parse);
  assert.equal(r.exact, true);
  assert.ok(r.text.indexOf("詳細設計") < r.text.indexOf("構想設計"));
  assert.ok(r.text.includes("markers:\n  - date: 2027-01-29"));
  const c2 = canon(SRC);
  ops.outdent(c2.rows, [1, 1]);
  r = patchSource(SRC, c2, parse);
  assert.equal(r.exact, true);
  assert.ok(r.text.includes("\n  - label: 検図\n    plan: [2027-01-04]\n"));
  assert.equal(stableJson(canonicalDoc(parseYaml(normalizeYaml(r.text)))), stableJson(JSON.parse(stableJson(c2))));
}
// 4. add, duplicate, delete, indent
{
  const c = canon(SRC);
  ops.add(c.rows, [2], { row: { ...emptyRow("新規"), plan: [["2027-02-01", "2027-02-05"]] } });
  ops.duplicate(c.rows, [1]);
  ops.remove(c.rows, [0]);
  ops.indent(c.rows, [1]); // the copy becomes a child of 詳細設計
  const r = patchSource(SRC, c, parse);
  assert.equal(r.exact, true);
  assert.equal(stableJson(canonicalDoc(parseYaml(normalizeYaml(r.text)))), stableJson(JSON.parse(stableJson(c))));
  assert.ok(r.text.includes("label: 新規"));
}
// 5. progress and colour added, multi-range fact kept
{
  const c = canon(SRC);
  const row = rowAt(c.rows, [2]);
  row.progress = "40";
  row.color = "#e06c75";
  const r = patchSource(SRC, c, parse);
  assert.equal(r.exact, true);
  assert.ok(r.text.includes("fact: [2027-01-12], [2027-01-20]\n    progress: 40\n    color: \"#e06c75\"\nmarkers:"));
}
// 6. layouts it cannot keep fall back to a full rewrite with the right data
{
  const flow = "rows: [{label: a, plan: [2026-01-01, 2026-01-02]}]\n";
  const c = canon(flow);
  rowAt(c.rows, [0]).label = "b";
  const r = patchSource(flow, c, parse);
  assert.equal(r.exact, false);
  assert.equal(parseYaml(r.text).rows[0].label, "b");
}
// 7. compact lists (items at the key's indent) and CRLF
{
  const src = "rows:\n- label: a\n  plan: [2026-01-01, 2026-01-02]\n  children:\n  - label: b\n    plan: [2026-01-03]\n".replace(/\n/g, "\r\n");
  assert.ok(scanDoc(src));
  const c = canon(src);
  rowAt(c.rows, [0, 0]).plan[0] = ["2026-01-04"];
  const r = patchSource(src, c, parse);
  assert.equal(r.exact, true);
  assert.equal(r.text, src.replace("[2026-01-03]", "[2026-01-04]"));
}
// 8. nothing changed -> identical text
{
  const r = patchSource(SRC, canon(SRC), parse);
  assert.equal(r.text, SRC);
}
console.log("patch ok");

// actual-work switch on the chart and on a task: one line each, everything else (comments too) as it was
{
  const c = canon(SRC);
  c.opts.trackActual = true;
  const on = patchSource(SRC, c, parse);
  assert.deepEqual([on.exact, on.text], [true, SRC.replace("mode: both\n", "mode: both\ntrackActual: true\n")]);
  const back = canon(on.text);
  delete back.opts.trackActual;
  assert.deepEqual(patchSource(on.text, back, parse), { text: SRC, exact: true });
  // a chart that starts with its rows, and one that writes the option after them, with a comment
  const bare = "rows:\n  - label: a # x\n";
  const b = canon(bare); b.opts.trackActual = true;
  assert.equal(patchSource(bare, b, parse).text, `trackActual: true\n${bare}`);
  const after = `${bare}trackActual: false  # later\n`;
  const d = canon(after); d.opts.trackActual = true;
  assert.equal(patchSource(after, d, parse).text, `${bare}trackActual: true  # later\n`);

  const t = canon(SRC);
  rowAt(t.rows, [0]).trackActual = false;
  const r = patchSource(SRC, t, parse);
  assert.equal(r.exact, true);
  assert.equal(r.text, SRC.replace("# first pass\n", "# first pass\n    trackActual: false\n"));
  const u = canon(r.text);
  rowAt(u.rows, [0]).trackActual = "";
  assert.deepEqual(patchSource(r.text, u, parse), { text: SRC, exact: true });
}
console.log("tracking switch ok");
