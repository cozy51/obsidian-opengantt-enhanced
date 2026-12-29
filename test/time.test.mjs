// Enhanced: dates with times, the hour scale, working hours and timed templates.
import assert from "node:assert/strict";
import { parseYaml } from "./yaml.mjs";
import { parseDateTime, parseSpan, parseClock, resolveRange, writeRange, workingMs, spanText, durationText, segStop, HOUR, MINUTE, DAY } from "../src/datetime.js";
import { buildTasks, readBlockOptions, readTimeOptions, readMarkers, planSegsOf, factSegsOf } from "../src/model.js";
import { makeAxis, barsFor, taskStatus, headerShapes, daySpans, markerShapes } from "../src/timeline.js";
import { canonicalDoc, dumpYaml } from "../src/serialize.js";
import { patchSource, canonWithIds } from "../src/patch.js";
import { buildColumns, cellText } from "../src/columns.js";
import { layoutChart, buildImageSvg, buildPrintPages, buildCsv } from "../src/export.js";
import { dayScheduleYaml, daysScheduleYaml, sampleYaml } from "../src/sample.js";
import { setLocale, t as tr, fmtTimeRange } from "../src/i18n.js";

const U = (y, m, d, h = 0, mi = 0) => new Date(Date.UTC(y, m - 1, d, h, mi));
const iso = (d) => d && new Date(+d).toISOString().slice(0, 16).replace("T", " ");
const today = U(2026, 12, 19);
const now = U(2026, 12, 21, 11, 0);

// ---- parsing ---------------------------------------------------------------------------------------------------------
assert.deepEqual(parseDateTime("2026-12-21 08:30"), { date: U(2026, 12, 21, 8, 30), timed: true });
assert.deepEqual(parseDateTime("2026-12-21T08:30:00"), { date: U(2026, 12, 21, 8, 30), timed: true });
assert.deepEqual(parseDateTime("2026-12-21"), { date: U(2026, 12, 21), timed: false });
assert.deepEqual(parseDateTime(U(2026, 12, 21)), { date: U(2026, 12, 21), timed: false }); // YAML date
assert.deepEqual(parseDateTime(U(2026, 12, 21, 9, 15)), { date: U(2026, 12, 21, 9, 15), timed: true }); // YAML timestamp
for (const bad of ["2026-02-30", "2026-13-01", "2026-12-21 25:00", "2026-12-21 08:61", "tomorrow", "", null]) assert.equal(parseDateTime(bad), null, String(bad));
assert.equal(parseDateTime("2026-12-21 24:00").date.getTime(), U(2026, 12, 22).getTime()); // 24:00 = next midnight

assert.deepEqual(parseSpan("30m"), { ms: 30 * MINUTE, days: null });
assert.deepEqual(parseSpan("90m"), { ms: 90 * MINUTE, days: null });
assert.deepEqual(parseSpan("2h"), { ms: 2 * HOUR, days: null });
assert.deepEqual(parseSpan("1h30m"), { ms: 90 * MINUTE, days: null });
assert.deepEqual(parseSpan("1h 30min"), { ms: 90 * MINUTE, days: null });
assert.deepEqual(parseSpan("1.5h"), { ms: 90 * MINUTE, days: null });
assert.deepEqual(parseSpan("3d"), { ms: 3 * DAY, days: 3 });
assert.deepEqual(parseSpan("2w"), { ms: 14 * DAY, days: 14 });
for (const bad of ["5", "abc", "2x", "h", "-2h", "0m", "", null, 5]) assert.equal(parseSpan(bad), null, String(bad));
assert.equal(spanText(90 * MINUTE), "1h30m");
assert.equal(spanText(90 * MINUTE, "60m"), "90m"); // a span written in minutes stays in minutes
assert.equal(spanText(2 * HOUR), "2h");
assert.equal(parseClock("08:30"), 510);
assert.equal(parseClock(510), 510); // YAML 1.1 reads an unquoted 08:30 as 510
assert.equal(parseClock(8), 480);
assert.equal(parseClock("25:00"), null);
setLocale("ja");
assert.equal(durationText(90 * MINUTE, tr), "1時間30分");
assert.equal(durationText(26 * HOUR, tr), "1日2時間");
setLocale("en");
assert.equal(durationText(90 * MINUTE, tr), "1 h 30 min");
console.log("datetime parsing ok");

// ---- ranges ------------------------------------------------------------------------------------------------------------
let r = resolveRange(["2026-12-21 10:00", "2h"]);
assert.equal(iso(r.start), "2026-12-21 10:00");
assert.equal(iso(r.stop), "2026-12-21 12:00");
assert.equal(r.timed, true);
r = resolveRange(["2026-12-22 09:00", "90m"]);
assert.equal(iso(r.stop), "2026-12-22 10:30");
r = resolveRange(["2026-12-22 13:00", "2026-12-23 10:00"]); // across midnight
assert.equal(iso(r.stop), "2026-12-23 10:00");
r = resolveRange(["2026-12-31 22:00", "4h"]); // across the year end
assert.equal(iso(r.stop), "2027-01-01 02:00");
r = resolveRange(["2027-01-31 23:30", "2027-02-01 01:00"]); // across a month end
assert.equal((+r.stop - +r.start) / MINUTE, 90);
r = resolveRange(["2026-12-21 10:00", "2026-12-21 08:00"]); // end before start: swapped
assert.equal(iso(r.start), "2026-12-21 08:00");
assert.equal(iso(r.stop), "2026-12-21 10:00");
r = resolveRange(["2026-12-21", "2026-12-23"]); // date-only: unchanged meaning (inclusive end day)
assert.equal(r.timed, false);
assert.equal(iso(r.end), "2026-12-23 00:00");
assert.equal(iso(r.stop), "2026-12-24 00:00");
r = resolveRange(["2026-12-21 08:00", "2026-12-22"]); // a date-only end = the end of that day
assert.equal(iso(r.stop), "2026-12-23 00:00");
r = resolveRange(["2026-12-21 08:00", "nonsense"]); // unreadable end: a point
assert.equal(+r.stop, +r.start);
r = resolveRange(["2026-12-21 08:00"], { open: true, now });
assert.equal(iso(r.stop), "2026-12-21 11:00");
assert.equal(resolveRange(["2026-02-30 08:00", "2h"]), null);

// writing back keeps the form
assert.deepEqual(writeRange(["2026-12-21 10:00", "2h"], U(2026, 12, 21, 10, 30), +U(2026, 12, 21, 12, 30), true), ["2026-12-21 10:30", "2h"]);
assert.deepEqual(writeRange(["2026-12-21 10:00", "2h"], U(2026, 12, 21, 10), +U(2026, 12, 21, 13), true), ["2026-12-21 10:00", "3h"]);
assert.deepEqual(writeRange(["2026-12-21 10:00", "90m"], U(2026, 12, 21, 10), +U(2026, 12, 21, 12), true), ["2026-12-21 10:00", "120m"]);
assert.deepEqual(writeRange(["2026-12-21 10:00", "2026-12-21 12:00"], U(2026, 12, 22, 9), +U(2026, 12, 22, 11), true), ["2026-12-22 09:00", "2026-12-22 11:00"]);
assert.deepEqual(writeRange(["2026-12-21 10:00"], U(2026, 12, 21, 9), +U(2026, 12, 21, 9), true, { open: true }), ["2026-12-21 09:00"]);
console.log("ranges ok");

// ---- working time --------------------------------------------------------------------------------------------------
const work = { start: 480, end: 1080, breaks: [[720, 780]] };
assert.equal(workingMs(U(2026, 12, 21, 8, 30), U(2026, 12, 21, 10), work), 90 * MINUTE);
assert.equal(workingMs(U(2026, 12, 21, 11), U(2026, 12, 21, 14), work), 2 * HOUR); // lunch not counted
assert.equal(workingMs(U(2026, 12, 22, 13), U(2026, 12, 23, 10), work), 7 * HOUR); // 13-18 and 8-10 (12:00 break excluded)
const weekend = (d) => d.getUTCDay() === 0 || d.getUTCDay() === 6;
assert.equal(workingMs(U(2026, 12, 25, 17), U(2026, 12, 28, 9), work, weekend), 2 * HOUR); // Fri 17-18, Mon 8-9
console.log("working time ok");

// ---- model -------------------------------------------------------------------------------------------------------------
const rows = [
  { label: "Prep", plan: ["2026-12-21 08:30", "2026-12-21 10:00"], fact: ["2026-12-21 08:35", "2026-12-21 10:15"], progress: 100 },
  { label: "Check", plan: ["2026-12-21 10:00", "2h"] },
  { label: "Eval", plan: ["2026-12-22 09:00", "90m"] },
  { label: "Endurance", plan: ["2026-12-22 13:00", "2026-12-23 10:00"] },
  { label: "Date only", plan: ["2026-12-22", "2026-12-23"] },
  { label: "Group", children: [{ label: "a", plan: ["2026-12-23 10:00", "2h"] }, { label: "b", plan: ["2026-12-23", "1d"] }] },
  { label: "Running", plan: ["2026-12-21 09:00", "4h"], fact: ["2026-12-21 09:30"] },
];
const tasks = buildTasks(rows, today, null, [], 0, now);
const byName = (n) => tasks.find((x) => x.name === n);
assert.equal(byName("Prep").timed, true);
assert.equal(iso(byName("Prep").datePlannedEnd), "2026-12-21 10:00");
assert.equal(byName("Prep").factStop - byName("Prep").planStop, 15 * MINUTE);
assert.equal(iso(byName("Check").datePlannedEnd), "2026-12-21 12:00");
assert.equal(byName("Date only").timed, false); // a date-only task stays date-only
assert.equal(iso(byName("Date only").datePlannedEnd), "2026-12-23 00:00");
const group = byName("Group"); // a timed and a date-only child: the parent spans both
assert.equal(group.planDerived, true);
assert.equal(iso(group.datePlannedStart), "2026-12-23 00:00");
assert.equal(iso(new Date(group.planStop)), "2026-12-24 00:00");
const run = byName("Running"); // an open timed actual runs to now
assert.equal(run.factOpen, true);
assert.equal(iso(run.dateActualEnd), "2026-12-21 11:00");
assert.equal(run.progress, null); // 2 of 4 planned hours have passed, but no progress was entered
assert.equal(taskStatus(byName("Check"), today, now), "idle");
assert.equal(taskStatus(byName("Check"), today, U(2026, 12, 21, 12)), "overdue"); // overdue from the planned end time
assert.equal(taskStatus(byName("Prep"), today, now), "late"); // finished 15 minutes late
assert.equal(taskStatus(run, today, now), "progress");
// a date-only chart reads exactly as before
const plain = buildTasks([{ label: "x", plan: ["2026-09-07", "5d"], fact: ["2026-09-08"] }], U(2026, 9, 10));
assert.equal(plain[0].timed, false);
assert.equal(iso(plain[0].datePlannedEnd), "2026-09-11 00:00");
assert.equal(iso(plain[0].dateActualEnd), "2026-09-10 00:00");

assert.deepEqual(readTimeOptions({ timeStep: "30m", snap: "15m", workingHours: { start: "08:00", end: "18:00", breaks: [["12:00", "13:00"]], hideNonWorkingHours: true } }),
  { step: 30, snap: 15, work: { start: 480, end: 1080 }, breaks: [[720, 780]], nonWorking: "hide" });
assert.deepEqual(readTimeOptions({ timeStep: "7m", workingHours: { start: "18:00", end: "08:00" } }), {}); // invalid: ignored
assert.equal(readBlockOptions({ scale: "hour" }).scale, "hour");
assert.equal(readBlockOptions({ scale: "minute" }).scale, "day");
const markers = readMarkers(["2026-12-23 15:00 Witness", { date: "2026-12-22", label: "Day" }]);
assert.equal(markers[1].timed, true);
assert.equal(iso(markers[1].date), "2026-12-23 15:00");
console.log("model ok");

// ---- the hour axis ------------------------------------------------------------------------------------------------------
const flat = tasks.filter((x) => !x.hasChildren);
for (const nonWorking of ["normal", "shade", "hide"]) {
  const axis = makeAxis(flat, today, "hour", 7, undefined, [], { nonWorking, showBreaks: nonWorking !== "hide", now });
  assert.equal(iso(axis.start), "2026-12-21 00:00", nonWorking);
  assert.equal(iso(axis.end), "2026-12-24 00:00", nonWorking);
  // x is monotonic and time() undoes it for every visible instant
  let prev = -Infinity;
  for (let ms = +U(2026, 12, 21); ms < +U(2026, 12, 24); ms += 15 * MINUTE) {
    const x = axis.x(ms);
    assert.ok(x >= prev - 1e-9, `monotonic ${nonWorking} ${iso(ms)}`);
    prev = x;
    assert.equal(axis.x(axis.time(x)), x, `inverse ${nonWorking} ${iso(ms)}`);
    if (nonWorking !== "hide") assert.equal(axis.time(x), ms);
  }
  // time labels never crowd each other
  const labelled = axis.bottom.filter((c) => c.labelOK);
  for (let i = 1; i < labelled.length; i++) assert.ok(labelled[i].from - labelled[i - 1].from >= 34, `labels apart ${nonWorking}`);
  assert.equal(axis.top.length, 3);
  // bars: a 90-minute plan is 90 minutes of axis wherever it is
  const evalBar = barsFor(byName("Eval"), axis, "both", { progress: true }, today)[0];
  assert.equal(Math.round(evalBar.w), Math.round(1.5 * axis.pph));
  const nightBar = barsFor(byName("Endurance"), axis, "both", { progress: true }, today)[0];
  assert.equal(!!nightBar.squeezed, nonWorking === "hide", `overnight squeezed only when hidden (${nonWorking})`);
  if (nonWorking === "hide") {
    assert.equal(axis.width, 3 * 9 * axis.pph); // three days of 8:00-18:00 less the hidden lunch hour
    assert.ok(axis.seams.length >= 5);
    assert.equal(nightBar.w, 7 * axis.pph); // only the working hours of the night-spanning test are drawn
    // a seam position resolves to the next working morning (moving) or the evening before (an end handle)
    const seam = axis.seams.find((s) => s.kind === "day");
    assert.equal(iso(axis.time(seam.x)), "2026-12-22 08:00");
    assert.equal(iso(axis.time(seam.x, true)), "2026-12-21 18:00");
    // an all-night task in hidden hours still shows (minimum width)
    const night = buildTasks([{ label: "n", plan: ["2026-12-21 20:00", "2026-12-21 23:00"] }], today, null, [], 0, now);
    const nb = barsFor(night[0], axis, "planned", { progress: true }, today)[0];
    assert.ok(nb.w >= 5 && nb.squeezed);
  } else {
    assert.equal(axis.width, 3 * 24 * axis.pph);
    assert.ok(axis.offSpans.some((s) => s.kind === "break"));
    if (nonWorking === "shade") assert.ok(axis.offSpans.some((s) => s.kind === "night"));
    else assert.ok(!axis.offSpans.some((s) => s.kind === "night"));
  }
  const hdr = headerShapes(axis, 56);
  assert.ok(hdr.texts.some((x) => x.top && /12\/21/.test(x.text) || /21 Dec/.test(x.text)));
  assert.ok(hdr.texts.some((x) => !x.top && x.text === "8:00"));
  // each time label is centred on its tick, and the tick starts below the label
  for (const x of hdr.texts.filter((x) => !x.top)) {
    const at = x.anchor === "middle" ? x.x : x.anchor === "start" ? x.x - 2 : x.x + 2;
    if (x.anchor !== "start") assert.ok(hdr.lines.some((l) => l.x1 === at && l.y1 > x.y + 6 && l.y2 === 56), `tick under ${x.text}`);
    assert.ok([...axis.bottom, axis.endCell].some((c) => c.from === at && c.label === x.text));
    if (x.anchor === "middle") assert.ok(x.x - x.text.length * 3.6 >= 0 && x.x + x.text.length * 3.6 <= axis.width);
  }
  assert.ok(!hdr.lines.some((l) => l.y1 === 0 && l.y2 > 28), "day lines stop at the middle");
}
// the end of the axis is labelled, and nothing crowds it
{
  const day = (a, b, cfg) => makeAxis(buildTasks([{ label: "d", plan: [`2027-01-13 ${a}`, `2027-01-13 ${b}`] }], today, null, [], 0, now), today, "hour", 7, undefined, [], { nonWorking: "hide", now, ...cfg });
  const labels = (axis) => headerShapes(axis, 56).texts.filter((x) => !x.top).sort((p, q) => p.x - q.x);
  const pm = labels(day("13:00", "19:00", { work: { start: 780, end: 1140 }, breaks: [] }));
  assert.deepEqual(pm.map((x) => x.text), ["13:00", "14:00", "15:00", "16:00", "17:00", "18:00", "19:00"]);
  assert.equal(pm.at(-1).anchor, "end");
  assert.deepEqual(pm.map((x) => x.edge ?? ""), ["start", "", "", "", "", "", "end"], "only the two ends are coloured");
  // an end off the hour replaces the label right before it
  assert.deepEqual(labels(day("13:00", "18:30", { work: { start: 780, end: 1110 }, breaks: [] })).slice(-2).map((x) => x.text), ["17:00", "18:30"]);
  assert.equal(labels(day("13:00", "19:00", { nonWorking: "shade" })).at(-1).text, "24:00");
  // too short for two labels: the start stays
  assert.deepEqual(labels(day("13:00", "14:00", { work: { start: 780, end: 840 }, breaks: [] })).map((x) => x.text), ["13:00"]);
}
// an afternoon-only chart: the lunch break, the current time, markers and tasks before 13:00 stay off the name column
for (const kind of ["image", "print"]) {
  const at = U(2027, 1, 13, 9, 30);
  const rows = buildTasks([{ label: "Early", plan: ["2027-01-13 10:00", "2027-01-13 11:00"] }, { label: "Across", plan: ["2027-01-13 12:30", "2027-01-13 14:00"] }, { label: "Late", plan: ["2027-01-13 14:00", "2027-01-13 19:00"] }], U(2027, 1, 13), null, [], 0, at);
  const opts = { progress: true, hatch: true, markers: readMarkers(["2027-01-13 11:00 Early marker"]), time: { nonWorking: "hide", showBreaks: true, breaks: [[720, 780]], work: { start: 780, end: 1140 }, now: at } };
  const model = layoutChart({ tasks: rows, columns: [], scale: "hour", mode: "both", opts, today: U(2027, 1, 13), now: at, density: kind === "print" ? "print" : undefined, fit: kind === "print" ? { width: 1000, minTimeline: 360 } : null });
  assert.equal(model.axis.offSpans.length, 0, "the break is outside the axis");
  const svg = kind === "print" ? buildPrintPages(model, { orientation: "landscape", uid: "t" }).join("") : buildImageSvg(model, { theme: "light", uid: "t" }).svg;
  assert.ok(!svg.includes("#f59e0b") && !svg.includes("Early marker"), kind);
  assert.ok(!/<(?:rect|line)[^>]* x1?="-/.test(svg), `${kind}: nothing left of the axis`);
  assert.equal((svg.match(/<rect[^>]*rx="[^"]*" fill="#90b5d2"/g) ?? []).length >= 2, true, "the bars in view are drawn");
}
// tick interval
for (const step of [5, 10, 15, 30, 60]) {
  const axis = makeAxis(flat, today, "hour", 7, undefined, [], { step, now });
  assert.equal(axis.bottom[1].from - axis.bottom[0].from, 28, `tick width at ${step} min`);
  const labelled = axis.bottom.filter((c) => c.labelOK);
  for (let i = 1; i < labelled.length; i++) assert.ok(labelled[i].from - labelled[i - 1].from >= 34);
}
// days off disappear when compressed and asked to
const sat = (d) => d.getUTCDay() === 6 || d.getUTCDay() === 0;
const wk = buildTasks([{ label: "w", plan: ["2026-12-25 16:00", "2026-12-28 10:00"] }], today, null, [], 0, now);
const keepDays = makeAxis(wk, today, "hour", 7, undefined, [], { nonWorking: "hide", now, offDay: sat });
const dropDays = makeAxis(wk, today, "hour", 7, undefined, [], { nonWorking: "hide", hideOffDays: true, now, offDay: sat });
assert.equal(keepDays.top.length, 4);
assert.equal(dropDays.top.length, 2);
assert.equal(daySpans(keepDays, { saturday: true, sunday: true }).filter((d) => d.kind === "saturday").length, 1);
// a timed marker sits at its moment, a date-only one at the start of its day
const mAxis = makeAxis(flat, today, "hour", 7, undefined, [], { now });
const ms = markerShapes(mAxis, { markers });
assert.equal(ms[1].x, mAxis.x(U(2026, 12, 23, 15)));
// the other scales are untouched by all this
const dayAxis = makeAxis(plain, U(2026, 9, 10), "day");
assert.equal(dayAxis.ppd, 28);
const pb = barsFor(plain[0], dayAxis, "both", { progress: true }, U(2026, 9, 10));
assert.equal(pb[0].w, 5 * 28);
assert.equal(dayAxis.time(dayAxis.x(U(2026, 9, 9))), +U(2026, 9, 9));
console.log("hour axis ok");

// ---- writing YAML --------------------------------------------------------------------------------------------------------
const src = [
  "id: performance-test",
  "scale: hour",
  "timeStep: 30m",
  "workingHours:",
  '  start: "08:00"',
  '  end: "18:00"',
  "rows:",
  "  # day one",
  "  - label: Prep",
  '    plan: ["2026-12-21 08:30", "2026-12-21 10:00"]  # keep me',
  "    owner: Sato",
  "  - label: Check",
  '    plan: ["2026-12-21 10:00", 2h]',
].join("\n");
const canon = canonWithIds(parseYaml(src));
canon.rows[1].plan = [writeRange(canon.rows[1].plan[0], U(2026, 12, 21, 10, 30), +U(2026, 12, 21, 12, 30), true)];
const { text, exact } = patchSource(src, canon, parseYaml);
assert.ok(exact, "patched in place");
assert.ok(text.includes('    plan: ["2026-12-21 10:30", 2h]'), text);
assert.ok(text.includes('    plan: ["2026-12-21 08:30", "2026-12-21 10:00"]  # keep me'));
assert.ok(text.includes("  # day one") && text.includes("owner: Sato") && text.includes('  start: "08:00"'));
const back = buildTasks(parseYaml(text).rows, today, null, [], 0, now); // saved and read again
assert.equal(iso(back[1].datePlannedStart), "2026-12-21 10:30");
assert.equal(iso(back[1].datePlannedEnd), "2026-12-21 12:30");
const dumped = dumpYaml(canonicalDoc(parseYaml(src)));
assert.ok(dumped.includes('plan: ["2026-12-21 08:30", "2026-12-21 10:00"]'), dumped);
assert.ok(dumped.includes('start: "08:00"'), dumped);
assert.deepEqual(parseYaml(dumped).workingHours, { start: "08:00", end: "18:00" });
console.log("yaml ok");

// ---- table, export, print ------------------------------------------------------------------------------------------------
setLocale("ja");
const cols = buildColumns(tasks);
const col = (id) => cols.find((c) => c.id === id);
const env = { today, now };
assert.equal(cellText(col("planStart"), byName("Eval"), env), "2026/12/22 09:00");
assert.equal(cellText(col("planEnd"), byName("Eval"), env), "2026/12/22 10:30");
assert.equal(cellText(col("planDays"), byName("Eval"), env), "1時間30分");
assert.equal(cellText(col("variance"), byName("Prep"), env), "+15分");
assert.equal(cellText(col("planStart"), byName("Date only"), env), "2026/12/22"); // no time for date-only tasks
assert.equal(cellText(col("planDays"), byName("Date only"), env), "2日");
const optsH = { ...readBlockOptions({ scale: "hour" }), time: { nonWorking: "hide", now } };
for (const density of ["screen", "print"]) {
  const model = layoutChart({ tasks: flat, columns: cols.filter((c) => ["planStart", "planEnd"].includes(c.id)), scale: "hour", mode: "both", opts: optsH, today, now, density, fit: density === "print" ? { width: 1000, minTimeline: 360 } : null });
  assert.equal(model.axis.scale, "hour");
  if (density === "print") assert.ok(model.width <= 1000 + 1, "print fits the page width");
  const svg = density === "print" ? buildPrintPages(model, { orientation: "landscape", uid: "t" }).join("") : buildImageSvg(model, { theme: "light", uid: "t" }).svg;
  assert.ok(svg.includes('fill="#1d4ed8"') && svg.includes('fill="#c81e1e"'), `${density}: start and end times coloured`);
  assert.ok(svg.startsWith("<svg") && svg.includes("8:00") && svg.includes("stroke-dasharray"), density);
}
const csv = buildCsv(flat, cols.filter((c) => ["planStart", "planDays"].includes(c.id)), today, now);
assert.ok(csv.includes("2026-12-22 09:00") && csv.includes("1.5"), csv);
assert.equal(fmtTimeRange(U(2026, 12, 22, 13), U(2026, 12, 23, 10)), "12/22（火） 13:00 – 12/23（水） 10:00");
console.log("table and export ok");

// ---- templates --------------------------------------------------------------------------------------------------------
for (const lang of ["ja", "en"]) {
  setLocale(lang);
  const day = parseYaml(dayScheduleYaml(U(2026, 12, 21)));
  assert.equal(readBlockOptions(day).scale, "hour");
  const dt = buildTasks(day.rows, today, null, [], 0, now);
  assert.equal(dt.length, 6);
  assert.ok(dt.every((x) => x.timed && iso(x.datePlannedStart).startsWith("2026-12-21")));
  for (const n of [3, 5]) {
    const multi = parseYaml(daysScheduleYaml(U(2026, 12, 21), n));
    assert.equal(multi.rows.length, n, `${n} days`);
    assert.equal(readBlockOptions(multi).time.nonWorking, "hide");
    const mt = buildTasks(multi.rows, today, null, [], 0, now);
    assert.equal(iso(mt.at(-1).datePlannedStart).slice(0, 10), `2026-12-${21 + n - 1}`);
    assert.ok(mt.some((x) => x.name === tr("smp.endurance") && segStop(planSegsOf(x)[0]) - +x.datePlannedStart === 21 * HOUR)); // overnight
  }
  assert.equal(buildTasks(parseYaml(sampleYaml(today)).rows, today)[0].timed, false); // the plain sample stays date-only
}
assert.equal(factSegsOf(byName("Prep"))[0].timed, true);
console.log("time ok");
