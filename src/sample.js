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
