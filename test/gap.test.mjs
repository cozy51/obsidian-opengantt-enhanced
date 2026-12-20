// Enhanced: a long empty stretch between the schedule and today is cut out of the time axis.
import assert from "node:assert/strict";
import { buildTasks } from "../src/model.js";
import { makeAxis, barsFor, daySpans, GAP_PX, DAY } from "../src/timeline.js";
import { setLocale, spanText } from "../src/i18n.js";

const today = new Date(Date.UTC(2026, 11, 20));
const tasks = buildTasks([
  { label: "a", plan: ["2025-01-06", "2025-01-20"] },
  { label: "b", plan: ["2025-02-03", "2025-03-28"], fact: ["2025-02-03", "2025-04-04"] },
], today);
const lastDate = Date.UTC(2025, 3, 4);

for (const sc of ["day", "week", "month", "year"]) {
  const plain = makeAxis(tasks, today, sc, 7);
  const ax = makeAxis(tasks, today, sc, 7, undefined, [], null, true);
  assert.equal(plain.gap, null, `${sc}: no cut unless asked`);
  assert.ok(ax.gap, `${sc}: cut`);
  assert.equal(ax.gap.side, "after");
  assert.equal(+ax.gap.edge, lastDate);
  assert.equal(ax.gap.w, GAP_PX);
  // the schedule is drawn exactly as without the cut, and today is still on the axis
  const [p] = barsFor(tasks[1], ax, "both", {}, today);
  const [q] = barsFor(tasks[1], plain, "both", {}, today);
  assert.ok(Math.abs(p.x - q.x) < 1e-6 && Math.abs(p.w - q.w) < 1e-6);
  assert.ok(ax.width < plain.width);
  assert.ok(ax.todayX > ax.gap.x + ax.gap.w && ax.todayX < ax.width);
  // the band lies between the schedule's end and today
  assert.ok(ax.gap.x >= ax.x(new Date(lastDate)));
  assert.ok(+ax.gap.b <= +today && +ax.gap.a > lastDate);
  // x and time are inverses on both sides of the cut and inside it
  for (const d of [Date.UTC(2025, 1, 1), +ax.gap.a + (ax.gap.b - ax.gap.a) / 3, +today]) assert.ok(Math.abs(ax.time(ax.x(d)) - d) < 1000, `${sc}: inverse`);
  // header cells never overlap the band
  for (const c of [...ax.bottom, ...ax.top]) assert.ok(c.to <= ax.gap.x + 1e-6 || c.from >= ax.gap.x + ax.gap.w - 1e-6, `${sc}: cell over the cut`);
  // drawn days + the band = the width
  assert.ok(Math.abs(ax.spanDays * ax.ppd + GAP_PX - ax.width) < 1e-6);
}

// no shaded days inside the band
const dax = makeAxis(tasks, today, "day", 7, undefined, [], null, true);
for (const d of daySpans(dax, { saturday: true, sunday: true })) assert.ok(!dax.inGap(d.date));

// a short stretch is not cut; nor is a chart that contains today
const near = buildTasks([{ label: "a", plan: ["2026-11-20", "2026-12-05"] }], today);
assert.equal(makeAxis(near, today, "month", 7, undefined, [], null, true).gap, null);
const around = buildTasks([{ label: "a", plan: ["2025-01-01", "2027-12-31"] }], today);
assert.equal(makeAxis(around, today, "day", 7, undefined, [], null, true).gap, null);

// a chart far in the future: the cut is before the schedule
const future = buildTasks([{ label: "a", plan: ["2028-04-01", "2028-05-01"] }], today);
const fax = makeAxis(future, today, "week", 7, undefined, [], null, true);
assert.equal(fax.gap.side, "before");
assert.ok(fax.todayX < fax.gap.x);

setLocale("ja");
assert.equal(spanText(new Date(lastDate), today), "1年8か月");
assert.equal(spanText(Date.UTC(2026, 0, 31), Date.UTC(2026, 2, 1)), "1か月");
assert.equal(spanText(Date.UTC(2026, 0, 1), Date.UTC(2026, 0, 13)), "12日");
assert.equal(spanText(Date.UTC(2024, 0, 1), Date.UTC(2026, 0, 1)), "2年");
setLocale("en");
assert.equal(spanText(new Date(lastDate), today), "1 yr 8 mo");
console.log("gap ok");
