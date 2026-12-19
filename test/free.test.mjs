// Enhanced: free time for finding a meeting slot (scale: hour, freeTime).
import assert from "node:assert/strict";
import { parseYaml } from "./yaml.mjs";
import { MINUTE, HOUR } from "../src/datetime.js";
import { buildTasks, readBlockOptions, readTimeOptions, normalizeYaml } from "../src/model.js";
import { makeAxis, freeSlots, DEFAULT_TIME } from "../src/timeline.js";
import { buildImageSvg, layoutChart } from "../src/export.js";
import { meetingYaml, FREE_CHOICES } from "../src/sample.js";
import { canonicalDoc, dumpYaml } from "../src/serialize.js";
import { setLocale, t as tr } from "../src/i18n.js";

const U = (y, m, d, h = 0, mi = 0) => new Date(Date.UTC(y, m - 1, d, h, mi));
const hm = (ms) => new Date(ms).toISOString().slice(5, 16).replace("T", " ");
const list = (slots) => slots.map((f) => `${hm(f.a)}-${hm(f.b).slice(6)}`);
const today = U(2026, 12, 18); // Friday
const weekend = (d) => d.getUTCDay() === 0 || d.getUTCDay() === 6;
const cfg = (extra = {}) => ({ ...DEFAULT_TIME, free: 60, offDay: weekend, ...extra });

// ---- YAML ---------------------------------------------------------------------------------------------------------------
assert.equal(readTimeOptions({ freeTime: "60m" }).free, 60);
assert.equal(readTimeOptions({ freeTime: "1h30m" }).free, 90);
assert.equal(readTimeOptions({ freeTime: 45 }).free, 45);
assert.equal(readTimeOptions({ freeTime: true }).free, 30);
assert.equal(readTimeOptions({ freeTime: false }).free, 0);
assert.equal(readTimeOptions({ freeTime: "off" }).free, 0);
assert.equal(readTimeOptions({ freeTime: "banana" }).free, undefined); // ignored
assert.equal(readTimeOptions({ freeTime: "2m" }).free, undefined); // too short to mean anything
assert.equal(readTimeOptions({}).free, undefined);
assert.equal(DEFAULT_TIME.free, 0); // off unless asked for

// ---- the slots ------------------------------------------------------------------------------------------------------
const rows = [
  { label: "Me", plan: [["2026-12-21 09:00", "1h"], ["2026-12-21 14:00", "2h"]] },
  { label: "A", plan: [["2026-12-21 08:00", "3h"]] },
  { label: "B", plan: ["2026-12-21 15:00", "1h"], fact: ["2026-12-21 16:00", "2026-12-21 16:20"] }, // actual work counts too
];
const tasks = buildTasks(rows, today, null, [], 0, U(2026, 12, 1));
const mon = [U(2026, 12, 21)];
// working hours 8-18, lunch 12-13: busy 8-11, 14-16:20
assert.deepEqual(list(freeSlots(tasks, mon, cfg())), ["12-21 11:00-12:00", "12-21 13:00-14:00", "12-21 16:20-18:00"]);
assert.deepEqual(list(freeSlots(tasks, mon, cfg({ free: 90 }))), ["12-21 16:20-18:00"]); // only long enough slots
assert.deepEqual(freeSlots(tasks, mon, cfg({ free: 0 })), []); // off
assert.deepEqual(list(freeSlots(tasks, mon, cfg({ breaks: [] }))), ["12-21 11:00-14:00", "12-21 16:20-18:00"]); // no lunch break
assert.deepEqual(list(freeSlots(tasks, mon, cfg({ work: { start: 9 * 60, end: 17 * 60 } }))), ["12-21 11:00-12:00", "12-21 13:00-14:00"]); // 16:20-17:00 is under an hour
// past time is not free: now 13:10 -> rounded up to the 15-minute snap, 13:15
assert.deepEqual(list(freeSlots(tasks, mon, cfg({ free: 30, now: U(2026, 12, 21, 13, 10) }))), ["12-21 13:15-14:00", "12-21 16:20-18:00"]);
assert.deepEqual(freeSlots(tasks, mon, cfg({ now: U(2026, 12, 22) })), []);
// days off have no free time; a day with no task is free all working day
assert.deepEqual(freeSlots(tasks, [U(2026, 12, 19), U(2026, 12, 20)], cfg()), []);
assert.deepEqual(list(freeSlots(tasks, [U(2026, 12, 22)], cfg())), ["12-22 08:00-12:00", "12-22 13:00-18:00"]);
// a parent's bar does not count (its children do); a date-only task fills its whole day
const nested = buildTasks([{ label: "Team", children: [{ label: "x", plan: ["2026-12-21 09:00", "1h"] }, { label: "y", plan: ["2026-12-21 16:00", "1h"] }] }, { label: "Off", plan: ["2026-12-22"] }], today);
assert.deepEqual(list(freeSlots(nested, [U(2026, 12, 21), U(2026, 12, 22)], cfg())), ["12-21 08:00-09:00", "12-21 10:00-12:00", "12-21 13:00-16:00", "12-21 17:00-18:00"]);

// ---- on the axis --------------------------------------------------------------------------------------------------
for (const nonWorking of ["normal", "shade", "hide"]) {
  const axis = makeAxis(tasks, today, "hour", 7, undefined, [], { ...cfg({ nonWorking }), now: U(2026, 12, 1) });
  assert.equal(axis.freeSpans.length, 3, nonWorking);
  for (const f of axis.freeSpans) {
    assert.equal(f.x, axis.x(f.a));
    assert.ok(Math.abs(f.w - (f.b - f.a) / HOUR * axis.pph) < 1e-6, "a free slot is never squeezed (it is in working hours)");
  }
}
// all tasks count, not only the rows drawn (a folded row still takes up time): `busy`
const shown = tasks.slice(0, 1);
assert.equal(makeAxis(shown, today, "hour", 7, undefined, [], { ...cfg(), now: U(2026, 12, 1) }).freeSpans.length, 4);
assert.equal(makeAxis(shown, today, "hour", 7, undefined, [], { ...cfg(), busy: tasks, now: U(2026, 12, 1) }).freeSpans.length, 3);
assert.equal(makeAxis(tasks, today, "hour", 7, undefined, [], { ...cfg({ free: 0 }), now: U(2026, 12, 1) }).freeSpans.length, 0);

// ---- exported images show it too -------------------------------------------------------------------------------------
{
  const opts = { ...readBlockOptions({ scale: "hour" }), time: { ...cfg(), now: U(2026, 12, 1) } };
  const model = layoutChart({ tasks, columns: [], opts, today, scale: "hour", mode: "both" });
  const { svg } = buildImageSvg(model);
  assert.equal((svg.match(/fill="#16a34a"/g) ?? []).length, 3);
}

// ---- the meeting template -----------------------------------------------------------------------------------------
for (const lang of ["ja", "en"]) {
  setLocale(lang);
  const doc = parseYaml(meetingYaml(today));
  assert.equal(doc.title, tr("smp.meetTitle"));
  assert.equal(doc.rows.length, 3);
  const o = readBlockOptions(doc);
  assert.equal(o.scale, "hour");
  assert.equal(o.time.free, 60);
  assert.equal(o.time.nonWorking, "hide");
  assert.equal(o.time.hideOffDays, true);
  const mt = buildTasks(doc.rows, today, null, [], 0, U(2026, 12, 1));
  assert.ok(mt.every((x) => x.timed && x.planSegs.length >= 3));
  // the next three weekdays after Friday 18th: Mon 21, Tue 22, Wed 23
  const days = [...new Set(mt.flatMap((x) => x.planSegs.map((s) => s.start.toISOString().slice(0, 10))))].sort();
  assert.deepEqual(days, ["2026-12-21", "2026-12-22", "2026-12-23"]);
  const free = freeSlots(mt, days.map((d) => new Date(`${d}T00:00:00Z`)), { ...DEFAULT_TIME, free: 60, offDay: weekend });
  assert.deepEqual(list(free), ["12-21 11:00-12:00", "12-21 13:00-14:00", "12-21 16:00-18:00", "12-22 15:00-16:00", "12-22 17:00-18:00", "12-23 08:00-09:00", "12-23 11:00-12:00"]);
  // round trip: freeTime survives a re-write of the YAML
  const again = parseYaml(normalizeYaml(dumpYaml(canonicalDoc(doc))));
  assert.equal(buildTasks(again.rows, today)[0].planSegs.length, 4);
  assert.equal(readTimeOptions(again).free, 60);
}
setLocale("en");
assert.deepEqual(FREE_CHOICES, [30, 60, 90, 120]);
console.log("free ok");
