// Japanese public holidays (computed, so they work offline for any year) and user-defined company holidays.
// No DOM, so it runs under Node tests. Holidays only change how the chart is shaded: they never move a bar,
// change a duration or widen the date range.
//
//   holidayMap(start, end, { japan: true, company: parseCompanyHolidays(text) })
//     -> Map("2026-12-23" -> { name, kind: "holiday" | "company" })   for every holiday in [start, end)

const DAY = 86400000;
const utc = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
export const isoDay = (d) => d.toISOString().slice(0, 10);

// n-th Monday of a month (1-based month).
function nthMonday(y, m, n) {
  const first = utc(y, m, 1);
  const offset = (8 - first.getUTCDay()) % 7; // days to the first Monday
  return 1 + offset + (n - 1) * 7;
}

// Equinox days, valid for 1980-2099 (the standard approximation used by the National Astronomical Observatory tables).
const vernal = (y) => Math.floor(20.8431 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
const autumnal = (y) => Math.floor(23.2488 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));

const cache = new Map();

// Every public holiday of one year: Map(iso -> name). Covers the rules in force from 2000 on (earlier years get the
// same fixed holidays, which is close enough for shading a chart).
export function japaneseHolidays(year) {
  if (cache.has(year)) return cache.get(year);
  const y = year;
  const base = [];
  const add = (m, d, name) => base.push([utc(y, m, d), name]);

  add(1, 1, "元日");
  add(1, y >= 2000 ? nthMonday(y, 1, 2) : 15, "成人の日");
  add(2, 11, "建国記念の日");
  if (y >= 2020) add(2, 23, "天皇誕生日");
  if (y >= 1980 && y <= 2099) add(3, vernal(y), "春分の日");
  add(4, 29, y >= 2007 ? "昭和の日" : "みどりの日");
  add(5, 3, "憲法記念日");
  if (y >= 2007) add(5, 4, "みどりの日");
  add(5, 5, "こどもの日");
  if (y === 2020) add(7, 23, "海の日");
  else if (y === 2021) add(7, 22, "海の日");
  else if (y >= 2003) add(7, nthMonday(y, 7, 3), "海の日");
  else if (y >= 1996) add(7, 20, "海の日");
  if (y === 2020) add(8, 10, "山の日");
  else if (y === 2021) add(8, 8, "山の日");
  else if (y >= 2016) add(8, 11, "山の日");
  add(9, y >= 2003 ? nthMonday(y, 9, 3) : 15, "敬老の日");
  if (y >= 1980 && y <= 2099) add(9, autumnal(y), "秋分の日");
  if (y === 2020) add(7, 24, "スポーツの日");
  else if (y === 2021) add(7, 23, "スポーツの日");
  else if (y >= 2000) add(10, nthMonday(y, 10, 2), y >= 2020 ? "スポーツの日" : "体育の日");
  else add(10, 10, "体育の日");
  add(11, 3, "文化の日");
  add(11, 23, "勤労感謝の日");
  if (y >= 1989 && y <= 2018) add(12, 23, "天皇誕生日");
  if (y === 2019) {
    add(5, 1, "天皇の即位の日");
    add(10, 22, "即位礼正殿の儀の行われる日");
  }

  const out = new Map(base.map(([d, name]) => [isoDay(d), name]));

  // 国民の休日: a weekday squeezed between two holidays.
  for (const [d] of base) {
    const next = new Date(+d + DAY);
    const after = new Date(+d + 2 * DAY);
    if (out.has(isoDay(after)) && !out.has(isoDay(next)) && next.getUTCDay() !== 0 && next.getUTCFullYear() === y) {
      out.set(isoDay(next), "国民の休日");
    }
  }
  // 振替休日: a holiday on a Sunday moves to the next day that is not a holiday.
  for (const [d] of base) {
    if (d.getUTCDay() !== 0) continue;
    let n = new Date(+d + DAY);
    while (out.has(isoDay(n))) n = new Date(+n + DAY);
    if (n.getUTCFullYear() === y || n.getUTCMonth() === 0) out.set(isoDay(n), "振替休日");
  }
  const sorted = new Map([...out].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
  cache.set(year, sorted);
  return sorted;
}

// Company holidays, one per line:
//   2026-12-29                       one day
//   2026-12-29 年末年始               one day with a name
//   2026-12-29..2027-01-03 年末年始    a range (also "~" or "〜")
//   12-29..01-04 年末年始              every year (month-day; a range may run over New Year)
//   # comment
export function parseCompanyHolidays(text) {
  const out = [];
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const m = line.match(/^(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}-\d{1,2})(?:\s*(?:\.\.|~|〜|～|–|—)\s*(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}-\d{1,2}))?\s*(.*)$/);
    if (!m) continue;
    const part = (s) => {
      const p = s.split("-").map(Number);
      return p.length === 3 ? { y: p[0], m: p[1], d: p[2] } : { y: null, m: p[0], d: p[1] };
    };
    const start = part(m[1]);
    const end = m[2] ? part(m[2]) : start;
    if (!valid(start) || !valid(end) || (start.y == null) !== (end.y == null)) continue;
    out.push({ start, end, name: m[3].trim() });
  }
  return out;
}
const valid = (p) => p.m >= 1 && p.m <= 12 && p.d >= 1 && p.d <= 31 && (p.y == null || (p.y > 1900 && p.y < 2200));

function companyDays(entries, fromYear, toYear) {
  const out = new Map();
  const fill = (a, b, name) => {
    if (b < a) return;
    for (let d = a; d <= b && (d - a) / DAY < 400; d = new Date(+d + DAY)) out.set(isoDay(d), name);
  };
  for (const e of entries) {
    if (e.start.y != null) fill(utc(e.start.y, e.start.m, e.start.d), utc(e.end.y, e.end.m, e.end.d), e.name);
    else {
      for (let y = fromYear - 1; y <= toYear; y++) {
        const wraps = e.end.m < e.start.m || (e.end.m === e.start.m && e.end.d < e.start.d);
        fill(utc(y, e.start.m, e.start.d), utc(wraps ? y + 1 : y, e.end.m, e.end.d), e.name);
      }
    }
  }
  return out;
}

export function holidayMap(start, end, { japan = true, company = [] } = {}) {
  const out = new Map();
  if (!start || !end || !(end > start)) return out;
  const y0 = start.getUTCFullYear();
  const y1 = end.getUTCFullYear();
  const lo = isoDay(start);
  const hi = isoDay(end);
  const inRange = (iso) => iso >= lo && iso < hi;
  if (japan) {
    for (let y = y0; y <= y1 && y - y0 < 200; y++) {
      for (const [iso, name] of japaneseHolidays(y)) if (inRange(iso)) out.set(iso, { name, kind: "holiday" });
    }
  }
  if (company?.length) {
    for (const [iso, name] of companyDays(company, y0, y1)) {
      if (!inRange(iso)) continue;
      const prev = out.get(iso);
      out.set(iso, { name: prev ? `${prev.name} / ${name}`.replace(/ \/ $/, "") : name, kind: prev ? "holiday" : "company" });
    }
  }
  return out;
}
