// End-to-end checks of the real plugin code in Chromium, against a stand-in for Obsidian
// (test/browser/harness/obsidian-stub.js). This exercises rendering, GUI editing and saving back into a note, but it
// is not a test inside Obsidian itself.
//
//   npm run test:e2e
import esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = await import("playwright")); } catch { ({ chromium } = require(require.resolve("playwright", { paths: [process.cwd(), "/opt/node-tools/node_modules"] }))); }

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const out = await esbuild.build({
  entryPoints: [path.join(root, "test/browser/harness/page.js")],
  bundle: true, format: "esm", write: false, outdir: "/out", target: "es2022",
  plugins: [{ name: "obsidian", setup(b) { b.onResolve({ filter: /^obsidian$/ }, () => ({ path: path.join(root, "test/browser/harness/obsidian-stub.js") })); } }],
  loader: { ".css": "css" },
});
const js = out.outputFiles.find((f) => f.path.endsWith(".js")).text;
const css = out.outputFiles.find((f) => f.path.endsWith(".css")).text;
const yaml = fs.readFileSync(path.join(root, "vendor/js-yaml.min.js"), "utf8");

const NOTE = [
  "# Plan",
  "",
  "Some text before.",
  "",
  "```gantt",
  "title: Release",
  "scale: day",
  "rows:",
  "  # phase one",
  "  - label: Design",
  "    plan: [2026-12-10, 2026-12-15]  # keep me",
  "    children:",
  "      - label: Wireframes",
  "        plan: [2026-12-10, 3d]",
  "      - label: Review",
  "        plan: [2026-12-14]",
  "  - label: Build",
  "    plan: [2026-12-16, 2026-12-24]",
  "    fact: [2026-12-16]",
  "    owner: Sato",
  "```",
  "",
  "Between.",
  "",
  "```gantt",
  "rows:",
  "  - label: Other chart",
  "    plan: [2026-12-01, 2026-12-05]",
  "```",
  "",
  "After.",
].join("\n");

const html = (opts) => `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style>
<style>body{margin:0;font-family:sans-serif;width:1200px;background:var(--background-primary);color:var(--text-normal)} .menu-item{display:block}
body.theme-dark{--background-primary:#1e1e1e;--background-secondary:#262626;--background-modifier-hover:rgba(255,255,255,.07);--background-modifier-border:#363636;
--background-modifier-border-hover:#3f3f3f;--text-normal:#dadada;--text-muted:#b3b3b3;--text-faint:#666;--interactive-accent:#8a5cf5;--text-on-accent:#fff;
--interactive-normal:#2a2a2a;--interactive-hover:#303030;--text-error:#fb464c;--text-accent:#a68af9;--color-red:#fb464c;--color-green:#44cf6e;--color-orange:#e9973f;--color-blue:#027aff}</style></head>
<body class="theme-dark"><div id="note"></div>
<script>${yaml}</script>
<script>window.__initialNote = ${JSON.stringify(opts.note ?? NOTE)}; window.__data = ${JSON.stringify(opts.data ?? null)}; window.__enabled = ${JSON.stringify(opts.enabled ?? [])};
window.__claimed = new Set(${JSON.stringify(opts.claimed ?? [])}); window.__momentLocale = ${JSON.stringify(opts.locale ?? "en")};
${opts.lang ? `localStorage.setItem("language", ${JSON.stringify(opts.lang)});` : ""}</script>
<script type="module">${js.replace(/<\/script>/g, "<\\/script>")}</script></body></html>`;

const browser = await chromium.launch();
const errors = [];
let passed = 0;
async function open(opts = {}) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("dialog", (d) => d.accept());
  await page.route("http://oge.test/**", (r) => r.fulfill({ contentType: "text/html", body: html(opts) }));
  await page.goto("http://oge.test/");
  await page.waitForFunction(() => window.__ready === true);
  if (!opts.noRows) await page.waitForSelector(".epq-row");
  return page;
}
const note = (page) => page.evaluate(() => window.__note);
const settle = (page) => page.waitForTimeout(150);
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ok  ${name}`); }
  catch (e) { console.error(`  FAIL ${name}\n${e.stack}`); process.exitCode = 1; }
}

await test("renders both charts with Japanese UI", async () => {
  const page = await open({ lang: "ja" });
  assert.equal(await page.locator(".epq-gantt-block").count(), 2);
  const bar = await page.locator(".epq-gantt-block").first().locator(".epq-gantt-toolbar").innerText();
  for (const w of ["タスク追加", "編集", "今日", "日", "週", "月", "年", "予定", "実績", "予定・実績"]) assert.ok(bar.includes(w), `toolbar has ${w}: ${bar}`);
  assert.ok(!bar.includes("Add task"));
  // legend hidden by default in simple mode
  assert.ok(await page.locator(".epq-gantt-legend").first().evaluate((e) => e.classList.contains("is-hidden")));
  // header weekday in Japanese
  const head = await page.locator(".epq-gantt-block").first().locator(".epq-head").innerText();
  assert.match(head, /[月火水木金土日]/);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: true });
  await page.close();
});

await test("English when language setting is en", async () => {
  const page = await open({ data: { language: "en" }, lang: "ja" });
  const bar = await page.locator(".epq-gantt-toolbar").first().innerText();
  assert.ok(bar.includes("Add task"), bar);
  await page.close();
});

await test("rename a task inline (double-click, Enter) keeps comments and other blocks", async () => {
  const page = await open({ lang: "ja" });
  const name = page.locator(".epq-gantt-block").first().locator('.epq-row[data-task="r.1"] .epq-nname');
  await name.dblclick();
  const input = page.locator("input.epq-rename");
  await input.fill("Build & test");
  await input.press("Enter");
  await page.waitForFunction(() => window.__note.includes("Build & test"));
  const text = await note(page);
  assert.ok(text.includes("  # phase one"), "comment kept");
  assert.ok(text.includes("plan: [2026-12-10, 2026-12-15]  # keep me"), "inline comment kept");
  assert.ok(text.includes("owner: Sato"), "unknown key kept");
  assert.ok(text.includes("label: Other chart"), "other block intact");
  assert.ok(text.startsWith("# Plan\n\nSome text before."));
  assert.ok(text.endsWith("After."));
  // Esc cancels
  await settle(page);
  await page.locator(".epq-gantt-block").first().locator('.epq-row[data-task="r.0"] .epq-nname').dblclick();
  await page.locator("input.epq-rename").fill("nope");
  await page.locator("input.epq-rename").press("Escape");
  await settle(page);
  assert.ok(!(await note(page)).includes("nope"));
  await page.close();
});

await test("drag a bar moves both dates by whole days; undo/redo", async () => {
  const page = await open();
  const block = page.locator(".epq-gantt-block").first();
  const bar = block.locator('rect.is-draggable[data-task="r.1"]').first();
  const box = await bar.boundingBox();
  assert.ok(box, "draggable bar exists");
  const ppd = await page.evaluate(() => window.__plugin.blocks.values().next().value.lastDraw.axis.ppd ?? 0);
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 10, y, { steps: 2 });
  await page.mouse.move(x + 2 * (ppd || 40) + 3, y, { steps: 5 });
  assert.ok(await page.locator(".epq-drag-label").count(), "drag label shown");
  await page.mouse.up();
  await page.waitForFunction(() => window.__note.includes("2026-12-18, 2026-12-26"));
  assert.ok((await note(page)).includes("fact: [2026-12-16]"), "actual untouched");
  await settle(page);
  await page.locator(".epq-gantt-block").first().focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction(() => window.__note.includes("2026-12-16, 2026-12-24"));
  await settle(page);
  await page.locator(".epq-gantt-block").first().focus();
  await page.keyboard.press("Control+Shift+z");
  await page.waitForFunction(() => window.__note.includes("2026-12-18, 2026-12-26"));
  await page.close();
});

await test("resize the right edge keeps the duration form", async () => {
  const page = await open();
  const bar = page.locator(".epq-gantt-block").first().locator('rect.is-draggable[data-task="r.0.0"]').first();
  const box = await bar.boundingBox();
  const ppd = await page.evaluate(() => window.__plugin.blocks.values().next().value.lastDraw.axis.ppd);
  const x = box.x + box.width - 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + ppd * 2 + 2, y, { steps: 6 });
  await page.mouse.up();
  await page.waitForFunction(() => window.__note.includes("plan: [2026-12-10, 5d]"));
  await page.close();
});

await test("context menu: add child, duplicate, delete, move", async () => {
  const page = await open({ lang: "ja" });
  const row = () => page.locator(".epq-gantt-block").first().locator('.epq-row[data-task="r.1"] .epq-nname');
  await row().click({ button: "right" });
  const items = await page.locator(".menu .menu-item").allInnerTexts();
  for (const w of ["編集", "複製", "上に追加", "下に追加", "子タスク追加", "上へ移動", "下へ移動", "色変更", "削除"]) assert.ok(items.some((x) => x.includes(w)), `menu has ${w}: ${items}`);
  await page.locator(".menu .menu-item", { hasText: "子タスク追加" }).click();
  await page.waitForFunction(() => /owner: Sato\n    children:\n      - label: 新しいタスク/.test(window.__note));
  // the new task opens for renaming
  await page.waitForSelector("input.epq-rename");
  await page.locator("input.epq-rename").fill("Child A");
  await page.locator("input.epq-rename").press("Enter");
  await page.waitForFunction(() => window.__note.includes("label: Child A"));
  await settle(page);
  await row().click({ button: "right" });
  await page.locator(".menu .menu-item", { hasText: "複製" }).click();
  await page.waitForFunction(() => window.__note.includes("Build（コピー）"));
  await settle(page);
  await page.locator(".epq-gantt-block").first().locator('.epq-row[data-task="r.2"] .epq-nname').click({ button: "right" });
  await page.locator(".menu .menu-item", { hasText: "上へ移動" }).click();
  await page.waitForFunction(() => window.__note.indexOf("コピー") < window.__note.indexOf("label: Build\n"));
  await settle(page);
  await page.locator(".epq-gantt-block").first().locator('.epq-row[data-task="r.1"] .epq-nname').click({ button: "right" });
  await page.locator(".menu .menu-item", { hasText: "削除" }).click();
  await page.waitForFunction(() => !window.__note.includes("コピー"));
  assert.ok((await note(page)).includes("# keep me"));
  await page.close();
});

await test("drag a row to reorder", async () => {
  const page = await open();
  const block = page.locator(".epq-gantt-block").first();
  const grip = block.locator('.epq-row[data-task="r.1"] .epq-rowgrip');
  await block.locator('.epq-row[data-task="r.1"]').hover();
  const gb = await grip.boundingBox();
  const target = await block.locator('.epq-row[data-task="r.0"]').boundingBox();
  await page.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2);
  await page.mouse.down();
  await page.mouse.move(gb.x + 3, target.y + 4, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(() => window.__note.indexOf("label: Build") < window.__note.indexOf("label: Design"));
  const text = await note(page);
  assert.ok(text.includes("      - label: Wireframes"), "children stay with their parent");
  await page.close();
});

await test("quick edit (double-click bar) saves dates and progress", async () => {
  const page = await open({ lang: "ja" });
  await page.locator(".epq-gantt-block").first().locator('rect.is-draggable[data-task="r.1"]').first().dblclick();
  await page.waitForSelector(".epq-gantt-popover.is-quick");
  const dates = page.locator(".is-quick input[type=date]");
  await dates.nth(1).fill("2026-12-28");
  await page.locator(".is-quick input[type=number]").fill("40");
  await page.locator(".is-quick button.mod-cta").click();
  await page.waitForFunction(() => window.__note.includes("2026-12-16, 2026-12-28") && window.__note.includes("progress: 40"));
  await page.close();
});

await test("view state is remembered per chart", async () => {
  const page = await open();
  const second = page.locator(".epq-gantt-block").nth(1);
  await second.locator(".epq-seg-group button", { hasText: "Week" }).click();
  await page.waitForTimeout(1700);
  const data = await page.evaluate(() => window.__data);
  const keys = Object.keys(data.views).filter((k) => data.views[k].scale);
  assert.deepEqual(keys.map((k) => data.views[k].scale), ["week"]);
  assert.ok(keys[0].endsWith("#1"), keys[0]);
  await page.evaluate(() => window.__draw());
  await settle(page);
  assert.ok(await page.locator(".epq-gantt-block").nth(1).locator(".epq-seg-group button.is-active", { hasText: "Week" }).count());
  assert.ok(await page.locator(".epq-gantt-block").nth(0).locator(".epq-seg-group button.is-active", { hasText: "Day" }).count());
  await page.close();
});

await test("holidays and weekends shaded; Japanese holiday names", async () => {
  const page = await open({ lang: "ja", data: { companyHolidays: "2026-12-29..2027-01-03 年末年始" } });
  const block = page.locator(".epq-gantt-block").first();
  assert.ok(await block.locator(".epq-day-saturday").count() > 0);
  assert.ok(await block.locator(".epq-day-sunday").count() > 0);
  const html = await block.innerHTML();
  assert.ok(html.includes("年末年始"), "company holiday name");
  await page.close();
});

await test("toolbar modes, more menu, full screen, settings", async () => {
  const page = await open({ data: { toolbarMode: "standard" } });
  const tb = await page.locator(".epq-gantt-toolbar").first().innerText();
  assert.ok(tb.includes("Columns") && tb.includes("Sort"), tb);
  await page.locator(".epq-more").first().click();
  assert.ok((await page.locator(".menu .menu-item").allInnerTexts()).length > 0);
  await page.keyboard.press("Escape");
  await page.locator(".menu").evaluate((m) => m.remove()).catch(() => {});
  await page.locator('.epq-gantt-toolbar [aria-label="Full screen"]').first().click();
  assert.ok(await page.locator("body > .epq-gantt-block.is-expanded").count());
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".is-expanded").count(), 0);
  assert.equal(await page.locator(".epq-gantt-block").count(), 2);
  // settings tab renders
  await page.evaluate(() => { const t = window.__plugin.tabs[0]; document.body.appendChild(t.containerEl); t.display(); });
  assert.ok(await page.locator(".setting-item").count() > 10);
  await page.close();
});

await test("warns when the original OpenGantt is enabled; still renders when ```gantt is taken", async () => {
  const page = await open({ enabled: ["gantt"], claimed: ["gantt"], noRows: true });
  const n = await page.evaluate(() => window.__notices);
  assert.ok(n.some((x) => /OpenGantt/.test(x)), n.join("|"));
  const langs = await page.evaluate(() => Object.keys(window.__plugin.processors));
  assert.deepEqual(langs.sort(), ["epq-gantt", "gantt-enhanced"]);
  await page.close();
});

await test("unload removes listeners and styles", async () => {
  const page = await open();
  await page.evaluate(() => { window.__plugin.unload(); });
  const left = await page.evaluate(() => [!!document.getElementById("oge-themes"), !!document.getElementById("oge-custom-css")]);
  assert.deepEqual(left, [false, false]);
  await page.close();
});

await test("commands insert a sample / empty chart at the cursor and it renders", async () => {
  const page = await open({ lang: "ja" });
  const r = await page.evaluate(async () => {
    const p = window.__plugin;
    const names = Object.values(p.commands).map((c) => c.name);
    // a minimal Editor over the note text
    let lines = window.__note.split("\n");
    let cursor = { line: 2, ch: lines[2].length }; // end of "Some text before."
    const editor = {
      getCursor: () => cursor,
      getLine: (n) => lines[n],
      setCursor: (c) => { cursor = c; },
      replaceRange(text, at) {
        const l = lines[at.line];
        lines.splice(at.line, 1, ...(l.slice(0, at.ch) + text + l.slice(at.ch)).split("\n"));
      },
    };
    p.commands["insert-sample"].editorCallback(editor);
    const afterSample = lines.join("\n");
    const sampleCursor = { ...cursor };
    cursor = { line: lines.length - 1, ch: lines.at(-1).length }; // end of "After."
    p.commands["insert-empty"].editorCallback(editor);
    await p.app.vault.process(null, () => lines.join("\n"));
    return { names, afterSample, sampleCursor, text: lines.join("\n") };
  });
  assert.deepEqual(r.names, ["ガントチャートのサンプルを挿入", "空のガントチャートを挿入", "1日の作業スケジュールを挿入", "3日間の作業スケジュールを挿入", "サンプルのガントチャートで新規ノートを作成"]);
  assert.ok(r.afterSample.includes("Some text before.\n\n```gantt\ntitle: プロジェクト計画（サンプル）"), r.afterSample);
  assert.ok(r.afterSample.includes("    label: リリース\n```\n\n\n```gantt\ntitle: Release"), "sample ends before the next block");
  assert.equal(r.afterSample.split("\n")[r.sampleCursor.line], "", "cursor after the block");
  assert.ok(r.text.endsWith("After.\n\n```gantt\nrows:\n  - label: タスク1\n" + r.text.split("\n").at(-3) + "\n```\n"));
  await page.waitForFunction(() => document.querySelectorAll(".epq-gantt-block").length === 4);
  await page.waitForSelector('.epq-row .epq-nname:text("仕様書作成")');
  await page.waitForSelector('.epq-row .epq-nname:text("タスク1")');
  await page.close();
});

await test("new sample note; ```gantt-enhanced when the original OpenGantt is enabled", async () => {
  const page = await open({ enabled: ["gantt"], claimed: ["gantt"], noRows: true });
  const r = await page.evaluate(async () => {
    const p = window.__plugin;
    const made = [];
    p.app.vault.create = async (path, data) => { made.push({ path, data }); return { path }; };
    const opened = [];
    p.app.workspace.getLeaf = () => ({ openFile: async (f) => opened.push(f.path) });
    p.app.workspace.getActiveFile = () => null;
    await p.commands["new-sample-note"].callback();
    return { made, opened };
  });
  assert.equal(r.made.length, 1);
  assert.equal(r.made[0].path, "Gantt sample.md");
  assert.ok(r.made[0].data.startsWith("```gantt-enhanced\ntitle: Project plan (sample)\n"), r.made[0].data);
  assert.deepEqual(r.opened, ["Gantt sample.md"]);
  await page.close();
});

// ---- Enhanced: the hour scale ---------------------------------------------------------------------------------------
const HNOTE = [
  "# Schedule",
  "",
  "```gantt",
  "title: Test day",
  "scale: hour",
  "timeStep: 30m",
  "workingHours:",
  '  start: "08:00"',
  '  end: "18:00"',
  '  breaks: [["12:00", "13:00"]]',
  "rows:",
  "  # morning",
  "  - label: Prep",
  '    plan: ["2026-12-21 08:30", "2026-12-21 10:00"]  # keep me',
  '    fact: ["2026-12-21 08:35", "2026-12-21 10:15"]',
  "    owner: Sato",
  "  - label: Check",
  '    plan: ["2026-12-21 10:00", 2h]',
  "  - label: Report",
  '    plan: ["2026-12-21 16:00", "2026-12-21 17:00"]',
  "  - label: Next day",
  '    plan: ["2026-12-22 09:00", 90m]',
  "  - label: All day",
  "    plan: [2026-12-22, 2026-12-22]",
  "```",
  "",
  "```gantt",
  "rows:",
  "  - label: Plain",
  "    plan: [2026-12-01, 2026-12-05]",
  "```",
].join("\n");
const hourBlock = (page) => page.locator(".epq-gantt-block").first();
const hourAxis = (page) => page.evaluate(() => { const a = window.__plugin.blocks.values().next().value.lastDraw.axis; return { pph: a.pph, scale: a.scale }; });
async function dragBy(page, bar, dx, where = "middle") {
  const box = await bar.boundingBox();
  assert.ok(box, "bar exists");
  const x = where === "right" ? box.x + box.width - 2 : where === "left" ? box.x + 2 : box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + Math.sign(dx) * 6, y, { steps: 2 });
  await page.mouse.move(x + dx, y, { steps: 6 });
  const label = await page.locator(".epq-drag-label").innerText().catch(() => "");
  await page.mouse.up();
  return label;
}

await test("hour scale: two-tier header, time toolbar, date-only tasks and other charts untouched", async () => {
  const page = await open({ lang: "ja", note: HNOTE });
  const block = hourBlock(page);
  const bar = await block.locator(".epq-gantt-toolbar").innerText();
  for (const w of ["時間", "日", "週", "月", "年"]) assert.ok(bar.includes(w), bar);
  assert.ok(await block.locator(".epq-seg-group button.is-active", { hasText: "時間" }).count());
  assert.ok(await block.evaluate((e) => e.classList.contains("is-hour-scale")));
  assert.ok(await block.locator(".epq-time-btn:not(.is-hidden)").count(), "clock button shown on the hour scale");
  const head = await block.locator(".epq-head").innerText();
  assert.match(head, /12\/21/);
  assert.match(head, /12\/22/);
  assert.match(head, /8:00/);
  const ax = await hourAxis(page);
  assert.equal(ax.scale, "hour");
  assert.equal(ax.pph, 56); // 30-minute ticks, 28 px each
  assert.ok(await block.locator("rect.epq-off-break, .epq-off-break").count(), "lunch shaded");
  // the date-only task is drawn across its whole day
  const all = await block.locator('rect.is-draggable[data-task="r.4"]').first().boundingBox();
  assert.ok(Math.abs(all.width - 24 * 56) < 2, `all-day width ${all.width}`);
  // the second chart stays on the day scale, and nothing was written
  assert.ok(await page.locator(".epq-gantt-block").nth(1).locator(".epq-seg-group button.is-active", { hasText: "日" }).count());
  assert.equal(await note(page), HNOTE);
  // switching the plain chart to hours and back changes no text
  await page.locator(".epq-gantt-block").nth(1).locator(".epq-seg-group button", { hasText: "時間" }).click();
  await settle(page);
  assert.ok(await page.locator(".epq-gantt-block").nth(1).locator('rect.is-draggable[data-task="r.0"]').count());
  await page.locator(".epq-gantt-block").nth(1).locator(".epq-seg-group button", { hasText: "日" }).click();
  await settle(page);
  assert.equal(await note(page), HNOTE);
  if (process.env.SHOT_HOUR) await page.screenshot({ path: process.env.SHOT_HOUR, fullPage: true });
  await page.close();
});

await test("hour scale: drag moves a timed bar by the snap step, keeps the duration form; undo/redo", async () => {
  const page = await open({ note: HNOTE });
  const { pph } = await hourAxis(page);
  const label = await dragBy(page, hourBlock(page).locator('rect.is-draggable[data-task="r.1"]').first(), pph * 0.5 + 3);
  assert.match(label, /10:30/, `drag label: ${label}`);
  assert.match(label, /12:30/);
  await page.waitForFunction(() => window.__note.includes('plan: ["2026-12-21 10:30", 2h]'));
  const text = await note(page);
  assert.ok(text.includes('plan: ["2026-12-21 08:30", "2026-12-21 10:00"]  # keep me') && text.includes("  # morning") && text.includes("owner: Sato"));
  assert.ok(text.includes("plan: [2026-12-22, 2026-12-22]"), "date-only task untouched");
  await settle(page);
  await hourBlock(page).focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction(() => window.__note.includes('plan: ["2026-12-21 10:00", 2h]'));
  await settle(page);
  await hourBlock(page).focus();
  await page.keyboard.press("Control+Shift+z");
  await page.waitForFunction(() => window.__note.includes('plan: ["2026-12-21 10:30", 2h]'));
  await page.close();
});

await test("hour scale: resize the end; snaps to 15 minutes; actual bar drags separately", async () => {
  const page = await open({ note: HNOTE });
  const { pph } = await hourAxis(page);
  await dragBy(page, hourBlock(page).locator('rect.is-draggable[data-task="r.2"]').first(), pph * 0.75 - 4, "right");
  await page.waitForFunction(() => window.__note.includes('plan: ["2026-12-21 16:00", "2026-12-21 17:45"]'));
  await settle(page);
  const fact = hourBlock(page).locator('rect.is-draggable.epq-bar-actual[data-task="r.0"]').first();
  assert.equal(await fact.count(), 1, "actual bar is draggable");
  await dragBy(page, fact, pph * 0.25 + 2);
  // the start snaps to the 15-minute grid; the length (1h40m) is kept
  await page.waitForFunction(() => window.__note.includes('fact: ["2026-12-21 08:45", "2026-12-21 10:25"]'), null, { timeout: 3000 }).catch(async () => assert.fail(await note(page)));
  assert.ok((await note(page)).includes('plan: ["2026-12-21 08:30", "2026-12-21 10:00"]  # keep me'), "plan untouched");
  await page.close();
});

await test("hour scale, night and lunch hidden: drag across the day boundary maps to working time", async () => {
  const page = await open({ note: HNOTE, data: { nonWorking: "hide", showBreaks: false } });
  const { pph } = await hourAxis(page);
  const width = await page.evaluate(() => window.__plugin.blocks.values().next().value.lastDraw.axis.width);
  assert.equal(width, 2 * 9 * pph, "two days of 8:00-18:00 less lunch");
  assert.ok(await hourBlock(page).locator(".epq-seam").count(), "seams drawn where time is hidden");
  // Report 16:00-17:00 moved by two working hours: 18:00 is followed by 8:00 the next morning
  await dragBy(page, hourBlock(page).locator('rect.is-draggable[data-task="r.2"]').first(), pph * 2 + 3);
  await page.waitForFunction(() => window.__note.includes('plan: ["2026-12-22 08:00", "2026-12-22 09:00"]'), null, { timeout: 3000 }).catch(async () => {
    assert.fail(`unexpected text:\n${await note(page)}`);
  });
  await page.close();
});

await test("hour scale: quick edit with dates and times; duration follows the end", async () => {
  const page = await open({ lang: "ja", note: HNOTE });
  await hourBlock(page).locator('rect.is-draggable[data-task="r.3"]').first().dblclick();
  await page.waitForSelector(".epq-gantt-popover.is-quick.is-timed");
  const times = page.locator(".is-quick input[type=time]");
  assert.equal(await times.nth(0).inputValue(), "09:00");
  assert.equal(await times.nth(1).inputValue(), "10:30");
  const dur = page.locator(".is-quick .epq-qe-dur, .is-quick input[type=text][placeholder='2h, 90m']").first();
  assert.equal(await dur.inputValue(), "90m");
  await times.nth(0).fill("09:30");
  await dur.fill("2h");
  assert.equal(await times.nth(1).inputValue(), "11:30");
  assert.match(await page.locator(".is-quick .epq-qe-durinfo").first().innerText(), /2時間/);
  await page.locator(".is-quick button.mod-cta").click();
  await page.waitForFunction(() => window.__note.includes('plan: ["2026-12-22 09:30", 2h]'));
  // a date-only task opens with empty times and saves as dates
  await settle(page);
  await hourBlock(page).locator('rect.is-draggable[data-task="r.4"]').first().dblclick();
  await page.waitForSelector(".epq-gantt-popover.is-quick");
  assert.equal(await page.locator(".is-quick input[type=time]").nth(0).inputValue(), "");
  await page.locator(".is-quick input[type=number]").fill("30");
  await page.locator(".is-quick button.mod-cta").click();
  await page.waitForFunction(() => window.__note.includes("progress: 30"));
  assert.ok((await note(page)).includes("plan: [2026-12-22, 2026-12-22]"), "still date-only");
  await page.close();
});

await test("hour scale: per-chart time settings are remembered and never touch the note", async () => {
  const page = await open({ lang: "ja", note: HNOTE });
  await hourBlock(page).locator(".epq-time-btn").click();
  await page.waitForSelector(".epq-gantt-popover.is-time");
  const sel = page.locator(".is-time select");
  await sel.nth(0).selectOption("15");
  await settle(page);
  assert.equal((await hourAxis(page)).pph, 112);
  await page.locator(".is-time select").nth(2).selectOption("hide").catch(async () => {
    await hourBlock(page).locator(".epq-time-btn").click();
    await page.locator(".is-time select").nth(2).selectOption("hide");
  });
  await page.waitForTimeout(1700);
  const data = await page.evaluate(() => window.__data);
  const saved = Object.values(data.views).find((v) => v.time);
  assert.equal(saved.time.step, 15);
  assert.equal(saved.time.nonWorking, "hide");
  assert.equal(await note(page), HNOTE);
  await page.evaluate(() => window.__draw());
  await settle(page);
  assert.equal((await hourAxis(page)).pph, 112, "restored after re-render");
  assert.ok(await hourBlock(page).locator(".epq-seam").count());
  await page.close();
});

await test("hour scale: add task, full screen, fit all, export and print", async () => {
  const page = await open({ lang: "ja", note: HNOTE, data: { toolbarMode: "standard" } });
  const res = await page.evaluate(() => {
    const b = window.__plugin.blocks.values().next().value;
    const svg = b.buildSvg ? b.buildSvg() : null;
    return { model: b.exportModel("print").axis.scale, svg: typeof svg === "string" ? svg.slice(0, 5) : svg?.svg?.slice(0, 5) ?? null };
  });
  assert.equal(res.model, "hour");
  // fit all keeps the hour scale and squeezes the hours into the visible width
  await page.evaluate(() => { const b = window.__plugin.blocks.values().next().value; b.fitAll(); b.goToday(); });
  await settle(page);
  const fit = await hourAxis(page);
  assert.equal(fit.scale, "hour");
  assert.ok(fit.pph < 56, `fitted ${fit.pph}`);
  await hourBlock(page).locator(".epq-gantt-toolbar button", { hasText: "タスク追加" }).click();
  await page.waitForFunction(() => /- label: [^\n]+\n\s+plan: \["\d{4}-\d{2}-\d{2} \d{2}:\d{2}", 1h\]/.test(window.__note));
  await settle(page);
  await hourBlock(page).locator('.epq-gantt-toolbar [aria-label="全画面"], .epq-gantt-toolbar [aria-label="Full screen"]').first().click();
  assert.ok(await page.locator("body > .epq-gantt-block.is-expanded.is-hour-scale").count());
  await page.keyboard.press("Escape");
  await page.close();
});

await test("commands insert the 1-day and 3-day schedules, which render on the hour scale", async () => {
  const page = await open({ lang: "ja" });
  await page.evaluate(async () => {
    const p = window.__plugin;
    let lines = window.__note.split("\n");
    let cursor = { line: lines.length - 1, ch: lines.at(-1).length };
    const editor = {
      getCursor: () => cursor, getLine: (n) => lines[n], setCursor: (c) => { cursor = c; },
      replaceRange(text, at) { const l = lines[at.line]; lines.splice(at.line, 1, ...(l.slice(0, at.ch) + text + l.slice(at.ch)).split("\n")); },
    };
    p.commands["insert-day-schedule"].editorCallback(editor);
    cursor = { line: lines.length - 1, ch: lines.at(-1).length };
    p.commands["insert-days-schedule"].editorCallback(editor);
    await p.app.vault.process(null, () => lines.join("\n"));
  });
  await page.waitForFunction(() => document.querySelectorAll(".epq-gantt-block.is-hour-scale").length === 2);
  const text = await note(page);
  assert.ok(text.includes("scale: hour") && text.includes("hideNonWorkingHours: true"));
  assert.ok(await page.locator(".epq-gantt-block").nth(3).locator(".epq-seam").count());
  await page.close();
});

await browser.close();
if (errors.length) { console.error("page errors:\n  " + [...new Set(errors)].join("\n  ")); process.exitCode = 1; }
console.log(`e2e: ${passed} passed${process.exitCode ? ", with failures" : ""}`);
