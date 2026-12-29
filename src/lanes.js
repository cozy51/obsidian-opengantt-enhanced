// OpenGantt Enhanced: how planned bars, actual bars and progress share a row, and how a task compares with its plan.
// Pure functions (no DOM), used by the live chart, print and image export alike.
import { planSegsOf, factSegsOf } from "./model.js";
import { segStop, dayOf, DAY, MINUTE } from "./datetime.js";

// ---- Display modes ---------------------------------------------------------------------------------------------------
//   planned / actual: only those bars
//   split:            planned on top, actual below it, in the same row; a plan without actual dates in the middle
//   overlay:          the (thinner) actual bar in front of the planned one
// "both" is the old name for planned + actual; it means one of the last two, whichever the settings prefer.
export const VIEW_MODES = ["planned", "actual", "split", "overlay"];
export const DEFAULT_MODE = "split";
export const bothMode = (preferred) => (preferred === "overlay" ? "overlay" : "split");

// The mode to draw: what the chart was last set to, then its YAML, then the settings.
export function resolveMode({ saved, yaml, yamlSet = false, preferred = DEFAULT_MODE }) {
  const pref = VIEW_MODES.includes(preferred) ? preferred : DEFAULT_MODE;
  if (VIEW_MODES.includes(saved)) return saved;
  if (saved === "both") return bothMode(pref);
  if (VIEW_MODES.includes(yaml)) return yaml;
  return yamlSet ? bothMode(pref) : pref;
}

// ---- Where the bars sit in a row -------------------------------------------------------------------------------------
export const LANE_DEFAULTS = { planH: 12, actualH: 18, gap: 2 };

// { plan: { y, h }, actual: { y, h } }, measured from the top of the row. Whatever the sizes asked for, the bars stay
// inside the row (so the table and the timeline can never drift apart), and in overlay the plan always shows around the
// actual bar. `planOnly`: where the plan goes when the task has no actual dates, so that this shows at a glance.
export function barLanes(mode, { rowH, barH, planH = LANE_DEFAULTS.planH, actualH = LANE_DEFAULTS.actualH, gap = LANE_DEFAULTS.gap }) {
  const room = rowH - 4;
  const mid = (h) => ({ y: (rowH - h) / 2, h });
  const single = Math.min(room, barH);
  if (mode === "planned" || mode === "actual") return { plan: mid(single), actual: mid(single), planOnly: mid(single) };
  if (mode === "overlay") {
    const edge = Math.max(2, Math.min(4, single * 0.18));
    return { plan: mid(single), actual: mid(Math.max(2, Math.min(actualH, single - edge * 2))), planOnly: mid(single) };
  }
  const k = Math.min(1, room / (planH + gap + actualH));
  const p = planH * k;
  const a = actualH * k;
  const g = gap * k;
  const top = (rowH - p - g - a) / 2;
  return { plan: { y: top, h: p }, actual: { y: top + p + g, h: a }, planOnly: mid(p) };
}

// ---- Against the plan ------------------------------------------------------------------------------------------------
const latest = (segs) => segs.reduce((best, s) => (!best || segStop(s) > segStop(best) ? s : best), null);
const lastDay = (s) => +dayOf(s.timed ? Math.max(+s.start, +s.end - 1) : +s.end);

// Actual minus planned start / end in ms (+ = late), or null when there is nothing to compare. Two times of day are
// compared to the minute; as soon as one of the two is only a date, whole days are.
export function startDiff(t) {
  const p = planSegsOf(t)[0];
  const f = factSegsOf(t)[0];
  if (!p || !f) return null;
  return p.timed && f.timed ? +f.start - +p.start : +dayOf(f.start) - +dayOf(p.start);
}
export function endDiff(t) {
  if (t.factOpen) return null;
  const p = latest(planSegsOf(t));
  const f = latest(factSegsOf(t));
  if (!p || !f) return null;
  return p.timed && f.timed ? +f.end - +p.end : lastDay(f) - lastDay(p);
}

// How long an unfinished (or unstarted) task is past its planned end (or start), in ms; 0 = not past it.
const past = (at, timed, today, now) => Math.max(0, timed ? +now - +at : +today - +at);
export function overrun(t, today, now = today) {
  if (t.tracked === false) return { start: 0, end: 0 };
  const p = planSegsOf(t)[0];
  const e = latest(planSegsOf(t));
  const started = factSegsOf(t).length > 0;
  return {
    start: p && !started ? past(p.start, p.timed, today, now) : 0,
    end: e && (!started || t.factOpen) ? past(e.end, e.timed, today, now) : 0,
  };
}

// What to warn about: [{ level: "overdue" | "delay", id }], the most serious first.
//   overdue      the planned end has passed and the task is not finished
//   notStarted   the planned start has passed and the task has not started
// A task whose actual work is not managed (`trackActual`, see applyTracking in model.js) never gets one.
//   lateStart / lateEnd   it started / finished later than planned
export function taskAlerts(t, today, now = today) {
  if (t.tracked === false) return [];
  const out = [];
  const o = overrun(t, today, now);
  if (o.end > 0) out.push({ level: "overdue", id: "overdue" });
  if (o.start > 0) out.push({ level: "delay", id: "notStarted" });
  if (startDiff(t) >= MINUTE) out.push({ level: "delay", id: "lateStart" });
  if (endDiff(t) >= MINUTE) out.push({ level: "delay", id: "lateEnd" });
  return out;
}

// ---- Colours ---------------------------------------------------------------------------------------------------------
// "#rgb", "#rrggbb", "rgb(…)" or "color(srgb …)" (what browsers report for color-mix) -> [r, g, b] 0..255, else null.
export function parseColor(v) {
  const s = String(v ?? "").trim();
  let m = /^#([0-9a-f]{3,8})$/i.exec(s);
  if (m) {
    const hex = m[1].length < 6 ? [...m[1].slice(0, 3)].map((c) => c + c).join("") : m[1];
    return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  }
  m = /^rgba?\(([^)]+)\)$/i.exec(s);
  if (m) return m[1].split(/[\s,/]+/).slice(0, 3).map(Number);
  m = /^color\(srgb ([^)]+)\)$/i.exec(s);
  if (m) return m[1].trim().split(/[\s/]+/).slice(0, 3).map((x) => Number(x) * 255);
  return null;
}
const luminance = (rgb) => {
  const [r, g, b] = rgb.map((c) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const INK_DARK = "#14241b";
export const INK_LIGHT = "#ffffff";
// The text colour (dark or white) that reads better on `bg`; `fallback` when the colour can't be read.
export function inkOn(bg, fallback = INK_DARK) {
  const rgb = parseColor(bg);
  if (!rgb || rgb.some((x) => !Number.isFinite(x))) return fallback;
  const l = luminance(rgb);
  return 1.05 / (l + 0.05) >= (l + 0.05) / (luminance(parseColor(INK_DARK)) + 0.05) ? INK_LIGHT : INK_DARK;
}
