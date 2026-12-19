// A small stand-in for the parts of Obsidian's API that OpenGantt Enhanced uses, so the real plugin bundle can be
// driven in a browser by test/browser/e2e.test.mjs. It is NOT Obsidian: it only checks our own logic end to end.
const mk = (parent, tag, o = {}) => {
  if (typeof o === "string") o = { cls: o };
  const el = document.createElement(tag);
  if (o.cls) el.className = Array.isArray(o.cls) ? o.cls.join(" ") : o.cls;
  if (o.text != null) el.textContent = o.text;
  if (o.attr) for (const [k, v] of Object.entries(o.attr)) el.setAttribute(k, v);
  if (o.type) el.type = o.type;
  if (o.placeholder != null) el.placeholder = o.placeholder;
  if (o.title != null) el.title = o.title;
  if (o.href != null) el.href = o.href;
  if (o.value != null) el.value = o.value;
  if (parent) parent.appendChild(el);
  return el;
};
const P = HTMLElement.prototype;
P.createDiv = function (o) { return mk(this, "div", o); };
P.createSpan = function (o) { return mk(this, "span", o); };
P.createEl = function (tag, o) { return mk(this, tag, o); };
P.empty = function () { this.textContent = ""; };
P.addClass = function (...c) { this.classList.add(...c); };
P.removeClass = function (...c) { this.classList.remove(...c); };
P.toggleClass = function (c, on) { this.classList.toggle(c, on); };
P.setText = function (t) { this.textContent = t; };
P.setAttr = function (k, v) { this.setAttribute(k, v); };
window.createDiv = (o) => mk(null, "div", o);
window.createEl = (tag, o) => mk(null, tag, o);

export class TFile { constructor(path) { this.path = path; } }
export const notices = [];
export class Notice { constructor(msg) { notices.push(String(msg)); window.__notices = notices; } }

export class Events {
  constructor() { this.h = {}; }
  on(name, fn) { (this.h[name] ??= []).push(fn); return { name, fn }; }
  trigger(name, ...a) { for (const f of this.h[name] ?? []) f(...a); }
}

export class Component {
  constructor() { this._off = []; this._children = []; }
  registerDomEvent(el, type, cb, o) { el.addEventListener(type, cb, o); this._off.push(() => el.removeEventListener(type, cb, o)); }
  registerEvent() {}
  register(fn) { this._off.push(fn); }
  addChild(c) { this._children.push(c); c.load(); return c; }
  load() { this.onload?.(); }
  unload() { this._children.forEach((c) => c.unload()); this._off.forEach((f) => f()); this._off = []; this.onunload?.(); }
}
export class MarkdownRenderChild extends Component { constructor(el) { super(); this.containerEl = el; } }

export class Plugin extends Component {
  constructor(app, manifest) { super(); this.app = app; this.manifest = manifest; this.processors = {}; this.tabs = []; }
  async loadData() { return window.__data ?? null; }
  async saveData(d) { window.__data = JSON.parse(JSON.stringify(d)); window.__saves = (window.__saves ?? 0) + 1; }
  registerMarkdownCodeBlockProcessor(lang, fn) {
    if (window.__claimed?.has(lang)) throw new Error(`${lang} taken`);
    this.processors[lang] = fn;
  }
  addSettingTab(tab) { this.tabs.push(tab); }
  addCommand(cmd) { (this.commands ??= {})[cmd.id] = cmd; return cmd; }
}

export class PluginSettingTab { constructor(app, plugin) { this.app = app; this.plugin = plugin; this.containerEl = document.createElement("div"); } }

class Comp {
  constructor(parent, tag, type) { this.el = mk(parent, tag, type ? { type } : {}); this.inputEl = this.el; this.selectEl = this.el; }
  setValue(v) { if (this.el.type === "checkbox") this.el.checked = !!v; else this.el.value = v ?? ""; return this; }
  getValue() { return this.el.type === "checkbox" ? this.el.checked : this.el.value; }
  setPlaceholder(p) { this.el.placeholder = p; return this; }
  onChange(fn) { this.el.addEventListener(this.el.tagName === "SELECT" || this.el.type === "checkbox" ? "change" : "input", () => fn(this.getValue())); return this; }
  addOption(v, t) { mk(this.el, "option", { value: v, text: t }); return this; }
  addOptions(o) { for (const [v, t] of Object.entries(o)) this.addOption(v, t); return this; }
  setLimits(a, b, s) { this.el.min = a; this.el.max = b; this.el.step = s; return this; }
  setDynamicTooltip() { return this; }
  setButtonText(t) { this.el.textContent = t; return this; }
  setWarning() { return this; }
  setCta() { return this; }
  setIcon() { return this; }
  setTooltip(t) { this.el.title = t; return this; }
  onClick(fn) { this.el.addEventListener("click", fn); return this; }
  setDisabled(d) { this.el.disabled = d; return this; }
}
export class Setting {
  constructor(parent) {
    this.settingEl = mk(parent, "div", { cls: "setting-item" });
    this.infoEl = mk(this.settingEl, "div", { cls: "setting-item-info" });
    this.nameEl = mk(this.infoEl, "div", { cls: "setting-item-name" });
    this.descEl = mk(this.infoEl, "div", { cls: "setting-item-description" });
    this.controlEl = mk(this.settingEl, "div", { cls: "setting-item-control" });
  }
  setName(n) { this.nameEl.textContent = n; return this; }
  setDesc(d) { if (typeof d === "string") this.descEl.textContent = d; else this.descEl.append(d); return this; }
  setClass(c) { this.settingEl.classList.add(c); return this; }
  setHeading() { this.settingEl.classList.add("setting-item-heading"); return this; }
  setDisabled() { return this; }
  add(tag, type, cb) { const c = new Comp(this.controlEl, tag, type); cb(c); return this; }
  addText(cb) { return this.add("input", "text", cb); }
  addTextArea(cb) { return this.add("textarea", null, cb); }
  addToggle(cb) { return this.add("input", "checkbox", cb); }
  addDropdown(cb) { return this.add("select", null, cb); }
  addSlider(cb) { return this.add("input", "range", cb); }
  addButton(cb) { return this.add("button", null, cb); }
  addExtraButton(cb) { return this.add("button", null, cb); }
  addColorPicker(cb) { return this.add("input", "color", cb); }
}

export class Menu {
  constructor() { this.items = []; }
  addItem(cb) {
    const it = {
      dom: document.createElement("div"),
      setTitle(t) { this.title = t; return this; }, setIcon() { return this; }, onClick(f) { this.fn = f; return this; },
      setChecked(c) { this.checked = c; return this; }, setDisabled(d) { this.disabled = d; return this; }, setWarning() { return this; },
      setSection() { return this; },
    };
    cb(it);
    this.items.push(it);
    return this;
  }
  addSeparator() { this.items.push({ sep: true }); return this; }
  showAtMouseEvent(e) { this.showAtPosition({ x: e.clientX, y: e.clientY }); }
  showAtPosition(p) {
    document.querySelector(".menu")?.remove();
    const m = document.body.appendChild(mk(null, "div", { cls: "menu" }));
    m.style.cssText = `position:fixed;left:${p.x}px;top:${p.y}px;z-index:99999;background:#fff;border:1px solid #888`;
    for (const it of this.items) {
      if (it.sep) { m.appendChild(document.createElement("hr")); continue; }
      const b = mk(m, "button", { cls: "menu-item", text: it.title });
      if (it.disabled) b.disabled = true;
      if (it.checked) b.classList.add("is-checked");
      b.onclick = () => { m.remove(); it.fn?.(); };
    }
    window.__menu = this;
  }
}
export const Platform = { isMobile: false, isDesktop: true };
export const normalizePath = (p) => p.replace(/\/+/g, "/").replace(/^\//, "");
export const parseYaml = (s) => window.jsyaml.load(s);
export const setIcon = (el, name) => { el.dataset.icon = name; el.textContent = ""; };
export const moment = { locale: () => window.__momentLocale ?? "en" };
