// Pure time-axis and bar geometry. No DOM, so it can be tested in Node.
// One function (axis.x) maps a date to a pixel position; planned bars, actual bars
// and the today line ALL go through it, so they can never disagree.

import { planSegsOf, factSegsOf } from "./model.js";
import { fmtDate, spanText, t as tr } from "./i18n.js";
import { segStop, dayOf, workIntervals, HOUR, MINUTE } from "./datetime.js";
import { barLanes, taskAlerts } from "./lanes.js";

export const DAY = 86400000;
export const PPD = { day: 28, week: 9, month: 3, year: 0.9 }; // pixels per day for each scale
// Enhanced hour scale: one tick of the chosen step is TICK_PX wide (30 min -> 56 px an hour).
export const TICK_PX = 28;
export const DEFAULT_TIME = { step: 30, snap: 15, work: { start: 480, end: 1080 }, breaks: [[720, 780]], nonWorking: "shade", showBreaks: true, hideOffDays: false, free: 0 };

const utc = (y, m, d) => new Date(Date.UTC(y, m, d));
const addDays = (d, n) => new Date(+d + n * DAY);

export function startOfUnit(d, scale) {
  if (scale === "week") return addDays(d, -((d.getUTCDay() + 6) % 7)); // Monday
  if (scale === "month") return utc(d.getUTCFullYear(), d.getUTCMonth(), 1);
  if (scale === "year") return utc(d.getUTCFullYear(), 0, 1);
  return d;
}

export function nextUnit(d, scale) {
  if (scale === "week") return addDays(d, 7);
  if (scale === "month") return utc(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  if (scale === "year") return utc(d.getUTCFullYear() + 1, 0, 1);
  return addDays(d, 1);
}

// Enhanced: a long empty stretch between the schedule and today (an old chart, or one far in the future) is cut out of
// the axis and drawn as a narrow band GAP_PX wide, so the schedule keeps its room and today stays in view. Only when the
// stretch would be at least GAP_MIN_PX wide at the current zoom. Purely visual: no date is changed by it.
export const GAP_PX = 88;
export const GAP_MIN_PX = 240;
const SIDE_PX = 64;
// The gap is cut at boundaries of this unit (a year cell may be cut part-way, at a month boundary).
const GAP_UNIT = { day: "day", week: "week", month: "month", year: "month" };

// Where the empty stretch is, as [a, b) (unit boundaries), or null. `sched` holds the schedule's own dates.
export function emptyStretch(sched, today, scale, padding, ppd) {
  if (!sched.length || !today) return null;
  const u = GAP_UNIT[scale] ?? "day";
  const smin = Math.min(...sched);
  const smax = Math.max(...sched);
  // keep at least SIDE_PX of time on each side of the band, so a year cut part-way still has room for its label
  const pad = Math.max(padding, Math.ceil(SIDE_PX / ppd));
  let a;
  let b;
  let side;
  let edge;
  if (+today > smax) { a = nextUnit(startOfUnit(addDays(new Date(smax), pad), u), u); b = startOfUnit(addDays(today, -pad), u); side = "after"; edge = new Date(smax); }
  else if (+today < smin) { a = nextUnit(startOfUnit(addDays(today, pad), u), u); b = startOfUnit(addDays(new Date(smin), -pad), u); side = "before"; edge = new Date(smin); }
  else return null;
  if (((+b - +a) / DAY) * ppd < GAP_MIN_PX) return null;
  return { a, b, side, edge };
}

// `ppdOverride` replaces the scale's pixels-per-day (print fits a long chart onto one page width); on the hour scale it
// is pixels per HOUR. `extra` is a list of dates the axis must also cover (marker dates). `time` holds the hour scale's
// settings (see DEFAULT_TIME, plus `now` and `offDay(date)`). `collapseGap` (Enhanced) cuts out a long empty stretch
// between the schedule and today (see emptyStretch); the axis then has `gap: { x, w, a, b, side, edge }`.
//
// Every axis has x(date) -> px and its inverse time(px) -> ms, so drawing and dragging always agree.
export function makeAxis(tasks, today, scale = "day", padding = 7, ppdOverride, extra = [], timeOpts = null, collapseGap = false) {
  if (scale === "hour") return hourAxis(tasks, today, ppdOverride, extra, timeOpts ?? {});
  const sched = extra.filter(Boolean).map(Number);
  for (const t of tasks) {
    for (const d of [t.datePlannedStart, t.datePlannedEnd, t.dateActualStart, t.dateActualEnd]) if (d) sched.push(+d);
  }
  const dates = [+today, ...sched];
  const min = new Date(Math.min(...dates));
  const max = new Date(Math.max(...dates));
  const start = startOfUnit(addDays(min, -padding), scale);
  const end = nextUnit(startOfUnit(addDays(max, padding), scale), scale); // exclusive
  const ppd = ppdOverride > 0 ? ppdOverride : PPD[scale] ?? PPD.day;
  const cut = collapseGap ? emptyStretch(sched, today, scale, padding, ppd) : null;
  const k = ppd / DAY; // px per ms
  const gx = cut ? (+cut.a - +start) * k : 0;
  const gLen = cut ? +cut.b - +cut.a : 0;
  const x = (d) => {
    const t = +d;
    if (!cut || t <= +cut.a) return (t - +start) * k;
    if (t >= +cut.b) return gx + GAP_PX + (t - +cut.b) * k;
    return gx + ((t - +cut.a) / gLen) * GAP_PX; // inside the cut: squeezed into the band
  };
  const time = (px) => {
    if (!cut || px <= gx) return +start + px / k;
    if (px >= gx + GAP_PX) return +cut.b + (px - gx - GAP_PX) / k;
    return +cut.a + ((px - gx) / GAP_PX) * gLen;
  };
  // The drawn stretches of time; a header cell that runs into the cut is clipped to them.
  const pieces = cut ? [[+start, +cut.a], [+cut.b, +end]] : [[+start, +end]];
  const clip = (u, n, make) => {
    const out = [];
    for (const [pa, pb] of pieces) {
      const a = Math.max(+u, pa);
      const b = Math.min(+n, pb);
      if (b > a) out.push({ from: x(a), to: x(b), ...make(), clipped: a !== +u || b !== +n });
    }
    return out;
  };

  const bottom = [];
  for (let u = start; u < end; u = nextUnit(u, scale)) {
    const n = nextUnit(u, scale);
    let label;
    if (scale === "day") label = fmtDate(u, "d");
    else if (scale === "week") label = fmtDate(u, "md");
    else if (scale === "month") label = fmtDate(u, "month");
    else label = fmtDate(u, "year");
    // Shorter labels to fall back on when a cell is too narrow (used by print, which squeezes the axis).
    const alts = scale === "week" ? [fmtDate(u, "d")] : scale === "month" ? [fmtDate(u, "monthShort")] : scale === "year" ? [fmtDate(u, "yearShort")] : [];
    bottom.push(...clip(u, n, () => ({ label, alts, date: u })));
  }

  const top = [];
  if (scale === "day" || scale === "week") {
    for (let u = utc(start.getUTCFullYear(), start.getUTCMonth(), 1); u < end; u = utc(u.getUTCFullYear(), u.getUTCMonth() + 1, 1)) {
      const n = utc(u.getUTCFullYear(), u.getUTCMonth() + 1, 1);
      top.push(...clip(u, n, () => ({ label: fmtDate(u, "ym"), alts: [fmtDate(u, "ymShort"), fmtDate(u, "month")] })));
    }
  } else if (scale === "month") {
    for (let u = utc(start.getUTCFullYear(), 0, 1); u < end; u = utc(u.getUTCFullYear() + 1, 0, 1)) {
      const n = utc(u.getUTCFullYear() + 1, 0, 1);
      top.push(...clip(u, n, () => ({ label: fmtDate(u, "year"), alts: [fmtDate(u, "yearShort")] })));
    }
  }
  const gap = cut ? { x: gx, w: GAP_PX, a: cut.a, b: cut.b, side: cut.side, edge: cut.edge } : null;
  // spanDays: the days actually drawn at `ppd` (what "fit all" divides the room by, after the gap's fixed width).
  const spanDays = (+end - +start - gLen) / DAY;
  const inGap = (d) => !!cut && +d >= +cut.a && +d < +cut.b;
  return { start, end, scale, ppd, width: x(end), x, time, bottom, top, gap, inGap, spanDays, todayX: x(today) + ppd / 2 };
}

// Enhanced: the words for a cut-out stretch (see makeAxis): `dur` how long from the schedule's edge to today, `head` the
// word under it in the header, `body` the sentence down the band, `tip` which dates were left out.
export function gapLabels(gap, today) {
  const dur = spanText(gap.edge, today);
  const after = gap.side === "after";
  return {
    dur,
    head: tr(after ? "gap.headAfter" : "gap.headBefore"),
    body: tr(after ? "gap.bodyAfter" : "gap.bodyBefore", { d: dur, date: fmtDate(gap.edge, "ymd") }),
    tip: tr("gap.tip", { from: fmtDate(gap.a, "ymd"), to: fmtDate(new Date(+gap.b - DAY), "ymd") }),
  };
}

// A vertical zigzag (the "cut here" mark) from y0 to y1 at x.
export function zigzagPath(x, y0, y1, amp = 3, step = 8) {
  let d = `M${x},${y0}`;
  let side = 1;
  for (let y = y0 + step / 2; y < y1; y += step / 2) { d += ` L${x + amp * side},${y}`; side = -side; }
  return `${d} L${x},${y1}`;
}

// The first instant and the last end instant of a task's ranges.
function taskSpanPoints(t, out) {
  for (const s of [...planSegsOf(t), ...factSegsOf(t)]) {
    out.push(+s.start);
    out.push(Math.max(+s.start, segStop(s))); // an open range not started yet runs to its start, not back to now
  }
}

// Label every `period` minutes, the smallest period at which labels are at least `minPx` apart.
function labelPeriod(step, pph, minPx = 40) {
  const periods = [5, 10, 15, 20, 30, 60, 120, 180, 240, 360, 720, 1440].filter((p) => p >= step && p % step === 0);
  return periods.find((p) => (p / 60) * pph >= minPx) ?? 1440;
}
const clockLabel = (t) => { const d = new Date(t); return `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, "0")}`; };

// ---- Enhanced: the hour scale ------------------------------------------------------------------------------------------
// The axis is a list of visible windows [{ a, b, x0 }] (absolute ms, px). Normally each day is one window of 24 hours.
// With non-working time hidden, each day keeps only its working hours (minus hidden breaks), and days off may vanish:
// time inside a gap maps to the edge where the gap was cut out, so a bar over hidden time still shows (squeezed), and
// time(px) gives back a real instant for any position. Hiding is purely visual: no date is changed by it.
function hourAxis(tasks, today, ppdOverride, extra, opt) {
  const cfg = { ...DEFAULT_TIME, ...Object.fromEntries(Object.entries(opt).filter(([, v]) => v !== undefined)) };
  const now = +(opt.now ?? today);
  const offDay = opt.offDay ?? null;
  const step = cfg.step;
  const pph = ppdOverride > 0 ? ppdOverride : (TICK_PX * 60) / step;
  const k = pph / HOUR; // px per ms

  const pts = [];
  for (const t of tasks) taskSpanPoints(t, pts);
  for (const d of extra) if (d) pts.push(+d);
  if (!pts.length) pts.push(now);
  let first = +dayOf(Math.min(...pts));
  let last = +dayOf(Math.max(...pts) - 1) + DAY; // exclusive
  if (last <= first) last = first + DAY;
  // The axis covers the schedule's own days only: "now" on another day does not stretch it (see `nowInside`).
  const hide = cfg.nonWorking === "hide";
  const workFor = { start: cfg.work.start, end: cfg.work.end, breaks: cfg.showBreaks ? [] : cfg.breaks };

  const windows = [];
  let x0 = 0;
  const days = [];
  for (let d = first; d < last; d += DAY) {
    const date = new Date(d);
    const parts = hide ? workIntervals(date, workFor, cfg.hideOffDays ? offDay : null) : [[d, d + DAY]];
    if (!parts.length) continue;
    const from = x0;
    for (const [a, b] of parts) {
      windows.push({ a, b, x0 });
      x0 += (b - a) * k;
    }
    days.push({ date, from, to: x0, a: parts[0][0], b: parts[parts.length - 1][1] });
  }
  if (!windows.length) { windows.push({ a: first, b: first + DAY, x0: 0 }); x0 = DAY * k; days.push({ date: new Date(first), from: 0, to: x0, a: first, b: first + DAY }); }
  const width = x0;

  const find = (t) => { // last window starting at or before t
    let lo = 0;
    let hi = windows.length - 1;
    if (t < windows[0].a) return -1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (windows[mid].a <= t) lo = mid; else hi = mid - 1; }
    return lo;
  };
  const x = (d) => {
    const t = +d;
    const i = find(t);
    if (i < 0) return (t - windows[0].a) * k;
    const w = windows[i];
    if (t <= w.b || i === windows.length - 1) return w.x0 + (t - w.a) * k;
    return w.x0 + (w.b - w.a) * k; // in a hidden gap: the cut
  };
  // At a seam one position is two instants (18:00 and the next 08:00): the later one, unless `preferEnd` (an end handle).
  const time = (px, preferEnd = false) => {
    if (px <= 0) return windows[0].a + px / k;
    for (let i = 0; i < windows.length; i++) {
      const w = windows[i];
      const end = w.x0 + (w.b - w.a) * k;
      if (px < end - 1e-6) return w.a + (px - w.x0) / k;
      if (px <= end + 1e-6) return preferEnd || i === windows.length - 1 ? w.b : windows[i + 1].a;
    }
    const w = windows[windows.length - 1];
    return w.b + (px - (w.x0 + (w.b - w.a) * k)) / k;
  };
  // Is any of [a, b) hidden? (a squeezed bar is drawn differently)
  const hiddenIn = (a, b) => hide && b > a && Math.abs((x(b) - x(a)) - (b - a) * k) > 0.5;

  // Ticks every `step`, labelled every `period` (never closer than ~40 px).
  const stepMs = step * MINUTE;
  const period = labelPeriod(step, pph);
  const bottom = [];
  for (const w of windows) {
    // a window may start off the step grid (a break ending at 12:45 with 30-minute ticks): its first cell is shorter
    for (let t = w.a; t < w.b; t = Math.floor(t / stepMs) * stepMs + stepMs) {
      const n = Math.min(Math.floor(t / stepMs) * stepMs + stepMs, w.b);
      bottom.push({ from: x(t), to: x(n), label: "", alts: [], date: new Date(t), anchor: "start" });
    }
  }
  let lastLabelX = -Infinity;
  for (const c of bottom) {
    const mins = Math.round((+c.date - +dayOf(c.date)) / MINUTE);
    const windowStart = windows.some((w) => w.a === +c.date);
    if ((mins % period === 0 || windowStart) && c.from - lastLabelX >= 34) {
      c.label = clockLabel(+c.date);
      c.labelOK = true;
      lastLabelX = c.from;
    }
  }
  // The end of the axis is labelled too ("19:00", midnight as "24:00"), just inside the right edge. A label too close to
  // it gives way, except the very first one: on an axis too short for both, the start wins.
  let endCell = null;
  if (bottom.length && width - bottom[0].from >= 72) {
    const end = windows[windows.length - 1].b;
    const label = clockLabel(end);
    endCell = { from: width, to: width, label: label === "0:00" ? "24:00" : label, alts: [], date: new Date(end), labelOK: true };
    for (let i = bottom.length - 1; i > 0 && width - bottom[i].from < 52; i--) { bottom[i].label = ""; bottom[i].labelOK = false; }
  }
  // The line at a cell's right edge is a major one when the next cell carries a label.
  bottom.forEach((c, i) => { c.minor = !!bottom[i + 1] && !bottom[i + 1].labelOK; });
  // A long day repeats its date every 6 hours (at least ~320 px apart), so a date is always in view while scrolling.
  const top = days.map((d) => {
    const repeats = [];
    let lastX = d.from;
    for (let t = +d.date + 6 * HOUR; t < +d.date + DAY; t += 6 * HOUR) {
      const px = x(t);
      if (px > d.from + 1 && px < d.to - 160 && px - lastX >= 320 && windows.some((w) => t >= w.a && t < w.b)) { repeats.push(px); lastX = px; }
    }
    return { from: d.from, to: d.to, label: fmtDate(d.date, "mdw"), alts: [fmtDate(d.date, "md"), fmtDate(d.date, "d")], date: d.date, day: true, repeats };
  });

  // Where time was cut out (hidden nights, days off, breaks): drawn as a seam so nobody mistakes it for continuous time.
  const seams = [];
  for (let i = 1; i < windows.length; i++) {
    if (windows[i].a !== windows[i - 1].b) seams.push({ x: windows[i].x0, kind: +dayOf(windows[i].a) === +dayOf(windows[i - 1].a) ? "break" : "day", from: windows[i - 1].b, to: windows[i].a });
  }
  // Shaded non-working time: nights (shade mode), breaks (when shown) and whole days off.
  const offSpans = [];
  // (kept to the axis: a lunch break before the first visible hour would land on the names in an exported image)
  const onAxis = (t) => Math.min(width, Math.max(0, x(t)));
  const shadeSpan = (a, b, kind) => { if (b > a) { const xa = onAxis(a); const xb = onAxis(b); if (xb - xa > 0.5) offSpans.push({ x: xa, w: xb - xa, kind }); } };
  for (const d of days) {
    const base = +d.date;
    if (!hide && offDay?.(d.date)) continue; // whole days off are shaded by the day colours
    if (cfg.nonWorking === "shade" && !hide) {
      shadeSpan(base, base + cfg.work.start * MINUTE, "night");
      shadeSpan(base + cfg.work.end * MINUTE, base + DAY, "night");
    }
    if (cfg.showBreaks) for (const [a, b] of cfg.breaks) shadeSpan(base + a * MINUTE, base + b * MINUTE, "break");
  }

  // Free time (for finding a meeting slot): drawn wherever it is on the axis.
  const freeSpans = freeSlots(cfg.busy ?? tasks, days.map((d) => d.date), cfg)
    .map((f) => ({ ...f, x: x(f.a), w: x(f.b) - x(f.a) }))
    .filter((f) => f.w > 0.5);

  return {
    start: new Date(first), end: new Date(last), scale: "hour", ppd: pph * 24, pph, step, snap: cfg.snap, width, x, time, hiddenIn,
    bottom, endCell, top, days, seams, offSpans, freeSpans, windows, todayX: x(now), now: new Date(now), nowInside: now >= first && now < last, config: cfg,
  };
}

// Enhanced: free time, for finding a slot for a meeting. Working hours (less the breaks and days off) on the given
// days that no task takes up, at least `cfg.free` minutes long and not already past (`cfg.now`, rounded up to the
// snap). Every task without children counts, plan and actual alike; a date-only range takes up its whole days.
// Returns [{ a, b }] (ms, wall-clock UTC), in time order. `cfg.free` 0 (or unset) means none.
export function freeSlots(tasks, days, cfg) {
  const min = Number(cfg?.free) || 0;
  if (!(min > 0) || !cfg.work) return [];
  const busy = [];
  for (const t of tasks) {
    if (t.hasChildren) continue;
    for (const s of [...planSegsOf(t), ...factSegsOf(t)]) {
      const a = +s.start;
      const b = segStop(s);
      if (Number.isFinite(a) && b > a) busy.push([a, b]);
    }
  }
  busy.sort((p, q) => p[0] - q[0]);
  const snap = Math.max(1, cfg.snap || 1) * MINUTE;
  const now = cfg.now != null ? Math.ceil(+cfg.now / snap) * snap : -Infinity;
  const out = [];
  const keep = (a, b) => { if (b - a >= min * MINUTE) out.push({ a, b }); };
  for (const day of days) {
    for (const [wa, b] of workIntervals(day, { start: cfg.work.start, end: cfg.work.end, breaks: cfg.breaks ?? [] }, cfg.offDay ?? null)) {
      let cur = Math.max(wa, now);
      for (const [x, y] of busy) {
        if (cur >= b || x >= b) break;
        if (y <= cur) continue;
        if (x > cur) keep(cur, x);
        cur = Math.max(cur, y);
      }
      if (cur < b) keep(cur, b);
    }
  }
  return out;
}

// ---- Markers, weekends and colours ----------------------------------------------------------

export const markerDates = (opts) => (opts?.markers ?? []).map((m) => m.date);

// Vertical marker lines: x is the middle of the marked day's column, the same convention as the today line.
export function markerShapes(axis, opts) {
  // Enhanced: a timed marker sits at its moment; on the hour scale a date-only marker sits at the start of its day.
  return (opts?.markers ?? []).map((m) => ({ x: axis.x(m.date) + (m.timed || axis.scale === "hour" ? 0 : axis.ppd / 2), label: m.label, date: m.date }));
}

// Shaded Saturday + Sunday blocks as [{ x, w }]. Only the day scale shows them (other scales are too coarse).
export function weekendSpans(axis, opts) {
  if (!opts?.weekends || axis.scale !== "day") return [];
  const out = [];
  for (let d = axis.start; d < axis.end; d = new Date(+d + DAY)) {
    const dow = d.getUTCDay();
    if ((dow !== 0 && dow !== 6) || axis.inGap?.(d)) continue;
    const x = axis.x(d);
    const last = out[out.length - 1];
    if (last && Math.abs(last.x + last.w - x) < 1e-6) last.w += axis.ppd;
    else out.push({ x, w: axis.ppd });
  }
  return out;
}

// Enhanced: one shaded column per Saturday, Sunday, public holiday and company holiday, as [{ x, w, kind, name, date }].
// Day and week scales only (a day is at least 9px wide there). Purely visual: nothing else reads it.
export function daySpans(axis, { saturday = true, sunday = true, holidays = null } = {}) {
  if (axis.scale === "hour") {
    const out = [];
    for (const d of axis.days) {
      const dow = d.date.getUTCDay();
      const hol = holidays?.get(d.date.toISOString().slice(0, 10));
      let kind = null;
      if (hol) kind = hol.kind === "company" ? "company" : "holiday";
      else if (dow === 0 && sunday) kind = "sunday";
      else if (dow === 6 && saturday) kind = "saturday";
      if (kind) out.push({ x: d.from, w: d.to - d.from, kind, name: hol?.name ?? "", date: d.date });
    }
    return out;
  }
  if (axis.scale !== "day" && axis.scale !== "week") return [];
  const out = [];
  for (let d = axis.start; d < axis.end; d = new Date(+d + DAY)) {
    if (axis.inGap?.(d)) continue;
    const dow = d.getUTCDay();
    const hol = holidays?.get(d.toISOString().slice(0, 10));
    let kind = null;
    if (hol) kind = hol.kind === "company" ? "company" : "holiday";
    else if (dow === 0 && sunday) kind = "sunday";
    else if (dow === 6 && saturday) kind = "saturday";
    if (kind) out.push({ x: axis.x(d), w: axis.ppd, kind, name: hol?.name ?? "", date: d });
  }
  return out;
}

// Which colour the task's name takes (matches the legend's "Task text").
// Enhanced: a task whose plan ends at a time of day is overdue from that moment (`now`), not from the next day.
export function taskStatus(t, today, now = today) {
  if (t.dateActualStart && !t.factOpen) {
    if (t.planStop != null && t.factStop != null) return t.factStop > t.planStop ? "late" : "done";
    return t.datePlannedEnd && t.dateActualEnd > t.datePlannedEnd ? "late" : "done";
  }
  if (t.datePlannedEnd && (t.planEndTimed ? +now >= t.planStop : today > t.datePlannedEnd)) return "overdue";
  return t.dateActualStart ? "progress" : "idle";
}

const MIN_W = 5;

// Bars for one task: [{ kind: "plan" | "actual", x, w }]. Inclusive end dates (a timed range ends at its exact instant).
// A task with several planned or actual ranges gets one bar per range. `mode`: see lanes.js.
// `squeezed`: part of the bar is non-working time hidden by the hour scale.
export function barsFor(t, axis, mode, opts, today) {
  const out = [];
  const box = (x, end) => ({ x, w: Math.max(MIN_W, end - x) });
  const span = (a, stop, timed) => {
    const b = box(axis.x(a), axis.x(stop));
    return timed && axis.hiddenIn?.(+a, +stop) ? { ...b, squeezed: true } : b;
  };
  if (mode !== "actual") {
    planSegsOf(t).forEach((s, seg) => out.push({ kind: "plan", seg, timed: !!s.timed, ...span(s.start, segStop(s), !!s.timed) }));
  }
  if (mode !== "planned") {
    factSegsOf(t).forEach((s, seg) => {
      let geo;
      if (s.timed) geo = span(s.start, s.open ? Math.max(+s.end, +s.start) : +s.end, true);
      // Started, not finished: up to the "now" line (only on screen; the note keeps its empty end date).
      else if (s.open && today >= s.start) geo = box(axis.x(s.start), axis.todayX);
      else geo = span(s.start, (s.open ? +s.start : +s.end) + DAY, false);
      out.push({ kind: "actual", seg, fact: true, open: !!s.open, timed: !!s.timed, ...geo });
    });
  }
  return out;
}

// ---- Shared geometry for the live chart and the print/export renderer -----------------------
// Both draw from these lists, so a printed chart can never disagree with the on-screen one.

// Two-tier time header: lines and labels, in header-local coordinates.
// On the hour scale the chart's first and last times carry `edge` ("start" / "end"), drawn in their own colours.
// `pick(cell, isTop)` chooses the label for a cell (or null for none). The default keeps a cell's full label
// only if the cell is wide enough (70px top, 22px bottom), which is what the on-screen chart uses. Print passes
// its own picker that measures text and falls back to the shorter `alts` labels.
export function headerShapes(axis, headH, pick) {
  const hour = axis.scale === "hour";
  // Hour scale: a day label falls back to shorter forms; a time label is kept wherever the axis placed one.
  const fits = (text, w) => String(text).length * 7 + 10 <= w;
  const choose = pick ?? ((c, isTop) => {
    if (hour && isTop) return [c.label, ...c.alts].find((l) => fits(l, c.to - c.from)) ?? null;
    if (hour) return c.labelOK ? c.label : null;
    // a cell cut short by a cut-out stretch takes the longest label that fits, or none
    if (c.clipped) return [c.label, ...c.alts].find((l) => fits(l, c.to - c.from)) ?? null;
    return c.to - c.from >= (isTop ? 70 : 22) ? c.label : null;
  });
  const tier = headH / 2;
  const lines = [];
  const texts = [];
  // Hour scale: a time label is centred on its tick, and the tick runs from under the label to the bottom
  // (the day line stops at the middle so it never crosses the "0:00" under it).
  const dayEnds = new Set(hour ? axis.top.map((t) => Math.round(t.to * 100)) : []);
  for (const t of axis.top) {
    lines.push({ x1: t.to, x2: t.to, y1: 0, y2: tier, day: hour });
    const label = choose(t, true);
    if (label) texts.push({ x: t.from + 8, y: tier / 2, text: label, anchor: "start", top: true, date: t.date });
    if (label) for (const rx of t.repeats ?? []) texts.push({ x: rx + 8, y: tier / 2, text: label, anchor: "start", top: true, date: t.date, repeat: true });
  }
  lines.push({ x1: 0, x2: axis.width, y1: tier, y2: tier });
  const first = axis.bottom[0];
  if (hour && first?.labelOK) lines.push({ x1: first.from, x2: first.from, y1: tier + tier * 0.66, y2: headH, tick: true });
  const endLabel = axis.endCell && choose(axis.endCell, false);
  if (endLabel) texts.push({ x: axis.width - 2, y: tier + tier * 0.34, text: endLabel, anchor: "end", top: false, edge: "end" });
  for (const b of axis.bottom) {
    const y1 = hour ? tier + tier * (b.minor ? 0.82 : 0.66) : b.minor ? tier + tier * 0.55 : tier;
    lines.push({ x1: b.to, x2: b.to, y1, y2: headH, minor: !!b.minor, tick: hour, day: hour && dayEnds.has(Math.round(b.to * 100)) });
    const label = choose(b, false);
    if (label && hour) {
      // centred on the tick; at the chart's two ends, kept inside so it isn't cut in half
      const half = String(label).length * 3.6;
      const anchor = b.from - half < 0 ? "start" : b.from + half > axis.width ? "end" : "middle";
      texts.push({ x: anchor === "start" ? b.from + 2 : anchor === "end" ? b.from - 2 : b.from, y: tier + tier * 0.34, text: label, anchor, top: false, ...(b === first ? { edge: "start" } : {}) });
    } else if (label) texts.push(b.anchor === "start"
      ? { x: b.from + 3, y: tier + tier / 2, text: label, anchor: "start", top: false }
      : { x: (b.from + b.to) / 2, y: tier + tier / 2, text: label, anchor: "middle", top: false });
  }
  return { lines, texts, tier };
}

// Progress as a number: at most this size (px), smaller in a thin bar, never below MIN.
const PCT_PX = 11;
const PCT_MIN_PX = 8;
export const ALERT_W = 12; // the warning icon
const ALERT_GAP = 2;

// Every bar for a list of rows, in row-relative coordinates: `row` is the index into `tasks`, `y` is measured from the
// top of that row. Besides its box a bar can carry
//   fill    px from its left edge filled with the progress colour (a share of the bar's length, not a date)
//   label   the progress number { text, x, y, w, px, inside }: in the middle of the bar, or beside it when it is too short
//   alert   "delay" | "overdue": outlined in the warning colour; the first such bar also has iconX, iconY
// A task with progress but no actual dates has no actual bar; it gets a { kind: "note" } entry holding only the label.
export function bodyBars(tasks, axis, mode, opts, today, { rowH, barTop, radius = null, barH = rowH - barTop * 2, planH, actualH, gap, now = today }) {
  const out = [];
  const lanes = barLanes(mode, { rowH, barH, planH, actualH, gap });
  const showPct = opts.progress && opts.progressText !== false;
  tasks.forEach((t, row) => {
    const pct = opts.progress ? t.progress : null;
    const mine = barsFor(t, axis, mode, opts, today).map((b) => {
      const lane = lanes[b.kind];
      return { row, id: t.id, kind: b.kind, seg: b.seg, fact: !!b.fact, open: !!b.open, timed: !!b.timed, squeezed: !!b.squeezed, color: t.color ?? null, x: b.x, y: lane.y, w: b.w, h: lane.h, rx: Math.min(radius ?? 5, lane.h / 2) };
    });
    const facts = mine.filter((b) => b.fact);

    // Warnings: on the actual bars, or on the planned ones when nothing has been started (or only plans are shown).
    const alert = taskAlerts(t, today, now)[0];
    const flagged = !alert ? [] : facts.length ? facts : mine.filter(() => mode !== "actual");
    for (const b of flagged) b.alert = alert.level;
    if (flagged.length) {
      const b = flagged[0];
      b.iconX = Math.max(0, b.x - ALERT_W - ALERT_GAP);
      b.iconY = b.y + b.h / 2 - ALERT_W / 2;
    }

    // Progress: this share of the actual bars' whole length, from the left (across the ranges when there are several).
    if (pct != null) {
      let left = (facts.reduce((a, b) => a + b.w, 0) * pct) / 100;
      for (const b of facts) { b.fill = Math.min(b.w, left); left = Math.max(0, left - b.fill); }
    }
    if (pct != null && showPct) {
      const text = `${pct}%`;
      const beside = (after, before, lane) => {
        const w = text.length * PCT_PX * 0.66;
        const x = after + 5 + w <= axis.width ? after + 5 : Math.max(0, before - 5 - w - (alert ? ALERT_W + ALERT_GAP : 0));
        return { text, x, y: lane.y + lane.h / 2, w, px: PCT_PX, inside: false };
      };
      if (facts.length) {
        const b = facts.reduce((a, x) => (x.w > a.w ? x : a));
        const px = Math.max(PCT_MIN_PX, Math.min(PCT_PX, b.h - 3));
        const w = text.length * px * 0.66;
        if (b.w >= w + 6 && b.h >= PCT_MIN_PX) b.label = { text, x: b.x + b.w / 2, y: b.y + b.h / 2, w, px, inside: true };
        else { const last = facts[facts.length - 1]; last.label = beside(last.x + last.w, facts[0].x, last); }
      } else if (mode !== "planned" && t.datePlannedStart) {
        const plans = mine.filter((b) => b.kind === "plan");
        const at = plans.length ? null : axis.x(t.datePlannedStart); // "actual" mode: no bar to put it beside
        const lane = plans.length ? lanes.plan : lanes.actual;
        const label = plans.length ? beside(Math.max(...plans.map((b) => b.x + b.w)), plans[0].x, lane) : beside(at, at, lane);
        mine.push({ row, id: t.id, kind: "note", x: label.x, y: lane.y, w: 0, h: lane.h, rx: 0, color: null, label });
      }
    }
    out.push(...mine);
  });
  return out;
}

// The outer edges of a bar with everything drawn beside it.
const barStart = (b) => Math.min(b.x, b.iconX ?? b.x, b.label && !b.label.inside ? b.label.x : b.x);
const barEnd = (b) => Math.max(b.x + b.w, b.label && !b.label.inside ? b.label.x + b.label.w : -Infinity);

// ---- Tag labels --------------------------------------------------------------------------------------------------------
// A small tag icon and the task's tags sit just beyond the end of its bars (or before the start when there is no room),
// quiet enough not to compete with the bars. The full list is in the tooltip.
export const TAG_ICON_D = "M1.5 1.5h4.6l4.4 4.4a1 1 0 0 1 0 1.4L7.3 10.5a1 1 0 0 1-1.4 0L1.5 6.1zM4.2 3.4a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6z";
export const TAG_ICON_W = 13;
// Warning triangle with "!", 12 x 12.
export const ALERT_ICON_D = "M6 .8 11.6 11H.4zM5.4 4.2v3.6h1.2V4.2zM5.4 8.6v1.2h1.2V8.6z";

// A tag's own hue, the same everywhere for the same word.
export function tagHue(tag) {
  let h = 0x811c9dc5;
  for (let i = 0; i < tag.length; i++) { h ^= tag.toLowerCase().charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0) % 360;
}
export const tagColor = (tag, scheme = "dark") => `hsl(${tagHue(tag)} ${scheme === "light" ? "55% 36%" : "60% 70%"})`;

// Returns Map(taskId -> { tags, text, x, textX }): x is where the icon goes, textX where the text starts.
export function tagLabels(tasks, bars, axis, measure = (t, px) => t.length * px * 0.56, px = 10) {
  const out = new Map();
  for (const t of tasks) {
    if (!t.tags?.length) continue;
    const mine = bars.filter((b) => b.id === t.id);
    if (!mine.length) continue;
    const start = Math.min(...mine.map(barStart));
    const end = Math.max(...mine.map(barEnd));
    const shown = t.tags.slice(0, 3);
    const text = shown.join(" \u00b7 ") + (t.tags.length > shown.length ? ` +${t.tags.length - shown.length}` : "");
    const w = TAG_ICON_W + Math.ceil(measure(text, px, false));
    let x = null;
    if (end + 6 + w <= axis.width) x = end + 6; // after the bars
    else if (start - 6 - w >= 0) x = start - 6 - w; // no room there: before them
    if (x != null) out.set(t.id, { tags: t.tags, text, x, textX: x + TAG_ICON_W });
  }
  return out;
}
