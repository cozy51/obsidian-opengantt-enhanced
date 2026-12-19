// Table columns: what exists, which are shown, and in what order. No DOM, so it runs under Node tests.
//
// A column is { id, label, width, get(task, env) -> text, raw?(task, env) -> value for CSV,
//               cls?(task, env) -> extra CSS class, builtin, key? }.
// A layout is { order: [every column id, in display order], shown: Set of ids }.
import { DAY, taskStatus } from "./timeline.js";
import { normKey, planSegsOf, factSegsOf } from "./model.js";
import { t as tr, fmtDate, getLocale, fmtClock } from "./i18n.js";
import { segStop, durationText, dateTimeText } from "./datetime.js";

export function fmt(d) {
  return d ? fmtDate(d, getLocale() === "ja" ? "ymd" : "ymdShort") : "–";
}
export const iso = (d) => (d ? d.toISOString().slice(0, 10) : "");
// Enhanced: a date with its time when the range has one ("26/12/21 08:30").
const fmtAt = (d, timed) => (d && timed ? `${fmt(d)} ${fmtClock(d)}` : fmt(d));
const isoAt = (d, timed) => (d ? dateTimeText(d, timed) : "");
// Time covered by timed ranges, overlaps counted once (ms).
function coveredMs(segs) {
  let total = 0;
  let cur = null;
  for (const s of [...segs].sort((a, b) => a.start - b.start)) {
    const a = +s.start;
    const b = segStop(s);
    if (cur && a <= cur[1]) cur[1] = Math.max(cur[1], b);
    else { if (cur) total += cur[1] - cur[0]; cur = [a, b]; }
  }
  return cur ? total + cur[1] - cur[0] : 0;
}
const anyTimed = (segs) => segs.some((s) => s.timed);
const durCell = (segs) => (segs.length ? durationText(coveredMs(segs), tr) : "–");
const durRaw = (segs) => (segs.length ? Math.round((coveredMs(segs) / 3600000) * 100) / 100 : ""); // hours

const inclusiveDays = (a, b) => Math.round((b - a) / DAY) + 1;
const plural = (n) => tr("cell.days", { n });

// Days a task slipped against its plan: + late, - early. A finished task compares its actual end
// to the planned end; an unfinished one that is past its planned end counts up to today.
export function varianceDays(t, today) {
  if (!t.datePlannedEnd) return null;
  if (t.timed) return null; // timed tasks: see varianceMs
  if (t.dateActualStart && !t.factOpen) return Math.round((t.dateActualEnd - t.datePlannedEnd) / DAY);
  if (today > t.datePlannedEnd) return Math.round((today - t.datePlannedEnd) / DAY);
  return null;
}

// Enhanced: the same for a task with times, in ms (finished: actual end - planned end; overdue: now - planned end).
export function varianceMs(t, now) {
  if (!t.datePlannedEnd || !t.timed) return null;
  if (t.dateActualStart && !t.factOpen) return t.factStop - t.planStop;
  if (+now >= t.planStop) return +now - t.planStop;
  return null;
}

// Days covered by a list of ranges, counting both end days. Overlaps and shared days count once, and the
// gaps between separate ranges do not count at all.
function coveredDays(ranges) {
  const sorted = ranges.filter((r) => r.start).sort((a, b) => a.start - b.start);
  let total = 0;
  let cur = null;
  for (const r of sorted) {
    if (cur && r.start <= +cur.end + DAY) cur = { start: cur.start, end: r.end > cur.end ? r.end : cur.end };
    else {
      if (cur) total += inclusiveDays(cur.start, cur.end);
      cur = r;
    }
  }
  if (cur) total += inclusiveDays(cur.start, cur.end);
  return total;
}

export function plannedDays(t) {
  const segs = planSegsOf(t);
  return segs.length ? coveredDays(segs) : null;
}

export function actualDays(t, today) {
  const segs = factSegsOf(t);
  if (!segs.length) return null;
  // An open range runs to today, but never counts backwards from a future start.
  return coveredDays(segs.map((s) => ({ start: s.start, end: s.open && today < s.start ? s.start : s.end })));
}

// "7 Sep 26 – 12 Sep 26; 21 Sep 26 – 25 Sep 26" for the table; "2026-09-07..2026-09-12; ..." for CSV.
// An open last range reads "7 Sep 26 – ongoing".
const rangeText = (s, open) => (open ? `${fmtAt(s.start, s.timed)} – ${tr("cell.ongoing")}` : +s.end === +s.start ? fmtAt(s.start, s.timed) : `${fmtAt(s.start, s.timed)} – ${fmtAt(s.end, s.timed)}`);
const rangeRaw = (s, open) => `${isoAt(s.start, s.timed)}..${open ? "" : isoAt(s.end, s.timed)}`;
const planRanges = (t) => planSegsOf(t).map((s) => rangeText(s, false)).join("; ");
const actualRanges = (t) => factSegsOf(t).map((s) => rangeText(s, s.open)).join("; ");

const STATUS_RANK = { overdue: 0, progress: 1, idle: 2, late: 3, done: 4 }; // the order the Status column sorts in
export const STATUS_TEXT = new Proxy({}, { get: (_, k) => tr(`st.${String(k)}`) });

const dayText = (n) => (n == null ? "–" : plural(n));

// The columns the table has always had come first and keep their exact widths.
const BUILTIN = [
  { id: "progress", label: "Progress", width: 70, get: (t) => (t.dateActualStart || t.progressSet != null ? `${t.progress}%` : "–"), raw: (t) => (t.dateActualStart || t.progressSet != null ? t.progress : "") },
  { id: "planStart", label: "Start planned", width: 92, get: (t) => fmtAt(t.datePlannedStart, planSegsOf(t)[0]?.timed), raw: (t) => isoAt(t.datePlannedStart, planSegsOf(t)[0]?.timed) },
  { id: "planEnd", label: "End planned", width: 92, get: (t) => fmtAt(t.datePlannedEnd, t.planEndTimed), raw: (t) => isoAt(t.datePlannedEnd, t.planEndTimed) },
  { id: "actualStart", label: "Start actual", width: 92, get: (t) => fmtAt(t.dateActualStart, factSegsOf(t)[0]?.timed), raw: (t) => isoAt(t.dateActualStart, factSegsOf(t)[0]?.timed) },
  { id: "actualEnd", label: "End actual", width: 92, get: (t) => (t.factOpen ? tr("cell.ongoing") : fmtAt(t.dateActualEnd, t.factEndTimed)), raw: (t) => (t.factOpen ? "" : isoAt(t.dateActualEnd, t.factEndTimed)) },
  // Timed tasks show (and export, in hours) how long they take instead of a day count.
  { id: "planDays", label: "Planned days", width: 112, get: (t) => (anyTimed(planSegsOf(t)) ? durCell(planSegsOf(t)) : dayText(plannedDays(t))), raw: (t) => (anyTimed(planSegsOf(t)) ? durRaw(planSegsOf(t)) : plannedDays(t) ?? ""), sort: (t) => (anyTimed(planSegsOf(t)) ? coveredMs(planSegsOf(t)) / DAY : plannedDays(t)) },
  { id: "actualDays", label: "Actual days", width: 104, get: (t, e) => (anyTimed(factSegsOf(t)) ? durCell(factSegsOf(t)) : dayText(actualDays(t, e.today))), raw: (t, e) => (anyTimed(factSegsOf(t)) ? durRaw(factSegsOf(t)) : actualDays(t, e.today) ?? ""), sort: (t, e) => (anyTimed(factSegsOf(t)) ? coveredMs(factSegsOf(t)) / DAY : actualDays(t, e.today)) },
  {
    id: "variance", label: "Variance", width: 84,
    get: (t, e) => {
      if (t.timed) {
        const ms = varianceMs(t, e.now ?? e.today);
        return ms == null ? "–" : Math.abs(ms) < 60000 ? tr("cell.onTime") : `${ms > 0 ? "+" : "\u2212"}${durationText(Math.abs(ms), tr)}`;
      }
      const v = varianceDays(t, e.today);
      return v == null ? "–" : v === 0 ? tr("cell.onTime") : `${v > 0 ? "+" : "\u2212"}${tr("cell.days", { n: Math.abs(v) })}`;
    },
    raw: (t, e) => (t.timed ? (varianceMs(t, e.now ?? e.today) == null ? "" : Math.round((varianceMs(t, e.now ?? e.today) / DAY) * 1000) / 1000) : varianceDays(t, e.today) ?? ""),
  },
  {
    id: "status", label: "Status", width: 128, sort: (t, e) => STATUS_RANK[taskStatus(t, e.today, e.now)],
    get: (t, e) => STATUS_TEXT[taskStatus(t, e.today, e.now)],
    cls: (t, e) => `epq-st-${taskStatus(t, e.today, e.now)}`,
  },
  { id: "tags", label: "Tags", width: 150, get: (t) => (t.tags ?? []).join(", "), raw: (t) => (t.tags ?? []).join("; ") },
  { id: "notes", label: "Notes", width: 190, get: (t) => t.notes.replace(/\s+/g, " ").trim(), raw: (t) => t.notes },
  // Every separate range of a task, for tasks that start and stop more than once.
  { id: "planRanges", label: "Planned ranges", width: 230, get: (t) => planRanges(t), raw: (t) => planSegsOf(t).map((s) => rangeRaw(s, false)).join("; ") },
  { id: "actualRanges", label: "Actual ranges", width: 230, get: (t) => actualRanges(t), raw: (t) => factSegsOf(t).map((s) => rangeRaw(s, s.open)).join("; ") },
];

// Shown until the user chooses otherwise: exactly what v3 showed.
export const DEFAULT_SHOWN = ["progress", "planStart", "planEnd", "actualStart", "actualEnd"];

const estWidth = (text, bold) => String(text).length * (bold ? 7.6 : 7);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// "assigned_to" -> "Assigned to"
export function humanize(key) {
  const s = String(key).replace(/[_-]+/g, " ").trim();
  return s ? s[0].toUpperCase() + s.slice(1) : String(key);
}

// Built-in columns plus a custom column for every extra key found on the tasks (e.g. `owner: Sam`)
// and for every name in `extraKeys` that matches nothing (a `columns:` entry for a key no row has yet).
export function buildColumns(tasks, extraKeys = []) {
  // `en` keeps the English heading so `columns: [Start planned]` still matches whatever language the UI is in.
  const cols = BUILTIN.map((c) => ({ ...c, en: c.label, label: tr(`col.${c.id}`), builtin: true }));
  const builtinNames = new Set(cols.flatMap((c) => [normKey(c.id), normKey(c.en)]));
  const seen = new Map(); // normalised key -> { key, longest }

  const note = (key, text) => {
    const n = normKey(key);
    if (!n) return;
    const entry = seen.get(n) ?? { key: String(key), longest: 0 };
    entry.longest = Math.max(entry.longest, text ? text.length : 0);
    seen.set(n, entry);
  };
  for (const t of tasks) for (const [k, v] of Object.entries(t.extra ?? {})) note(k, v);
  for (const k of extraKeys) if (!matchColumn(cols, k)) note(k, "");

  for (const [n, { key, longest }] of seen) {
    const clash = builtinNames.has(n); // e.g. a `status:` key next to the computed Status column
    const label = clash ? tr("col.custom", { label: humanize(key) }) : humanize(key);
    cols.push({
      id: `key:${n}`,
      key,
      label,
      builtin: false,
      width: clamp(Math.max(estWidth(label, true) + 24, longest * 7 + 22), 80, 260),
      get: (t) => lookup(t, n),
    });
  }
  return cols;
}

function lookup(t, n) {
  const ex = t.extra;
  if (!ex) return "";
  for (const k of Object.keys(ex)) if (normKey(k) === n) return ex[k];
  return "";
}

// Which column does a `columns:` entry mean? Matches id, heading or YAML key, ignoring case/punctuation.
export function matchColumn(cols, token) {
  const n = normKey(token);
  if (!n) return null;
  const hit = cols.find((c) => normKey(c.id) === n || normKey(c.label) === n || (c.en && normKey(c.en) === n) || (c.key && normKey(c.key) === n));
  return hit ? hit.id : null;
}

// The value a column sorts by: its own `sort`, else its raw value (ISO dates, numbers), else the text shown.
export function sortValue(col, t, env) {
  if (col.sort) return col.sort(t, env);
  const v = col.raw ? col.raw(t, env) : col.get(t, env);
  return typeof v === "string" && /^\d+(\.\d+)?$/.test(v) ? Number(v) : v;
}

// ---- Widths ----------------------------------------------------------------------------------------------------------
// Columns grow to fit their text (so nothing is cut off), and a width you drag a column to wins over that. The screen
// and the print/image export both use this, so they always agree.
export const WIDTH_LIMITS = { name: [120, 900], column: [40, 800] };
const clampW = (v, [lo, hi]) => Math.min(hi, Math.max(lo, Math.round(v)));

// What the name column needs: indent + chevron + status dot + the longest name.
export function autoNameWidth(tasks, measure, px = 13) {
  const longest = Math.max(0, ...tasks.map((t) => 10 + (t.depth ?? 0) * 18 + 18 + 14 + measure(t.name, px, false)));
  return Math.min(520, Math.max(200, Math.ceil(longest + 14)));
}

export function autoColumnWidth(col, tasks, measure, env, px = 13, headPad = 30) {
  let w = Math.max(col.width, Math.ceil(measure(col.label, px, true)) + headPad); // on screen: room for the sort arrow and resize grip
  for (const t of tasks) w = Math.max(w, Math.ceil(measure(cellText(col, t, env), px, false)) + 22);
  return Math.min(w, 320);
}

// manual: { name?: px, [columnId]: px } -> { name, cols: Map(id -> px), auto: Set(ids that are still automatic) }
export function columnWidths({ tasks, columns, measure, env, px = 13, manual = {}, headPad = 30 }) {
  const auto = new Set();
  const name = manual.name != null ? clampW(manual.name, WIDTH_LIMITS.name) : (auto.add("name"), autoNameWidth(tasks, measure, px));
  const cols = new Map();
  for (const c of columns) {
    if (manual[c.id] != null) cols.set(c.id, clampW(manual[c.id], WIDTH_LIMITS.column));
    else { auto.add(c.id); cols.set(c.id, autoColumnWidth(c, tasks, measure, env, px, headPad)); }
  }
  return { name, cols, auto };
}

export function cellText(col, t, env) {
  const v = col.get(t, env);
  return v == null ? "" : String(v);
}

// ---- Layout ----------------------------------------------------------------------------------

// Where a block's layout starts: its own `columns:` list, else the saved choice, else the defaults.
// `saved` may mention columns this block doesn't have (they belong to other charts); those are ignored.
export function resolveLayout(cols, { yaml = null, saved = null } = {}) {
  const ids = cols.map((c) => c.id);
  const has = new Set(ids);
  if (yaml) {
    const picked = [];
    for (const tok of yaml) {
      const id = matchColumn(cols, tok);
      if (id && !picked.includes(id)) picked.push(id);
    }
    return { order: [...picked, ...ids.filter((id) => !picked.includes(id))], shown: new Set(picked) };
  }
  if (saved && Array.isArray(saved.order)) {
    const order = saved.order.filter((id) => has.has(id));
    const shown = new Set((saved.shown ?? []).filter((id) => has.has(id)));
    return { order: [...order, ...ids.filter((id) => !order.includes(id))], shown };
  }
  return { order: ids, shown: new Set(DEFAULT_SHOWN.filter((id) => has.has(id))) };
}

// What gets saved: this block's layout, plus whatever was saved for columns it doesn't have.
export function mergeSaved(layout, prev) {
  const known = new Set(layout.order);
  const keep = (list) => (Array.isArray(list) ? list : []).filter((id) => !known.has(id));
  return {
    order: [...layout.order, ...keep(prev?.order)],
    shown: [...layout.order.filter((id) => layout.shown.has(id)), ...keep(prev?.shown)],
  };
}

export function visibleColumns(cols, layout) {
  const byId = new Map(cols.map((c) => [c.id, c]));
  return layout.order.filter((id) => layout.shown.has(id)).map((id) => byId.get(id)).filter(Boolean);
}

// Put `id` immediately before `beforeId` (null = at the end).
export function moveBefore(order, id, beforeId) {
  const rest = order.filter((x) => x !== id);
  const i = beforeId == null ? rest.length : rest.indexOf(beforeId);
  if (i < 0) return order.slice();
  rest.splice(i, 0, id);
  return rest;
}

// Swap with the neighbour above (-1) or below (+1) in the full list.
export function moveStep(order, id, delta) {
  const i = order.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= order.length) return order.slice();
  const out = order.slice();
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

// Drag in the chart header: `slot` is the position among the *visible* columns (0 = first) where the
// dragged column should land, counted with the dragged column removed. Hidden columns keep their place.
export function moveToVisibleSlot(order, shown, id, slot) {
  const rest = order.filter((x) => x !== id);
  const vis = rest.filter((x) => shown.has(x));
  if (slot < vis.length) return moveBefore(order, id, vis[Math.max(0, slot)]);
  const last = vis[vis.length - 1];
  if (last === undefined) return moveBefore(order, id, rest[0] ?? null);
  return moveBefore(order, id, rest[rest.indexOf(last) + 1] ?? null);
}
