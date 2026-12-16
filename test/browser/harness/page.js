// Test page: a fake vault with one note, rendered the way Obsidian does (each chart block gets its own container and
// render child; after a write to the note every block is drawn again).
import Plugin from "../../../src/main.js";
import { Events, TFile } from "./obsidian-stub.js";

const vaultEvents = new Events();
const workspace = new Events();
const file = new TFile("Notes/Plan.md");
let note = window.__initialNote;
const FENCE = /^(`{3,}|~{3,})\s*([\w-]+)?\s*$/;
const children = [];
const root = document.getElementById("note");

const app = {
  vault: {
    getAbstractFileByPath: (p) => (p === file.path ? file : null),
    async process(f, fn) { note = fn(note); window.__note = note; setTimeout(draw, 0); return note; },
    async createBinary() {},
    on: (n, fn) => vaultEvents.on(n, fn),
  },
  workspace: { on: (n, fn) => workspace.on(n, fn), onLayoutReady: (fn) => fn() },
  plugins: { enabledPlugins: new Set(window.__enabled ?? []) },
  setting: { open() { window.__settingsOpened = true; }, openTabById() {} },
};

function draw() {
  for (const c of children.splice(0)) c.unload();
  root.textContent = "";
  const lines = note.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = FENCE.exec(lines[i]);
    if (!m) { continue; }
    let j = i + 1;
    while (j < lines.length && !(lines[j].startsWith(m[1][0].repeat(3)) && lines[j].trim().replace(/[`~]/g, "") === "")) j++;
    const fn = plugin.processors[m[2]];
    if (fn) {
      const el = document.createElement("div");
      el.className = "block-language-" + m[2];
      root.appendChild(el);
      const start = i;
      const end = j;
      const source = lines.slice(i + 1, j).join("\n");
      fn(source, el, {
        sourcePath: file.path,
        getSectionInfo: () => ({ text: note, lineStart: start, lineEnd: end }),
        addChild: (c) => { children.push(c); c.load(); },
      });
    }
    i = j;
  }
}

const plugin = new Plugin(app, { id: "opengantt-enhanced", version: "1.0.0" });
window.__plugin = plugin;
window.__note = note;
window.__draw = draw;
window.__workspace = workspace;
window.__vaultEvents = vaultEvents;
await plugin.onload();
draw();
window.__ready = true;
