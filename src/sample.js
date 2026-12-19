// OpenGantt Enhanced: ready-made ```gantt blocks for the "insert" commands.
// Dates are relative to `today`, so a new sample always lands around the visible "today" line.

import { t } from "./i18n.js";

const DAY = 86400000;
const iso = (d) => d.toISOString().slice(0, 10);

// Today's local calendar date as a UTC midnight (the same convention as model.js).
export function localToday(now = new Date()) {
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

// YAML text (without the fence) of a small sample that shows the main features.
export function sampleYaml(today = localToday()) {
  const d = (n) => iso(new Date(+today + n * DAY));
  return [
    `title: ${t("smp.title")}`,
    "scale: day",
    "rows:",
    `  - label: ${t("smp.design")}`,
    "    children:",
    `      - label: ${t("smp.research")}`,
    `        plan: [${d(-7)}, ${d(-3)}]`,
    `        fact: [${d(-7)}, ${d(-2)}]`,
    `      - label: ${t("smp.spec")}`,
    `        plan: [${d(-2)}, 4d]`,
    `        fact: [${d(-1)}]`,
    "        progress: 40",
    `      - label: ${t("smp.review")}`,
    `        plan: [${d(3)}]`,
    `  - label: ${t("smp.build")}`,
    `    plan: [${d(4)}, ${d(14)}]`,
    `    tags: [${t("smp.tag")}]`,
    `  - label: ${t("smp.test")}`,
    `    plan: [${d(15)}, 5d]`,
    "markers:",
    `  - date: ${d(21)}`,
    `    label: ${t("smp.release")}`,
  ].join("\n");
}

// YAML text of a minimal chart with one task starting today.
export function blankYaml(today = localToday()) {
  return ["rows:", `  - label: ${t("smp.task1")}`, `    plan: [${iso(today)}, 5d]`].join("\n");
}

// ---- Enhanced: schedules with times (scale: hour) ---------------------------------------------------------------------
const at = (day, n, hhmm) => `"${iso(new Date(+day + n * DAY))} ${hhmm}"`;
// The tick interval, working hours and lunch break are left to the plugin settings (Settings → Hour scale) and the
// chart's clock button, so they follow what the reader set there; the comment shows how to fix them in the YAML.
const HOURS_HEAD = (title, extra = []) => [
  `title: ${title}`,
  "scale: hour",
  `# ${t("smp.hoursHint")}`,
  '# timeStep: 30m',
  '# workingHours: { start: "08:00", end: "18:00", breaks: [["12:00", "13:00"]] }',
  ...extra,
  "rows:",
];

// One working day, task after task. Every value can be changed afterwards (dates, times, durations).
export function dayScheduleYaml(today = localToday()) {
  return [
    ...HOURS_HEAD(t("smp.dayTitle")),
    `  - label: ${t("smp.mail")}`,
    `    plan: [${at(today, 0, "08:30")}, 30m]`,
    `  - label: ${t("smp.design2")}`,
    `    plan: [${at(today, 0, "09:00")}, 2h]`,
    `  - label: ${t("smp.dreview")}`,
    `    plan: [${at(today, 0, "11:00")}, 1h]`,
    `  - label: ${t("smp.drawing")}`,
    `    plan: [${at(today, 0, "13:00")}, 2h]`,
    `  - label: ${t("smp.perf")}`,
    `    plan: [${at(today, 0, "15:00")}, 90m]`,
    `  - label: ${t("smp.docs")}`,
    `    plan: [${at(today, 0, "16:30")}, 1h]`,
  ].join("\n");
}

// Several days (3 by default): one parent row per day, so a day is added by copying a day's rows. Non-working hours
// are hidden (compressed); an overnight endurance test shows how work across the night still appears.
export function daysScheduleYaml(today = localToday(), days = 3) {
  const n = Math.max(1, Math.min(31, Math.round(days)));
  const lines = HOURS_HEAD(t("smp.daysTitle"), ["workingHours:", "  hideNonWorkingHours: true"]);
  const day = (i) => [`  - label: ${t("smp.dayN", { n: i + 1 })}`, "    children:"];
  const task = (label, plan, extra = []) => [`      - label: ${label}`, `        plan: [${plan}]`, ...extra.map((x) => `        ${x}`)];
  // First day: preparation and a function check. Middle days: evaluation, and an endurance test running overnight into
  // the next day. Last day: results and the report.
  for (let i = 0; i < n; i++) {
    lines.push(...day(i));
    if (i === 0) {
      lines.push(...task(t("smp.prep"), `${at(today, i, "08:30")}, ${at(today, i, "10:00")}`, [`fact: [${at(today, i, "08:35")}, ${at(today, i, "10:15")}]`, "progress: 100"]));
      lines.push(...task(t("smp.check"), `${at(today, i, "10:00")}, 2h`));
    } else if (i < n - 1) {
      lines.push(...task(t("smp.perf"), `${at(today, i, "09:00")}, 90m`));
      lines.push(...task(t("smp.endurance"), `${at(today, i, "13:00")}, ${at(today, i + 1, "10:00")}`));
    } else {
      lines.push(...task(t("smp.results"), `${at(today, i, "10:00")}, 2h`));
      lines.push(...task(t("smp.report"), `${at(today, i, "13:00")}, 3h`));
    }
  }
  return lines.join("\n");
}

// ---- Enhanced: finding a slot for a meeting ---------------------------------------------------------------------------
// The shortest free slot choices (minutes) offered for `freeTime`.
export const FREE_CHOICES = [30, 60, 90, 120];

// The next `n` weekdays after `today` (UTC midnights).
function nextWeekdays(today, n) {
  const out = [];
  for (let d = +today + DAY; out.length < n; d += DAY) {
    const dow = new Date(d).getUTCDay();
    if (dow !== 0 && dow !== 6) out.push(new Date(d));
  }
  return out;
}

// One row per person, each with the times they are busy (several ranges in one `plan`); the chart shades the time when
// everyone is free (at least an hour, in working hours) over the next three weekdays.
export function meetingYaml(today = localToday()) {
  const [d0, d1, d2] = nextWeekdays(today, 3);
  const r = (day, hhmm, span) => `      - [${at(day, 0, hhmm)}, ${span}]`;
  const person = (label, ranges) => [`  - label: ${label}`, "    plan:", ...ranges];
  return [
    `title: ${t("smp.meetTitle")}`,
    "scale: hour",
    "freeTime: 60m",
    `# ${t("smp.meetHint1")}`,
    `# ${t("smp.meetHint2")}`,
    "workingHours:",
    "  hideNonWorkingHours: true",
    "  hideOffDays: true",
    "rows:",
    ...person(t("smp.me"), [r(d0, "09:00", "1h"), r(d0, "14:00", "2h"), r(d1, "10:00", "90m"), r(d2, "13:00", "3h")]),
    ...person(t("smp.memberA"), [r(d0, "08:00", "3h"), r(d1, "13:00", "2h"), r(d1, "16:00", "1h"), r(d2, "09:00", "2h")]),
    ...person(t("smp.memberB"), [r(d0, "15:00", "1h"), `      - [${at(d1, 0, "08:30")}, ${at(d1, 0, "11:00")}]`, r(d2, "16:00", "2h")]),
  ].join("\n");
}

export function fence(yaml, lang = "gantt") {
  return "```" + lang + "\n" + yaml + "\n```\n";
}

// Text to insert at the cursor: the block on lines of its own.
// `before` / `after` are the parts of the current line around the cursor.
export function blockForCursor(block, before = "", after = "") {
  const head = before.trim() ? "\n\n" : "";
  const tail = after.trim() ? "\n" : "";
  return head + block + tail;
}
