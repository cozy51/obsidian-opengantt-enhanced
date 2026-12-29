import { parseSortSpec } from "./arrange.js";
import { parseDateTime, resolveRange, segStop, nowWall, parseSpan, parseClock, DAY as DAY_MS } from "./datetime.js";
// Turns parsed YAML (Gantt Tracker schema) into ts-gantt task models.

export function toDate(v) {
  if (v == null) return null;
  if (v instanceof Date) {
    if (isNaN(v)) return null;
    return new Date(Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()));
  }
  const m = String(v).trim().replace(/^['"]|['"]$/g, "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
}

export function toDates(v) {
  if (v == null) return null;
  const list = (Array.isArray(v) ? v : [v]).map(toDate).filter(Boolean);
  return list.length ? list : null;
}

// Lower-case letters and digits only, so "Start planned", "start-planned" and "startPlanned" match.
export const normKey = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "");

// ---- Date ranges ("segments") -------------------------------------------------------------
// `plan` and `fact` take either one range, `[start, end]` / `[date]`, or a list of ranges,
// `[[start, end], [start, end], [start]]`, for work that happens in several separate stretches.
// Both forms end up as a sorted list of { start, end, open } segments.

export const isRangeList = (v) => Array.isArray(v) && v.some(Array.isArray);

// "5d", "2w", "10 days", "3 weeks" -> number of days (a week is 7), else null. Written as the second
// item of a range, `[2026-09-07, 5d]`, it means "5 days starting 7 Sep": the end day is included.
export function parseDuration(v) {
  const m = typeof v === "string" ? v.trim().match(/^(\d+(?:\.\d+)?)\s*(d|day|days|w|wk|wks|week|weeks)$/i) : null;
  if (!m) return null;
  const n = Math.round(parseFloat(m[1]) * (m[2][0].toLowerCase() === "w" ? 7 : 1));
  return n >= 1 ? n : null;
}

// Raw plan/fact value -> sorted [{ start, end }] (no open flag yet). Bad dates are skipped, an end
// before its start is swapped, a missing end means a single day, and a duration works out the end.
function readSegments(v, { today = null, now = null, openLast = false } = {}) {
  const raw = isRangeList(v) ? v : v == null ? [] : [v];
  const out = [];
  raw.forEach((r, i) => {
    const items = Array.isArray(r) ? [...r] : [r];
    const open = openLast && i === raw.length - 1;
    // Enhanced: a range with a time of day ("2026-12-21 08:30", "2h", "90m") is timed and ends at an exact instant.
    const timed = items.some((x) => parseDateTime(x)?.timed) || (items.length > 1 && parseSpan(typeof items[1] === "string" ? items[1] : "")?.days === null);
    if (timed && parseDateTime(items[0])) {
      const x = resolveRange(items, { open, today, now });
      if (x?.timed) { out.push({ start: x.start, end: x.end, single: x.single, timed: true }); return; }
    }
    let start = toDate(items[0]);
    if (!start) {
      const d = toDates(r); // an unusable first item: fall back to the first date found
      if (!d) return;
      start = d[0];
      items.splice(0, items.length, ...d);
    }
    let end = null;
    if (items.length > 1) {
      const days = parseDuration(items[1]);
      end = days ? new Date(+start + (days - 1) * 86400000) : toDate(items[1]);
    }
    if (end && end < start) [start, end] = [end, start];
    out.push({ start, end, single: !end });
  });
  return out.sort((a, b) => a.start - b.start || (a.end ?? a.start) - (b.end ?? b.start));
}

// Planned ranges: a lone date is a one-day milestone (a lone date and time, a milestone at that moment).
function planSegments(v) {
  return readSegments(v).map(({ start, end, timed }) => (timed ? { start, end, timed } : { start, end: end ?? start }));
}

// Actual ranges: a lone date in the LAST range is an open task running to `today` (to `now` when it has a time); a
// lone date in an earlier range is a one-day stretch.
function factSegments(v, today, now = null) {
  const segs = readSegments(v, { today, now, openLast: true });
  return segs.map((s, i) => {
    const open = s.single && i === segs.length - 1;
    if (s.timed) return { start: s.start, end: s.end, open, timed: true };
    return { start: s.start, end: open ? today : s.end ?? s.start, open };
  });
}

// Segments of a task; falls back to the single-range date fields for tasks built by hand.
export function planSegsOf(t) {
  if (t.planSegs) return t.planSegs;
  return t.datePlannedStart ? [{ start: t.datePlannedStart, end: t.datePlannedEnd ?? t.datePlannedStart }] : [];
}
export function factSegsOf(t) {
  if (t.factSegs) return t.factSegs;
  return t.dateActualStart ? [{ start: t.dateActualStart, end: t.dateActualEnd ?? t.dateActualStart, open: !!t.factOpen }] : [];
}

// Lets several ranges be written side by side, which plain YAML would reject:
//   fact: [2026-09-15, 2026-09-16], [2026-10-14]
// becomes the standard nested list the parser understands:
//   fact: [[2026-09-15, 2026-09-16], [2026-10-14]]
// Only `plan:` / `fact:` lines holding two or more bracket groups are touched (an optional trailing
// comment is kept); everything else, including the nested form, passes through unchanged.
const RANGE_LINE = /^(\s*(?:-\s+)?(?:plan|fact)\s*:\s*)(\[[^\[\]]*\](?:\s*,\s*\[[^\[\]]*\])+)\s*,?(\s+#.*)?$/;
export function normalizeYaml(text) {
  return String(text).split("\n").map((line) => {
    const cr = line.endsWith("\r") ? "\r" : "";
    const m = RANGE_LINE.exec(cr ? line.slice(0, -1) : line);
    return m ? `${m[1]}[${m[2]}]${m[3] ?? ""}${cr}` : line;
  }).join("\n");
}

// `tags: [design, urgent]`, `tags: design, urgent` or `tag: design` -> ["design", "urgent"] (trimmed, no repeats).
export function readTags(row) {
  const raw = [row.tags, row.tag].flatMap((v) => (Array.isArray(v) ? v : v == null ? [] : String(v).split(/[,;]/)));
  const seen = new Set();
  const out = [];
  for (const v of raw) {
    const tag = String(v ?? "").trim().replace(/^#/, "");
    if (tag && !seen.has(tag.toLowerCase())) { seen.add(tag.toLowerCase()); out.push(tag); }
  }
  return out;
}

// A task colour: #rgb / #rrggbb / #rrggbbaa or a plain colour name. Anything else is ignored, because
// the value ends up inside SVG attributes.
const COLOR_RE = /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i;
function readColor(v) {
  if (v == null) return null;
  const s = String(v).trim();
  return COLOR_RE.test(s) ? s : null;
}

// `progress: 60` or `progress: 60%` on a task sets its progress by hand (0-100). null = not set.
function readProgress(v) {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : parseFloat(String(v).replace("%", ""));
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : null;
}

// Sets everything derived from a task's ranges: whole-task dates and open flag. Progress is only ever what was entered
// (null = not entered): it is never worked out from the dates, nor set to 100 because the task has an end date.
// Enhanced: planStop / factStop are the exclusive end instants (see datetime.js); planEndTimed / factEndTimed say
// whether the range that ends last has a time of day; `timed` whether any range does.
function lastEnding(segs) {
  let best = null;
  for (const s of segs) if (!best || segStop(s) > segStop(best)) best = s;
  return best;
}
function finish(t) {
  const { planSegs, factSegs } = t;
  const pl = lastEnding(planSegs);
  const fl = lastEnding(factSegs);
  t.datePlannedStart = planSegs[0]?.start ?? null;
  t.datePlannedEnd = pl ? pl.end : null;
  t.dateActualStart = factSegs[0]?.start ?? null;
  t.dateActualEnd = fl ? fl.end : null;
  t.planStop = pl ? segStop(pl) : null;
  t.factStop = fl ? segStop(fl) : null;
  t.planEndTimed = !!pl?.timed;
  t.factEndTimed = !!fl?.timed;
  t.timed = planSegs.some((s) => s.timed) || factSegs.some((s) => s.timed);
  t.factOpen = factSegs.length > 0 && factSegs[factSegs.length - 1].open;
  t.progress = t.progressSet ?? null;
}

// A parent row with no dates of its own takes them from its subtasks: planned from the earliest planned
// start to the latest planned end; actual from the earliest start, still open until every subtask that
// has a plan is finished. Parents that set their own `plan` / `fact` keep them.
// A parent of timed subtasks gets a timed range, from the first start to the last end instant.
function rollUp(parent, kids, today, now = today) {
  const least = (xs) => new Date(Math.min(...xs.map(Number)));
  const most = (xs) => new Date(Math.max(...xs.map(Number)));
  const span = (start, last, timed) => (timed ? { start, end: new Date(last.stop), timed: true } : { start, end: last.end });
  if (!parent.planSegs.length) {
    const planned = kids.filter((k) => k.datePlannedStart);
    if (planned.length) {
      const timed = planned.some((k) => k.timed);
      const last = planned.reduce((a, k) => (k.planStop > a.stop ? { stop: k.planStop, end: k.datePlannedEnd } : a), { stop: -Infinity, end: null });
      parent.planSegs = [span(least(planned.map((k) => k.datePlannedStart)), last, timed)];
      parent.planDerived = true;
    }
  }
  if (!parent.factSegs.length) {
    const started = kids.filter((k) => k.dateActualStart);
    if (started.length) {
      const open = kids.some((k) => k.factOpen || (!k.dateActualStart && k.datePlannedStart));
      const timed = started.some((k) => k.timed);
      const start = least(started.map((k) => k.dateActualStart));
      if (open) parent.factSegs = [timed ? { start, end: now, open, timed: true } : { start, end: today, open }];
      else {
        const last = started.reduce((a, k) => (k.factStop > a.stop ? { stop: k.factStop, end: k.dateActualEnd } : a), { stop: -Infinity, end: null });
        parent.factSegs = [{ ...span(start, last, timed), open }];
      }
      parent.factDerived = true;
    }
  }
  finish(parent);
}

// Row keys the chart already uses. Any other scalar key becomes a custom table column.
const KNOWN_KEYS = new Set(["label", "plan", "fact", "children", "notes", "progress", "color", "tags", "tag", "trackActual"]);

function extraText(v) {
  if (v == null) return null;
  const d = v instanceof Date ? toDate(v) : null;
  if (d) return d.toISOString().slice(0, 10);
  if (Array.isArray(v)) {
    const parts = v.map(extraText).filter((x) => x != null);
    return parts.length ? parts.join(", ") : null;
  }
  if (typeof v === "object") return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

function pickExtras(row) {
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    if (KNOWN_KEYS.has(k)) continue;
    const text = extraText(v);
    if (text != null) out[k] = text;
  }
  return out;
}

export function todayUtc(now = new Date()) {
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

// `now` (wall clock, see datetime.js) is what open timed ranges run to; it defaults to the start of `today`.
// Enhanced: `trackActual: true | false`, on the chart (default false) or on a task. null = not set, or unreadable.
export function readSwitch(v) {
  const s = String(v ?? "").trim();
  return /^(true|yes|on)$/i.test(s) ? true : /^(false|no|off)$/i.test(s) ? false : null;
}

// Whether each task's actual work is managed: its own setting, else the chart's. A task that is not is never late or
// overdue (see taskStatus and taskAlerts); its actual dates and progress still show.
export function applyTracking(tasks, chartOn) {
  for (const t of tasks) t.tracked = t.trackSet ?? !!chartOn;
  return tasks;
}

export function buildTasks(rows, today = todayUtc(), parentId = null, out = [], depth = 0, now = null) {
  if (now == null) now = +today === +todayUtc() ? nowWall() : today;
  rows.forEach((row, i) => {
    if (!row || typeof row !== "object") return;
    const id = `${parentId ?? "r"}.${i}`;
    const name = String(row.label ?? "Untitled");
    const task = {
      id,
      parentId,
      name,
      progress: null,
      // Every range, sorted. planSegs: [{ start, end }]; factSegs: [{ start, end, open }], where an open
      // range is a lone start date that runs to now.
      planSegs: planSegments(row.plan),
      factSegs: factSegments(row.fact, today, now),
      progressSet: readProgress(row.progress),
      trackSet: readSwitch(row.trackActual), // Enhanced: true / false on the task, null = as the chart
      color: readColor(row.color),
      tags: readTags(row),
      localizedNames: { en: name },
      notes: row.notes != null ? String(row.notes) : "",
      extra: pickExtras(row), // other keys on the row, as text; offered as custom table columns
      depth,
      order: out.length, // position in the YAML; ts-gantt must keep this order
      hasChildren: Array.isArray(row.children) && row.children.some((c) => c && typeof c === "object"),
    };
    finish(task); // whole-task dates (earliest start to latest end), open flag, progress
    out.push(task);
    if (Array.isArray(row.children)) buildTasks(row.children, today, id, out, depth + 1, now);
    if (task.hasChildren) rollUp(task, out.filter((c) => c.parentId === id), today, now);
  });
  return out;
}

const SCALES = ["hour", "day", "week", "month", "year"];
const MODES = { plan: "planned", planned: "planned", actual: "actual", fact: "actual", both: "both",
  // Enhanced: planned and actual one above the other, or the actual bar in front of the planned one
  split: "split", overlay: "overlay" };

// `columns: [progress, owner]`, `columns: progress, owner`, or `columns: none`. null = not given.
function readColumns(v) {
  if (v == null) return null;
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (v === false) return [];
  if (typeof v === "string") {
    const s = v.trim();
    if (!s || s.toLowerCase() === "none") return [];
    return s.split(",").map((x) => x.trim()).filter(Boolean);
  }
  return null;
}

// `table: false` / `hidden` starts with the left table hidden. null = not given (use the saved choice).
function readTable(v) {
  if (v === false || ["hidden", "hide", "off", "no"].includes(String(v).toLowerCase())) return false;
  if (v === true || ["shown", "show", "on", "yes"].includes(String(v).toLowerCase())) return true;
  return null;
}

// `markers:` draws a labelled vertical line on a date (a deadline, a holiday, a review). Each entry is
// `{ date: 2026-10-10, label: Deadline }`, `[2026-10-10, Deadline]` or `"2026-10-10 Deadline"`.
export function readMarkers(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const m of v) {
    let date = null;
    let label = "";
    let timed = false;
    // Enhanced: a marker may carry a time of day ("2026-12-23 15:00"); it is then drawn at that moment.
    const when = (v) => { const x = parseDateTime(v); if (x?.timed) { timed = true; return x.date; } return toDate(v); };
    if (Array.isArray(m)) [date, label] = [when(m[0]), m[1] ?? ""];
    else if (m && typeof m === "object" && !(m instanceof Date)) [date, label] = [when(m.date ?? m.on), m.label ?? m.name ?? m.title ?? ""];
    else if (typeof m === "string") {
      const hit = m.trim().match(/^(\d{4}-\d{2}-\d{2}(?:[ T]\d{1,2}:\d{2}(?=\s|$))?)\s*[-\u2013:]?\s*(.*)$/);
      if (hit) [date, label] = [when(hit[1]), hit[2]];
    } else date = when(m);
    if (date) out.push(timed ? { date, label: String(label ?? "").trim(), timed } : { date, label: String(label ?? "").trim() });
  }
  return out.sort((a, b) => a.date - b.date);
}

// ---- Enhanced: time-of-day options (`scale: hour`) -------------------------------------------------------------------
export const TIME_STEPS = [5, 10, 15, 30, 60];
export const NON_WORKING = ["normal", "shade", "hide"];

// "30m", "1h", 30 -> minutes, else null.
export function readMinutes(v) {
  if (typeof v === "number" && Number.isFinite(v) && v > 0) return Math.round(v);
  const sp = parseSpan(typeof v === "string" ? v : "");
  return sp && sp.days == null ? Math.round(sp.ms / 60000) : sp?.days ? sp.days * 1440 : null;
}

// ["12:00", "13:00"] or "12:00-13:00" -> [720, 780], else null.
function readBreak(b) {
  const pair = Array.isArray(b) ? b : typeof b === "string" ? b.split(/\s*(?:-|–|~|〜|\.\.)\s*/) : b && typeof b === "object" ? [b.start ?? b.from, b.end ?? b.to] : [];
  const a = parseClock(pair[0]);
  const e = parseClock(pair[1]);
  return a != null && e != null && e > a ? [a, e] : null;
}

// The chart's own time settings; anything not written is left undefined so the plugin settings fill it in.
//   timeStep: 30m      snap: 15m
//   workingHours: { start: "08:00", end: "18:00", breaks: [["12:00", "13:00"]], hideNonWorkingHours: true }
//   (or nonWorking: normal | shade | hide, showBreaks: false, hideOffDays: true)
export function readTimeOptions(doc) {
  const out = {};
  const step = readMinutes(doc.timeStep ?? doc.timestep);
  if (step && TIME_STEPS.includes(step)) out.step = step;
  const snap = readMinutes(doc.snap ?? doc.timeSnap);
  if (snap && snap >= 1 && snap <= 1440) out.snap = snap;
  const wh = doc.workingHours ?? doc.workHours;
  if (wh && typeof wh === "object" && !Array.isArray(wh)) {
    const a = parseClock(wh.start);
    const e = parseClock(wh.end);
    if (a != null && e != null && e > a) out.work = { start: a, end: e };
    if (Array.isArray(wh.breaks) || typeof wh.breaks === "string") {
      let list = typeof wh.breaks === "string" ? [wh.breaks] : wh.breaks;
      // a single pair written flat: breaks: ["12:00", "13:00"]
      if (list.length === 2 && list.every((x) => typeof x !== "object" && parseClock(x) != null)) list = [list];
      out.breaks = list.map(readBreak).filter(Boolean);
    }
    const nw = String(wh.nonWorking ?? doc.nonWorking ?? "").toLowerCase();
    if (NON_WORKING.includes(nw)) out.nonWorking = nw;
    else if (wh.hideNonWorkingHours === true) out.nonWorking = "hide";
    else if (wh.hideNonWorkingHours === false) out.nonWorking = "shade";
    if (typeof wh.showBreaks === "boolean") out.showBreaks = wh.showBreaks;
    if (typeof wh.hideOffDays === "boolean") out.hideOffDays = wh.hideOffDays;
  } else {
    const nw = String(doc.nonWorking ?? "").toLowerCase();
    if (NON_WORKING.includes(nw)) out.nonWorking = nw;
  }
  // Enhanced: free time for meetings. `freeTime: 60m` (the shortest slot to show), `true` (30 minutes) or `false`.
  const ft = doc.freeTime ?? doc.free;
  if (ft === true) out.free = 30;
  else if (ft === false || /^(off|none|false|no)$/i.test(String(ft ?? "").trim())) out.free = 0;
  else if (ft != null) {
    const m = readMinutes(ft);
    if (m && m >= 5 && m <= 1440) out.free = m;
  }
  return out;
}

export function readBlockOptions(doc) {
  const scale = SCALES.includes(String(doc.scale)) ? String(doc.scale) : "day";
  const mode = MODES[String(doc.mode).toLowerCase()] ?? "both";
  const modeSet = MODES[String(doc.mode).toLowerCase()] != null; // Enhanced: without `mode:` the settings' default applies
  const h = Number(doc.height);
  const height = Number.isFinite(h) ? Math.min(1600, Math.max(200, Math.round(h))) : 520;
  const heightSet = Number.isFinite(h); // Enhanced: a chart with its own height keeps it (fixed height)
  const mh = doc.maxHeight;
  const maxHeight = mh === false || mh === 0 || /^(none|off|unlimited|0)$/i.test(String(mh ?? "").trim()) ? 0 : Number.isFinite(Number(mh)) && Number(mh) > 0 ? Math.min(4000, Math.max(160, Math.round(Number(mh)))) : null;
  const p = Number(doc.padding);
  const padding = Number.isFinite(p) ? Math.min(365, Math.max(0, Math.round(p))) : 7;
  const collapsed = doc.collapsed === true || doc.startCollapsed === true;
  const title = doc.title != null && String(doc.title).trim() ? String(doc.title).trim() : null;
  return {
    scale, mode, modeSet, height, heightSet, maxHeight, padding, hatch: doc.hatch === true, // stripes over the solid actual bar, only when asked for
    trackActual: readSwitch(doc.trackActual) === true, // Enhanced: compare the actual dates with the plan (warnings)
    progress: doc.progress !== false, editable: doc.editable === true, collapsed, weekends: doc.weekends === true, markers: readMarkers(doc.markers),
    // how the table colours task names: a family colour per branch, by status, or not at all
    nameColors: ["tree", "status", "none"].includes(doc.nameColors) ? doc.nameColors : "tree",
    tagLabels: doc.tagLabels !== false, // small tag labels beside the bars
    sort: parseSortSpec(doc.sort),
    columns: readColumns(doc.columns), table: readTable(doc.table), title,
    time: readTimeOptions(doc), // Enhanced: hour scale settings written in this chart
  };
}

// Collapse/expand: the chart is only given the rows that are currently visible.
export function visibleTasks(tasks, collapsed) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const hidden = (t) => {
    for (let p = t.parentId && byId.get(t.parentId); p; p = p.parentId && byId.get(p.parentId)) {
      if (collapsed.has(p.id)) return true;
    }
    return false;
  };
  return tasks.filter((t) => !hidden(t));
}

export function parentIds(tasks) {
  return tasks.filter((t) => t.hasChildren).map((t) => t.id);
}
