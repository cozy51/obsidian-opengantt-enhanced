// OpenGantt Enhanced: dates with a time of day, time spans, and working hours. No DOM, so it runs under Node tests.
//
// Every date in the chart is a "wall clock" value stored as a UTC Date: 2026-12-21 08:30 is Date.UTC(2026, 11, 21, 8, 30),
// whatever the computer's time zone. That is how the date-only code has always worked (a date is UTC midnight), so the
// two mix without any conversion, and nothing shifts when a note is opened in another time zone.
//
//   parseDateTime("2026-12-21 08:30") -> { date, timed: true }      parseDateTime("2026-12-21") -> { date, timed: false }
//   parseSpan("1h30m") -> { ms: 5400000, days: null }               parseSpan("3d") -> { ms: 259200000, days: 3 }
//   resolveRange(["2026-12-21 08:30", "2h"]) -> { start, end, stop, timed: true }
//
// A timed range ends at an instant (`end` = `stop`, exclusive). A date-only range keeps its inclusive end DAY in `end`
// and `stop` is the midnight after it. Code that only needs positions uses start/stop and never has to ask which.

export const MINUTE = 60000;
export const HOUR = 3600000;
export const DAY = 86400000;

const pad2 = (n) => String(n).padStart(2, "0");

// The local wall-clock time now, as a UTC Date (see above).
export function nowWall(now = new Date()) {
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds()));
}

export const dayOf = (d) => new Date(Math.floor(+d / DAY) * DAY);
export const minuteOfDay = (d) => Math.round((+d - +dayOf(d)) / MINUTE);

const DT_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:(?:[Tt]|\s+)(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(?:Z|[+-]\d{2}:?\d{2})?$/;

// "2026-12-21", "2026-12-21 08:30", "2026-12-21T08:30:00" or a Date (from YAML) -> { date, timed } or null.
// A date that does not exist (2026-02-30, 25:00) is null rather than silently rolled over.
export function parseDateTime(v) {
  if (v == null) return null;
  if (v instanceof Date) {
    if (Number.isNaN(+v)) return null;
    const timed = +v % DAY !== 0;
    return { date: new Date(timed ? Math.floor(+v / MINUTE) * MINUTE : +v), timed };
  }
  const m = DT_RE.exec(String(v).trim().replace(/^['"]|['"]$/g, ""));
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const day = Date.UTC(y, mo - 1, d);
  const back = new Date(day);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  if (m[4] == null) return { date: back, timed: false };
  const hh = +m[4];
  const mm = +m[5];
  if (hh > 24 || mm > 59 || (hh === 24 && mm > 0)) return null;
  return { date: new Date(day + hh * HOUR + mm * MINUTE), timed: true };
}

// "08:30" / "8:30" / "8" -> minutes after midnight (0..1440), else null.
export function parseClock(v) {
  if (v == null || v === "") return null;
  if (typeof v === "number" && Number.isFinite(v)) {
    if (v >= 0 && v <= 24) return Math.round(v * 60); // 8 -> 08:00
    return Number.isInteger(v) && v <= 1440 ? v : null; // an unquoted 08:30 read as YAML 1.1 base 60 (= 510)
  }
  const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(String(v).trim());
  if (!m) return null;
  const h = +m[1];
  const min = m[2] == null ? 0 : +m[2];
  if (h > 24 || min > 59 || (h === 24 && min > 0)) return null;
  return h * 60 + min;
}
export const clockText = (min) => `${pad2(Math.floor(min / 60))}:${pad2(min % 60)}`;

const UNIT = { d: DAY, day: DAY, days: DAY, w: 7 * DAY, wk: 7 * DAY, wks: 7 * DAY, week: 7 * DAY, weeks: 7 * DAY,
  h: HOUR, hr: HOUR, hrs: HOUR, hour: HOUR, hours: HOUR, m: MINUTE, min: MINUTE, mins: MINUTE, minute: MINUTE, minutes: MINUTE };

// "2h", "90m", "1h30m", "1.5h", "30min", "5d", "2w" -> { ms, days }. `days` is set when only days and weeks were used
// (the old date-only meaning: "5d" = five calendar days, end day included); otherwise null. Not a span -> null.
export function parseSpan(v) {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  if (!s) return null;
  const re = /(\d+(?:\.\d+)?)\s*([a-z]+)\s*/gy;
  let ms = 0;
  let onlyDays = true;
  let at = 0;
  let m;
  while ((m = re.exec(s))) {
    const unit = UNIT[m[2]];
    if (!unit) return null;
    if (unit < DAY) onlyDays = false;
    ms += parseFloat(m[1]) * unit;
    at = re.lastIndex;
  }
  if (at !== s.length || ms <= 0) return null;
  ms = Math.round(ms / MINUTE) * MINUTE;
  if (onlyDays) {
    const days = Math.round(ms / DAY);
    return days >= 1 ? { ms: days * DAY, days } : null;
  }
  return ms > 0 ? { ms, days: null } : null;
}

// A span written the way people write it: "2h", "90m" -> "1h30m", "45m". `like` (the old text) keeps a "90m" a "90m".
export function spanText(ms, like = "") {
  const min = Math.max(1, Math.round(ms / MINUTE));
  if (/^\s*\d+\s*(m|min|mins|minutes?)\s*$/i.test(like)) return `${min}m`;
  if (min % (24 * 60) === 0 && /d/i.test(like)) return `${min / 1440}d`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h${m}m` : `${h}h`;
}

export const isoDay = (d) => new Date(+d).toISOString().slice(0, 10);
// "2026-12-21 08:30" (timed) or "2026-12-21".
export const dateTimeText = (d, timed) => (timed ? `${isoDay(d)} ${new Date(+d).toISOString().slice(11, 16)}` : isoDay(d));
export const hhmm = (d) => new Date(+d).toISOString().slice(11, 16);

// One written range ([start], [start, end], [start, span]) -> { start, end, stop, timed, single } or null.
// `open`: a lone start in the last actual range runs to `now` (timed) or to `today` (date-only).
export function resolveRange(items, { open = false, today = null, now = null } = {}) {
  const list = Array.isArray(items) ? items : [items];
  const s = parseDateTime(list[0]);
  if (!s) return null;
  const second = list.length > 1 && list[1] !== "" ? list[1] : null;
  if (second == null) {
    if (open) {
      if (s.timed) { const to = now ?? today ?? s.date; return { start: s.date, end: to, stop: +to, timed: true, single: true }; }
      const to = today ?? s.date;
      return { start: s.date, end: to, stop: +to + DAY, timed: false, single: true };
    }
    return s.timed
      ? { start: s.date, end: s.date, stop: +s.date, timed: true, single: true }
      : { start: s.date, end: s.date, stop: +s.date + DAY, timed: false, single: true };
  }
  const span = parseSpan(typeof second === "string" ? second : "");
  if (span) {
    if (span.days != null && !s.timed) {
      const end = new Date(+s.date + (span.days - 1) * DAY);
      return { start: s.date, end, stop: +end + DAY, timed: false, single: false };
    }
    const stop = +s.date + span.ms;
    return { start: s.date, end: new Date(stop), stop, timed: true, single: false };
  }
  const e = parseDateTime(second);
  if (!e) return resolveRange([list[0]], { open, today, now });
  if (!s.timed && !e.timed) {
    let [a, b] = [s.date, e.date];
    if (b < a) [a, b] = [b, a];
    return { start: a, end: b, stop: +b + DAY, timed: false, single: false };
  }
  let a = +s.date;
  let b = e.timed ? +e.date : +e.date + DAY; // a date-only end means the end of that day
  if (b < a) [a, b] = [b, a];
  return { start: new Date(a), end: new Date(b), stop: b, timed: true, single: false };
}

// Exclusive end instant of a segment from the model ({ start, end, timed }).
export const segStop = (s) => (s.timed ? +s.end : +s.end + DAY);

// Write a range back after its start and/or end moved, keeping how it was written: a span stays a span (in the same
// units where it can), a date-only value stays date-only, a datetime stays a datetime.
//   r: the written range, start/stop: the new instants, timed: whether this range is timed.
export function writeRange(r, start, stop, timed, { open = false } = {}) {
  const first = timed ? dateTimeText(start, true) : isoDay(start);
  if (open) return [first];
  const second = r.length > 1 && r[1] !== "" ? r[1] : null;
  if (!timed) {
    const lastDay = new Date(+stop - DAY);
    const span = parseSpan(typeof second === "string" ? second : "");
    if (span?.days != null) {
      const n = Math.round((+stop - +start) / DAY);
      return [first, /w/i.test(second) && n % 7 === 0 ? `${n / 7}w` : `${n}d`];
    }
    if (second == null) return +lastDay === +start ? [first] : [first, isoDay(lastDay)];
    return [first, isoDay(lastDay)];
  }
  if (second == null && +stop === +start) return [first];
  const span = parseSpan(typeof second === "string" ? second : "");
  if (span) return [first, span.ms === +stop - +start ? second : spanText(+stop - +start, second)];
  return [first, dateTimeText(new Date(stop), true)];
}

// ---- Working hours ------------------------------------------------------------------------------------------------
// work = { start, end, breaks: [[from, to]] } in minutes after midnight; `offDay(date)` says a whole day is off
// (weekend, holiday). Working intervals of one day as [[fromMs, toMs]] (absolute).
export function workIntervals(day, work, offDay = null) {
  if (offDay?.(day)) return [];
  const base = +dayOf(day);
  let parts = [[work.start, work.end]];
  for (const [bs, be] of work.breaks ?? []) {
    const next = [];
    for (const [a, b] of parts) {
      if (be <= a || bs >= b) { next.push([a, b]); continue; }
      if (bs > a) next.push([a, bs]);
      if (be < b) next.push([be, b]);
    }
    parts = next;
  }
  return parts.filter(([a, b]) => b > a).map(([a, b]) => [base + a * MINUTE, base + b * MINUTE]);
}

// Working time inside [start, stop) (ms), skipping nights, breaks and days off.
export function workingMs(start, stop, work, offDay = null) {
  if (!(+stop > +start) || !work) return 0;
  let total = 0;
  for (let d = +dayOf(start); d < +stop; d += DAY) {
    for (const [a, b] of workIntervals(new Date(d), work, offDay)) total += Math.max(0, Math.min(b, +stop) - Math.max(a, +start));
  }
  return total;
}

// "1時間30分" / "1 h 30 min" style text through a translator: tr("dur.hm", { h, m }) etc.
export function durationText(ms, tr) {
  const sign = ms < 0 ? "-" : "";
  const min = Math.round(Math.abs(ms) / MINUTE);
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  const parts = [];
  if (d) parts.push(tr("dur.d", { n: d }));
  if (h) parts.push(tr("dur.h", { n: h }));
  if (m || !parts.length) parts.push(tr("dur.m", { n: m }));
  return sign + parts.join(tr("dur.sep"));
}
