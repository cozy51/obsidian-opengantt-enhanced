// Planned / actual / progress in one row: modes, layout, progress fill, warnings and differences from the plan.
import assert from "node:assert/strict";
import { applyTracking, buildTasks, readBlockOptions } from "../src/model.js";
import { barLanes, bothMode, endDiff, inkOn, INK_DARK, INK_LIGHT, overrun, parseColor, resolveMode, startDiff, taskAlerts, VIEW_MODES } from "../src/lanes.js";
import { makeAxis, bodyBars, taskStatus, DAY } from "../src/timeline.js";
import { layoutChart, buildImageSvg } from "../src/export.js";
import { buildColumns, cellText } from "../src/columns.js";

const D = (s) => new Date(`${s}T00:00:00Z`);
const today = D("2026-10-15");
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m ?? ""} ${a} vs ${b}`);
const task = (row) => buildTasks([{ label: "t", ...row }], today)[0];
const SIZE = { rowH: 40, barH: 26, planH: 12, actualH: 18, gap: 2 };
const draw = (row, mode = "split", { scale = "day", opts = {}, size = {} } = {}) => {
  const tasks = buildTasks([{ label: "t", ...row }], today);
  const axis = makeAxis(tasks, today, scale, 7);
  const bars = bodyBars(tasks, axis, mode, { ...readBlockOptions({}), ...opts }, today, { ...SIZE, barTop: 7, ...size });
  return { axis, bars, plan: bars.filter((b) => b.kind === "plan"), actual: bars.filter((b) => b.kind === "actual"), note: bars.find((b) => b.kind === "note"), task: tasks[0] };
};
const ids = (row) => taskAlerts(task(row), today).map((a) => a.id);

// ---- which mode is drawn: the chart's own choice, its YAML, then the settings; "both" is the old name
assert.equal(resolveMode({ saved: undefined, yaml: "both", yamlSet: false }), "split");
assert.equal(resolveMode({ saved: undefined, yaml: "both", yamlSet: false, preferred: "planned" }), "planned");
assert.equal(resolveMode({ saved: undefined, yaml: "both", yamlSet: true, preferred: "planned" }), "split");
assert.equal(resolveMode({ saved: undefined, yaml: "both", yamlSet: true, preferred: "overlay" }), "overlay");
assert.equal(resolveMode({ saved: "both", yaml: "planned", yamlSet: true }), "split");
assert.equal(resolveMode({ saved: "actual", yaml: "overlay", yamlSet: true, preferred: "split" }), "actual");
assert.equal(resolveMode({ saved: "nonsense", yaml: "overlay", yamlSet: true }), "overlay");
assert.equal(resolveMode({ preferred: "nonsense" }), "split");
assert.equal(bothMode("actual"), "split");

// ---- lanes: planned above actual without touching; actual inside planned when overlaid; always inside the row
for (const rowH of [24, 30, 40, 80]) {
  for (const sizes of [{}, { planH: 40, actualH: 50, gap: 20, barH: 70 }, { planH: 4, actualH: 4, gap: 0, barH: 6 }]) {
    for (const mode of VIEW_MODES) {
      const l = barLanes(mode, { rowH, barH: 26, ...sizes });
      for (const b of [l.plan, l.actual]) assert.ok(b.h > 0 && b.y >= 0 && b.y + b.h <= rowH, `${mode} in a ${rowH}px row`);
      if (mode === "split") assert.ok(l.plan.y + l.plan.h <= l.actual.y + 1e-9);
      if (mode === "overlay") assert.ok(l.actual.y > l.plan.y && l.actual.y + l.actual.h < l.plan.y + l.plan.h);
    }
  }
}
assert.ok(barLanes("split", SIZE).plan.h < barLanes("split", SIZE).actual.h);

// ---- not started: only the plan; progress entered without an actual start is a number only
{
  const { plan, actual, note } = draw({ plan: ["2026-10-20", "2026-10-25"] });
  assert.deepEqual([plan.length, actual.length, note], [1, 0, undefined]);
  assert.deepEqual(ids({ plan: ["2026-10-20", "2026-10-25"] }), []);
  const n = draw({ plan: ["2026-10-20", "2026-10-25"], progress: 30 });
  assert.equal(n.actual.length, 0);
  assert.equal(n.note.label.text, "30%");
  assert.ok(n.note.label.x > n.plan[0].x + n.plan[0].w);
  assert.equal(draw({ progress: 30 }).bars.length, 0, "no dates: nothing to draw");
}

// ---- in progress: from the actual start to the today line, without touching the data
for (const start of ["2026-10-10", "2026-10-08", "2026-10-12"]) { // on time, early, late
  const { axis, actual, task: t } = draw({ plan: ["2026-10-10", "2026-10-30"], fact: [start], progress: 50 });
  near(actual[0].x, axis.x(D(start)));
  near(actual[0].x + actual[0].w, axis.todayX);
  assert.equal(t.factOpen, true);
  assert.equal(t.progress, 50);
}
// ---- finished: to the end of its last day; completing doesn't make it 100%
{
  const { axis, actual, task: t } = draw({ plan: ["2026-10-01", "2026-10-05"], fact: ["2026-10-01", "2026-10-05"] });
  near(actual[0].x + actual[0].w, axis.x(D("2026-10-06")));
  assert.equal(t.progress, null);
  assert.equal(actual[0].fill, undefined);
  assert.equal(actual[0].label, undefined);
}
// ---- exactly on plan, and sticking out on both sides
for (const mode of ["split", "overlay"]) {
  const same = draw({ plan: ["2026-10-01", "2026-10-05"], fact: ["2026-10-01", "2026-10-05"] }, mode);
  near(same.plan[0].x, same.actual[0].x);
  near(same.plan[0].w, same.actual[0].w);
  assert.notDeepEqual([same.plan[0].y, same.plan[0].h], [same.actual[0].y, same.actual[0].h]);
  const out = draw({ plan: ["2026-10-03", "2026-10-05"], fact: ["2026-10-01", "2026-10-09"] }, mode);
  assert.ok(out.actual[0].x < out.plan[0].x && out.actual[0].x + out.actual[0].w > out.plan[0].x + out.plan[0].w);
}

// ---- progress is a share of the actual bar and never changes its length
{
  const at = (progress, scale) => draw({ plan: ["2026-10-01", "2026-10-10"], fact: ["2026-10-02", "2026-10-11"], progress }, "split", { scale }).actual[0];
  for (const scale of ["day", "week", "month", "year"]) {
    const full = at(100, scale).w;
    for (const p of [0, 30, 50, 100]) {
      const b = at(p, scale);
      near(b.w, full);
      near(b.fill, (full * p) / 100, `${p}% on ${scale}`);
      assert.equal(b.label.text, `${p}%`);
    }
  }
  assert.equal(at("150").label.text, "100%");
  assert.equal(at("-5").label.text, "0%");
  assert.equal(at("lots").label, undefined, "unreadable: no progress");
}
// several ranges: the fill runs through them in order
{
  const { actual } = draw({ plan: ["2026-10-01", "2026-10-12"], fact: [["2026-10-01", "2026-10-04"], ["2026-10-07", "2026-10-10"]], progress: 75 });
  near(actual[0].fill, actual[0].w);
  near(actual[1].fill, actual[1].w / 2);
  assert.equal(actual.filter((b) => b.label).length, 1);
}
// ---- a number that doesn't fit goes beside the bar, whole
{
  const wide = draw({ plan: ["2026-10-01", "2026-10-10"], fact: ["2026-10-01", "2026-10-10"], progress: 100 }).actual[0];
  assert.ok(wide.label.inside && wide.label.w <= wide.w);
  const { actual: [thin], axis } = draw({ plan: ["2026-10-05"], fact: ["2026-10-05"], progress: 100 }, "split", { scale: "month" });
  assert.equal(thin.label.inside, false);
  assert.ok(thin.label.x >= thin.x + thin.w && thin.label.x + thin.label.w <= axis.width);
  assert.equal(draw({ fact: ["2026-10-01", "2026-10-10"], progress: 60 }, "split", { opts: { progressText: false } }).actual[0].label, undefined);
}
// ---- one day and several years
{
  const { axis, plan, actual } = draw({ plan: ["2026-10-05"], fact: ["2026-10-05", "2026-10-05"], progress: 50 });
  near(plan[0].w, axis.ppd);
  near(actual[0].fill, axis.ppd / 2);
  const long = draw({ plan: ["2024-01-01", "2028-12-31"], fact: ["2024-02-01"], progress: 40 }, "overlay", { scale: "year" });
  near(long.actual[0].x + long.actual[0].w, long.axis.todayX);
}

// ---- modes
{
  const row = { plan: ["2026-10-01", "2026-10-10"], fact: ["2026-10-01"], progress: 10 };
  assert.deepEqual(Object.fromEntries(VIEW_MODES.map((m) => [m, draw(row, m).bars.map((b) => b.kind)])),
    { planned: ["plan"], actual: ["actual"], split: ["plan", "actual"], overlay: ["plan", "actual"] });
}

// ---- warnings
assert.deepEqual(ids({ plan: ["2026-10-10", "2026-10-20"] }), ["notStarted"]);                          // start passed
assert.deepEqual(ids({ plan: ["2026-10-01", "2026-10-10"] }), ["overdue", "notStarted"]);               // end passed too
assert.deepEqual(ids({ plan: ["2026-10-15", "2026-10-20"] }), []);                                      // starts today
assert.deepEqual(ids({ plan: ["2026-10-01", "2026-10-15"], fact: ["2026-10-01"] }), []);                // due today
assert.deepEqual(ids({ plan: ["2026-10-01", "2026-10-14"], fact: ["2026-10-01"] }), ["overdue"]);
assert.deepEqual(ids({ plan: ["2026-10-10", "2026-10-20"], fact: ["2026-10-12"] }), ["lateStart"]);
assert.deepEqual(ids({ plan: ["2026-10-10", "2026-10-20"], fact: ["2026-10-08"] }), []);                // early
assert.deepEqual(ids({ plan: ["2026-10-01", "2026-10-05"], fact: ["2026-10-01", "2026-10-07"] }), ["lateEnd"]);
assert.deepEqual(ids({ plan: ["2026-10-01", "2026-10-05"], fact: ["2026-10-01", "2026-10-04"] }), []);
assert.deepEqual(ids({ fact: ["2026-10-01"] }), []);                                                    // no plan
assert.equal(draw({ plan: ["2026-10-01", "2026-10-10"] }).plan[0].alert, "overdue");
{
  const b = draw({ plan: ["2026-10-10", "2026-10-20"], fact: ["2026-10-12"] });
  assert.equal(b.actual[0].alert, "delay");
  assert.equal(b.plan[0].alert, undefined);
}
// ---- differences
assert.equal(startDiff(task({ plan: ["2026-10-10", "2026-10-20"], fact: ["2026-10-12"] })), 2 * DAY);
assert.equal(startDiff(task({ plan: ["2026-10-10", "2026-10-20"], fact: ["2026-10-08"] })), -2 * DAY);
assert.equal(endDiff(task({ plan: ["2026-10-01", "2026-10-05"], fact: ["2026-10-01", "2026-10-07"] })), 2 * DAY);
assert.equal(endDiff(task({ plan: ["2026-10-01", "2026-10-05"], fact: ["2026-10-01"] })), null);
assert.equal(startDiff(task({ plan: ["2026-10-01"] })), null);
assert.deepEqual(overrun(task({ plan: ["2026-10-01", "2026-10-10"] }), today), { start: 14 * DAY, end: 5 * DAY });
// times are compared to the minute
{
  const now = new Date("2026-10-15T11:00:00Z");
  const [t] = buildTasks([{ label: "t", plan: ["2026-10-15 09:00", "2026-10-15 10:30"], fact: ["2026-10-15 09:20"] }], today, null, [], 0, now);
  assert.equal(startDiff(t), 20 * 60000);
  assert.deepEqual(taskAlerts(t, today, now).map((a) => a.id), ["overdue", "lateStart"]);
}

// ---- stacked: a plan without actual dates sits in the middle of its row, at the same height as the others
{
  const ts = buildTasks([
    { label: "plan only", plan: ["2026-10-01", "2026-10-10"] },
    { label: "progress only", plan: ["2026-10-01", "2026-10-10"], progress: 30 },
    { label: "two plans", plan: [["2026-10-01", "2026-10-03"], ["2026-10-06", "2026-10-10"]] },
    { label: "started", plan: ["2026-10-01", "2026-10-10"], fact: ["2026-10-02"] },
    { label: "actual only", fact: ["2026-10-02", "2026-10-04"] },
  ], today);
  const at = (mode) => bodyBars(ts, makeAxis(ts, today, "day", 7), mode, readBlockOptions({}), today, { ...SIZE, barTop: 7 });
  const l = barLanes("split", SIZE);
  for (const b of at("split").filter((b) => b.kind === "plan")) {
    assert.equal(b.h, l.plan.h);
    if (b.row < 3) assert.ok(Math.abs(b.y + b.h / 2 - SIZE.rowH / 2) < 1e-9, `row ${b.row} centred`);
    else assert.equal(b.y, l.plan.y, "above the actual bar");
  }
  assert.ok(at("split").filter((b) => b.kind === "actual").every((b) => b.y === l.actual.y));
  const note = at("split").find((b) => b.kind === "note");
  assert.ok(Math.abs(note.label.y - SIZE.rowH / 2) < 1e-9, "its number is level with the bar");
}

// ---- actual work not managed: never late or overdue, but everything entered still shows
{
  const rows = [
    { label: "past", plan: ["2026-10-01", "2026-10-10"] },
    { label: "running", plan: ["2026-10-01", "2026-10-10"], fact: ["2026-10-03"], progress: 40 },
    { label: "done late", plan: ["2026-10-01", "2026-10-05"], fact: ["2026-10-02", "2026-10-08"] },
    { label: "own on", plan: ["2026-10-01", "2026-10-10"], trackActual: true },
    { label: "own off", plan: ["2026-10-01", "2026-10-10"], trackActual: false },
  ];
  const make = (on) => applyTracking(buildTasks(rows, today), on);
  const status = (ts) => ts.map((t) => taskStatus(t, today));
  assert.deepEqual(status(make(false)), ["idle", "progress", "done", "overdue", "idle"]);
  assert.deepEqual(status(make(true)), ["overdue", "overdue", "late", "overdue", "idle"]);
  assert.deepEqual(make(false).map((t) => taskAlerts(t, today).length > 0), [false, false, false, true, false]);
  assert.deepEqual(overrun(make(false)[0], today), { start: 0, end: 0 });
  assert.equal(make(false)[3].extra.trackActual, undefined, "not a custom column");
  const off = make(false);
  const bars = bodyBars(off, makeAxis(off, today, "day", 7), "split", readBlockOptions({}), today, { ...SIZE, barTop: 7 });
  assert.deepEqual([...new Set(bars.filter((b) => b.alert).map((b) => b.row))], [3]);
  const run = bars.find((b) => b.row === 1 && b.kind === "actual");
  assert.ok(run.fill > 0 && run.label.text === "40%");
  const variance = buildColumns(off).find((c) => c.id === "variance");
  assert.deepEqual(off.slice(0, 3).map((t) => cellText(variance, t, { today, now: today })), ["–", "–", "+3 d"]);
  const svg = (ts) => buildImageSvg(layoutChart({ tasks: ts, columns: [], scale: "day", mode: "split", opts: readBlockOptions({}), today }), {}).svg;
  assert.ok(!svg(off.slice(0, 3)).includes("#d84a4a") && !svg(off.slice(0, 3)).includes("Overdue"));
  assert.ok(svg(make(true)).includes("#d84a4a") && svg(make(true)).includes("Overdue"));
}

// ---- missing or unreadable dates don't break the drawing
for (const row of [{}, { plan: ["soon", "later"] }, { plan: [] }, { plan: "x", fact: [null] }, { plan: ["2026-10-10", "2026-10-01"] }, { fact: ["2026-13-45"], progress: 50 }]) {
  for (const mode of VIEW_MODES) {
    const { bars } = draw(row, mode);
    for (const b of bars) assert.ok([b.x, b.y, b.w, b.h].every(Number.isFinite), JSON.stringify(row));
  }
}
// a start in the future stays a visible bar
assert.ok(draw({ fact: ["2026-10-20"] }).actual[0].w > 0);

// ---- readable numbers
assert.equal(inkOn("#26834d"), INK_LIGHT);
assert.equal(inkOn("#abd9b9"), INK_DARK);
assert.equal(inkOn("var(--x)", INK_LIGHT), INK_LIGHT);
assert.deepEqual(parseColor("rgb(1, 2, 3)"), [1, 2, 3]);
assert.deepEqual(parseColor("#fff"), [255, 255, 255]);

// ---- the table's progress column shows what was entered
{
  const rows = buildTasks([{ label: "a", progress: 0 }, { label: "b", fact: ["2026-10-01", "2026-10-02"] }], today);
  const col = buildColumns(rows).find((c) => c.id === "progress");
  assert.deepEqual(rows.map((t) => cellText(col, t, { today, now: today })), ["0%", "–"]);
}

// ---- the exported picture: spec colours, chosen colours, no stripes unless asked for
{
  const tasks = buildTasks([{ label: "a", plan: ["2026-10-01", "2026-10-10"], fact: ["2026-10-02"], progress: 60 }], today);
  const make = (doc, o) => buildImageSvg(layoutChart({ tasks, columns: [], scale: "day", mode: "split", opts: readBlockOptions(doc), today, sizes: { ...SIZE } }), o).svg;
  const svg = make({}, {});
  for (const c of ["#3478c5", "#abd9b9", "#26834d", "#d84a4a", "#e13d47", "60%"]) assert.ok(svg.includes(c), c);
  assert.ok(!svg.includes("<pattern"));
  assert.ok(make({ hatch: true }, {}).includes("<pattern"));
  const own = make({}, { colors: { progress: "#123456" } });
  assert.ok(own.includes("#123456") && !own.includes("#26834d"));
}
console.log("lanes ok");
