// End-to-end checks of the real plugin code in Chromium, against a stand-in for Obsidian
// (test/browser/harness/obsidian-stub.js). This exercises rendering, GUI editing and saving back into a note, but it
// is not a test inside Obsidian itself.
//
//   npm run test:e2e
//   E2E_SHARD=1/4 npm run test:e2e   (every 4th test; run the four shards side by side to finish sooner)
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
  // `opts.now` pins the page's clock (timers still run) for a test whose result depends on where today falls
  if (opts.now) await page.clock.setFixedTime(new Date(opts.now));
  await page.route("http://oge.test/**", (r) => r.fulfill({ contentType: "text/html", body: html(opts) }));
  await page.goto("http://oge.test/");
  await page.waitForFunction(() => window.__ready === true);
  if (!opts.noRows) await page.waitForSelector(".epq-row");
  return page;
}
const note = (page) => page.evaluate(() => window.__note);
const settle = (page) => page.waitForTimeout(150);
const [shard, shards] = (process.env.E2E_SHARD ?? "1/1").split("/").map(Number);
let nth = 0;
async function test(name, fn) {
  if (nth++ % shards !== shard - 1) return;
  try { await fn(); passed++; console.log(`  ok  ${name}`); }
  catch (e) { console.error(`  FAIL ${name}\n${e.stack}`); process.exitCode = 1; }
}

await test("renders both charts with Japanese UI", async () => {
  const page = await open({ lang: "ja" });
  assert.equal(await page.locator(".epq-gantt-block").count(), 2);
  const bar = await page.locator(".epq-gantt-block").first().locator(".epq-gantt-toolbar").innerText();
  for (const w of ["タスク追加", "編集", "今日", "日", "週", "月", "年", "予定", "実績", "予定・実績（上下）", "予定・実績（重ね合わせ）"]) assert.ok(bar.includes(w), `toolbar has ${w}: ${bar}`);
  assert.ok(!bar.includes("Add task"));
  // the short legend, with the rest folded away
  const legend = page.locator(".epq-gantt-legend").first();
  assert.deepEqual((await legend.innerText()).split(/\n+/).map((x) => x.trim()).filter(Boolean), ["予定", "実績", "進捗率", "本日", "詳細"]);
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

// Today before Build's dates (12-16..12-24): a fixed day keeps the bars in view, whenever the tests run.
const BEFORE_BUILD = "2026-12-12T09:00:00Z";
await test("drag a bar moves both dates by whole days; undo/redo", async () => {
  const page = await open({ now: BEFORE_BUILD });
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
  const page = await open({ now: BEFORE_BUILD });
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
  await block.locator('.epq-row[data-task="r.1"]').locator(".epq-nc").hover(); // the row's middle may be the pane border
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
  const page = await open({ lang: "ja", now: BEFORE_BUILD });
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
  assert.deepEqual(r.names, ["ガントチャートのサンプルを挿入", "空のガントチャートを挿入", "1日の作業スケジュールを挿入", "3日間の作業スケジュールを挿入", "打ち合わせの日程調整（空き時間の確認）を挿入", "サンプルのガントチャートで新規ノートを作成"]);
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
// Scroll the timeline so a bar starts just right of the pinned columns.
const reveal = (bar) => bar.evaluate((el) => { const sc = el.closest(".epq-chart"); sc.scrollLeft = Math.max(0, Number(el.getAttribute("x")) - 40); });
async function dragBy(page, bar, dx, where = "middle") {
  await reveal(bar);
  await page.waitForTimeout(50);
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
  await reveal(hourBlock(page).locator('rect.is-draggable[data-task="r.3"]').first());
  await hourBlock(page).locator('rect.is-draggable[data-task="r.3"]').first().dblclick({ position: { x: 10, y: 10 } });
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
  await reveal(hourBlock(page).locator('rect.is-draggable[data-task="r.4"]').first());
  await hourBlock(page).locator('rect.is-draggable[data-task="r.4"]').first().dblclick({ position: { x: 10, y: 10 } });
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

await test("hour settings: switching hidden/shaded/normal keeps the same time in view; reload too", async () => {
  const page = await open({ lang: "ja", note: HNOTE, data: { nonWorking: "hide" }, now: "2026-12-21T09:00:00" }); // the chart opens at today
  const leftTime = () => page.evaluate(() => [...window.__plugin.blocks][0].lastDraw.leftTime());
  const firstBarVisible = () => page.evaluate(() => {
    const b = [...window.__plugin.blocks][0].lastDraw;
    const r = document.querySelector('.epq-gantt-block rect.epq-bar-plan[data-task="r.0"]').getBoundingClientRect();
    const s = b.scroller.getBoundingClientRect();
    return r.right > s.left + b.leftW && r.left < s.right;
  });
  const t0 = await leftTime();
  assert.ok(await firstBarVisible());
  await hourBlock(page).locator(".epq-time-btn").click();
  for (const mode of ["shade", "normal", "hide", "shade"]) {
    await page.locator(".is-time select").nth(2).selectOption(mode);
    await settle(page);
    assert.ok(Math.abs((await leftTime()) - t0) < 60000, `${mode}: same moment at the left edge`);
    assert.ok(await firstBarVisible(), `${mode}: the tasks are still in view`);
  }
  await page.waitForTimeout(1700);
  await page.evaluate(() => window.__draw()); // reopen the note
  await settle(page);
  assert.ok(Math.abs((await leftTime()) - t0) < 60000, "reopened at the same moment");
  await page.close();
});

await test("hour settings: tick interval works after fit-all; controls that can't apply are disabled; typing keeps focus", async () => {
  const page = await open({ lang: "ja", note: HNOTE });
  await page.evaluate(() => [...window.__plugin.blocks][0].fitAll());
  await settle(page);
  assert.notEqual((await hourAxis(page)).pph, 56);
  await hourBlock(page).locator(".epq-time-btn").click();
  await page.locator(".is-time select").nth(0).selectOption("60");
  await settle(page);
  assert.equal((await hourAxis(page)).pph, 28, "60-minute ticks, 28 px each");
  // days off can only be squeezed out of a compressed axis
  const offDays = page.locator('.is-time input[type=checkbox]').nth(1);
  assert.ok(await offDays.isDisabled());
  await page.locator(".is-time select").nth(2).selectOption("hide");
  await settle(page);
  assert.ok(await page.locator('.is-time input[type=checkbox]').nth(1).isEnabled(), "enabled once compressed");
  assert.match(await page.locator(".is-time .epq-time-note").innerText(), /稼働時間だけ/);
  // typing a working-hours start: applied, and the field keeps the focus for the minutes
  const start = page.locator(".is-time input[type=time]").nth(0);
  await start.focus();
  await start.fill("09:00");
  await start.dispatchEvent("change");
  await settle(page);
  assert.equal(await page.evaluate(() => [...window.__plugin.blocks][0].timeConfig().work.start), 540);
  assert.ok(await start.evaluate((el) => el === document.activeElement), "still typing in the same field");
  // an impossible range is refused when the field is left
  await start.fill("19:00");
  await start.dispatchEvent("change");
  await start.blur();
  await settle(page);
  assert.equal(await page.evaluate(() => [...window.__plugin.blocks][0].timeConfig().work.start), 540);
  assert.ok((await page.evaluate(() => window.__notices)).some((n) => /終了時刻/.test(n)));
  assert.equal(await note(page), HNOTE, "nothing written to the note");
  await page.close();
});

await test("hour settings: the templates follow the settings screen's working hours and ticks", async () => {
  const page = await open({ lang: "ja" });
  await page.evaluate(async () => {
    const p = window.__plugin;
    let lines = window.__note.split("\n");
    let cursor = { line: lines.length - 1, ch: lines.at(-1).length };
    const editor = { getCursor: () => cursor, getLine: (n) => lines[n], setCursor: (c) => { cursor = c; }, replaceRange(text, at) { const l = lines[at.line]; lines.splice(at.line, 1, ...(l.slice(0, at.ch) + text + l.slice(at.ch)).split("\n")); } };
    p.commands["insert-day-schedule"].editorCallback(editor);
    await p.app.vault.process(null, () => lines.join("\n"));
  });
  await page.waitForFunction(() => document.querySelectorAll(".epq-gantt-block.is-hour-scale").length === 1);
  const cfg = () => page.evaluate(() => { const b = [...window.__plugin.blocks].find((x) => x.state.scale === "hour"); const c = b.timeConfig(); return { step: c.step, start: c.work.start, end: c.work.end, pph: b.lastDraw.axis.pph }; });
  assert.deepEqual(await cfg(), { step: 30, start: 480, end: 1080, pph: 56 });
  await page.evaluate(() => { Object.assign(window.__plugin.state, { workStart: "09:00", workEnd: "17:30", timeStep: 15 }); window.__plugin.refreshAll(); });
  await settle(page);
  assert.deepEqual(await cfg(), { step: 15, start: 540, end: 1050, pph: 112 });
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

// ---- Enhanced: scrolling and layout -----------------------------------------------------------------------------------
// A note with one chart of n tasks; `span` days per task, each starting a day after the last.
const chartNote = (n, { span = 4, first = "2026-12-01", extra = "" } = {}) => {
  const d0 = Date.parse(`${first}T00:00:00Z`);
  const day = (k) => new Date(d0 + k * 86400000).toISOString().slice(0, 10);
  const rows = n ? Array.from({ length: n }, (_, i) => `  - label: Task ${i}\n    plan: [${day(i)}, ${span}d]`).join("\n") : "  []";
  return `# Note\n\n\`\`\`gantt\n${extra}rows:\n${rows}\n\`\`\`\n\nAfter.`;
};
// Sizes of the first chart: block, scroller, last row, scrollbar strip.
const geom = (page, n = 0) => page.evaluate((n) => {
  const block = document.querySelectorAll(".epq-gantt-block")[n];
  const r = (el) => (el ? el.getBoundingClientRect() : null);
  const sc = block.querySelector(".epq-chart");
  const rows = block.querySelectorAll(".epq-row");
  const bar = block.querySelector(".epq-hbar");
  return {
    block: r(block), host: r(block.querySelector(".epq-gantt-host")), scroller: r(sc), last: r(rows[rows.length - 1]), hbar: r(bar),
    hbarShown: !!bar && getComputedStyle(bar).display !== "none", rows: rows.length,
    left: sc.scrollLeft, top: sc.scrollTop, maxLeft: sc.scrollWidth - sc.clientWidth, vScroll: sc.scrollHeight > sc.clientHeight + 1,
    info: parseFloat(block.querySelector(".epq-inner").style.getPropertyValue("--epq-info-x")) || 0,
  };
}, n);
const blockOf = (page, n = 0) => page.evaluate((n) => [...window.__plugin.blocks][n].viewKey(), n);

await test("height follows the rows: 0, 1, 4 and 10 tasks, no blank under the last row", async () => {
  for (const n of [0, 1, 4, 10]) {
    // 0 rows: every task filtered away (a chart with no rows at all is an error message, as before)
    const page = await open({ note: chartNote(n || 2), data: { toolbarMode: "standard" } });
    if (!n) await page.locator('.epq-gantt-toolbar input[type="search"]').fill("nothing matches");
    await settle(page);
    const g = await geom(page);
    assert.equal(g.rows, n, `${n} rows`);
    const head = 56, row = 40;
    assert.ok(Math.abs(g.scroller.height - (head + Math.max(1, n) * row)) <= 2, `${n}: scroller ${g.scroller.height}`);
    if (n) assert.ok(g.hbar.top - g.last.bottom <= 1, `${n}: scrollbar right under the last row (${g.hbar.top - g.last.bottom})`);
    assert.ok(g.host.bottom - g.scroller.bottom <= 15, `${n}: nothing but the scrollbar under the rows`);
    assert.equal(g.vScroll, false);
    await page.close();
  }
  const empty = await open({ note: chartNote(0), noRows: true });
  assert.equal(await empty.locator(".epq-chart").count(), 0);
  assert.ok((await empty.locator(".epq-gantt-block").boundingBox()).height < 120, "no rows: just the message");
  await empty.close();
});

await test("100 tasks: stops at the maximum height (600 px) and scrolls inside, header stays", async () => {
  const page = await open({ note: chartNote(100) });
  await settle(page);
  let g = await geom(page);
  assert.ok(Math.abs(g.host.height - 600) <= 2, `host ${g.host.height}`);
  assert.ok(g.vScroll);
  assert.ok(g.hbarShown && g.hbar.bottom <= g.host.bottom + 1, "scrollbar at the bottom of the visible area");
  await page.mouse.move(g.scroller.x + 300, g.scroller.y + 200);
  const left0 = g.left;
  await page.mouse.wheel(0, 400);
  await page.waitForFunction(() => document.querySelector(".epq-chart").scrollTop > 0);
  assert.equal((await geom(page)).left, left0, "rows that scroll keep the wheel up and down (not sideways)");
  const head = await page.locator(".epq-head").boundingBox();
  g = await geom(page);
  assert.ok(Math.abs(head.y - g.scroller.y) <= 1, "header stuck to the top");
  // no limit
  await page.close();
  const p2 = await open({ note: chartNote(100), data: { maxHeight: 0 } });
  const g2 = await geom(p2);
  assert.ok(g2.host.height > 100 * 40, `unlimited: ${g2.host.height}`);
  assert.equal(g2.vScroll, false);
  await p2.close();
});

await test("height recalculated on add, fold, expand, filter and row height", async () => {
  const page = await open({ data: { toolbarMode: "standard" } });
  const h = async () => (await geom(page)).host.height;
  const h0 = await h();
  await page.locator('.epq-gantt-block').first().locator('.epq-row[data-task="r.0"] .epq-chev').click();
  await settle(page);
  assert.equal(Math.round(h0 - (await h())), 80, "two children folded away");
  await page.locator('.epq-gantt-block').first().locator('.epq-row[data-task="r.0"] .epq-chev').click();
  await settle(page);
  assert.equal(Math.round(await h()), Math.round(h0));
  await page.locator('.epq-gantt-block').first().locator('.epq-gantt-toolbar input[type="search"]').fill("Build");
  await settle(page);
  assert.ok((await h()) < h0, "filtered");
  await page.locator('.epq-gantt-block').first().locator('.epq-gantt-toolbar input[type="search"]').fill("");
  await settle(page);
  await page.locator(".epq-gantt-block").first().locator(".epq-gantt-toolbar button", { hasText: "Add task" }).click();
  await page.waitForFunction(() => (window.__note.match(/label:/g) || []).length === 6);
  await settle(page);
  assert.equal(Math.round((await h()) - h0), 40, "one more row");
  await page.evaluate(() => { window.__plugin.state.rowHeight = 30; window.__plugin.refreshAll(); });
  await settle(page);
  assert.ok((await h()) < h0, "smaller rows, smaller chart");
  await page.close();
});

await test("horizontal scrollbar: thumb drag, track click, header and bars stay in step, names pinned", async () => {
  const page = await open({ note: chartNote(4, { span: 200 }) });
  await settle(page);
  let g = await geom(page);
  assert.ok(g.hbarShown && g.maxLeft > 1000, `long schedule: ${g.maxLeft}`);
  const thumb = page.locator(".epq-htrack.is-time .epq-hthumb");
  const tb = await thumb.boundingBox();
  assert.ok(tb.width >= 32 && tb.height >= 8, "a thumb you can see and grab");
  const name0 = await page.locator(".epq-nc").first().boundingBox();
  const l0 = g.left;
  await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2);
  await page.mouse.down();
  await page.mouse.move(tb.x + tb.width / 2 + 120, tb.y + tb.height / 2, { steps: 5 });
  await page.mouse.up();
  g = await geom(page);
  assert.ok(g.left > l0 + 100, `thumb drag scrolled ${l0} -> ${g.left}`);
  // to the very end: the last task's end is reachable
  const tb2 = await thumb.boundingBox();
  await page.mouse.move(tb2.x + 4, tb2.y + tb2.height / 2);
  await page.mouse.down();
  await page.mouse.move(tb2.x + 5000, tb2.y + tb2.height / 2, { steps: 3 });
  await page.mouse.up();
  g = await geom(page);
  assert.equal(g.left, g.maxLeft);
  const lastBar = await page.locator('rect.epq-bar-plan[data-task="r.3"]').boundingBox();
  assert.ok(lastBar.x + lastBar.width <= g.scroller.x + g.scroller.width, "the last bar's end is in view");
  // header and body move together, the names don't move
  const days = await page.evaluate(() => {
    const sc = document.querySelector(".epq-chart");
    return [document.querySelector(".epq-hsvg").getBoundingClientRect().left, document.querySelector(".epq-bsvg").getBoundingClientRect().left, sc.scrollLeft];
  });
  assert.ok(Math.abs(days[0] - days[1]) < 0.5, "header and timeline aligned");
  const name1 = await page.locator(".epq-nc").first().boundingBox();
  assert.equal(name1.x, name0.x);
  // a click on the track pages back
  const track = await page.locator(".epq-htrack.is-time").boundingBox();
  await page.mouse.click(track.x + 10, track.y + track.height / 2);
  assert.ok((await geom(page)).left < g.left);
  await page.close();
});

// Three short tasks and one long one: the timeline is long and mostly empty above the last row.
const PAN_NOTE = chartNote(3).replace("```\n\nAfter.", "  - label: Long\n    plan: [2026-12-04, 200d]\n```\n\nAfter.");
await test("Shift+wheel, touchpad swipe and dragging the empty timeline scroll sideways; bars still drag", async () => {
  const page = await open({ note: PAN_NOTE });
  await settle(page);
  let g = await geom(page);
  const at = { x: g.scroller.x + g.scroller.width - 200, y: g.last.y + 20 };
  await page.mouse.move(at.x, at.y);
  const l0 = g.left;
  await page.keyboard.down("Shift");
  await page.mouse.wheel(0, 300);
  await page.keyboard.up("Shift");
  await page.waitForFunction((l0) => document.querySelector(".epq-chart").scrollLeft !== l0, l0);
  const l1 = (await geom(page)).left;
  assert.ok(Math.abs(l1 - l0 - 300) < 2, `shift+wheel ${l0} -> ${l1}`);
  await page.mouse.wheel(-150, 0); // touchpad
  await page.waitForFunction((l1) => document.querySelector(".epq-chart").scrollLeft !== l1, l1);
  const l2 = (await geom(page)).left;
  assert.ok(Math.abs(l2 - (l1 - 150)) < 2, `swipe ${l1} -> ${l2}`);
  // a plain wheel on a chart that fits its rows moves it sideways (no Shift needed)...
  await page.mouse.wheel(0, 200);
  await page.waitForFunction((l2) => document.querySelector(".epq-chart").scrollLeft !== l2, l2);
  const lw = (await geom(page)).left;
  assert.ok(Math.abs(lw - (l2 + 200)) < 2, `plain wheel ${l2} -> ${lw}`);
  await page.mouse.wheel(0, -200);
  await page.waitForFunction((lw) => document.querySelector(".epq-chart").scrollLeft !== lw, lw);
  assert.ok(Math.abs((await geom(page)).left - l2) < 2, "plain wheel back");
  // ...and at an end it is left to the note (not swallowed by the chart)
  const passes = (dy) => page.evaluate(({ x, y, dy }) => {
    const ev = new WheelEvent("wheel", { deltaY: dy, bubbles: true, cancelable: true });
    document.elementFromPoint(x, y).dispatchEvent(ev);
    return !ev.defaultPrevented;
  }, { ...at, dy });
  await page.evaluate(() => { const s = document.querySelector(".epq-chart"); s.scrollLeft = s.scrollWidth; });
  await settle(page);
  assert.equal(await passes(120), true, "right end: the note scrolls");
  assert.equal(await passes(-120), false, "going back left is the chart's");
  await page.evaluate(() => { document.querySelector(".epq-chart").scrollLeft = 0; });
  await settle(page);
  assert.equal(await passes(-120), true, "left end: the note scrolls");
  await page.evaluate((l) => { document.querySelector(".epq-chart").scrollLeft = l; }, l2);
  await settle(page);
  // drag the empty area above the last task's bar (row 0 at the far right is empty)
  const empty = { x: g.scroller.x + g.scroller.width - 30, y: g.last.y - 3 * 40 + 20 };
  assert.equal(await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest("[data-task]:not(.epq-rowhit)"), empty), false, "starts on empty timeline");
  await page.mouse.move(empty.x, empty.y);
  await page.mouse.down();
  await page.mouse.move(empty.x - 250, empty.y, { steps: 6 });
  assert.ok(await page.evaluate(() => document.body.classList.contains("epq-panning")), "grabbing while panning");
  await page.mouse.up();
  const l3 = (await geom(page)).left;
  assert.ok(Math.abs(l3 - (l2 + 250)) < 3, `pan ${l2} -> ${l3}`);
  assert.equal(await note(page), PAN_NOTE, "panning writes nothing");
  assert.equal(await page.locator(".epq-row.is-selected").count(), 0, "panning selects nothing");
  assert.equal(await page.locator(".epq-chart.is-pannable .epq-bsvg").evaluate((el) => getComputedStyle(el).cursor), "grab");
  // a bar still moves its task, not the view
  const bar = page.locator('rect.is-draggable[data-task="r.0"]');
  await bar.evaluate((el) => { el.closest(".epq-chart").scrollLeft = Math.max(0, Number(el.getAttribute("x")) - 40); });
  const bb = await bar.boundingBox();
  const lt = await page.evaluate(() => [...window.__plugin.blocks][0].lastDraw.leftTime());
  await page.mouse.move(bb.x + 60, bb.y + bb.height / 2);
  await page.mouse.down();
  await page.mouse.move(bb.x + 70, bb.y + bb.height / 2, { steps: 2 });
  await page.mouse.move(bb.x + 60 + 28 * 3 + 3, bb.y + bb.height / 2, { steps: 5 });
  await page.mouse.up();
  await page.waitForFunction(() => window.__note.includes("plan: [2026-12-04, 4d]") && !window.__note.includes("plan: [2026-12-01, 4d]"));
  // the same dates stay in view (the axis itself may start later now that the earliest task moved)
  assert.ok(Math.abs((await page.evaluate(() => [...window.__plugin.blocks][0].lastDraw.leftTime())) - lt) < 3600000, "the view stayed");
  await page.close();
});

await test("no horizontal scrollbar when everything fits", async () => {
  // the timeline reaches to today, so with a moving clock the chart would outgrow its width some day
  const page = await open({ now: "2026-12-18T09:00:00", note: chartNote(2, { span: 2, first: "2026-12-17", extra: "padding: 1\n" }) });
  await settle(page);
  const g = await geom(page);
  assert.equal(g.maxLeft, 0);
  assert.equal(g.hbarShown, false);
  await page.close();
});

await test("information columns: own pane and scrollbar, draggable border, saved per chart", async () => {
  const page = await open({ data: { toolbarMode: "standard" } });
  await settle(page);
  const key = await blockOf(page, 0);
  const lastDraw = () => page.evaluate(() => { const d = [...window.__plugin.blocks][0].lastDraw; return { info: d.detailW, full: d.fullDetailW, view: d.timelineView() }; });
  let d = await lastDraw();
  assert.ok(d.view >= 590, `timeline keeps half the width: ${d.view}`);
  // narrow the pane by dragging its border
  const split = await page.locator(".epq-gantt-block").first().locator(".epq-split").boundingBox();
  await page.mouse.move(split.x + 3, split.y + 30);
  await page.mouse.down();
  await page.mouse.move(split.x - 120, split.y + 30, { steps: 6 });
  await page.mouse.up();
  await settle(page);
  const d2 = await lastDraw();
  assert.ok(Math.abs(d.info - 123 - d2.info) <= 3, `pane ${d.info} -> ${d2.info}`);
  assert.ok(d2.view > d.view + 100);
  // its own scrollbar; Shift+wheel over it moves the columns, not the timeline
  assert.ok(await page.locator(".epq-gantt-block").first().locator(".epq-htrack.is-info:not(.is-idle)").count());
  const g0 = await geom(page);
  const cell = await page.locator(".epq-gantt-block").first().locator(".epq-dcw").first().boundingBox();
  await page.mouse.move(cell.x + 20, cell.y + 10);
  await page.keyboard.down("Shift");
  await page.mouse.wheel(0, 80);
  await page.keyboard.up("Shift");
  await settle(page);
  const g1 = await geom(page);
  assert.ok(g1.info > 0, "columns slid");
  assert.equal(g1.left, g0.left, "timeline stayed");
  await page.waitForTimeout(1700);
  const views = (await page.evaluate(() => window.__data)).views;
  assert.equal(views[key].infoW, d2.info);
  assert.equal(Object.values(views).filter((v) => v.infoW != null).length, 1, "only this chart");
  // double-click: automatic again
  await page.locator(".epq-gantt-block").first().locator(".epq-split").dblclick();
  await settle(page);
  assert.equal((await lastDraw()).info, d.info);
  await page.close();
});

await test("fixed height: drag the bottom edge; stays when rows change; double-click back to automatic", async () => {
  const page = await open();
  const h0 = (await geom(page)).host.height;
  const key = await blockOf(page, 0);
  const grip = await page.locator(".epq-gantt-block").first().locator(".epq-gantt-resizer").boundingBox();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + 4);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + 154, { steps: 6 });
  await page.mouse.up();
  await settle(page);
  const h1 = (await geom(page)).host.height;
  assert.ok(Math.abs(h1 - (h0 + 150)) <= 3, `${h0} -> ${h1}`);
  let v = await page.evaluate((k) => window.__plugin.views[k], key);
  assert.equal(v.heightMode, "fixed");
  await page.locator('.epq-gantt-block').first().locator('.epq-row[data-task="r.0"] .epq-chev').click();
  await settle(page);
  assert.equal(Math.round((await geom(page)).host.height), Math.round(h1), "fixed: folding keeps the height");
  // the scrollbar stays right under the last row even with room to spare
  const g = await geom(page);
  assert.ok(g.hbar.top - g.last.bottom <= 1);
  // fullscreen uses the window, then gives the fixed height back
  await page.evaluate(() => [...window.__plugin.blocks][0].setExpanded(true));
  await settle(page);
  const full = await page.locator("body > .epq-gantt-block.is-expanded .epq-gantt-host").boundingBox();
  assert.ok(full.height > 600, `full screen ${full.height}`);
  await page.keyboard.press("Escape");
  await settle(page);
  assert.equal(Math.round((await geom(page)).host.height), Math.round(h1));
  v = await page.evaluate((k) => window.__plugin.views[k], key);
  assert.equal(v.height, Math.round(h1), "full screen didn't overwrite it");
  await page.locator(".epq-gantt-block").first().locator(".epq-gantt-resizer").dblclick();
  await settle(page);
  assert.ok((await geom(page)).host.height < h1 - 50, "automatic again");
  assert.equal((await page.evaluate((k) => window.__plugin.views[k], key)).heightMode, "auto");
  await page.close();
});

await test("a chart with height: in its YAML keeps it; the layout popover switches modes", async () => {
  const page = await open({ note: chartNote(3, { extra: "height: 300\n" }), lang: "ja" });
  await settle(page);
  assert.ok(Math.abs((await geom(page)).host.height - 300) <= 1);
  await page.evaluate(() => [...window.__plugin.blocks][0].openLayoutSettings({ x: 200, y: 200 }));
  await page.waitForSelector(".epq-gantt-popover.is-layout");
  assert.equal(await page.locator(".is-layout select").inputValue(), "fixed");
  await page.locator(".is-layout select").selectOption("auto");
  await settle(page);
  assert.ok((await geom(page)).host.height < 300 - 40);
  assert.ok((await note(page)).includes("height: 300"), "the YAML is left alone");
  await page.close();
});

await test("scroll position: kept on edit, re-render and full screen; a new scale keeps the dates in view", async () => {
  const page = await open({ note: chartNote(4, { span: 200 }) });
  await settle(page);
  await page.evaluate(() => { document.querySelector(".epq-chart").scrollLeft = 1500; });
  await settle(page);
  await page.evaluate(() => window.__draw()); // the note is opened again
  await settle(page);
  assert.equal((await geom(page)).left, 1500);
  await page.locator('.epq-row[data-task="r.1"] .epq-nname').dblclick();
  await page.locator("input.epq-rename").fill("Renamed");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.__note.includes("Renamed"));
  await settle(page);
  assert.equal((await geom(page)).left, 1500, "after an edit");
  await page.evaluate(() => [...window.__plugin.blocks][0].setExpanded(true));
  await settle(page);
  await page.evaluate(() => [...window.__plugin.blocks][0].setExpanded(false));
  await settle(page);
  assert.equal((await geom(page)).left, 1500, "after full screen");
  const centre = () => page.evaluate(() => { const d = [...window.__plugin.blocks][0].lastDraw; return d.axis.time(d.scroller.scrollLeft + d.timelineView() / 2); });
  const c0 = await centre();
  await page.locator(".epq-seg-group button", { hasText: "Week" }).click();
  await settle(page);
  const c1 = await centre();
  assert.ok(Math.abs(c1 - c0) < 3 * 86400000, `week keeps the dates: ${new Date(c0).toISOString()} ${new Date(c1).toISOString()}`);
  await page.locator(".epq-seg-group button", { hasText: "Month" }).click();
  await settle(page);
  assert.ok(Math.abs((await centre()) - c0) < 20 * 86400000, "month too");
  await page.close();
});

// Obsidian takes what is scrolled out of sight out of the page and puts the same elements back later.
await test("scrolled out of the note and back: same height and position, no redraw; drawn off the page at the right height", async () => {
  const page = await open({ now: BEFORE_BUILD });
  const r = await page.evaluate(async () => {
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const block = window.__plugin.blocks.values().next().value;
    const el = block.containerEl;
    const sc = () => el.querySelector(".epq-chart");
    await wait(200);
    sc().scrollLeft = 120;
    await wait(200);
    const before = { left: sc().scrollLeft, h: block.blockEl.offsetHeight };
    let draws = 0;
    const draw = block.draw;
    block.draw = function (...a) { draws++; return draw.apply(this, a); };
    const away = async (fn) => { const ph = document.createElement("div"); el.replaceWith(ph); await wait(250); fn?.(); ph.replaceWith(el); };
    await away();
    const at = block.blockEl.offsetHeight;
    await wait(300);
    const back = { left: sc().scrollLeft, h: block.blockEl.offsetHeight, at, draws };
    await away(() => block.draw()); // e.g. a setting changed meanwhile
    const at2 = block.blockEl.offsetHeight;
    await wait(300);
    const redrawn = { left: sc().scrollLeft, h: at2, draws };
    // full screen ends while the note has taken the chart's place out of the page
    block.setExpanded(true);
    await wait(100);
    await away(() => block.setExpanded(false));
    await wait(300);
    return { before, back, redrawn, kept: el.contains(block.blockEl), left: sc().scrollLeft, saved: block.scrollPos.left };
  });
  assert.equal(r.before.left, 120);
  assert.deepEqual(r.back, { left: 120, h: r.before.h, at: r.before.h, draws: 0 });
  assert.deepEqual(r.redrawn, { left: 120, h: r.before.h, draws: 1 });
  assert.ok(r.kept, "the chart is back in its place");
  assert.equal(r.left, 120);
  assert.equal(r.saved, 120);
  await page.close();
});

await test("two charts in one note keep separate heights and scroll positions", async () => {
  const two = chartNote(3, { span: 200 }) + "\n\n" + "```gantt\nrows:\n  - label: B\n    plan: [2026-12-01, 300d]\n```\n";
  const page = await open({ note: two });
  await settle(page);
  await page.evaluate(() => { const s = document.querySelectorAll(".epq-chart"); s[0].scrollLeft = 900; s[1].scrollLeft = 2000; });
  await settle(page);
  const [k0, k1] = [await blockOf(page, 0), await blockOf(page, 1)];
  const v = await page.evaluate(([a, b]) => [window.__plugin.views[a].scroll.left, window.__plugin.views[b].scroll.left], [k0, k1]);
  assert.deepEqual(v, [900, 2000]);
  await page.evaluate(() => window.__draw());
  await settle(page);
  assert.equal((await geom(page, 0)).left, 900);
  assert.equal((await geom(page, 1)).left, 2000);
  await page.close();
});

await test("settings: Shift+wheel, panning, pinned names and saved scroll can be turned off", async () => {
  const page = await open({ note: PAN_NOTE, data: { shiftWheel: false, wheelSideways: false, dragPan: false, pinNames: false, keepScroll: false } });
  await settle(page);
  let g = await geom(page);
  assert.ok(await page.locator(".epq-chart:not(.is-pinned):not(.is-pannable)").count());
  await page.mouse.move(g.scroller.x + g.scroller.width - 200, g.last.y + 20);
  await page.keyboard.down("Shift");
  await page.mouse.wheel(0, 300);
  await page.keyboard.up("Shift");
  await settle(page);
  assert.equal((await geom(page)).left, g.left, "no Shift+wheel");
  await page.mouse.wheel(0, 300);
  await settle(page);
  assert.equal((await geom(page)).left, g.left, "a plain wheel stays up and down when turned off");
  const empty = { x: g.scroller.x + g.scroller.width - 30, y: g.last.y - 3 * 40 + 20 };
  await page.mouse.move(empty.x, empty.y);
  await page.mouse.down();
  await page.mouse.move(empty.x - 250, empty.y, { steps: 6 });
  await page.mouse.up();
  assert.equal((await geom(page)).left, g.left, "no panning");
  // the scrollbar still works, but the position isn't saved
  await page.evaluate(() => { document.querySelector(".epq-chart").scrollLeft = 700; });
  await settle(page);
  const key = await blockOf(page, 0);
  assert.equal(await page.evaluate((k) => window.__plugin.views[k]?.scroll ?? null, key), null);
  await page.close();
});

await test("a one-row chart still shows the whole quick-edit popover and tooltip", async () => {
  const page = await open({ note: chartNote(1) });
  await settle(page);
  const bar = page.locator('rect.is-draggable[data-task="r.0"]');
  await bar.evaluate((el) => { el.closest(".epq-chart").scrollLeft = Math.max(0, Number(el.getAttribute("x")) - 40); });
  await bar.hover({ position: { x: 10, y: 10 } });
  await page.waitForSelector(".epq-gantt-tooltip.is-visible");
  const tip = await page.locator(".epq-gantt-tooltip").boundingBox();
  assert.ok(tip.height > 40 && tip.y + tip.height <= 900, "tooltip in the window");
  await bar.dblclick({ position: { x: 10, y: 10 } });
  await page.waitForSelector(".epq-gantt-popover.is-quick");
  const pop = await page.locator(".epq-gantt-popover").boundingBox();
  const block = await page.locator(".epq-gantt-block").boundingBox();
  assert.ok(pop.y + pop.height <= block.y + block.height + 1, "popover inside the (grown) block");
  assert.ok(await page.locator(".is-quick button.mod-cta").isVisible());
  await page.keyboard.press("Escape");
  await settle(page);
  assert.ok((await page.locator(".epq-gantt-block").boundingBox()).height < pop.height, "the block shrinks back");
  await page.close();
});

await test("free time: the meeting template shows when everyone is free; the clock popover changes the shortest slot; the list copies", async () => {
  // a plain week: the template uses the next three weekdays, and a public holiday among them would have no free time
  const page = await open({ lang: "ja", now: "2026-12-14T09:00:00" });
  await page.evaluate(async () => {
    const p = window.__plugin;
    let lines = window.__note.split("\n");
    let cursor = { line: lines.length - 1, ch: lines.at(-1).length };
    const editor = { getCursor: () => cursor, getLine: (n) => lines[n], setCursor: (c) => { cursor = c; }, replaceRange(text, at) { const l = lines[at.line]; lines.splice(at.line, 1, ...(l.slice(0, at.ch) + text + l.slice(at.ch)).split("\n")); } };
    p.commands["insert-meeting-finder"].editorCallback(editor);
    await p.app.vault.process(null, () => lines.join("\n"));
  });
  await page.waitForFunction(() => document.querySelectorAll(".epq-gantt-block.is-hour-scale").length === 1);
  const text = await note(page);
  assert.ok(text.includes("freeTime: 60m") && text.includes("打ち合わせの日程調整"));
  const counts = () => page.evaluate(() => {
    const b = [...window.__plugin.blocks].find((x) => x.state.scale === "hour");
    return { bands: b.hostEl.querySelectorAll("rect.epq-free").length, marks: b.hostEl.querySelectorAll("rect.epq-free-mark").length, axis: b.lastDraw.axis.freeSpans.length, free: b.timeConfig().free };
  });
  const c60 = await counts();
  assert.equal(c60.free, 60);
  assert.ok(c60.axis >= 1 && c60.bands === c60.axis && c60.marks === c60.axis, JSON.stringify(c60));
  const title = await page.locator("rect.epq-free-mark title").first().textContent();
  assert.match(title, /^空き \d+\/\d+.* – \d+:\d+（\d+時間/);
  assert.ok(await page.locator(".epq-free-label").count() >= 1, "slot length written in the band");
  // the list for a message
  const list = await page.evaluate(() => [...window.__plugin.blocks].find((x) => x.state.scale === "hour").freeSlotsText());
  assert.equal(list.count, c60.axis);
  assert.match(list.text.split("\n")[0], /^空き時間（1時間以上）$/);
  assert.equal(list.text.split("\n").length, list.count + 1);
  // clock popover: 30 minutes or more shows more slots, "don't show" none; the YAML is not touched
  await page.evaluate(() => [...window.__plugin.blocks].find((x) => x.state.scale === "hour").openTimeSettings());
  await page.waitForSelector(".epq-gantt-popover.is-time");
  const freeSel = page.locator('.epq-gantt-popover.is-time select[aria-label="空き時間"]');
  assert.equal(await freeSel.inputValue(), "60");
  assert.ok(await page.locator(".epq-gantt-popover.is-time button", { hasText: "空き時間をコピー" }).count());
  await freeSel.selectOption("30");
  await settle(page);
  const c30 = await counts();
  assert.ok(c30.free === 30 && c30.axis > c60.axis, JSON.stringify(c30));
  await page.locator('.epq-gantt-popover.is-time select[aria-label="空き時間"]').selectOption("0");
  await settle(page);
  assert.deepEqual(await counts(), { bands: 0, marks: 0, axis: 0, free: 0 });
  assert.equal(await page.locator(".epq-gantt-popover.is-time button", { hasText: "空き時間をコピー" }).count(), 0);
  assert.equal(await note(page), text, "only this chart's view changed");
  // a new busy time takes its slot away
  await page.keyboard.press("Escape");
  await page.evaluate(() => [...window.__plugin.blocks].find((x) => x.state.scale === "hour").setTimeOption({ free: 60 }));
  await settle(page);
  const firstFree = await page.evaluate(() => { const b = [...window.__plugin.blocks].find((x) => x.state.scale === "hour"); const f = b.lastDraw.axis.freeSpans[0]; return new Date(f.a).toISOString().slice(0, 16).replace("T", " "); });
  await page.evaluate(async (at) => {
    await window.__plugin.app.vault.process(null, (s) => s.replace("    plan:\n", `    plan:\n      - ["${at}", 1h]\n`));
  }, firstFree);
  await page.waitForFunction((n) => { const b = [...window.__plugin.blocks].find((x) => x.state.scale === "hour"); return b?.lastDraw?.axis?.freeSpans?.length === n - 1; }, c60.axis);
  await page.close();
});

await test("columns: hide one from its header, hide or show the whole table from the name header, without a menu", async () => {
  const page = await open({ note: chartNote(3), lang: "ja" });
  await settle(page);
  const state = () => page.evaluate(() => {
    const b = [...window.__plugin.blocks][0];
    return { cols: [...b.hostEl.querySelectorAll(".epq-hcol")].map((c) => c.dataset.col), table: b.showTable, sort: b.sort ?? null, menu: !!document.querySelector(".menu"), panel: !!document.querySelector(".epq-gantt-popover.is-columns") };
  });
  const before = await state();
  assert.ok(before.cols.length >= 2, JSON.stringify(before));
  const victim = before.cols[1];
  // the eye button shows on hover and hides that column only; no sort, no menu
  const cell = page.locator(`.epq-hcol[data-col="${victim}"]`);
  const eye = cell.locator(".epq-col-hide");
  assert.equal(await eye.evaluate((el) => getComputedStyle(el).opacity), "0", "hidden until hovered");
  await cell.hover();
  await page.waitForTimeout(250); // fade-in
  assert.equal(await eye.evaluate((el) => getComputedStyle(el).opacity), "1");
  assert.match(await eye.getAttribute("title"), /列を非表示$/);
  await eye.click();
  await settle(page);
  const one = await state();
  assert.deepEqual(one.cols, before.cols.filter((c) => c !== victim));
  assert.equal(one.sort, null);
  assert.equal(one.menu || one.panel, false);
  const key = await blockOf(page, 0);
  assert.ok(!(await page.evaluate((k) => window.__plugin.views[k].layout.shown, key)).includes(victim), "saved for the chart");
  // the name header button: hide the table, then bring it back; clicking it doesn't sort by name
  await page.locator(".epq-nh .epq-tbl-toggle").click();
  await settle(page);
  const hidden = await state();
  assert.deepEqual([hidden.cols.length, hidden.table, hidden.sort], [0, false, null]);
  assert.match(await page.locator(".epq-nh .epq-tbl-toggle").getAttribute("title"), /表の列を表示/);
  await page.locator(".epq-nh .epq-tbl-toggle").click();
  await settle(page);
  assert.deepEqual((await state()).cols, one.cols);
  // every column hidden one by one: the button opens the column list
  for (const id of one.cols) { await page.locator(`.epq-hcol[data-col="${id}"]`).hover(); await page.locator(`.epq-hcol[data-col="${id}"] .epq-col-hide`).click(); await settle(page); }
  assert.equal((await state()).cols.length, 0);
  await page.locator(".epq-nh .epq-tbl-toggle").click();
  await page.waitForSelector(".epq-gantt-popover.is-columns");
  assert.equal(await note(page), await page.evaluate(() => window.__initialNote), "the note is not touched");
  await page.close();
});

await test("an old chart cuts the empty time up to today down to a band that says how long ago it ended", async () => {
  const past = ["```gantt", process.env.GAP_SCALE ? `scale: ${process.env.GAP_SCALE}` : "scale: month", "rows:",
    "  - label: Milestones", "    children:",
    "      - label: Kick-off", "        plan: [2025-01-06]",
    "      - label: Done", "        plan: [2025-03-28]",
    "  - label: Build", "    plan: [2025-01-14, 2025-03-14]", "    fact: [2025-01-14, 2025-03-21]",
    "```"].join("\n");
  const page = await open({ lang: "ja", note: past });
  const gap = page.locator(".epq-gap-head");
  assert.equal(await gap.count(), 1);
  const words = await gap.locator("text").allTextContents();
  assert.ok(/年|か月/.test(words[0]) && words[1] === "経過", words.join(" | "));
  assert.match(await page.locator(".epq-gap-text").textContent(), /最後の予定（2025\/3\/28）から .+ 経過/);
  // today stays on the axis, right of the band
  const geo = await page.evaluate(() => { const a = document.querySelector(".epq-gantt-host, .epq-gantt").__epqAxis ?? [...document.querySelectorAll("*")].find((e) => e.__epqAxis).__epqAxis; return { g: a.gap.x + a.gap.w, today: a.todayX, w: a.width }; });
  assert.ok(geo.today > geo.g && geo.today < geo.w);
  if (process.env.SHOT_GAP) await page.screenshot({ path: process.env.SHOT_GAP, fullPage: true });
  await page.close();
  // turned off in the settings: the whole stretch is drawn
  const off = await open({ lang: "ja", note: past, data: { collapseGap: false } });
  assert.equal(await off.locator(".epq-gap-head").count(), 0);
  await off.close();
});

await test("Live Preview: clicking the empty space beside a chart doesn't reach the editor", async () => {
  const page = await open();
  // the editor's elements around the chart, as Live Preview nests them
  await page.evaluate(() => {
    const mk = (cls, parent) => { const d = document.createElement("div"); d.className = cls; parent.append(d); return d; };
    const root = document.getElementById("note");
    const chart = root.firstElementChild;
    const scroller = mk("cm-scroller", mk("cm-editor", root));
    const content = mk("cm-content", scroller);
    content.style.cssText = "width:700px;margin:0 auto";
    mk("cm-line", content).textContent = "Before";
    const embed = mk("cm-embed-block", content);
    embed.style.width = "600px";
    embed.append(chart);
    mk("cm-line", content).textContent = "After";
    window.__hits = [];
    for (const type of ["mousedown", "click", "contextmenu"]) scroller.addEventListener(type, (e) => window.__hits.push(`${type}:${e.target.className}`));
  });
  await settle(page);
  const hits = async (x, y, button = "left") => { await page.evaluate(() => { window.__hits = []; }); await page.mouse.click(x, y, { button }); return page.evaluate(() => window.__hits); };
  const r = await page.locator(".cm-embed-block").boundingBox();
  const mid = r.y + r.height / 2;
  assert.deepEqual(await hits(r.x + r.width + 40, mid), [], "inside the text width");
  assert.deepEqual(await hits(r.x + r.width + 200, mid), [], "right margin");
  assert.deepEqual(await hits(r.x - 60, mid), [], "left margin");
  assert.deepEqual(await hits(r.x + r.width + 40, mid, "right"), [], "right button");
  const line = await page.locator(".cm-line").first().boundingBox();
  const ly = line.y + line.height / 2;
  assert.ok(r.y - (line.y + line.height) > 4, "the chart's margin leaves a gap");
  assert.deepEqual(await hits(r.x + 30, r.y - 3), [], "the gap above the chart");
  // level with the text, and on the chart itself: untouched
  assert.ok((await hits(r.x + r.width + 200, ly)).includes("mousedown:cm-scroller"));
  assert.ok((await hits(r.x + 30, ly)).includes("mousedown:cm-line"));
  assert.ok((await hits(r.x + 60, mid)).some((h) => h.startsWith("mousedown:")));
  // the listeners go with the plugin
  await page.evaluate(() => window.__plugin.unload());
  assert.ok((await hits(r.x + r.width + 200, mid)).includes("mousedown:cm-scroller"));
  await page.close();
});

// ---- planned, actual and progress ----------------------------------------------------------------------------------------
const STATUS_NOTE = ["# 状況", "", "```gantt", "scale: day", "trackActual: true", "rows:",
  "  - label: 進行中", "    plan: [2026-10-10, 2026-10-24]", "    fact: [2026-10-10]", "    progress: 60",
  "  - label: 完了", "    plan: [2026-10-01, 2026-10-07]", "    fact: [2026-10-01, 2026-10-07]",
  "  - label: 期限超過", "    plan: [2026-10-02, 2026-10-12]", "    fact: [2026-10-04]", "    progress: 50",
  "  - label: 未着手", "    plan: [2026-10-13, 2026-10-20]", "    progress: 30",
  "  - label: ゼロ", "    plan: [2026-10-08, 2026-10-18]", "    fact: [2026-10-08]", "    progress: 0",
  "  - label: 満了", "    plan: [2026-10-08, 2026-10-10]", "    fact: [2026-10-08, 2026-10-12]", "    progress: 100",
  "  - label: 日付なし",
  "```", "", "おわり。"].join("\n");
const ON_15 = "2026-10-15T03:00:00Z";
const geo = (page, id) => page.evaluate((id) => {
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; };
  const g = [...document.querySelectorAll(`.epq-bar[data-task="${id}"]`)];
  const of = (k) => g.filter((e) => e.classList.contains(`epq-bar-${k}`)).map((e) => ({ ...box(e), fill: getComputedStyle(e).fill, done: e.parentNode.querySelector(".epq-bar-done")?.getAttribute("width"), alert: e.parentNode.querySelector(".epq-bar-alert")?.getAttribute("class") ?? "", text: e.parentNode.querySelector(".epq-bar-label")?.textContent ?? "" }));
  const row = document.querySelector(`.epq-row[data-task="${id}"]`);
  return { plan: of("plan"), actual: of("actual"), row: box(row) };
}, id);
const modeBtn = (page, text) => page.locator(".epq-gantt-block").first().getByRole("button", { name: text, exact: true });

await test("planned above actual by default; progress fills the entered share; warnings; every bar level with its table row", async () => {
  const page = await open({ lang: "ja", note: STATUS_NOTE, now: ON_15 });
  const at = [];
  for (let i = 0; i < 7; i++) at.push(await geo(page, `r.${i}`));
  const [run, done, over, idle, zero, full, none] = at;
  assert.ok(run.plan[0].b <= run.actual[0].y + 0.01 && run.plan[0].h < run.actual[0].h, "planned above, a little thinner");
  assert.equal(run.plan[0].fill, "rgb(52, 120, 197)");
  const todo = await geo(page, "r.3");
  assert.equal(todo.actual.length, 0);
  assert.ok(Math.abs((todo.plan[0].y + todo.plan[0].b) - (todo.row.y + todo.row.b)) <= 2, "nothing actual: the plan is in the middle of the row");
  assert.equal(run.actual[0].fill, "rgb(171, 217, 185)");
  for (const g of at) for (const b of [...g.plan, ...g.actual]) assert.ok(b.y >= g.row.y - 0.5 && b.b <= g.row.b + 0.5, "inside its row");
  for (const [g, p] of [[run, 60], [over, 50], [full, 100]]) {
    assert.ok(Math.abs(Number(g.actual[0].done) - (g.actual[0].w * p) / 100) < 0.6, `${p}%: ${g.actual[0].done} of ${g.actual[0].w}`);
    assert.equal(g.actual[0].text, `${p}%`);
  }
  assert.equal(zero.actual[0].done, undefined);
  assert.equal(zero.actual[0].text, "0%");
  assert.equal(done.actual[0].text, "", "an end date alone is not 100%");
  assert.deepEqual([idle.actual.length, none.plan.length, none.actual.length], [0, 0, 0]);
  assert.ok((await page.locator('.epq-barg[data-kind="note"]').allTextContents()).includes("30%"), "progress without an actual start: the number only");
  const line = await page.evaluate(() => { const b = [...window.__plugin.blocks][0].lastDraw; return b.axis.todayX - b.axis.x(new Date("2026-10-10T00:00:00Z")); });
  assert.ok(Math.abs(run.actual[0].w - line) < 0.6, "up to the today line");
  assert.deepEqual([run, done, over, full].map((g) => /is-(\w+)/.exec(g.actual[0].alert)?.[1] ?? null), [null, null, "overdue", "delay"]);
  assert.match(idle.plan[0].alert, /is-delay/);
  assert.equal(await note(page), STATUS_NOTE, "drawing never touches the note");
  await page.close();
});

await test("the four display modes switch at once, on every scale, and are still there after a restart", async () => {
  let page = await open({ lang: "ja", note: STATUS_NOTE, now: ON_15 });
  const kinds = async () => { const g = await geo(page, "r.0"); return [g.plan.length, g.actual.length]; };
  await modeBtn(page, "予定").click();
  assert.deepEqual(await kinds(), [1, 0]);
  await modeBtn(page, "実績").click();
  assert.deepEqual(await kinds(), [0, 1]);
  await modeBtn(page, "予定・実績（重ね合わせ）").click();
  for (const scale of ["時間", "日", "週", "月", "年"]) {
    await modeBtn(page, scale).click();
    const g = await geo(page, "r.1");
    assert.ok(g.plan[0].y < g.actual[0].y && g.plan[0].b > g.actual[0].b, `${scale}: planned shows around the actual bar`);
    assert.ok(Math.abs(g.plan[0].x - g.actual[0].x) < 0.6 && Math.abs(g.plan[0].w - g.actual[0].w) < 0.6);
  }
  // no waiting: closing Obsidian right after must not lose the mode
  await modeBtn(page, "日").click();
  await modeBtn(page, "実績").click();
  await modeBtn(page, "予定・実績（重ね合わせ）").click();
  const data = await page.evaluate(() => window.__data);
  await page.close();
  page = await open({ lang: "ja", note: STATUS_NOTE, now: ON_15, data });
  assert.ok(await modeBtn(page, "予定・実績（重ね合わせ）").evaluate((e) => e.classList.contains("is-active")));
  await page.close();
});

await test("old charts and settings: mode both, a saved \"both\", hidden legend", async () => {
  const old = STATUS_NOTE.replace("scale: day", "scale: day\nmode: both");
  let page = await open({ lang: "ja", note: old, now: ON_15, data: { legend: "auto", barHeight: 30, views: { "Notes/Plan.md#0": { mode: "both", legend: false } } } });
  assert.ok(await modeBtn(page, "予定・実績（上下）").evaluate((e) => e.classList.contains("is-active")));
  assert.ok(await page.locator(".epq-gantt-legend").first().evaluate((e) => e.classList.contains("is-hidden")), "hidden on this chart stays hidden");
  assert.equal(await page.evaluate(() => window.__plugin.state.barHeight), 30);
  await page.close();
  page = await open({ lang: "ja", note: STATUS_NOTE.replace("scale: day", "scale: day\nmode: planned"), now: ON_15 });
  assert.equal((await geo(page, "r.0")).actual.length, 0, "the YAML's mode wins over the default");
  await page.close();
});

await test("Japanese tooltip: dates, progress, status and differences", async () => {
  const page = await open({ lang: "ja", note: STATUS_NOTE, now: ON_15 });
  const tip = async (id) => {
    await page.mouse.move(2, 2);
    await page.locator(`.epq-row[data-task="${id}"] .epq-nname`).hover();
    await page.waitForSelector(".epq-gantt-tooltip.is-visible");
    await settle(page);
    return Object.fromEntries(await page.locator(".epq-gantt-tooltip.is-visible .epq-gantt-tip-row").evaluateAll((rows) => rows.map((r) => [...r.children].map((c) => c.textContent))));
  };
  assert.deepEqual(await tip("r.2"), {
    予定開始日: "2026/10/2（金）", 予定終了日: "2026/10/12（月）", 実績開始日: "2026/10/4（日）", 実績終了日: "進行中", 進捗率: "50%",
    タスク状態: "進行中（予定終了日を超過・開始遅れ）", 開始日の差: "2日遅れ", 終了日の差: "3日超過",
  });
  const full = await tip("r.5");
  assert.deepEqual([full["実績終了日"], full["タスク状態"], full["開始日の差"], full["終了日の差"]], ["2026/10/12（月）", "完了（終了遅れ）", "予定通り", "2日遅れ"]);
  const none = await tip("r.6");
  assert.deepEqual([none["予定開始日"], none["実績終了日"], none["進捗率"], none["タスク状態"], none["終了日の差"]], ["–", "–", "–", "未着手", "–"]);
  await page.close();
});

await test("display settings apply at once and can be put back; the legend folds", async () => {
  const page = await open({ lang: "ja", note: STATUS_NOTE, now: ON_15, data: { rowHeight: 44, colors: { grid: "#112233" } } });
  await page.evaluate(() => { const t = window.__plugin.tabs[0]; document.body.appendChild(t.containerEl); t.display(); });
  const item = (name) => page.locator(".setting-item").filter({ has: page.locator(".setting-item-name", { hasText: new RegExp(`^${name}$`) }) });
  const names = await page.locator(".setting-item-name").allInnerTexts();
  for (const n of ["予定の色", "実績の色", "進捗の色", "遅延警告の色", "期限超過警告の色", "本日ラインの色", "予定バーの高さ（px）", "実績バーの高さ（px）", "上下分離時のバーの間隔（px）", "進捗率の数値を表示", "凡例を表示", "デフォルトの表示モード", "表示設定を初期値に戻す"]) {
    assert.equal(names.filter((x) => x === n).length, 1, n);
  }
  assert.equal(await item("進捗の色").locator("input").inputValue(), "#26834d", "the picker starts at the colour in use");
  const put = (name, v) => item(name).locator("input, select").first().evaluate((e, v) => { if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("input")); e.dispatchEvent(new Event("change")); }, v).then(() => settle(page));
  await put("実績の色", "#ffcc00");
  assert.equal((await geo(page, "r.0")).actual[0].fill, "rgb(255, 204, 0)");
  await put("予定バーの高さ（px）", "8");
  await put("実績バーの高さ（px）", "20");
  await put("上下分離時のバーの間隔（px）", "6");
  let g = await geo(page, "r.0");
  assert.ok(Math.abs(g.plan[0].h - 8) < 0.1 && Math.abs(g.actual[0].h - 20) < 0.1 && Math.abs(g.actual[0].y - g.plan[0].b - 6) < 0.1);
  await put("進捗率の数値を表示", false);
  assert.equal(await page.locator(".epq-bar-label").count(), 0);
  await put("凡例を表示", false);
  assert.ok(await page.locator(".epq-gantt-legend").evaluate((e) => e.classList.contains("is-hidden")));
  await put("デフォルトの表示モード", "planned");
  assert.equal((await geo(page, "r.0")).actual.length, 0);
  await item("表示設定を初期値に戻す").locator("button").click();
  await settle(page);
  g = await geo(page, "r.0");
  assert.equal(g.actual[0].fill, "rgb(171, 217, 185)");
  assert.ok(Math.abs(g.plan[0].h - 12) < 0.1 && Math.abs(g.actual[0].h - 18) < 0.1);
  assert.deepEqual(await page.evaluate(() => [window.__data.rowHeight, window.__data.colors.grid]), [44, "#112233"], "other settings stay");
  const legend = page.locator(".epq-gantt-legend");
  assert.ok(!(await legend.innerText()).includes("未着手"));
  await legend.locator(".epq-lg-toggle").click();
  assert.ok((await legend.innerText()).includes("未着手"));
  await page.close();
});

await test("bars still drag when stacked and overlaid; the number and the fill follow", async () => {
  for (const mode of ["split", "overlay"]) {
    const page = await open({ lang: "ja", note: STATUS_NOTE, now: ON_15, data: { defaultMode: mode } });
    const ppd = await page.evaluate(() => [...window.__plugin.blocks][0].lastDraw.axis.ppd);
    const bar = page.locator('rect.epq-bar-actual[data-task="r.5"]');
    const box = await bar.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + ppd * 1.1, box.y + box.height / 2, { steps: 4 });
    await page.mouse.up();
    await page.waitForFunction(() => window.__note.includes("fact: [2026-10-09, 2026-10-13]"));
    await settle(page);
    const text = await note(page);
    assert.equal(text.replace("fact: [2026-10-09, 2026-10-13]", "fact: [2026-10-08, 2026-10-12]"), STATUS_NOTE, `${mode}: nothing else changed`);
    const g = await geo(page, "r.5");
    assert.ok(Math.abs(g.actual[0].x - box.x - ppd) < 1);
    assert.ok(Math.abs(Number(g.actual[0].done) - g.actual[0].w) < 0.6);
    await page.close();
  }
});

await test("actual work management: off by default without any warning, on per chart and per task", async () => {
  const plain = STATUS_NOTE.replace("trackActual: true\n", "").replace("  - label: 進行中", "  # コメント\n  - label: 進行中");
  const page = await open({ lang: "ja", note: plain, now: ON_15 });
  const alerts = () => page.locator(".epq-bar-alert").evaluateAll((l) => l.map((e) => `${e.parentNode.querySelector(".epq-bar")?.dataset.task} ${/is-(\w+)/.exec(e.getAttribute("class"))[1]}`));
  const legend = () => page.locator(".epq-gantt-legend").innerText();
  const tip = async (id) => {
    await page.mouse.move(2, 2);
    await page.locator(`.epq-row[data-task="${id}"] .epq-nname`).hover();
    await page.waitForSelector(".epq-gantt-tooltip.is-visible");
    await settle(page);
    return page.locator(".epq-gantt-tooltip.is-visible").innerText();
  };
  const dot = (id) => page.locator(`.epq-row[data-task="${id}"] .epq-sdot`).first().evaluate((e) => getComputedStyle(e).backgroundColor);
  assert.deepEqual(await alerts(), []);
  assert.ok(!/遅延|期限超過/.test(await legend()));
  assert.equal((await geo(page, "r.2")).actual[0].text, "50%", "what was entered still shows");
  assert.equal((await geo(page, "r.3")).plan[0].fill, "rgb(52, 120, 197)");
  assert.equal(await dot("r.3"), await dot("r.6"), "same dot as a task without dates");
  assert.ok(!/超過|実績/.test(await tip("r.3")));

  // the switch in the ⋯ menu
  await page.locator(".epq-more").first().click();
  await page.locator(".menu .menu-item", { hasText: /^実績管理$/ }).click();
  await page.waitForFunction(() => window.__note.includes("trackActual: true"));
  await settle(page);
  assert.equal(await note(page), plain.replace("scale: day\n", "scale: day\ntrackActual: true\n"), "one line, comments kept");
  assert.deepEqual(await alerts(), ["r.2 overdue", "r.3 delay", "r.5 delay"]);
  assert.ok(/遅延/.test(await legend()) && /期限超過/.test(await legend()));
  assert.equal(await page.locator(".epq-alert-icon, .sw-alert svg").count(), 0);
  assert.match(await tip("r.3"), /予定開始日を超過/);

  // one task opts out
  await page.mouse.move(2, 2);
  await page.locator('rect.epq-bar-actual[data-task="r.2"]').dblclick();
  await page.locator(".is-quick select").selectOption({ label: "実績管理なし" });
  await page.locator(".is-quick button.mod-cta").click();
  await page.waitForFunction(() => window.__note.includes("    trackActual: false"));
  await settle(page);
  assert.deepEqual(await alerts(), ["r.3 delay", "r.5 delay"]);
  const text = await note(page);
  assert.ok(text.includes("fact: [2026-10-04]") && text.includes("# コメント"));
  await page.close();
});

await browser.close();
if (errors.length) { console.error("page errors:\n  " + [...new Set(errors)].join("\n  ")); process.exitCode = 1; }
console.log(`e2e: ${passed} passed${process.exitCode ? ", with failures" : ""}`);
