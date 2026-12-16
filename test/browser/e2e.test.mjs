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
<script>window.__initialNote = ${JSON.stringify(NOTE)}; window.__data = ${JSON.stringify(opts.data ?? null)}; window.__enabled = ${JSON.stringify(opts.enabled ?? [])};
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

await browser.close();
if (errors.length) { console.error("page errors:\n  " + [...new Set(errors)].join("\n  ")); process.exitCode = 1; }
console.log(`e2e: ${passed} passed${process.exitCode ? ", with failures" : ""}`);
