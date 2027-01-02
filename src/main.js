import { Plugin, MarkdownRenderChild, Menu, Notice, Platform, normalizePath, parseYaml, setIcon, TFile } from "obsidian";
import "./styles.css";
import { buildTasks, applyTracking, readSwitch, readBlockOptions, todayUtc, visibleTasks, parentIds, planSegsOf, factSegsOf, normalizeYaml, toDate, parseDuration } from "./model.js";
import { filterTasks, sortTasks, allTags } from "./arrange.js";
import { nameColors } from "./tree-colors.js";
import { tagColor, TAG_ICON_D, makeAxis, freeSlots, PPD, DAY } from "./timeline.js";
import { THEMES, DEFAULT_THEME, themeList, themeName, getTheme, schemeOf, customCssTemplate, installThemeStyles } from "./themes.js";
import { h, svgNode } from "./dom.js";
import { openDialog } from "./dialog.js";
import { renderHelp, renderAbout, renderCredits } from "./help.js";
import { createVisualEditor, pathFromId } from "./visual.js";
import { createCodeEditor } from "./codeeditor.js";
import { drawChart } from "./chart.js";
import { resolveMode, taskAlerts, startDiff, endDiff, overrun } from "./lanes.js";
import { buildColumns, matchColumn, resolveLayout, visibleColumns, moveStep, moveToVisibleSlot, humanize, sortValue } from "./columns.js";
import { heightPlan, readMaxHeight, HEIGHT_LIMITS } from "./viewport.js";
import { layoutChart, buildImageSvg, buildPrintPages, buildPrintHtml, buildCsv, exportFileName, printDesignWidth, estimate, FONT } from "./export.js";
import { t, fmtDate, setLocale, resolveLocale, fmtTimeRange, fmtClock } from "./i18n.js";
import { nowWall, resolveRange as resolveTimed, writeRange, segStop, parseSpan, spanText, dateTimeText, isoDay, durationText, workingMs, parseClock, clockText, MINUTE, HOUR } from "./datetime.js";
import { holidayMap, parseCompanyHolidays } from "./holidays.js";
import { canonicalDoc, ops, emptyRow, rowAt } from "./serialize.js";
import { patchSource, canonWithIds, rowsAlign } from "./patch.js";
import { sampleYaml, blankYaml, dayScheduleYaml, daysScheduleYaml, meetingYaml, FREE_CHOICES, fence, blockForCursor } from "./sample.js";
import { guardSideClicks } from "./guard.js";
import { GanttSettingTab, DEFAULT_SETTINGS, TOOLBAR_PRESETS, COLOR_VARS, BAR_COLOR_KEYS, clampSetting, TIME_STEP_CHOICES, SNAP_CHOICES } from "./settings.js";

const SCALES = ["hour", "day", "week", "month", "year"];
const MODES = [["planned", "tb.planned"], ["actual", "tb.actual"], ["split", "tb.split"], ["overlay", "tb.overlay"]];
const DEFAULT_OUTPUT = { orientation: "landscape", theme: "light", title: true, legend: true, toVault: false };
const FENCE_LANGS = ["gantt", "epq-gantt", "gantt-enhanced"];
const FENCE_RE = /^((?:[ \t]*>[ \t]?)*)([ \t]*)(`{3,}|~{3,})\s*([\w-]+)?\s*$/;
const MAX_VIEWS = 500;
const MAX_HISTORY = 100;
const SWATCHES = ["#e5484d", "#f76b15", "#ffb224", "#46a758", "#12a594", "#0091ff", "#3e63dd", "#8e4ec6", "#d6409f", "#8d8d8d"];

let blockCounter = 0;

const isoDate = (d) => d.toISOString().slice(0, 10);
const addDays = (d, n) => new Date(+d + n * DAY);

// Parse an SVG string into a node of `doc` (also checks it is well-formed).
function parseSvg(doc, text) {
  const parsed = new DOMParser().parseFromString(text, "image/svg+xml");
  if (parsed.querySelector("parsererror")) throw new Error("the print layout is not valid SVG");
  return doc.importNode(parsed.documentElement, true);
}

// ---- Hover tooltip -----------------------------------------------------------------------
const fmtTip = (d) => (d ? fmtDate(d, "ymdw") : null);
const dayCount = (a, b) => Math.round((b - a) / 86400000) + 1;

// Enhanced: a timed range reads "12/21（月） 08:30 – 10:00（1時間30分）".
function segText(seg, today) {
  if (!seg.timed) return rangeText(seg.start, seg.end, today);
  if (seg.open) return fmtTimeRange(seg.start, seg.end, { openWord: t("tip.nowWord") });
  return `${fmtTimeRange(seg.start, seg.end)} (${durationText(+seg.end - +seg.start, t)})`;
}

function rangeText(start, end, today) {
  if (!start) return null;
  if (!end || +end === +start) return fmtTip(start);
  const days = dayCount(start, end);
  const endText = +end === +today ? t("tip.todayWord") : fmtDate(end, start.getUTCFullYear() === end.getUTCFullYear() ? "mdw" : "ymdw");
  return `${fmtTip(start)} – ${endText} (${t(days === 1 ? "tip.days" : "tip.daysPl", { n: days })})`;
}

// A plan/fact range as written ([start], [start, end], [start, 5d] or, with times, [start, 2h]) -> { start, end, stop,
// timed } like the model reads it (see datetime.js).
function resolveRange(r, { open = false, today, now = today } = {}) {
  const x = resolveTimed(r, { open, today, now });
  return x ? { start: x.start, end: x.end, stop: x.stop, timed: x.timed } : null;
}

// Where a task's drawn segment (sorted) comes from in its written ranges (as written).
function rawIndex(ranges, seg, { fact, today, now = today }) {
  return ranges.findIndex((r, i) => {
    const open = fact && i === ranges.length - 1 && (r[1] == null || r[1] === "");
    const x = resolveRange(r, { open, today, now });
    return x && +x.start === +seg.start && (seg.open ? open : +x.end === +seg.end);
  });
}

// Shift a written range by whole days, keeping how it was written (a duration stays a duration).
function shiftRange(r, dS, dE, { open, today }) {
  const cur = resolveRange(r, { open, today });
  const ns = addDays(cur.start, dS);
  if (open) return [isoDate(ns)];
  const ne = addDays(cur.end, dE);
  const second = r[1];
  if (second == null || second === "") return +ns === +ne ? [isoDate(ns)] : [isoDate(ns), isoDate(ne)];
  const dur = parseDuration(second);
  if (dur) {
    if (dS === dE) return [isoDate(ns), second];
    const len = Math.round((ne - ns) / DAY) + 1;
    return [isoDate(ns), /w/i.test(second) && len % 7 === 0 ? `${len / 7}w` : `${len}d`];
  }
  return [isoDate(ns), isoDate(ne)];
}

// Find a row object inside a tree: { list, index }.
function locate(rows, target) {
  const walk = (list) => {
    for (let i = 0; i < list.length; i++) {
      if (list[i] === target) return { list, index: i };
      const hit = walk(list[i].children);
      if (hit) return hit;
    }
    return null;
  };
  return walk(rows);
}

class GanttBlock extends MarkdownRenderChild {
  constructor(containerEl, source, plugin, ctx, lang) {
    super(containerEl);
    this.source = source;
    this.plugin = plugin;
    this.ctx = ctx;
    this.lang = lang;
    this.dead = false;
    this.id = `epq-gantt-${++blockCounter}`;
  }

  onload() {
    this.plugin.blocks.add(this);
    this.render();
    this.registerDomEvent(document, "keydown", (e) => {
      if (e.key === "Escape" && this.isFull() && !e.defaultPrevented) this.setExpanded(false);
    });
  }

  onunload() {
    this.dead = true;
    this.plugin.blocks.delete(this);
    clearTimeout(this.widthTimer);
    this.lastDraw?.dispose?.();
    this.closePopover();
    this.disposePrintFrame();
    this.collapseExpanded();
  }

  // ---- Full screen: the block is moved over the whole Obsidian window, so menus, dialogs and editing all work ----
  isFull() {
    return !!this.blockEl?.classList.contains("is-expanded");
  }

  toggleFullscreen() {
    this.setExpanded(!this.isFull());
  }

  setExpanded(on) {
    const block = this.blockEl;
    if (!block || on === this.isFull()) return;
    this.closePopover();
    // Moving the block resets its scroll positions: take them along.
    const sc = this.lastDraw?.scroller;
    const at = sc?.isConnected ? this.lastDraw.leftTime?.() : undefined;
    const keep = sc?.isConnected ? { left: sc.scrollLeft, top: sc.scrollTop, info: this.lastDraw.infoX?.() ?? 0, ...(Number.isFinite(at) ? { t: at } : {}) } : null;
    if (on) {
      const ph = createDiv({ cls: "epq-gantt-placeholder" });
      ph.style.height = `${block.offsetHeight}px`;
      block.replaceWith(ph);
      this.placeholderEl = ph;
      block.ownerDocument.body.appendChild(block);
      block.addClass("is-expanded");
    } else {
      block.removeClass("is-expanded");
      if (this.placeholderEl?.parentNode) this.placeholderEl.replaceWith(block); // also while scrolled out of the page
      else block.remove();
      this.placeholderEl = null;
    }
    this.view({ expanded: undefined });
    this.syncFullButton();
    requestAnimationFrame(() => this.draw(false, keep));
    if (on) block.focus({ preventScroll: true });
  }

  // Put an expanded block back where it came from (before a re-render or when the block goes away).
  collapseExpanded() {
    if (!this.blockEl || !this.isFull()) return;
    this.blockEl.removeClass("is-expanded");
    if (this.placeholderEl?.parentNode) this.placeholderEl.replaceWith(this.blockEl);
    else this.blockEl.remove();
    this.placeholderEl = null;
  }

  syncFullButton() {
    const full = this.isFull();
    const b = this.btn?.fullscreen;
    if (!b) return;
    b.toggleClass("is-active", full);
    b.setAttr("aria-label", t(full ? "tb.exitFullscreen" : "tb.fullscreen"));
    const label = b.querySelector(".epq-btn-label");
    if (label) label.textContent = t(full ? "tb.exitFullscreen" : "tb.fullscreen");
  }

  setupTooltip() {
    const tip = this.blockEl.createDiv({ cls: "epq-gantt-tooltip" });
    this.tipEl = tip;
    const hide = () => tip.removeClass("is-visible");
    let last = null;
    let frame = 0;
    const update = () => {
      frame = 0;
      const e = last;
      if (this.blockEl.ownerDocument.body.matches(".epq-dragging-move, .epq-dragging-resize, .epq-dragging-row")) return hide();
      const el = e?.target?.closest?.("[data-task]");
      const task = el && this.info.get(el.dataset.task ?? el.getAttribute("data-task"));
      if (!task || el.closest(".epq-nc.is-renaming")) return hide();
      this.fillTooltip(tip, task);
      tip.addClass("is-visible");
      // Enhanced: placed against the window (position: fixed), so a short chart doesn't cut it off.
      const w = this.blockEl.ownerDocument.defaultView ?? window;
      tip.style.left = "0px";
      tip.style.top = "0px";
      const o = tip.getBoundingClientRect(); // where (0, 0) ends up: the window, or a transformed ancestor
      let x = e.clientX + 14;
      let y = e.clientY + 16;
      if (x + tip.offsetWidth > w.innerWidth - 6) x = Math.max(6, e.clientX - tip.offsetWidth - 14);
      if (y + tip.offsetHeight > w.innerHeight - 6) y = Math.max(6, e.clientY - tip.offsetHeight - 12);
      tip.style.left = `${x - o.left}px`;
      tip.style.top = `${y - o.top}px`;
    };
    this.hostEl.addEventListener("pointermove", (e) => {
      last = e;
      if (!frame) frame = requestAnimationFrame(update);
    });
    this.hostEl.addEventListener("pointerleave", () => { last = null; hide(); });
    this.hostEl.addEventListener("pointerdown", hide);
    this.hostEl.addEventListener("scroll", hide, true);
  }

  // Enhanced: planned and actual dates, progress, status and how far off the plan, always in the same order; what is not
  // filled in reads "–" (or is left out when the task's actual work is not managed: a plan needs no empty lines).
  fillTooltip(tip, task) {
    tip.empty();
    tip.createDiv({ cls: "epq-gantt-tip-title", text: task.name });
    const none = "–";
    const row = (label, value, cls = "") => {
      if (!value || (value === none && !task.tracked)) return;
      const r = tip.createDiv({ cls: "epq-gantt-tip-row" });
      r.createSpan({ cls: `epq-gantt-tip-label ${cls}`, text: label });
      r.createSpan({ text: value });
    };
    const today = this.today;
    const plan = planSegsOf(task);
    const fact = factSegsOf(task);
    const at = (d, timed) => `${fmtTip(d)}${timed ? ` ${fmtClock(d)}` : ""}`;
    const last = (segs) => segs.reduce((a, b) => (segStop(b) > segStop(a) ? b : a));
    row(t("tip.planStart"), plan.length ? at(plan[0].start, plan[0].timed) : none, "is-plan");
    row(t("tip.planEnd"), plan.length ? at(last(plan).end, last(plan).timed) : none, "is-plan");
    row(t("tip.actualStart"), fact.length ? at(fact[0].start, fact[0].timed) : none, "is-actual");
    row(t("tip.actualEnd"), !fact.length ? none : task.factOpen ? t("st.progress") : at(last(fact).end, last(fact).timed), "is-actual");
    // A task in several stretches: each of them too ("Planned 1", "Planned 2", ...).
    for (const [name, segs, cls] of [[t("tip.planned"), plan, "is-plan"], [t("tip.actual"), fact, "is-actual"]]) {
      if (segs.length > 1) segs.forEach((seg, i) => row(`${name} ${i + 1}`, segText(seg, today), cls));
    }
    row(t("tip.progress"), task.progress == null ? none : `${task.progress}%`, "is-progress");
    const alerts = taskAlerts(task, today, this.now);
    const status = t(!fact.length ? "st.idle" : task.factOpen ? "st.progress" : "st.done");
    row(t("tip.status"), alerts.length ? t("tip.statusWhy", { s: status, a: alerts.map((a) => t(`al.${a.id}`)).join(t("al.sep")) }) : status, alerts.length ? `is-${alerts[0].level}` : "");
    const diff = (ms, over) => {
      if (ms == null) return over > 0 ? t("tip.over", { d: durationText(over, t) }) : none;
      return Math.abs(ms) < MINUTE ? t("tip.same") : t(ms > 0 ? "tip.later" : "tip.earlier", { d: durationText(Math.abs(ms), t) });
    };
    const over = overrun(task, today, this.now);
    row(t("tip.startGap"), diff(startDiff(task), over.start));
    row(t("tip.endGap"), diff(endDiff(task), over.end));
    if (task.timed) this.fillTimedTip(row, task);
    if (task.planDerived || task.factDerived) row(t("tip.dates"), t("tip.fromSubtasks"));
    for (const [key, value] of Object.entries(task.extra ?? {})) row(humanize(key), value);
    if (task.tags?.length) {
      const wrap = tip.createDiv({ cls: "epq-gantt-tip-tags" });
      const scheme = this.scheme();
      for (const tag of task.tags) {
        const chip = h("span", { class: "epq-gantt-tip-tag", title: tag }, svgNode(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12"><path d="${TAG_ICON_D}" fill="${tagColor(tag, scheme)}"/></svg>`), tag);
        wrap.append(chip);
      }
    }
    if (task.notes) tip.createDiv({ cls: "epq-gantt-tip-notes", text: task.notes });
  }

  // Enhanced: for a task with times, how long the plan and the actual work take (elapsed and working time), and the
  // difference between the two.
  fillTimedTip(row, task) {
    const cfg = this.timeConfig();
    const total = (segs) => segs.reduce((a, sg) => a + Math.max(0, segStop(sg) - +sg.start), 0);
    const working = (segs) => segs.reduce((a, sg) => a + workingMs(sg.start, segStop(sg), { start: cfg.work.start, end: cfg.work.end, breaks: cfg.breaks }, cfg.offDay), 0);
    const plan = planSegsOf(task);
    const fact = factSegsOf(task).map((sg) => (sg.open && sg.timed ? { ...sg, end: new Date(Math.max(+sg.end, +sg.start)) } : sg));
    const dur = (segs) => t("tip.working", { e: durationText(total(segs), t), w: durationText(working(segs), t) });
    if (plan.length) row(t("tip.planDur"), dur(plan), "is-plan");
    if (fact.length) row(t("tip.actualDur"), dur(fact), "is-actual");
    if (!plan.length || !fact.length || task.factOpen) return;
    const ms = total(fact) - total(plan);
    row(t("tip.durDiff"), Math.abs(ms) < MINUTE ? t("tip.same") : t(ms > 0 ? "tip.longer" : "tip.shorter", { d: durationText(Math.abs(ms), t) }));
  }

  // ---- Enhanced: hour scale settings ------------------------------------------------------------------------------
  // Plugin defaults, then this chart's YAML (timeStep, snap, workingHours), then what was chosen on its toolbar.
  timeConfig() {
    const st = this.plugin.state;
    const own = this.opts?.time ?? {};
    const mine = this.view().time ?? {};
    const pick = (k, fallback) => mine[k] ?? own[k] ?? fallback;
    const ws = parseClock(st.workStart) ?? 480;
    const we = parseClock(st.workEnd) ?? 1080;
    let work = pick("work", { start: ws, end: we });
    if (!(work.end > work.start)) work = { start: 480, end: 1080 };
    const bs = parseClock(st.breakStart);
    const be = parseClock(st.breakEnd);
    return {
      step: pick("step", st.timeStep ?? 30), snap: pick("snap", st.timeSnap ?? 15), work,
      breaks: pick("breaks", bs != null && be != null && be > bs ? [[bs, be]] : []),
      nonWorking: pick("nonWorking", st.nonWorking ?? "shade"), showBreaks: pick("showBreaks", st.showBreaks !== false), hideOffDays: pick("hideOffDays", !!st.hideOffDays),
      free: pick("free", 0), busy: this.tasks ?? undefined, // free time: every task counts, folded or not
      now: this.now, offDay: this.offDayTest(),
    };
  }

  // Is a date a day off (Saturday, Sunday, public or company holiday, as the calendar settings say)?
  offDayTest() {
    if (this._offDay) return this._offDay;
    const st = this.plugin.state;
    const years = new Map();
    this._offDay = (d) => {
      const dow = d.getUTCDay();
      if ((dow === 6 && st.saturday) || (dow === 0 && st.sunday)) return true;
      const y = d.getUTCFullYear();
      if (!years.has(y)) years.set(y, holidayMap(new Date(Date.UTC(y, 0, 1)), new Date(Date.UTC(y + 1, 0, 1)), { japan: !!st.japaneseHolidays, company: this.plugin.companyHolidays() }));
      return years.get(y).has(isoDay(d));
    };
    return this._offDay;
  }

  // The block options as drawn: the YAML's, with the hour scale settings worked out.
  drawOpts() {
    return { ...this.opts, time: this.timeConfig(), collapseGap: this.plugin.state.collapseGap !== false, progressText: this.plugin.state.showProgressText !== false };
  }

  setTimeOption(patch) {
    // A new tick interval means a new zoom (each tick is a fixed width): forget a "fit all" zoom, which would hide it.
    if ("step" in patch && this.state.scale === "hour" && this.state.ppd) { this.state.ppd = null; this.view({ ppd: null }); }
    const cur = { ...(this.view().time ?? {}) };
    for (const [k, v] of Object.entries(patch)) { if (v === undefined) delete cur[k]; else cur[k] = v; }
    this.view({ time: Object.keys(cur).length ? cur : undefined });
    this.draw();
  }

  // Enhanced: the free time on this chart's days as text, one slot a line, ready to paste into a message when arranging a
  // meeting. Uses the chart's shortest-slot setting (30 minutes when free time is not shown).
  freeSlotsText() {
    const cfg = this.timeConfig();
    const min = cfg.free > 0 ? cfg.free : 30;
    const axis = makeAxis(this.visible ?? [], this.today, "hour", this.opts?.padding, undefined, (this.opts?.markers ?? []).map((m) => m.date), { ...cfg, free: 0 });
    const slots = freeSlots(cfg.busy ?? this.visible ?? [], axis.days.map((d) => d.date), { ...cfg, free: min });
    const lines = slots.map((f) => t("free.line", { r: fmtTimeRange(f.a, f.b), d: durationText(f.b - f.a, t) }));
    return { count: slots.length, text: [t("free.head", { d: durationText(min * MINUTE, t) }), ...lines].join("\n") };
  }

  async copyFreeSlots() {
    const { count, text } = this.freeSlotsText();
    if (!count) { new Notice(t("free.none")); return; }
    try { await navigator.clipboard.writeText(text); new Notice(t("free.copied", { n: count })); } catch { new Notice(t("n.copyFailed")); }
  }

  openTimeSettings(anchor) {
    this.openPopover(anchor ?? this.btn?.time ?? { x: 100, y: 100 }, "is-time", (p) => this.fillTimeSettings(p));
  }

  // The time settings popover's contents; rebuilt after each change, so what can't apply right now is disabled.
  fillTimeSettings(p) {
    p.empty();
    const cfg = this.timeConfig();
    const set = (patch) => {
      this.setTimeOption(patch);
      if (this.popover === p) this.fillTimeSettings(p);
    };
    p.createDiv({ cls: "epq-pop-head" }).createSpan({ cls: "epq-pop-title", text: t("tm.title") });
    const field = (label) => { const r = p.createDiv({ cls: "epq-qe-row" }); r.createSpan({ cls: "epq-qe-label", text: label }); return r; };
    const select = (label, items, value, onChange) => {
      const sel = field(label).createEl("select", { attr: { "aria-label": label } });
      for (const [v, text] of items) sel.createEl("option", { value: String(v), text });
      sel.value = String(value);
      sel.addEventListener("change", () => onChange(sel.value));
      return sel;
    };
    select(t("tm.step"), TIME_STEP_CHOICES.map((n) => [n, t("tm.min", { n })]), cfg.step, (v) => set({ step: Number(v) }));
    select(t("tm.snap"), SNAP_CHOICES.map((n) => [n, t("tm.min", { n })]), cfg.snap, (v) => set({ snap: Number(v) }));
    select(t("tm.nonWorking"), [["normal", t("tm.normal")], ["shade", t("tm.shade")], ["hide", t("tm.hide")]], cfg.nonWorking, (v) => set({ nonWorking: v }));
    const pair = (label, a, b, onChange) => {
      const r = field(label);
      const x = r.createEl("input", { type: "time", attr: { "aria-label": `${label} ${t("qe.start")}` } });
      r.createSpan({ text: "–" });
      const y = r.createEl("input", { type: "time", attr: { "aria-label": `${label} ${t("qe.end")}` } });
      x.value = a == null ? "" : clockText(a);
      y.value = b == null ? "" : clockText(b);
      // Applied as soon as a time is complete (change) without rebuilding the popover, which would take the focus
      // away mid-typing; an impossible range is only reported when the field is left or Enter is pressed.
      let last = `${x.value}|${y.value}`;
      const go = (commit) => {
        const now = `${x.value}|${y.value}`;
        if (now === last) return;
        if (onChange(parseClock(x.value), parseClock(y.value), commit)) last = now;
      };
      for (const el of [x, y]) {
        el.addEventListener("change", () => go(false));
        el.addEventListener("blur", () => go(true));
        el.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); go(true); } });
      }
    };
    const bad = (commit) => { if (commit) new Notice(t("tm.badRange")); return false; };
    pair(t("tm.work"), cfg.work.start, cfg.work.end, (a, b, commit) => {
      if (a != null && b != null && b > a) { this.setTimeOption({ work: { start: a, end: b } }); return true; }
      return bad(commit);
    });
    pair(t("tm.break"), cfg.breaks[0]?.[0], cfg.breaks[0]?.[1], (a, b, commit) => {
      const rest = cfg.breaks.slice(1);
      if (a == null && b == null) { this.setTimeOption({ breaks: rest }); return true; } // both cleared: no lunch break
      if (a != null && b != null && b > a) { this.setTimeOption({ breaks: [[a, b], ...rest] }); return true; }
      return bad(commit);
    });
    const check = (label, value, key, enabled = true, hint = "") => {
      const r = field(label);
      const c = r.createEl("input", { type: "checkbox", attr: { "aria-label": label } });
      c.checked = !!value;
      c.disabled = !enabled;
      if (hint) { r.title = hint; r.toggleClass("is-disabled", !enabled); }
      c.addEventListener("change", () => set({ [key]: c.checked }));
    };
    check(t("tm.showBreaks"), cfg.showBreaks, "showBreaks", cfg.breaks.length > 0, cfg.breaks.length ? "" : t("tm.noBreak"));
    check(t("tm.hideOffDays"), cfg.hideOffDays, "hideOffDays", cfg.nonWorking === "hide", cfg.nonWorking === "hide" ? "" : t("tm.offDaysHint"));
    // Free time, for finding a slot for a meeting.
    const frees = [...new Set([...FREE_CHOICES, ...(cfg.free > 0 ? [cfg.free] : [])])].sort((a, b) => a - b); // a YAML value like 45m too
    select(t("free.show"), [[0, t("free.off")], ...frees.map((n) => [n, t("free.atLeast", { d: durationText(n * MINUTE, t) })])], cfg.free > 0 ? cfg.free : 0, (v) => set({ free: Number(v) }));
    if (cfg.free > 0) {
      p.createDiv({ cls: "epq-time-note", text: t("free.about") });
      p.createEl("button", { cls: "epq-pop-wide", text: t("free.copy") }).addEventListener("click", () => this.copyFreeSlots());
    }
    p.createDiv({ cls: "epq-time-note", text: `${t(`tm.about.${cfg.nonWorking}`)} ${t("tm.note")}` });
    p.createEl("button", { cls: "epq-pop-wide", text: t("tm.defaults") }).addEventListener("click", () => {
      this.closePopover();
      if (this.state.ppd) { this.state.ppd = null; this.view({ ppd: null }); }
      this.view({ time: undefined });
      this.draw();
    });
  }

  // ---- Per-chart view state -----------------------------------------------------------------------------------------
  // Which chart this is, stable across re-renders: `id:` in the YAML if given, else its position among the chart
  // blocks of the note.
  viewKey() {
    if (this._key) return this._key;
    const path = this.ctx?.sourcePath ?? "";
    const own = this.doc?.id != null ? String(this.doc.id).trim() : "";
    if (own) return (this._key = `${path}#id:${own}`);
    let info = null;
    try { info = this.ctx?.getSectionInfo?.(this.containerEl); } catch { info = null; }
    if (info?.text != null) {
      const lines = info.text.split(/\r?\n/);
      let n = 0;
      let inFence = null;
      for (let i = 0; i < info.lineStart && i < lines.length; i++) {
        const m = FENCE_RE.exec(lines[i]);
        if (!m) continue;
        if (inFence) { if (m[3][0] === inFence[0] && m[3].length >= inFence.length && !m[4]) inFence = null; continue; }
        inFence = m[3];
        if (FENCE_LANGS.includes(m[4])) n++;
      }
      return (this._key = `${path}#${n}`);
    }
    // No position available (an embed, for example): fall back to the title or first task.
    return `${path}#t:${this.opts?.title ?? this.doc?.rows?.[0]?.label ?? ""}`;
  }

  view(patch) {
    const key = this.viewKey();
    if (patch) this.plugin.updateView(key, patch);
    return this.plugin.views[key] ?? {};
  }

  // ---- Arranging: filter and sort -------------------------------------------------------------------------------
  toggleTask(id) {
    if (this.collapsed.has(id)) this.collapsed.delete(id);
    else this.collapsed.add(id);
    this.view({ collapsed: [...this.collapsed] });
    this.draw();
  }

  setAllCollapsed(collapse) {
    this.collapsed = new Set(collapse ? parentIds(this.tasks) : []);
    this.view({ collapsed: [...this.collapsed] });
    this.draw();
  }

  scheme() {
    return schemeOf(this.blockEl, this.plugin.state.theme);
  }

  colorSeed() {
    return this.opts?.title ?? "";
  }

  sortValueOf(task, id) {
    if (id === "name") return task.name;
    const col = this.available.find((c) => c.id === id);
    return col ? sortValue(col, task, { today: this.today }) : null;
  }

  // The tasks as shown: filtered, then sorted within their parents. `this.tasks` stays in YAML order.
  arranged() {
    let list = filterTasks(this.tasks, this.filter);
    if (this.sort) list = sortTasks(list, this.sort, (x) => this.sortValueOf(x, this.sort.id));
    return list;
  }

  isRearranged() {
    return !!this.sort || !!this.filter?.text?.trim() || !!this.filter?.tag;
  }

  // Click on a heading: ascending, then descending, then back to the original order.
  cycleSort(id) {
    if (this.sort?.id !== id) this.setSort({ id, dir: "asc" });
    else if (this.sort.dir === "asc") this.setSort({ id, dir: "desc" });
    else this.setSort(null);
  }

  setSort(sort) {
    this.sort = sort;
    this.userSort = sort;
    this.view({ sort });
    this.syncButtons();
    this.draw();
    this.refreshSortPanel?.();
  }

  setWidth(id, px, final) {
    this.widths = { ...this.widths, [id]: px };
    this.draw();
    if (final) this.view({ widths: this.ownWidths() });
  }

  resetWidth(id) {
    const { [id]: _drop, ...rest } = this.widths;
    this.widths = rest;
    if (id === "name") this.widths.name = undefined;
    this.draw();
    this.view({ widths: this.ownWidths() });
  }

  ownWidths() {
    return Object.fromEntries(Object.entries(this.widths).filter(([, v]) => v != null));
  }

  // Layout numbers from the settings.
  sizes() {
    const st = this.plugin.state;
    const rowH = clampSetting("rowHeight", st.rowHeight);
    return {
      rowH, barH: Math.min(rowH - 4, clampSetting("barHeight", st.barHeight)),
      planH: clampSetting("planBarHeight", st.planBarHeight), actualH: clampSetting("actualBarHeight", st.actualBarHeight), barGap: clampSetting("barGap", st.barGap),
      barRadius: clampSetting("barRadius", st.barRadius), fontSize: clampSetting("fontSize", st.fontSize),
    };
  }

  holidays() {
    const st = this.plugin.state;
    if (!st.shadeDays) return null;
    return { saturday: !!st.saturday, sunday: !!st.sunday };
  }

  // (Re)draws the chart. Scroll position is kept unless `scrollToToday` is set.
  draw(scrollToToday = false, scroll = null, centerTime = null) {
    if (!this.hostEl || this.dead) return;
    try {
      const plan = heightPlan({ ...this.layoutConfig(), full: this.isFull() });
      this.hostEl.style.height = plan.host ? `${plan.host}px` : "";
      this.visible = visibleTasks(this.arranged(), this.collapsed);
      const st = this.plugin.state;
      const size = this.sizes();
      const shade = this.holidays();
      const opts = this.drawOpts();
      this.blockEl?.toggleClass("is-hour-scale", this.state.scale === "hour");
      let holidays = null;
      if (shade) {
        const axis = makeAxis(this.visible, this.today, this.state.scale, this.opts.padding, this.state.ppd ?? undefined, (this.opts.markers ?? []).map((m) => m.date), opts.time, opts.collapseGap);
        holidays = holidayMap(axis.start, axis.end, { japan: !!st.japaneseHolidays, company: this.plugin.companyHolidays() });
      }
      this.holidayMap = holidays;
      const editable = this.editable;
      // Out of the page (scrolled out of sight, or not put into the note yet) there is no width to measure: use the
      // last known one, and the remembered position, so nothing changes size or place when the chart comes into view.
      const width = this.hostEl.clientWidth;
      if (width) { this.hostW = width; if (!this.isFull()) this.plugin.lastHostW = width; }
      else if (!scrollToToday && centerTime == null) scroll = scroll ?? this.scrollPos ?? null;
      const result = drawChart(this.hostEl, {
        tasks: this.visible,
        collapsed: this.collapsed,
        scale: this.state.scale,
        mode: this.state.mode,
        opts,
        today: this.today,
        now: this.now,
        patternId: `${this.id}-hatch`,
        columns: visibleColumns(this.available, this.layout),
        showTable: this.showTable,
        measure: this.measurer(),
        widths: this.effectiveWidths(),
        sort: this.sort,
        scheme: this.scheme(),
        nameColors: nameColors(this.tasks, { scheme: this.scheme(), seed: this.colorSeed() }),
        ...size,
        ppd: this.state.ppd ?? undefined,
        shadeDays: shade,
        holidays,
        holidayNames: !!st.holidayNames,
        selectedId: this.selectedId,
        scroll,
        centerTime,
        // Enhanced: scrolling and the panes (see viewport.js)
        scrollerMax: plan.scroller,
        hostWidth: width || this.hostW || this.plugin.lastHostW || 0,
        pinNames: st.pinNames !== false,
        infoW: this.infoW ?? null,
        infoX: this.scrollPos?.info ?? 0,
        pan: st.dragPan !== false,
        shiftWheel: st.shiftWheel !== false,
        wheelSideways: st.wheelSideways !== false,
        alwaysHBar: st.alwaysHBar !== false,
        onInfoResize: (w, final) => this.setInfoWidth(w, final),
        onWidthChange: () => { clearTimeout(this.widthTimer); this.widthTimer = window.setTimeout(() => this.draw(), 120); },
        onScroll: (left, top, info, at) => {
          this.scrollPos = Number.isFinite(at) ? { left, top, info, t: at } : { left, top, info };
          if (st.keepScroll !== false) this.view({ scroll: this.scrollPos });
        },
        onSelect: (id) => { this.selectedId = id; },
        onToggle: (id) => this.toggleTask(id),
        onReorder: (id, slot) => this.reorderVisible(id, slot),
        onHeaderMenu: (e, col) => this.headerMenu(e, col),
        onHideColumn: (id) => this.setShown(id, false),
        onTableToggle: () => this.quickTable(),
        tableState: !this.showTable ? "show" : visibleColumns(this.available, this.layout).length ? "hide" : "choose",
        onHeaderClick: (id) => this.cycleSort(id),
        onResize: (id, px, final) => this.setWidth(id, px, final),
        onResetWidth: (id) => this.resetWidth(id),
        onActivate: (id) => this.plugin.activateTask(this, id),
        onBarDrag: editable ? (id, which, change) => this.dragBar(id, which, change) : null,
        onBarOpen: (id, e) => (editable ? this.openQuickEdit(id, e) : this.plugin.activateTask(this, id)),
        onContextMenu: (e, id) => this.taskMenu(e, id),
        onRename: editable ? (id, name) => this.edit((c) => { this.rowOf(c, id).label = name; }) : null,
        onRowDrop: editable ? (this.isRearranged() ? null : (id, gap) => this.dropRow(id, gap)) : undefined,
        rowDragHint: t("tip.sortedNoDrag"),
        scrollToToday,
      });
      this.lastDraw = result;
      this.blockEl?.toggleClass("is-height-fixed", plan.host != null);
    } catch (e) {
      console.error(e);
      this.hostEl.textContent = "";
      this.hostEl.createDiv({ cls: "epq-gantt-error", text: t("err.prefix", { msg: t("err.draw", { msg: e.message }) }) });
      return;
    }
    if (this.pendingRename) {
      const id = this.pendingRename;
      this.pendingRename = null;
      requestAnimationFrame(() => this.startRenameById(id));
    }
    this.schedulePrintPages();
  }

  // Manual widths: the chart's own, else the name width from the settings.
  effectiveWidths() {
    const w = { ...this.widths };
    const nameSetting = clampSetting("nameWidth", this.plugin.state.nameWidth);
    if (w.name == null && nameSetting > 0) w.name = nameSetting;
    if (w.name == null) delete w.name;
    return w;
  }

  startRenameById(id) {
    const row = this.hostEl?.querySelector(`.epq-row[data-task="${CSS.escape(id)}"] .epq-nname`);
    if (!row) return;
    row.scrollIntoView?.({ block: "nearest" });
    row.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  }

  async render() {
    let doc;
    try {
      doc = parseYaml(normalizeYaml(this.source));
    } catch (e) {
      return this.showError(t("err.yaml", { msg: e.message }));
    }
    if (!doc || typeof doc !== "object" || !Array.isArray(doc.rows) || !doc.rows.length) {
      return this.showError(t("err.noRows"));
    }
    this.doc = doc;
    this.editable = rowsAlign(doc);

    const opts = readBlockOptions(doc);
    this.opts = opts;
    // A chart redrawn by Obsidian after one of our own edits is a new block: pick up what the old one handed over.
    const carry = this.rendered ? null : this.plugin.takeCarry(this.viewKey());
    this.rendered = true;
    if (carry) {
      this.filter = carry.filter;
      this.userSort = carry.userSort;
      this.scrollPos = carry.scrollPos;
      this.selectedId = carry.selectedId;
      this.pendingRename = carry.pendingRename;
      this.height = carry.height;
      if (carry.full) this.wantFull = true;
    }
    this.today = todayUtc();
    this.now = nowWall(); // wall clock (see datetime.js): open timed ranges run to it, the hour scale's "now" line
    this._offDay = null;
    const tasks = applyTracking(buildTasks(doc.rows, this.today, null, [], 0, this.now), opts.trackActual);
    const view = this.view();
    this.state = {
      scale: SCALES.includes(view.scale) ? view.scale : opts.scale,
      mode: resolveMode({ saved: view.mode, yaml: opts.mode, yamlSet: opts.modeSet, preferred: this.plugin.state.defaultMode }),
      ppd: view.ppd > 0 ? view.ppd : null,
    };
    const parents = new Set(parentIds(tasks));
    this.collapsed = Array.isArray(view.collapsed) ? new Set(view.collapsed.filter((id) => parents.has(id))) : new Set(opts.collapsed ? parents : []);
    this.filter = this.filter ?? { text: "", tag: "" }; // kept when a chart is redrawn after an edit
    this.widths = { ...(view.widths ?? {}) };

    // Table columns: this block's own `columns:` / `table:` win; otherwise what this chart was last set to.
    this.available = buildColumns(tasks, opts.columns ?? []);
    this.pinnedLayout = opts.columns != null;
    this.pinnedTable = opts.table != null;
    this.layout = this.startLayout();
    this.showTable = opts.table ?? (view.showTable ?? true);
    // Sorting: this chart's own `sort:`, unless the reader has since chosen another order.
    const sortId = opts.sort ? (opts.sort.key.toLowerCase() === "name" ? "name" : matchColumn(this.available, opts.sort.key)) : null;
    const savedSort = this.userSort !== undefined ? this.userSort : view.sort !== undefined ? view.sort : undefined;
    this.sort = savedSort !== undefined ? savedSort : sortId ? { id: sortId, dir: opts.sort.dir } : null;
    if (this.sort && this.sort.id !== "name" && !this.available.some((c) => c.id === this.sort.id)) this.sort = null;

    const wasFull = this.isFull();
    this.collapseExpanded();
    this.closePopover();
    this.disposePrintFrame();
    this.printEl = null;
    this.containerEl.empty();
    const block = this.containerEl.createDiv({ cls: "epq-gantt-block oge-block" });
    block.tabIndex = -1;
    block.dataset.ogTheme = this.plugin.state.theme;
    this.blockEl = block;
    this.tasks = tasks;
    this.info = new Map(tasks.map((x) => [x.id, x]));
    this.applyLook();
    this.buildToolbar(block, parents.size > 0);
    const legend = this.buildLegend(block, opts);
    this.legendEl = legend;
    this.syncLegend();

    const host = block.createDiv({ cls: "epq-gantt-host" });
    host.id = this.id;
    this.height = view.height ?? this.height;
    this.infoW = Number.isFinite(view.infoW) ? view.infoW : null;
    this.hostEl = host;
    this.addResizer(block, host);
    this.visible = visibleTasks(tasks, this.collapsed);
    this.setupTooltip();
    this.setupKeys(block);
    if (wasFull || this.wantFull) { this.wantFull = false; this.setExpanded(true); }
    const scroll = this.scrollPos ?? (this.plugin.state.keepScroll !== false ? view.scroll : null) ?? null;
    this.draw(!scroll, scroll);
  }

  // Colours, sizes and the sticky toolbar from the settings, as CSS variables and classes on the block.
  applyLook() {
    const block = this.blockEl;
    if (!block) return;
    const st = this.plugin.state;
    for (const [key, vars] of Object.entries(COLOR_VARS)) {
      const v = st.colors?.[key];
      for (const name of vars) {
        if (v) block.style.setProperty(name, v);
        else block.style.removeProperty(name);
      }
    }
    block.toggleClass("oge-sticky-toolbar", !!st.stickyToolbar);
  }

  setupKeys(block) {
    block.addEventListener("keydown", (e) => {
      if (e.target.closest?.("input, textarea, select, [contenteditable]")) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === "z" && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); this.undo(); }
      else if (mod && ((k === "z" && e.shiftKey) || k === "y")) { e.preventDefault(); e.stopPropagation(); this.redo(); }
      else if (e.key === "F2" && this.selectedId && this.editable) { e.preventDefault(); this.startRenameById(this.selectedId); }
    });
  }

  // Enhanced: how tall the chart is. Automatic (default): as tall as its visible rows, up to a maximum, then the rows
  // scroll inside. Fixed: the height the reader dragged to (or the YAML's `height:`), whatever the rows.
  // Per chart (data.json views) > the YAML > the plugin settings.
  layoutConfig() {
    const st = this.plugin.state;
    const v = this.view();
    const o = this.opts ?? {};
    const maxHeight = readMaxHeight(v.maxHeight) ?? o.maxHeight ?? readMaxHeight(st.maxHeight) ?? 600;
    const fixedBefore = this.height != null || v.height != null || o.heightSet; // a height chosen earlier is kept
    const mode = v.heightMode === "auto" || v.heightMode === "fixed" ? v.heightMode : fixedBefore ? "fixed" : st.heightMode === "fixed" ? "fixed" : "auto";
    const height = this.height ?? v.height ?? o.height ?? 520;
    return { mode, height, maxHeight };
  }

  setLayout(patch) {
    if ("height" in patch) this.height = patch.height ?? undefined;
    this.view(patch);
    this.draw();
  }

  setInfoWidth(w, final) {
    this.infoW = w == null ? null : Math.max(0, Math.round(w));
    this.draw();
    if (final) this.view({ infoW: this.infoW ?? undefined });
  }

  // Drag the bar along the bottom edge: the chart takes that height (fixed). Double-click: back to automatic.
  addResizer(block, host) {
    const bar = block.createDiv({ cls: "epq-gantt-resizer", attr: { title: t("tip.resize") } });
    bar.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || this.isFull()) return;
      e.preventDefault();
      const doc = block.ownerDocument;
      const y0 = e.clientY;
      const h0 = host.offsetHeight;
      const [lo, hi] = HEIGHT_LIMITS.fixed;
      bar.addClass("is-dragging");
      let moved = false;
      const move = (ev) => {
        if (!moved && Math.abs(ev.clientY - y0) < 3) return;
        moved = true;
        this.height = Math.min(hi, Math.max(lo, Math.round(h0 + ev.clientY - y0)));
        const plan = heightPlan({ mode: "fixed", height: this.height });
        host.style.height = `${plan.host}px`;
        const sc = host.querySelector(".epq-chart");
        if (sc) sc.style.maxHeight = `${plan.scroller}px`;
      };
      const up = () => {
        doc.removeEventListener("pointermove", move);
        doc.removeEventListener("pointerup", up);
        doc.removeEventListener("pointercancel", up);
        bar.removeClass("is-dragging");
        if (!moved) return;
        this.view({ height: this.height, heightMode: "fixed" });
        this.draw();
      };
      doc.addEventListener("pointermove", move);
      doc.addEventListener("pointerup", up);
      doc.addEventListener("pointercancel", up);
    });
    bar.addEventListener("dblclick", () => this.setLayout({ height: undefined, heightMode: "auto" }));
  }

  // The chart's height and scrolling, for this chart only (the ⋯ menu).
  openLayoutSettings(anchor) {
    this.openPopover(anchor ?? { x: 100, y: 100 }, "is-layout", (p) => {
      const cfg = this.layoutConfig();
      p.createDiv({ cls: "epq-pop-head" }).createSpan({ cls: "epq-pop-title", text: t("ly.title") });
      const field = (label) => { const r = p.createDiv({ cls: "epq-qe-row" }); r.createSpan({ cls: "epq-qe-label", text: label }); return r; };
      const sel = field(t("ly.mode")).createEl("select", { attr: { "aria-label": t("ly.mode") } });
      sel.createEl("option", { value: "auto", text: t("ly.auto") });
      sel.createEl("option", { value: "fixed", text: t("ly.fixed") });
      sel.value = cfg.mode;
      const px = (label, value, placeholder) => {
        const r = field(label);
        const i = r.createEl("input", { type: "number", attr: { min: "0", step: "20", "aria-label": label, placeholder } });
        i.value = value == null ? "" : String(value);
        r.createSpan({ text: "px" });
        return i;
      };
      const fixed = px(t("ly.height"), Math.round(cfg.height), "520");
      const max = px(t("ly.max"), cfg.maxHeight || "", t("ly.none"));
      const sync = () => { fixed.disabled = sel.value !== "fixed"; max.disabled = sel.value === "fixed"; };
      sync();
      sel.addEventListener("change", () => { sync(); this.setLayout({ heightMode: sel.value, ...(sel.value === "fixed" ? { height: Number(fixed.value) || cfg.height } : {}) }); });
      fixed.addEventListener("change", () => { const n = Number(fixed.value); if (n > 0) this.setLayout({ heightMode: "fixed", height: Math.min(HEIGHT_LIMITS.fixed[1], Math.max(HEIGHT_LIMITS.fixed[0], n)) }); });
      max.addEventListener("change", () => { const v = readMaxHeight(max.value.trim() === "" ? 0 : max.value); this.setLayout({ maxHeight: v ?? 0 }); });
      p.createDiv({ cls: "epq-time-note", text: t("ly.note") });
      const acts = p.createDiv({ cls: "epq-pop-actions" });
      if (this.lastDraw?.fullDetailW > 0) acts.createEl("button", { text: t("ly.infoReset") }).addEventListener("click", () => this.setInfoWidth(null, true));
      acts.createEl("button", { text: t("tm.defaults") }).addEventListener("click", () => {
        this.closePopover();
        this.height = undefined;
        this.view({ heightMode: undefined, height: undefined, maxHeight: undefined, infoW: undefined });
        this.infoW = null;
        this.draw();
      });
    });
  }

  // Settings, theme or language changed: rebuild (the toolbar and labels may differ).
  refresh() {
    if (!this.blockEl || this.dead) return;
    this.render();
  }

  // ---- Table layout: show / hide / add / reorder columns ---------------------------------------
  startLayout() {
    if (this.pinnedLayout) return resolveLayout(this.available, { yaml: this.opts.columns });
    const saved = this.view().layout;
    return resolveLayout(this.available, saved ? { saved } : {});
  }

  // Redraw after a layout change and remember it. `jump` re-snaps the scroll, needed when the table's width changes.
  applyLayout({ jump = true } = {}) {
    this.draw(jump);
    this.syncButtons();
    this.refreshColumnsPanel?.();
    const patch = {};
    if (!this.pinnedLayout) patch.layout = { order: [...this.layout.order], shown: this.layout.order.filter((id) => this.layout.shown.has(id)) };
    if (!this.pinnedTable) patch.showTable = this.showTable;
    this.view(patch);
  }

  toggleTable() {
    this.showTable = !this.showTable;
    this.applyLayout();
  }

  // The button in the name header: hide the table, bring it back, or (no column chosen) open the column list.
  quickTable() {
    if (this.showTable && !visibleColumns(this.available, this.layout).length) { this.openColumns(); return; }
    this.toggleTable();
  }

  setShown(id, on) {
    if (on) this.layout.shown.add(id);
    else this.layout.shown.delete(id);
    this.applyLayout();
  }

  reorderVisible(id, slot) {
    this.layout.order = moveToVisibleSlot(this.layout.order, this.layout.shown, id, slot);
    this.applyLayout({ jump: false });
  }

  resetColumns() {
    this.layout = resolveLayout(this.available, this.pinnedLayout ? { yaml: this.opts.columns } : {});
    this.showTable = this.pinnedTable ? this.opts.table : true;
    this.applyLayout();
  }

  headerMenu(evt, col) {
    const menu = new Menu();
    const vis = visibleColumns(this.available, this.layout).map((c) => c.id);
    const i = vis.indexOf(col.id);
    menu.addItem((it) => it.setTitle(t("hm.hide", { label: col.label })).setIcon("eye-off").onClick(() => this.setShown(col.id, false)));
    if (i > 0) menu.addItem((it) => it.setTitle(t("hm.left")).setIcon("arrow-left").onClick(() => this.reorderVisible(col.id, i - 1)));
    if (i >= 0 && i < vis.length - 1) menu.addItem((it) => it.setTitle(t("hm.right")).setIcon("arrow-right").onClick(() => this.reorderVisible(col.id, i + 1)));
    menu.addItem((it) => it.setTitle(t("hm.asc")).setIcon("arrow-up").onClick(() => this.setSort({ id: col.id, dir: "asc" })));
    menu.addItem((it) => it.setTitle(t("hm.desc")).setIcon("arrow-down").onClick(() => this.setSort({ id: col.id, dir: "desc" })));
    menu.addItem((it) => it.setTitle(t("hm.fit")).setIcon("move-horizontal").onClick(() => this.resetWidth(col.id)));
    menu.addSeparator();
    menu.addItem((it) => it.setTitle(t("hm.choose")).setIcon("columns").onClick(() => this.openColumns()));
    menu.showAtMouseEvent(evt);
  }

  // ---- Popovers (inside the block, so they also show in full screen) ---------------------------
  closePopover() {
    this.popoverCleanup?.();
    this.popoverCleanup = null;
    this.popover?.remove();
    this.popover = null;
    if (this.blockEl) this.blockEl.style.minHeight = "";
    this.popoverAnchor?.removeClass?.("is-open");
    this.popoverAnchor = null;
    this.refreshColumnsPanel = null;
    this.refreshSortPanel = null;
  }

  // anchor: a toolbar button, or { x, y } (client coordinates) for a popover opened at the mouse.
  openPopover(anchor, cls, build) {
    const toggleOff = this.popover && this.popoverAnchor === anchor && anchor instanceof HTMLElement;
    this.closePopover();
    if (toggleOff || !this.blockEl) return null;
    const doc = this.containerEl.ownerDocument;
    const pop = this.blockEl.createDiv({ cls: `epq-gantt-popover ${cls}` });
    this.popover = pop;
    const isEl = anchor instanceof HTMLElement;
    if (isEl) { this.popoverAnchor = anchor; anchor.addClass("is-open"); }
    build(pop);

    const bb = this.blockEl.getBoundingClientRect();
    // Enhanced: a chart is only as tall as its rows now, so a popover may be taller than the chart. It gets the room
    // it needs (up to most of the window), and the chart grows to hold it while it is open (the block clips).
    const winH = this.blockEl.ownerDocument.defaultView?.innerHeight ?? 800;
    const room = this.isFull() ? bb.height : Math.max(bb.height, Math.min(640, winH - 40));
    if (isEl) {
      const tb = this.toolbarEl.getBoundingClientRect();
      const ab = anchor.getBoundingClientRect();
      const top = tb.bottom - bb.top + 4;
      pop.style.top = `${top}px`;
      pop.style.maxHeight = `${Math.max(160, room - top - 8)}px`;
      pop.style.left = `${Math.max(8, Math.min(ab.left - bb.left, bb.width - pop.offsetWidth - 8))}px`;
    } else {
      pop.style.maxHeight = `${Math.max(160, room - 16)}px`;
      const top = Math.max(8, Math.min(anchor.y - bb.top + 8, room - pop.offsetHeight - 8));
      pop.style.top = `${top}px`;
      pop.style.left = `${Math.max(8, Math.min(anchor.x - bb.left + 8, bb.width - pop.offsetWidth - 8))}px`;
    }
    const need = Math.ceil(parseFloat(pop.style.top) + pop.offsetHeight + 8);
    if (!this.isFull() && need > bb.height) this.blockEl.style.minHeight = `${need}px`;

    const onDown = (e) => {
      if (!pop.contains(e.target) && !(isEl && anchor.contains(e.target)) && !e.target.closest?.(".menu")) this.closePopover();
    };
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation(); // don't also leave full screen
      e.preventDefault();
      this.closePopover();
    };
    doc.addEventListener("pointerdown", onDown, true);
    doc.addEventListener("keydown", onKey, true);
    this.popoverCleanup = () => {
      doc.removeEventListener("pointerdown", onDown, true);
      doc.removeEventListener("keydown", onKey, true);
    };
    return pop;
  }

  anchorFor(id) {
    const b = this.btn?.[id];
    return b && b.isConnected && b.offsetParent !== null ? b : this.btn?.more ?? this.toolbarEl;
  }

  openColumns() {
    this.openPopover(this.anchorFor("columns"), "is-columns", (pop) => this.buildColumnsPanel(pop));
  }

  buildColumnsPanel(pop) {
    const head = pop.createDiv({ cls: "epq-pop-head" });
    head.createSpan({ cls: "epq-pop-title", text: t("cp.title") });
    const tools = head.createDiv({ cls: "epq-pop-tools" });
    tools.createEl("button", { text: t("cp.showAll") }).addEventListener("click", () => {
      this.layout.shown = new Set(this.layout.order);
      this.showTable = true;
      this.applyLayout();
    });
    tools.createEl("button", { text: t("cp.reset") }).addEventListener("click", () => this.resetColumns());
    tools.createEl("button", { text: t("cp.fitWidths"), attr: { title: t("cp.fitTip") } }).addEventListener("click", () => {
      this.widths = {};
      this.draw();
      this.view({ widths: {} });
    });
    const list = pop.createDiv({ cls: "epq-col-list" });
    this.refreshColumnsPanel = () => this.fillColumnList(list);
    this.fillColumnList(list);
    pop.createDiv({ cls: "epq-pop-note", text: t("cp.note") });
  }

  fillColumnList(list) {
    list.empty();
    const byId = new Map(this.available.map((c) => [c.id, c]));
    const order = this.layout.order;
    order.forEach((id, i) => {
      const col = byId.get(id);
      if (!col) return;
      const row = list.createDiv({ cls: "epq-col-item", attr: { "data-id": id } });
      const grip = row.createSpan({ cls: "epq-grip", text: "⠇", attr: { title: t("tip.dragRow") } });
      grip.addEventListener("pointerdown", (e) => this.startListDrag(e, row, list));
      const label = row.createEl("label", { cls: "epq-col-label" });
      const cb = label.createEl("input", { type: "checkbox" });
      cb.checked = this.layout.shown.has(id);
      cb.addEventListener("change", () => this.setShown(id, cb.checked));
      label.createSpan({ text: col.label });
      if (!col.builtin) row.createSpan({ cls: "epq-col-tag", text: t("cp.yaml") });
      const up = row.createEl("button", { cls: "epq-mini", text: "▲", attr: { "aria-label": t("cp.up", { label: col.label }) } });
      const down = row.createEl("button", { cls: "epq-mini", text: "▼", attr: { "aria-label": t("cp.down", { label: col.label }) } });
      up.disabled = i === 0;
      down.disabled = i === order.length - 1;
      up.addEventListener("click", () => { this.layout.order = moveStep(this.layout.order, id, -1); this.applyLayout({ jump: false }); });
      down.addEventListener("click", () => { this.layout.order = moveStep(this.layout.order, id, 1); this.applyLayout({ jump: false }); });
    });
  }

  // Drag a row of the column list. Uses pointer events on the document (not capture) because the row itself is
  // moved in the DOM while dragging, which would drop a pointer capture.
  startListDrag(e, row, list) {
    if (e.button !== 0) return;
    e.preventDefault();
    const doc = row.ownerDocument;
    const before = [...list.children].map((r) => r.dataset.id).join("|");
    row.addClass("is-dragging");
    const move = (ev) => {
      const others = [...list.children].filter((r) => r !== row);
      const next = others.find((r) => {
        const b = r.getBoundingClientRect();
        return ev.clientY < b.top + b.height / 2;
      });
      if (next) {
        if (row.nextElementSibling !== next) list.insertBefore(row, next);
      } else if (list.lastElementChild !== row) list.appendChild(row);
    };
    const done = () => {
      doc.removeEventListener("pointermove", move);
      doc.removeEventListener("pointerup", done);
      doc.removeEventListener("pointercancel", done);
      row.removeClass("is-dragging");
      const order = [...list.children].map((r) => r.dataset.id);
      if (order.join("|") !== before) {
        this.layout.order = order;
        this.applyLayout({ jump: false });
      }
    };
    doc.addEventListener("pointermove", move);
    doc.addEventListener("pointerup", done);
    doc.addEventListener("pointercancel", done);
  }

  // ---- Sort, filter, theme and help --------------------------------------------------------------------------------
  openSort() {
    this.openPopover(this.anchorFor("sort"), "is-sort", (pop) => this.buildSortPanel(pop));
  }

  buildSortPanel(pop) {
    pop.createDiv({ cls: "epq-pop-head" }).createSpan({ cls: "epq-pop-title", text: t("sp.title") });
    const row = pop.createDiv({ cls: "epq-pop-row" });
    row.createSpan({ text: t("sp.by") });
    const pick = row.createEl("select", { attr: { "aria-label": t("sp.by") } });
    pick.createEl("option", { value: "", text: t("sp.original") });
    pick.createEl("option", { value: "name", text: t("col.name") });
    for (const c of this.available) pick.createEl("option", { value: c.id, text: c.label });
    const dirRow = pop.createDiv({ cls: "epq-pop-row" });
    dirRow.createSpan({ text: t("sp.order") });
    const seg = dirRow.createDiv({ cls: "epq-seg" });
    const asc = seg.createEl("button", { text: t("sp.asc") });
    const desc = seg.createEl("button", { text: t("sp.desc") });
    const sync = () => {
      pick.value = this.sort?.id ?? "";
      asc.toggleClass("is-active", !this.sort || this.sort.dir === "asc");
      desc.toggleClass("is-active", this.sort?.dir === "desc");
      asc.disabled = desc.disabled = !this.sort;
    };
    this.refreshSortPanel = sync;
    sync();
    pick.addEventListener("change", () => this.setSort(pick.value ? { id: pick.value, dir: this.sort?.dir ?? "asc" } : null));
    asc.addEventListener("click", () => this.sort && this.setSort({ ...this.sort, dir: "asc" }));
    desc.addEventListener("click", () => this.sort && this.setSort({ ...this.sort, dir: "desc" }));
    pop.createDiv({ cls: "epq-pop-note", text: t("sp.note") });
  }

  // The filter box and tag picker; in the toolbar, or in a popover when the toolbar hides them.
  buildFilter(parent) {
    const filter = parent.createDiv({ cls: "epq-gantt-filter" });
    const box = filter.createEl("input", { type: "search", placeholder: t("tb.filter"), attr: { "aria-label": t("tip.filter") } });
    box.value = this.filter?.text ?? "";
    box.addEventListener("input", () => { this.filter = { ...this.filter, text: box.value }; this.draw(); this.syncButtons(); });
    const tagList = allTags(this.tasks ?? []);
    if (tagList.length) {
      const pick = filter.createEl("select", { attr: { "aria-label": t("tb.allTags") } });
      pick.createEl("option", { value: "", text: t("tb.allTags") });
      for (const x of tagList) pick.createEl("option", { value: x, text: `# ${x}` });
      pick.value = this.filter?.tag ?? "";
      pick.addEventListener("change", () => { this.filter = { ...this.filter, tag: pick.value }; this.draw(); this.syncButtons(); });
    }
    return box;
  }

  openFilter() {
    const pop = this.openPopover(this.anchorFor("filter"), "is-filter", (p) => {
      p.createDiv({ cls: "epq-pop-head" }).createSpan({ cls: "epq-pop-title", text: t("tb.filter") });
      this.buildFilter(p);
    });
    pop?.querySelector("input")?.focus();
  }

  openTheme() {
    this.openPopover(this.anchorFor("theme"), "is-theme", (pop) => this.plugin.buildThemePanel(pop, (blob, name) => this.deliver(blob, name)));
  }

  openHelp(start = "help") {
    this.plugin.openHelp(start);
  }

  // ---- Print and export --------------------------------------------------------------------------
  openExport() {
    this.openPopover(this.anchorFor("export"), "is-export", (pop) => this.buildExportPanel(pop));
  }

  buildExportPanel(pop) {
    const out = this.plugin.state.output;
    pop.createDiv({ cls: "epq-pop-head" }).createSpan({ cls: "epq-pop-title", text: t("ex.title") });
    const acts = pop.createDiv({ cls: "epq-pop-actions" });
    acts.createEl("button", { text: t("ex.png") }).addEventListener("click", () => this.exportPng());
    acts.createEl("button", { text: t("ex.svg") }).addEventListener("click", () => this.exportSvg());
    acts.createEl("button", { text: t("ex.csv") }).addEventListener("click", () => this.exportCsv());

    pop.createDiv({ cls: "epq-pop-sub", text: t("ex.options") });
    const seg = (label, items, current, key) => {
      const r = pop.createDiv({ cls: "epq-pop-row" });
      r.createSpan({ text: label });
      const g = r.createDiv({ cls: "epq-seg" });
      const btns = {};
      for (const [value, text] of items) {
        const b = g.createEl("button", { text });
        btns[value] = b;
        b.toggleClass("is-active", value === current);
        b.addEventListener("click", () => {
          for (const [v, x] of Object.entries(btns)) x.toggleClass("is-active", v === value);
          this.plugin.setOutput({ [key]: value });
        });
      }
    };
    const check = (label, key) => {
      const l = pop.createEl("label", { cls: "epq-opt" });
      const cb = l.createEl("input", { type: "checkbox" });
      cb.checked = !!out[key];
      l.createSpan({ text: label });
      cb.addEventListener("change", () => this.plugin.setOutput({ [key]: cb.checked }));
    };
    seg(t("ex.page"), [["landscape", t("ex.landscape")], ["portrait", t("ex.portrait")]], out.orientation, "orientation");
    seg(t("ex.colours"), [["light", t("ex.light")], ["dark", t("ex.dark")]], out.theme, "theme");
    check(t("ex.incTitle"), "title");
    check(t("ex.incLegend"), "legend");
    check(t("ex.toVault"), "toVault");
    pop.createDiv({ cls: "epq-pop-note", text: t("ex.note") });
  }

  // Text width in the chart's font, so print and export columns fit their text.
  measurer() {
    if (this._measure) return this._measure;
    let c = null;
    try {
      c = this.containerEl.ownerDocument.createElement("canvas").getContext("2d");
    } catch (e) {
      c = null;
    }
    if (!c) return (this._measure = estimate);
    const cache = new Map();
    this._measure = (text, px, bold) => {
      const key = `${bold ? 1 : 0}|${px}|${text}`;
      let w = cache.get(key);
      if (w == null) {
        c.font = `${bold ? 600 : 400} ${px}px ${FONT}`;
        w = c.measureText(text).width;
        if (cache.size > 5000) cache.clear();
        cache.set(key, w);
      }
      return w;
    };
    return this._measure;
  }

  chartTitle() {
    if (this.opts.title) return this.opts.title;
    return (this.ctx?.sourcePath ?? "").split("/").pop().replace(/\.md$/i, "") || "Gantt";
  }

  // The rows and columns as they are on screen right now.
  exportModel(density) {
    const out = this.plugin.state.output;
    return layoutChart({
      tasks: this.visible,
      collapsed: this.collapsed,
      columns: this.showTable ? visibleColumns(this.available, this.layout) : [],
      scale: this.state.scale,
      mode: this.state.mode,
      opts: this.drawOpts(),
      today: this.today,
      now: this.now,
      density,
      fit: density === "print" ? { width: printDesignWidth(out.orientation), minTimeline: 360 } : null,
      measure: this.measurer(),
      widths: this.effectiveWidths(),
      allTasks: this.tasks,
      colorSeed: this.colorSeed(),
      sizes: this.sizes(),
    });
  }

  // The bar colours chosen in the settings, for print and image export (the rest keeps the light or dark export look).
  barColors() {
    const c = this.plugin.state.colors ?? {};
    return Object.fromEntries(BAR_COLOR_KEYS.filter((k) => /^#[0-9a-f]{6}$/i.test(c[k] ?? "")).map((k) => [k, c[k]]));
  }

  imageSvg() {
    const out = this.plugin.state.output;
    return buildImageSvg(this.exportModel("screen"), {
      theme: out.theme, uid: `${this.id}-img`, title: out.title ? this.chartTitle() : "", legend: out.legend, measure: this.measurer(), colors: this.barColors(),
    });
  }

  printSvgs() {
    const out = this.plugin.state.output;
    return buildPrintPages(this.exportModel("print"), {
      title: out.title ? this.chartTitle() : "", legend: out.legend, orientation: out.orientation, uid: `${this.id}-pp`, measure: this.measurer(), colors: this.barColors(),
    });
  }

  // A hidden copy of the print pages lives in the block, shown only by @media print, so Obsidian's own "Export to PDF"
  // gets a clean, complete chart. Built lazily after the chart settles, so dragging and scrolling stay fast.
  schedulePrintPages() {
    clearTimeout(this.printTimer);
    this.printTimer = window.setTimeout(() => this.refreshPrintPages(), 800);
  }

  refreshPrintPages() {
    if (!this.blockEl || this.dead || !this.visible) return;
    try {
      const host = this.printEl ?? (this.printEl = this.blockEl.createDiv({ cls: "epq-gantt-printpages" }));
      host.empty();
      const doc = this.containerEl.ownerDocument;
      for (const svg of this.printSvgs()) host.createDiv({ cls: "epq-gantt-page" }).appendChild(parseSvg(doc, svg));
    } catch (e) {
      console.error("Gantt: could not lay out the print pages", e);
    }
  }

  disposePrintFrame(frame = this.printFrame) {
    clearTimeout(this.printTimer);
    frame?.remove();
    if (this.printFrame === frame) this.printFrame = null;
  }

  // Prints from an isolated iframe so Obsidian's own page layout and theme can't interfere.
  print() {
    this.closePopover();
    let pages;
    try {
      pages = this.printSvgs();
    } catch (e) {
      console.error(e);
      new Notice(t("err.print", { msg: e.message }));
      return;
    }
    const doc = this.containerEl.ownerDocument;
    this.disposePrintFrame();
    const frame = doc.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;left:-10000px;top:0;width:1100px;height:800px;border:0;opacity:0;pointer-events:none";
    frame.srcdoc = buildPrintHtml(pages, { title: this.chartTitle(), orientation: this.plugin.state.output.orientation });
    frame.addEventListener("load", () => {
      const win = frame.contentWindow;
      try {
        win.addEventListener("afterprint", () => setTimeout(() => this.disposePrintFrame(frame), 500));
        win.focus();
        win.print();
      } catch (e) {
        console.warn("Gantt: printing is not available here", e);
        new Notice(t("err.printFallback"));
        this.disposePrintFrame(frame);
        this.exportPng();
      }
    }, { once: true });
    doc.body.appendChild(frame);
    this.printFrame = frame;
  }

  async exportPng() {
    try {
      const { svg, width, height } = this.imageSvg();
      const blob = await this.rasterise(svg, width, height);
      await this.deliver(blob, exportFileName(this.chartTitle(), "png", this.today));
    } catch (e) {
      console.error(e);
      new Notice(t("err.png", { msg: e.message }));
    }
  }

  async exportSvg() {
    try {
      const { svg } = this.imageSvg();
      const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${svg}`], { type: "image/svg+xml" });
      await this.deliver(blob, exportFileName(this.chartTitle(), "svg", this.today));
    } catch (e) {
      console.error(e);
      new Notice(t("err.svg", { msg: e.message }));
    }
  }

  async exportCsv() {
    try {
      // A BOM so Excel opens Japanese text correctly.
      const csv = `﻿${buildCsv(this.tasks, visibleColumns(this.available, this.layout), this.today, this.now)}`;
      await this.deliver(new Blob([csv], { type: "text/csv;charset=utf-8" }), exportFileName(this.chartTitle(), "csv", this.today));
    } catch (e) {
      console.error(e);
      new Notice(t("err.csv", { msg: e.message }));
    }
  }

  // SVG -> PNG at up to 2x, kept inside the browser's canvas size limits.
  async rasterise(svg, width, height) {
    const doc = this.containerEl.ownerDocument;
    const k = Math.min(2, 16000 / Math.max(width, height), Math.sqrt(1e8 / (width * height)));
    if (!(k > 0.1)) throw new Error("the chart is too large for an image; export SVG instead");
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    try {
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error("the chart could not be drawn to an image"));
        img.src = url;
      });
      const canvas = doc.createElement("canvas");
      canvas.width = Math.round(width * k);
      canvas.height = Math.round(height * k);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      return await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG encoding failed"))), "image/png"));
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Desktop: a normal download (the system asks where to save). Mobile, or "Save into the vault": a file beside the note.
  async deliver(blob, name) {
    if (this.plugin.state.output.toVault || Platform.isMobile) return this.saveToVault(blob, name);
    try {
      const doc = this.containerEl.ownerDocument;
      const url = URL.createObjectURL(blob);
      const a = doc.createElement("a");
      a.href = url;
      a.download = name;
      a.style.display = "none";
      doc.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) {
      console.warn("Gantt: download failed, saving into the vault instead", e);
      return this.saveToVault(blob, name);
    }
  }

  async saveToVault(blob, name) {
    const vault = this.plugin.app.vault;
    const src = this.ctx?.sourcePath ?? "";
    const dir = src.includes("/") ? src.replace(/\/[^/]*$/, "") : "";
    let path = normalizePath(dir ? `${dir}/${name}` : name);
    const dot = path.lastIndexOf(".");
    const stem = path.slice(0, dot);
    const ext = path.slice(dot);
    for (let i = 2; vault.getAbstractFileByPath(path); i++) path = `${stem} ${i}${ext}`;
    await vault.createBinary(path, await blob.arrayBuffer());
    new Notice(t("n.savedFile", { path }));
  }

  showError(message) {
    this.collapseExpanded();
    this.containerEl.empty();
    const box = this.containerEl.createDiv({ cls: "epq-gantt-block oge-block" });
    box.dataset.ogTheme = this.plugin.state.theme;
    box.createDiv({ cls: "epq-gantt-error", text: t("err.prefix", { msg: message }) });
    this.blockEl = null;
  }

  // ---- Toolbar ------------------------------------------------------------------------------------------------------
  shownButtons() {
    const st = this.plugin.state;
    if (st.toolbarMode === "custom") return new Set(Object.entries(st.toolbarButtons ?? {}).filter(([, on]) => on).map(([id]) => id));
    return new Set(TOOLBAR_PRESETS[st.toolbarMode] ?? TOOLBAR_PRESETS.simple);
  }

  legendShown() {
    const v = this.view().legend;
    if (typeof v === "boolean") return v;
    return this.plugin.state.legend !== "hide";
  }

  toggleLegend() {
    this.view({ legend: !this.legendShown() });
    this.syncLegend();
  }

  syncLegend() {
    this.legendEl?.toggleClass("is-hidden", !this.legendShown());
    this.btn?.legend?.toggleClass("is-active", this.legendShown());
  }

  setScale(scale) {
    this.state.scale = scale;
    this.state.ppd = null;
    // Enhanced: keep the dates that were in the middle of the view in the middle (not a jump to today).
    const d = this.lastDraw;
    let center = null;
    if (d?.scroller?.isConnected && d.axis?.time) center = d.axis.time(d.scroller.scrollLeft - (d.pinned ? 0 : d.leftW) + d.timelineView() / 2);
    this.view({ scale, ppd: null });
    if (center != null && Number.isFinite(center)) this.draw(false, null, center);
    else this.draw(true);
    this.syncButtons();
  }

  // Enhanced: manage actual work on this chart (`trackActual` in its YAML; off = not written).
  setTracking(on) {
    return this.edit((c) => { if (on) c.opts.trackActual = true; else delete c.opts.trackActual; });
  }

  setMode(mode) {
    this.state.mode = mode;
    this.view({ mode });
    this.plugin.saveState(); // at once: kept even if Obsidian is closed right after
    this.draw();
    this.syncButtons();
  }

  // Pick the finest scale at which every task fits the visible width, and stretch it to fill that width.
  fitAll() {
    const avail = Math.max(200, (this.lastDraw?.timelineView?.() ?? 600) - 4);
    const marks = (this.opts.markers ?? []).map((m) => m.date);
    if (this.state.scale === "hour") {
      // The hour scale stays the hour scale: stretch or squeeze the hours so every task fits.
      const axis = makeAxis(this.visible, this.today, "hour", this.opts.padding, undefined, marks, this.timeConfig());
      const pph = Math.max(2, (axis.pph * avail) / Math.max(1, axis.width));
      this.state.ppd = pph;
      this.view({ ppd: pph });
      this.draw(false, { left: 0, top: this.scrollPos?.top ?? 0 });
      this.syncButtons();
      return;
    }
    let chosen = "year";
    let ppd = null;
    const gap = this.plugin.state.collapseGap !== false;
    // Pixels per day that make the scale fill the room. A cut-out empty stretch keeps its fixed width and the rest of
    // the room goes to the drawn days; but whether there is a cut depends on the zoom, so check it at the zoom found.
    const fill = (scale, at) => {
      const axis = makeAxis(this.visible, this.today, scale, this.opts.padding, at, marks, undefined, gap);
      return axis.gap ? Math.max(60, avail - axis.gap.w) / axis.spanDays : avail / axis.spanDays;
    };
    for (const scale of SCALES.filter((x) => x !== "hour")) {
      let want = fill(scale, undefined);
      const again = fill(scale, want);
      if (Math.abs(again - want) > 1e-9) want = Math.min(want, again);
      if (want >= PPD[scale] || scale === "year") { chosen = scale; ppd = want; break; }
    }
    this.state.scale = chosen;
    this.state.ppd = ppd;
    this.view({ scale: chosen, ppd });
    this.draw(false, { left: 0, top: this.scrollPos?.top ?? 0 });
    this.syncButtons();
  }

  goToday() {
    this.draw(true);
  }

  // Every command, so the ⋯ menu can offer the ones the toolbar hides.
  commands(hasParents) {
    const c = [
      { id: "add", icon: "plus", label: t("tb.add"), tip: t("tip.add"), run: () => this.addTask(null, "end"), when: this.editable },
      { id: "undo", icon: "undo-2", label: t("tb.undo"), tip: t("tip.undo"), run: () => this.undo(), iconOnly: true },
      { id: "redo", icon: "redo-2", label: t("tb.redo"), tip: t("tip.redo"), run: () => this.redo(), iconOnly: true },
      { id: "edit", icon: "pencil", label: t("tb.edit"), tip: t("tip.edit"), run: () => this.plugin.activateTask(this, null) },
      { id: "today", icon: "calendar-check", label: t("tb.today"), tip: t("tip.today"), run: () => this.goToday() },
      { id: "fit", icon: "maximize-2", label: t("tb.fit"), tip: t("tip.fit"), run: () => this.fitAll() },
      { id: "expand", label: t("tb.expandAll"), run: () => this.setAllCollapsed(false), when: hasParents },
      { id: "collapse", group: "expand", label: t("tb.collapseAll"), run: () => this.setAllCollapsed(true), when: hasParents },
      { id: "table", label: t("tb.table"), tip: t("tip.table"), run: () => this.toggleTable() },
      { id: "columns", label: t("tb.columns"), tip: t("tip.columns"), run: () => this.openColumns() },
      { id: "sort", label: t("tb.sort"), tip: t("tip.sort"), run: () => this.openSort() },
      { id: "filter", icon: "search", label: t("tb.filter"), tip: t("tip.filter"), run: () => this.openFilter() },
      { id: "legend", icon: "list", label: t("tb.legend"), run: () => this.toggleLegend() },
      { id: "print", icon: "printer", label: t("tb.print"), tip: t("tip.print"), run: () => this.print() },
      { id: "export", icon: "download", label: t("tb.export"), tip: t("tip.export"), run: () => this.openExport() },
      { id: "theme", icon: "palette", label: t("tb.theme"), tip: t("tip.theme"), run: () => this.openTheme() },
      { id: "help", icon: "help-circle", label: t("tb.help"), tip: t("tip.help"), run: () => this.openHelp() },
      { id: "reset", icon: "rotate-ccw", label: t("tb.reset"), tip: t("tip.reset"), run: () => this.resetToYaml() },
      { id: "fullscreen", icon: "maximize", label: t("tb.fullscreen"), tip: t("tip.fullscreen"), run: () => this.toggleFullscreen() },
      { id: "settings", icon: "settings", label: t("tb.settings"), tip: t("tip.settings"), run: () => { this.setExpanded(false); this.plugin.openSettings(); }, iconOnly: true },
    ];
    return c.filter((x) => x.when !== false);
  }

  buildToolbar(block, hasParents) {
    const bar = block.createDiv({ cls: "epq-gantt-toolbar" });
    this.toolbarEl = bar;
    this.btn = {};
    this.buttons = { scale: {}, mode: {} };
    const shown = this.shownButtons();
    const cmds = this.commands(hasParents);
    const byId = new Map(cmds.map((c) => [c.id, c]));
    const simple = this.plugin.state.toolbarMode === "simple";

    const button = (parent, cmd, { iconOnly = cmd.iconOnly } = {}) => {
      const b = parent.createEl("button", { cls: "epq-tb-btn", attr: { "aria-label": cmd.tip ?? cmd.label, title: cmd.tip ?? cmd.label } });
      if (cmd.icon) setIcon(b.createSpan({ cls: "epq-btn-icon" }), cmd.icon);
      if (!iconOnly || !cmd.icon) b.createSpan({ cls: "epq-btn-label", text: cmd.label });
      if (iconOnly && cmd.icon) b.addClass("is-icon");
      b.addEventListener("click", () => cmd.run());
      this.btn[cmd.id] = b;
      return b;
    };
    const group = (cls = "") => bar.createDiv({ cls: `epq-gantt-group ${cls}` });

    const g1 = group();
    for (const id of ["add", "undo", "redo", "edit"]) if (shown.has(id) && byId.has(id)) button(g1, byId.get(id), { iconOnly: id === "undo" || id === "redo" });
    if (this.btn.edit && simple) this.btn.edit.addClass("is-primary");
    const g2 = group();
    for (const id of ["today", "fit"]) if (shown.has(id)) button(g2, byId.get(id), { iconOnly: false });

    if (shown.has("scale")) {
      const g = group("epq-seg-group");
      for (const s of SCALES) {
        const b = g.createEl("button", { text: t(`tb.${s}`) });
        this.buttons.scale[s] = b;
        b.addEventListener("click", () => this.setScale(s));
      }
      // Hour scale settings (ticks, snap, working hours): shown while the hour scale is on.
      const tb = bar.createEl("button", { cls: "epq-tb-btn is-icon epq-time-btn", attr: { "aria-label": t("tip.timeSettings"), title: t("tip.timeSettings") } });
      setIcon(tb, "clock");
      tb.addEventListener("click", () => this.openTimeSettings(tb));
      this.btn.time = tb;
    }
    if (shown.has("mode")) {
      const g = group("epq-seg-group");
      for (const [m, key] of MODES) {
        const b = g.createEl("button", { text: t(key) });
        this.buttons.mode[m] = b;
        b.addEventListener("click", () => this.setMode(m));
      }
    }
    if (hasParents && shown.has("expand")) {
      const g = group();
      button(g, byId.get("expand"));
      button(g, byId.get("collapse"));
    }
    const g3 = group();
    for (const id of ["table", "columns", "sort"]) if (shown.has(id)) button(g3, byId.get(id), { iconOnly: false });
    if (shown.has("filter")) this.buildFilter(bar);

    const tail = group("epq-gantt-tail");
    for (const id of ["legend", "print", "export", "theme", "help", "reset", "fullscreen", "settings"]) {
      if (shown.has(id)) button(tail, byId.get(id), { iconOnly: simple ? id !== "fullscreen" : id === "settings" });
    }
    // ⋯ : everything the toolbar does not show, so no feature is ever out of reach.
    const more = tail.createEl("button", { cls: "epq-tb-btn is-icon epq-more", attr: { "aria-label": t("tip.more"), title: t("tip.more") } });
    setIcon(more, "more-horizontal");
    more.addEventListener("click", (e) => this.moreMenu(e, cmds, shown, hasParents));
    this.btn.more = more;
    if (!bar.querySelector(".epq-seg-group, .epq-tb-btn:not(.epq-more)")) bar.addClass("is-minimal");
    this.syncButtons();
  }

  moreMenu(evt, cmds, shown, hasParents) {
    const menu = new Menu();
    const hidden = (id) => !shown.has(id === "collapse" ? "expand" : id);
    if (!shown.has("scale")) {
      for (const s of SCALES) menu.addItem((it) => it.setTitle(t(`tb.${s}`)).setChecked(this.state.scale === s).onClick(() => this.setScale(s)));
      menu.addSeparator();
    }
    if (this.state.scale === "hour") {
      menu.addItem((it) => it.setTitle(t("tm.title")).setIcon("clock").onClick(() => this.openTimeSettings(this.btn?.time?.isConnected && !this.btn.time.classList.contains("is-hidden") ? this.btn.time : { x: evt.clientX, y: evt.clientY })));
      const free = this.timeConfig().free > 0;
      menu.addItem((it) => it.setTitle(t(free ? "free.hide" : "free.showMenu")).setIcon("calendar-check").onClick(() => this.setTimeOption({ free: free ? 0 : 60 })));
      menu.addItem((it) => it.setTitle(t("free.copy")).setIcon("clipboard-copy").onClick(() => this.copyFreeSlots()));
      menu.addSeparator();
    }
    menu.addItem((it) => {
      it.setTitle(t("tk.title")).setIcon("clipboard-check").setChecked(this.opts.trackActual).onClick(() => this.setTracking(!this.opts.trackActual));
      if (!this.editable) it.setDisabled(true);
    });
    menu.addItem((it) => it.setTitle(t("ly.title")).setIcon("ruler").onClick(() => this.openLayoutSettings({ x: evt.clientX, y: evt.clientY })));
    if (this.layoutConfig().mode === "fixed") menu.addItem((it) => it.setTitle(t("ly.toAuto")).setIcon("fold-vertical").onClick(() => this.setLayout({ height: undefined, heightMode: "auto" })));
    menu.addSeparator();
    if (!shown.has("mode")) {
      for (const [m, key] of MODES) menu.addItem((it) => it.setTitle(t(key)).setChecked(this.state.mode === m).onClick(() => this.setMode(m)));
      menu.addSeparator();
    }
    let any = false;
    for (const c of cmds) {
      if (!hidden(c.id) || (c.id === "expand" || c.id === "collapse") && !hasParents) continue;
      any = true;
      menu.addItem((it) => {
        it.setTitle(c.id === "fullscreen" && this.isFull() ? t("tb.exitFullscreen") : c.label).onClick(() => c.run());
        if (c.icon) it.setIcon(c.icon);
        if (c.id === "legend") it.setChecked(this.legendShown());
        if (c.id === "table") it.setChecked(!!this.showTable);
      });
    }
    if (any) menu.addSeparator();
    menu.addItem((it) => it.setTitle(t("tb.resetView")).setIcon("eraser").onClick(() => this.resetView()));
    menu.showAtMouseEvent(evt);
  }

  syncButtons() {
    for (const kind of ["scale", "mode"]) {
      for (const [value, b] of Object.entries(this.buttons?.[kind] ?? {})) b.toggleClass("is-active", this.state[kind] === value);
    }
    this.btn?.table?.toggleClass("is-active", !!this.showTable);
    this.btn?.fit?.toggleClass("is-active", !!this.state.ppd);
    this.btn?.time?.toggleClass("is-hidden", this.state.scale !== "hour");
    this.btn?.time?.toggleClass("is-active", !!this.view().time);
    if (this.btn?.sort) {
      this.btn.sort.toggleClass("is-active", !!this.sort);
      const lab = this.btn.sort.querySelector(".epq-btn-label");
      if (lab) lab.textContent = this.sort ? `${t("tb.sort")} ${this.sort.dir === "desc" ? "▼" : "▲"}` : t("tb.sort");
    }
    const filtered = !!this.filter?.text?.trim() || !!this.filter?.tag;
    this.btn?.filter?.toggleClass("is-active", filtered);
    this.btn?.legend?.toggleClass("is-active", this.legendShown());
    const hist = this.plugin.historyFor(this.viewKey());
    if (this.btn?.undo) this.btn.undo.disabled = !hist.undo.length;
    if (this.btn?.redo) this.btn.redo.disabled = !hist.redo.length;
    this.syncFullButton();
  }

  // Back to the chart as the YAML describes it: forget sorting, filtering, height and this chart's saved view.
  resetToYaml() {
    this.userSort = undefined;
    this.filter = { text: "", tag: "" };
    this.height = undefined;
    this.infoW = null;
    this.scrollPos = null;
    this.plugin.resetView(this.viewKey());
    this.render();
  }

  resetView() {
    this.resetToYaml();
    new Notice(t("n.viewReset"));
  }

  buildLegend(block, opts) {
    const legend = block.createDiv({ cls: "epq-gantt-legend" });
    const item = (parent, swatchCls, text, style) => {
      const it = parent.createSpan({ cls: "epq-gantt-legend-item" });
      const sw = it.createEl("i", { cls: swatchCls });
      if (style) sw.setAttr("style", style);
      it.createSpan({ text });
    };

    const bars = legend.createDiv({ cls: "epq-gantt-legend-group" });
    item(bars, "sw sw-plan", t("lg.planned"));
    item(bars, "sw sw-actual", t("lg.actual"));
    if (opts.progress) item(bars, "sw sw-progress", t("lg.progress"));
    const tracked = this.tasks.some((x) => x.tracked); // warnings only exist where actual work is managed
    if (tracked) for (const level of ["delay", "overdue"]) item(bars, `sw sw-alert is-${level}`, t(`lg.${level}`));
    item(bars, "sw sw-today", t("lg.today"));
    if (opts.markers?.length) item(bars, "sw sw-marker", t("lg.marker"));

    // The rest (task text colours, days off, hour scale, a note) opens on demand, so the key stays one short line.
    const text = legend.createDiv({ cls: "epq-gantt-legend-group epq-lg-more" });
    text.createSpan({ cls: "epq-gantt-legend-title", text: t("lg.text") });
    for (const [st, v] of [["idle", "not-started"], ["progress", "in-progress"], ["overdue", "overdue"], ["done", "completed"], ["late", "completed-late"]]) {
      if (tracked || (st !== "overdue" && st !== "late")) item(text, "dot", t(`st.${st}`), `background:var(--tsg-${v}-fg-color)`);
    }

    const s = this.plugin.state;
    if (s.shadeDays && (s.saturday || s.sunday || s.japaneseHolidays || this.plugin.companyHolidays().length)) {
      const days = legend.createDiv({ cls: "epq-gantt-legend-group epq-lg-more" });
      if (s.saturday) item(days, "sw sw-day epq-day-saturday", t("lg.saturday"));
      if (s.sunday || s.japaneseHolidays) item(days, "sw sw-day epq-day-sunday", t("lg.sunday"));
      if (this.plugin.companyHolidays().length) item(days, "sw sw-day epq-day-company", t("lg.companyHoliday"));
    }

    // Hour scale only (hidden by CSS on the other scales).
    const hours = legend.createDiv({ cls: "epq-gantt-legend-group epq-lg-hour epq-lg-more" });
    item(hours, "sw sw-off", t("lg.offHours"));
    item(hours, "sw sw-break", t("lg.break"));
    item(hours, "sw sw-squeezed", t("lg.squeezed"));

    const note = legend.createDiv({ cls: "epq-gantt-legend-note epq-lg-more" });
    note.createSpan({ text: t("lg.note1") });
    note.createEl("code", { text: "fact: [date]" });
    note.createSpan({ text: t("lg.note2") });

    const more = bars.createEl("button", { cls: "epq-lg-toggle", attr: { type: "button" } });
    const sync = () => {
      const open = !!this.view().legendMore;
      legend.toggleClass("is-detailed", open);
      more.textContent = t(open ? "lg.less" : "lg.more");
      more.setAttribute("aria-expanded", String(open));
    };
    more.addEventListener("click", () => { this.view({ legendMore: this.view().legendMore ? undefined : true }); sync(); });
    sync();
    return legend;
  }

  // ---- Editing on the chart -----------------------------------------------------------------------------------------
  rowOf(canon, id) {
    return rowAt(canon.rows, pathFromId(id));
  }

  // Run `mutate(canon)` on a fresh copy of the chart and save the result into the note. `then(canon)` may return the id
  // of a task to start renaming.
  async edit(mutate, { renameId = null } = {}) {
    if (!this.editable) { new Notice(t("n.notEditable")); return false; }
    ops.copySuffix = t("ve.copySuffix");
    let canon;
    try {
      canon = canonWithIds(parseYaml(normalizeYaml(this.source)));
      if (mutate(canon) === false) return false;
    } catch (e) {
      console.error(e);
      return false;
    }
    const { text, exact } = patchSource(this.source, canon, (s) => parseYaml(s));
    if (text.trim() === this.source.trim()) return false;
    if (!exact) new Notice(t("n.reformatted"));
    if (renameId) this.pendingRename = renameId;
    return this.commit(text);
  }

  async commit(text, { record = true } = {}) {
    const before = this.source;
    this.plugin.putCarry(this.viewKey(), {
      filter: this.filter, userSort: this.userSort, scrollPos: this.scrollPos, selectedId: this.selectedId,
      pendingRename: this.pendingRename, height: this.height, full: this.isFull(),
    });
    const ok = await this.plugin.saveBlock(this, before, text);
    if (!ok) { this.pendingRename = null; this.plugin.takeCarry(this.viewKey()); return false; }
    if (record) {
      const hist = this.plugin.historyFor(this.viewKey());
      hist.undo.push({ before, after: text });
      if (hist.undo.length > MAX_HISTORY) hist.undo.shift();
      hist.redo = [];
    }
    if (!this.dead) {
      this.source = text;
      this.render();
    }
    return true;
  }

  async undo() {
    const hist = this.plugin.historyFor(this.viewKey());
    const step = hist.undo[hist.undo.length - 1];
    if (!step) { new Notice(t("n.noUndo")); return; }
    if (step.after.trim() !== this.source.trim()) { hist.undo = []; hist.redo = []; new Notice(t("n.undoConflict")); this.syncButtons(); return; }
    hist.undo.pop();
    if (await this.commit(step.before, { record: false })) hist.redo.push(step);
    else hist.undo.push(step);
    this.syncButtons();
  }

  async redo() {
    const hist = this.plugin.historyFor(this.viewKey());
    const step = hist.redo[hist.redo.length - 1];
    if (!step) { new Notice(t("n.noRedo")); return; }
    if (step.before.trim() !== this.source.trim()) { hist.undo = []; hist.redo = []; new Notice(t("n.undoConflict")); this.syncButtons(); return; }
    hist.redo.pop();
    if (await this.commit(step.after, { record: false })) hist.undo.push(step);
    else hist.redo.push(step);
    this.syncButtons();
  }

  newRow() {
    if (this.state.scale === "hour") {
      // On the hour scale a new task is timed: one hour from the next half hour (or from the start of the working day).
      const cfg = this.timeConfig();
      const step = 30 * MINUTE;
      let start = Math.ceil(+this.now / step) * step;
      const mins = Math.round((start % 86400000) / MINUTE);
      if (mins < cfg.work.start || mins + 60 > cfg.work.end) start = start - mins * MINUTE + (mins < cfg.work.start ? 0 : 86400000) + cfg.work.start * MINUTE;
      return { ...emptyRow(t("cm.newTask")), plan: [[dateTimeText(new Date(start), true), "1h"]] };
    }
    const start = this.today;
    return { ...emptyRow(t("cm.newTask")), plan: [[isoDate(start), isoDate(addDays(start, 4))]] };
  }

  // where: "end" (toolbar), "above", "below", "child"
  addTask(id, where) {
    let newId = null;
    if (id && where === "child") this.collapsed.delete(id);
    return this.edit((c) => {
      const row = this.newRow();
      if (!id || where === "end") { const p = ops.add(c.rows, null, { row }); newId = `r.${p.join(".")}`; }
      else {
        const path = pathFromId(id);
        let p;
        if (where === "child") p = ops.add(c.rows, path, { child: true, row });
        else if (where === "below") p = ops.add(c.rows, path, { row });
        else {
          const list = path.length === 1 ? c.rows : rowAt(c.rows, path.slice(0, -1)).children;
          list.splice(path[path.length - 1], 0, row);
          p = path;
        }
        newId = `r.${p.join(".")}`;
      }
      this.pendingRename = newId;
    }, { renameId: null }).then((ok) => { if (!ok) this.pendingRename = null; return ok; });
  }

  removeTask(id) {
    const task = this.info.get(id);
    if (!task) return;
    const kids = this.tasks.filter((x) => x.id.startsWith(`${id}.`)).length;
    if (kids && !window.confirm(t("cm.deleteConfirm", { name: task.name, n: kids }))) return;
    this.selectedId = null;
    this.edit((c) => { ops.remove(c.rows, pathFromId(id)); });
  }

  // change: { dS, dE } whole days (date-only range) or { start, stop } instants (timed range); see chart.js.
  dragBar(id, { fact, seg }, change) {
    const task = this.info.get(id);
    if (!task) return;
    const segs = fact ? factSegsOf(task) : planSegsOf(task);
    const target = segs[seg];
    if (!target) return;
    this.edit((c) => {
      const row = this.rowOf(c, id);
      const ranges = fact ? row.fact : row.plan;
      const k = rawIndex(ranges, target, { fact, today: this.today, now: this.now });
      if (k < 0) return false;
      const open = fact && k === ranges.length - 1 && (ranges[k][1] == null || ranges[k][1] === "");
      if (change.dS != null) ranges[k] = shiftRange(ranges[k], change.dS, change.dE, { open, today: this.today });
      else ranges[k] = writeRange(ranges[k], new Date(change.start), change.stop, true, { open });
    });
  }

  // Drop a dragged row into the gap above visible row `gap` (or at the very end), as a sibling of that row.
  dropRow(id, gap) {
    const vis = this.visible;
    const target = vis[gap];
    if (target && (target.id === id || target.id.startsWith(`${id}.`))) return;
    this.edit((c) => {
      const moving = this.rowOf(c, id);
      const anchor = target ? this.rowOf(c, target.id) : null;
      const from = locate(c.rows, moving);
      from.list.splice(from.index, 1);
      if (!anchor) { c.rows.push(moving); return; }
      const to = locate(c.rows, anchor);
      to.list.splice(to.index, 0, moving);
    });
  }

  taskMenu(evt, id) {
    const task = this.info.get(id);
    if (!task) return;
    const menu = new Menu();
    const can = this.editable;
    const path = pathFromId(id);
    const siblings = path.length === 1 ? this.doc.rows.length : (this.tasks.filter((x) => x.parentId === task.parentId)).length;
    const idx = path[path.length - 1];
    const item = (title, icon, run, enabled = true) => menu.addItem((it) => { it.setTitle(title).setIcon(icon).onClick(run); if (!enabled) it.setDisabled(true); });
    item(t("cm.edit"), "pencil", () => (can ? this.openQuickEdit(id, evt) : this.plugin.activateTask(this, id)));
    item(t("ed.title") + "…", "file-edit", () => this.plugin.activateTask(this, id));
    if (can) {
      item(t("cm.rename"), "text-cursor-input", () => this.startRenameById(id));
      item(t("cm.duplicate"), "copy", () => this.edit((c) => { ops.duplicate(c.rows, pathFromId(id)); }));
      menu.addSeparator();
      item(t("cm.addAbove"), "arrow-up-to-line", () => this.addTask(id, "above"));
      item(t("cm.addBelow"), "arrow-down-to-line", () => this.addTask(id, "below"));
      item(t("cm.addChild"), "corner-down-right", () => this.addTask(id, "child"));
      menu.addSeparator();
      item(t("cm.moveUp"), "arrow-up", () => this.edit((c) => { ops.move(c.rows, pathFromId(id), -1); }), idx > 0);
      item(t("cm.moveDown"), "arrow-down", () => this.edit((c) => { ops.move(c.rows, pathFromId(id), 1); }), idx < siblings - 1);
      item(t("cm.indent"), "indent", () => this.edit((c) => { ops.indent(c.rows, pathFromId(id)); }), idx > 0);
      item(t("cm.outdent"), "outdent", () => this.edit((c) => { ops.outdent(c.rows, pathFromId(id)); }), path.length > 1);
      menu.addSeparator();
      item(t("cm.color"), "palette", () => this.openColorPicker(id, evt));
      menu.addSeparator();
      menu.addItem((it) => { it.setTitle(t("cm.delete")).setIcon("trash-2").onClick(() => this.removeTask(id)); it.dom?.addClass?.("is-warning"); it.setWarning?.(true); });
    }
    menu.showAtMouseEvent(evt);
  }

  openColorPicker(id, evt) {
    const task = this.info.get(id);
    this.openPopover({ x: evt.clientX, y: evt.clientY }, "is-colors", (pop) => {
      pop.createDiv({ cls: "epq-pop-head" }).createSpan({ cls: "epq-pop-title", text: t("cm.color") });
      const grid = pop.createDiv({ cls: "epq-swatches" });
      const set = (color) => { this.closePopover(); this.edit((c) => { this.rowOf(c, id).color = color; }); };
      for (const c of SWATCHES) {
        const b = grid.createEl("button", { cls: `epq-swatch${task?.color === c ? " is-active" : ""}`, attr: { "aria-label": c, title: c } });
        b.style.background = c;
        b.addEventListener("click", () => set(c));
      }
      const row = pop.createDiv({ cls: "epq-pop-row" });
      const custom = row.createEl("input", { type: "color" });
      custom.value = /^#[0-9a-f]{6}$/i.test(task?.color ?? "") ? task.color : "#4c8dff";
      row.createEl("button", { text: t("cm.colorCustom") }).addEventListener("click", () => set(custom.value));
      pop.createEl("button", { cls: "epq-pop-wide", text: t("cm.colorDefault") }).addEventListener("click", () => set(""));
    });
  }

  // Double-click a bar: name, dates, progress and colour in a small panel, without leaving the chart.
  // Enhanced: on the hour scale, or for a task that already has times, each range also gets times and (for one range)
  // a duration; the duration and the end follow each other, and the elapsed and working time are shown.
  openQuickEdit(id, evt) {
    let canon;
    try { canon = canonWithIds(parseYaml(normalizeYaml(this.source))); } catch { return; }
    const row = this.rowOf(canon, id);
    const task = this.info.get(id);
    if (!row || !task) return;
    const today = this.today;
    const withTime = this.state.scale === "hour" || !!task.timed;
    const cfg = withTime ? this.timeConfig() : null;
    const first = (ranges, fact) => {
      if (ranges.length > 1) return { multi: true };
      const r = ranges[0];
      if (!r) return { start: "", end: "", startTime: "", endTime: "", span: "" };
      const open = fact && (r[1] == null || r[1] === "");
      const x = resolveRange(r, { open: false, today, now: this.now });
      if (!x) return { start: "", end: "", startTime: "", endTime: "", span: "", raw: r };
      const span = !open && typeof r[1] === "string" && parseSpan(r[1]) ? r[1] : "";
      if (!x.timed) return { start: isoDate(x.start), end: open ? "" : isoDate(x.end), startTime: "", endTime: "", span, raw: r };
      const point = r.length < 2 || r[1] === ""; // a lone date and time: a milestone, or an open actual
      return { start: isoDate(x.start), startTime: fmtClock(x.start), end: point ? "" : isoDate(new Date(x.stop)), endTime: point ? "" : fmtClock(x.stop), span, raw: r };
    };
    const plan = first(row.plan, false);
    const fact = first(row.fact, true);
    const inputs = {};
    // "2026-12-21" + "08:30" -> instant (ms), or null.
    const instant = (date, time) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
      const day = Date.parse(`${date}T00:00:00Z`);
      const m = parseClock(time);
      return Number.isNaN(day) ? null : day + (m ?? 0) * MINUTE;
    };
    const pop = this.openPopover({ x: evt.clientX, y: evt.clientY }, `is-quick${withTime ? " is-timed" : ""}`, (p) => {
      p.createDiv({ cls: "epq-pop-head" }).createSpan({ cls: "epq-pop-title", text: t("qe.title") });
      const field = (label, sub = false) => { const r = p.createDiv({ cls: `epq-qe-row${sub ? " is-sub" : ""}` }); r.createSpan({ cls: "epq-qe-label", text: label }); return r; };
      inputs.name = field(t("qe.name")).createEl("input", { type: "text", cls: "epq-qe-name" });
      inputs.name.value = row.label;
      const dates = (label, v, key, isFact) => {
        const r = field(label);
        if (v.multi) { r.createSpan({ cls: "epq-qe-note", text: t("qe.multi") }); return; }
        if (!withTime) {
          const a = r.createEl("input", { type: "date", attr: { "aria-label": `${label} ${t("qe.start")}` } });
          r.createSpan({ text: "–" });
          const b = r.createEl("input", { type: "date", attr: { "aria-label": `${label} ${t("qe.end")}`, title: isFact ? t("qe.open") : "" } });
          a.value = v.start;
          b.value = v.end;
          inputs[key] = { a, b };
          return;
        }
        // start row, end row, duration row
        r.createSpan({ cls: "epq-qe-sub", text: t("qe.start") });
        const a = r.createEl("input", { type: "date", attr: { "aria-label": `${label} ${t("qe.start")}` } });
        const at = r.createEl("input", { type: "time", attr: { "aria-label": `${label} ${t("qe.start")} ${t("qe.time")}`, title: t("qe.timeTip"), step: "60" } });
        const r2 = field("", true);
        r2.createSpan({ cls: "epq-qe-sub", text: t("qe.end") });
        const b = r2.createEl("input", { type: "date", attr: { "aria-label": `${label} ${t("qe.end")}`, title: isFact ? t("qe.open") : "" } });
        const bt = r2.createEl("input", { type: "time", attr: { "aria-label": `${label} ${t("qe.end")} ${t("qe.time")}`, title: t("qe.timeTip"), step: "60" } });
        const r3 = field("", true);
        r3.createSpan({ cls: "epq-qe-sub", text: t("qe.duration") });
        const dur = r3.createEl("input", { type: "text", attr: { "aria-label": `${label} ${t("qe.duration")}`, placeholder: "2h, 90m" } });
        const info = r3.createSpan({ cls: "epq-qe-durinfo" });
        a.value = v.start; at.value = v.startTime; b.value = v.end; bt.value = v.endTime;
        const showInfo = () => {
          const s0 = instant(a.value, at.value);
          let s1 = instant(b.value, bt.value);
          if (s1 != null && !bt.value && !at.value) s1 += 86400000; // date-only end: the whole end day
          if (s0 == null || s1 == null || s1 <= s0) { info.textContent = ""; return null; }
          info.textContent = t("tip.working", { e: durationText(s1 - s0, t), w: durationText(workingMs(s0, s1, { start: cfg.work.start, end: cfg.work.end, breaks: cfg.breaks }, cfg.offDay), t) });
          return s1 - s0;
        };
        const ms = showInfo();
        dur.value = v.span || (ms != null && (at.value || bt.value) ? spanText(ms) : "");
        // Editing the end updates the duration; editing the duration (a span like 2h) updates the end.
        const fromEnd = () => { const d = showInfo(); if (d != null && (at.value || bt.value)) dur.value = spanText(d, dur.value); };
        for (const el of [a, at, b, bt]) el.addEventListener("input", fromEnd);
        dur.addEventListener("input", () => {
          const sp = parseSpan(dur.value);
          const s0 = instant(a.value, at.value);
          if (!sp || s0 == null) return;
          const end = s0 + sp.ms;
          b.value = isoDay(end);
          bt.value = fmtClock(end);
          if (!at.value) at.value = "00:00";
          showInfo();
        });
        inputs[key] = { a, b, at, bt, dur, v };
      };
      if (!task.planDerived || row.plan.length) dates(t("qe.planned"), plan, "plan", false);
      if (!task.factDerived || row.fact.length) dates(t("qe.actual"), fact, "fact", true);
      const pr = field(t("qe.progress"));
      inputs.progress = pr.createEl("input", { type: "number", attr: { min: "0", max: "100", step: "5", placeholder: t("qe.auto") } });
      inputs.progress.value = row.progress === "" ? "" : String(parseFloat(row.progress) || 0);
      pr.createSpan({ text: "%" });
      const tk = field(t("tk.title"));
      inputs.track = tk.createEl("select", { attr: { "aria-label": t("tk.title") } });
      for (const [v, label] of [["", t("tk.follow", { v: t(this.opts.trackActual ? "tk.stateOn" : "tk.stateOff") })], ["true", t("tk.on")], ["false", t("tk.off")]]) inputs.track.createEl("option", { value: v, text: label });
      inputs.track.value = String(readSwitch(row.trackActual) ?? "");
      const cr = field(t("qe.color"));
      inputs.color = cr.createEl("input", { type: "color" });
      inputs.color.value = /^#[0-9a-f]{6}$/i.test(row.color) ? row.color : "#4c8dff";
      inputs.colorOn = cr.createEl("input", { type: "checkbox", attr: { "aria-label": t("qe.color") } });
      inputs.colorOn.checked = !!row.color;
      inputs.color.addEventListener("input", () => { inputs.colorOn.checked = true; });
      const acts = p.createDiv({ cls: "epq-qe-actions" });
      acts.createEl("button", { text: t("qe.details") }).addEventListener("click", () => { this.closePopover(); this.plugin.activateTask(this, id); });
      acts.createEl("button", { cls: "mod-warning", text: t("qe.delete") }).addEventListener("click", () => { this.closePopover(); this.removeTask(id); });
      acts.createDiv({ cls: "epq-qe-gap" });
      acts.createEl("button", { text: t("qe.cancel") }).addEventListener("click", () => this.closePopover());
      acts.createEl("button", { cls: "mod-cta", text: t("qe.save") }).addEventListener("click", () => save());
      p.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter" && !e.isComposing && e.target.tagName === "INPUT") { e.preventDefault(); save(); }
      });
    });
    // null = left as it was; [] = cleared; otherwise one range.
    const range = (v, key) => {
      const f = inputs[key];
      if (!f) return null;
      if (!f.at) {
        let [a, b] = [f.a.value, f.b.value];
        if (a === v.start && b === v.end) return null;
        if (!a) return [];
        if (!b) return [[a]];
        if (b < a) [a, b] = [b, a];
        return [[a, b]];
      }
      const [a, at, b, bt, dur] = [f.a.value, f.at.value.trim(), f.b.value, f.bt.value.trim(), f.dur.value.trim()];
      if (a === v.start && at === v.startTime && b === v.end && bt === v.endTime && (dur === v.span || !v.span)) return null;
      if (!a) return [];
      if (!at && !bt) {
        // no times: a date-only range, as before
        if (!b) return [[a]];
        return [b < a ? [b, a] : [a, b]];
      }
      const start = `${a} ${(at || "00:00").padStart(5, "0")}`;
      if (!b) return [[start]];
      const span = parseSpan(dur);
      const s0 = instant(a, at);
      const s1 = instant(b, bt || "00:00") + (bt ? 0 : 86400000);
      // keep a duration if the range was written with one (or one was typed) and it still matches
      if (span && s0 + span.ms === s1) return [[start, dur]];
      if (s1 < s0) return [[`${b} ${(bt || "00:00").padStart(5, "0")}`, start]];
      return [[start, bt ? `${b} ${bt.padStart(5, "0")}` : b]];
    };
    const save = () => {
      const name = inputs.name.value.trim();
      const planR = range(plan, "plan");
      const factR = range(fact, "fact");
      const pv = inputs.progress.value.trim();
      const before = row.progress === "" ? "" : String(parseFloat(row.progress) || 0);
      const color = inputs.colorOn.checked ? inputs.color.value : "";
      const track = inputs.track.value;
      this.closePopover();
      this.edit((c) => {
        const r = this.rowOf(c, id);
        if (name) r.label = name;
        if (planR) r.plan = planR;
        if (factR) r.fact = factR;
        if (pv !== before) r.progress = pv === "" ? "" : String(Math.max(0, Math.min(100, Math.round(Number(pv)))));
        if (track !== String(readSwitch(row.trackActual) ?? "")) r.trackActual = track === "" ? "" : track === "true";
        if (color.toLowerCase() !== String(row.color).toLowerCase()) r.color = color;
      });
    };
    pop?.querySelector(".epq-qe-name")?.focus();
  }
}

export default class EpqGanttPlugin extends Plugin {
  async onload() {
    const saved = (await this.loadData()) ?? {};
    const { views, ...rest } = saved;
    this.state = {
      ...structuredClone(DEFAULT_SETTINGS),
      ...rest,
      colors: { ...DEFAULT_SETTINGS.colors, ...(rest.colors ?? {}) },
      toolbarButtons: { ...DEFAULT_SETTINGS.toolbarButtons, ...(rest.toolbarButtons ?? {}) },
      output: { ...DEFAULT_OUTPUT, ...(rest.output ?? {}) },
    };
    if (!THEMES.some((x) => x.id === this.state.theme)) this.state.theme = DEFAULT_THEME;
    this.views = views && typeof views === "object" ? views : {};
    this.history = new Map(); // per chart, this session only
    this.carry = new Map();
    this.blocks = new Set(); // live charts
    this.applyLocale(false);
    installThemeStyles(document, this.state.customCss);
    this.addSettingTab(new GanttSettingTab(this.app, this));

    const processor = (lang) => (source, el, ctx) => ctx.addChild(new GanttBlock(el, source, this, ctx, lang));
    this.claimed = [];
    for (const lang of ["gantt-enhanced", "gantt", "epq-gantt"]) {
      try {
        this.registerMarkdownCodeBlockProcessor(lang, processor(lang));
        this.claimed.push(lang);
      } catch (e) {
        console.warn(`OpenGantt Enhanced: could not claim \`\`\`${lang} (another plugin owns it)`, e);
      }
    }

    this.addCommands();

    // Clicking beside a chart must not open its code; every window (pop-outs too) has its own document.
    const docs = new Set();
    const guard = (doc) => { if (doc && !docs.has(doc)) { docs.add(doc); guardSideClicks(this, doc, this.blocks); } };
    guard(document);
    this.registerEvent(this.app.workspace.on("window-open", (win) => guard(win.doc)));
    this.app.workspace.onLayoutReady(() => this.app.workspace.iterateAllLeaves?.((leaf) => guard(leaf.view?.containerEl?.ownerDocument)));

    // Follow Obsidian: theme switches (light/dark, Minimal settings) and file renames.
    this.registerEvent(this.app.workspace.on("css-change", () => this.refreshAll()));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => this.renameViews(oldPath, file.path)));
    this.registerEvent(this.app.vault.on("delete", (file) => this.dropViews(file.path)));
    this.app.workspace.onLayoutReady(() => {
      if (this.originalEnabled()) new Notice(t("n.conflictOriginal"), 10000);
    });
  }

  onunload() {
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = 0; this.saveData(this.serial()); }
    for (const b of [...this.blocks]) { b.collapseExpanded(); b.closePopover(); b.disposePrintFrame(); }
    document.getElementById("oge-themes")?.remove();
    document.getElementById("oge-custom-css")?.remove();
  }

  // Commands (palette and "/" slash commands) to start a chart without writing YAML by hand.
  addCommands() {
    this.addCommand({ id: "insert-sample", name: t("cmd.insertSample"), editorCallback: (editor) => this.insertBlock(editor, sampleYaml()) });
    this.addCommand({ id: "insert-empty", name: t("cmd.insertBlank"), editorCallback: (editor) => this.insertBlock(editor, blankYaml()) });
    this.addCommand({ id: "insert-day-schedule", name: t("cmd.insertDay"), editorCallback: (editor) => this.insertBlock(editor, dayScheduleYaml()) });
    this.addCommand({ id: "insert-days-schedule", name: t("cmd.insertDays"), editorCallback: (editor) => this.insertBlock(editor, daysScheduleYaml()) });
    this.addCommand({ id: "insert-meeting-finder", name: t("cmd.insertMeeting"), editorCallback: (editor) => this.insertBlock(editor, meetingYaml()) });
    this.addCommand({ id: "new-sample-note", name: t("cmd.newSampleNote"), callback: () => this.createSampleNote() });
  }

  // ```gantt, unless the original OpenGantt would draw that instead.
  fenceLang() {
    return this.claimed.includes("gantt") && !this.originalEnabled() ? "gantt" : "gantt-enhanced";
  }

  insertBlock(editor, yaml) {
    const cur = editor.getCursor();
    const line = editor.getLine(cur.line);
    const text = blockForCursor(fence(yaml, this.fenceLang()), line.slice(0, cur.ch), line.slice(cur.ch));
    editor.replaceRange(text, cur);
    const lines = text.split("\n");
    editor.setCursor({ line: cur.line + lines.length - 1, ch: lines.length > 1 ? lines.at(-1).length : cur.ch + text.length });
  }

  async createSampleNote() {
    const vault = this.app.vault;
    const parent = this.app.fileManager?.getNewFileParent?.(this.app.workspace.getActiveFile()?.path ?? "");
    const dir = parent && !parent.isRoot?.() ? parent.path + "/" : "";
    const base = t("n.sampleNoteName").replace(/[\\/:*?"<>|#^[\]]/g, "");
    let path = normalizePath(`${dir}${base}.md`);
    for (let n = 2; vault.getAbstractFileByPath(path); n++) path = normalizePath(`${dir}${base} ${n}.md`);
    try {
      const file = await vault.create(path, fence(sampleYaml(), this.fenceLang()));
      await this.app.workspace.getLeaf(true).openFile(file);
    } catch (e) {
      new Notice(t("err.prefix", { msg: e?.message ?? String(e) }));
    }
  }

  originalEnabled() {
    return !!this.app.plugins?.enabledPlugins?.has?.("gantt");
  }

  // The version, from manifest.json.
  get version() {
    return this.manifest?.version ?? "";
  }

  get standalone() {
    return false;
  }

  applyLocale(rerender = true) {
    setLocale(resolveLocale(this.state.language));
    ops.copySuffix = t("ve.copySuffix");
    if (rerender) this.refreshAll();
  }

  companyHolidays() {
    const text = this.state.companyHolidays ?? "";
    if (this._companyText !== text) { this._companyText = text; this._company = parseCompanyHolidays(text); }
    return this._company;
  }

  refreshAll() {
    for (const b of this.blocks) b.refresh();
  }

  serial() {
    return { ...this.state, views: this.views };
  }

  async saveState() {
    await this.saveData(this.serial());
  }

  // View state changes often (every scroll), so it is written at most every couple of seconds.
  queueSave() {
    if (this.saveTimer) return;
    this.saveTimer = window.setTimeout(() => { this.saveTimer = 0; this.saveData(this.serial()); }, 1500);
  }

  updateView(key, patch) {
    const cur = this.views[key] ?? {};
    const next = { ...cur, ...patch, at: Date.now() };
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    this.views[key] = next;
    const keys = Object.keys(this.views);
    if (keys.length > MAX_VIEWS) {
      keys.sort((a, b) => (this.views[a].at ?? 0) - (this.views[b].at ?? 0));
      for (const k of keys.slice(0, keys.length - MAX_VIEWS)) delete this.views[k];
    }
    this.queueSave();
  }

  resetView(key) {
    delete this.views[key];
    this.queueSave();
  }

  async clearViews() {
    this.views = {};
    await this.saveState();
    this.refreshAll();
  }

  renameViews(oldPath, newPath) {
    let changed = false;
    for (const k of Object.keys(this.views)) {
      if (k.startsWith(`${oldPath}#`)) { this.views[`${newPath}${k.slice(oldPath.length)}`] = this.views[k]; delete this.views[k]; changed = true; }
    }
    for (const [k, v] of [...this.history]) {
      if (k.startsWith(`${oldPath}#`)) { this.history.set(`${newPath}${k.slice(oldPath.length)}`, v); this.history.delete(k); }
    }
    if (changed) this.queueSave();
  }

  dropViews(path) {
    let changed = false;
    for (const k of Object.keys(this.views)) if (k.startsWith(`${path}#`)) { delete this.views[k]; changed = true; }
    if (changed) this.queueSave();
  }

  // State handed from a chart block to the block Obsidian draws in its place after a save (kept a few seconds).
  putCarry(key, state) {
    this.carry.set(key, { ...state, at: Date.now() });
  }

  takeCarry(key) {
    const c = this.carry.get(key);
    this.carry.delete(key);
    return c && Date.now() - c.at < 10000 ? c : null;
  }

  historyFor(key) {
    if (!this.history.has(key)) this.history.set(key, { undo: [], redo: [] });
    return this.history.get(key);
  }

  async resetSettings() {
    const output = { ...DEFAULT_OUTPUT };
    this.state = { ...structuredClone(DEFAULT_SETTINGS), output };
    await this.saveState();
    installThemeStyles(document, "");
    this.applyLocale();
  }

  openSettings() {
    const setting = this.app.setting;
    if (!setting) return;
    setting.open();
    setting.openTabById?.(this.manifest.id);
  }

  async setTheme(id) {
    this.state.theme = id;
    await this.saveState();
    this.refreshAll();
  }

  async setCustomCss(css) {
    this.state.customCss = css;
    await this.saveState();
    installThemeStyles(document, css);
    this.refreshAll();
  }

  // Double-click on a task name (when direct editing is off), the Edit button (id = null) or "More…": the form and
  // YAML editors in a dialog.
  activateTask(block, id) {
    this.openEditorDialog(block, id);
  }

  openEditorDialog(block, id) {
    block.setExpanded(false);
    let work = block.source;
    let typed = false; // the YAML tab was edited by hand: save that text as it is
    const parse = (x) => parseYaml(normalizeYaml(x));
    const yaml = createCodeEditor({
      value: work,
      onInput: (x) => {
        work = x;
        typed = true;
        try { parse(x); yaml.setError(0); } catch (e) { yaml.setError((e.mark?.line ?? -1) + 1); }
      },
    });
    const visual = createVisualEditor({ parse, setText: (x) => { work = x; yaml.setValue(x); } });
    const save = h("button", { class: "epq-vis-btn is-primary", text: t("ed.save"), onclick: async () => {
      if (work.trim() === block.source.trim()) { dlg.close(); return; }
      let text = work;
      if (!typed) {
        // Only the forms were used: keep the note's own layout and comments where the change allows it.
        try {
          const r = patchSource(block.source, canonicalDoc(parse(work)), (x) => parseYaml(x));
          text = r.text;
        } catch { text = work; }
      }
      if (await block.commit(text)) dlg.close();
    } });
    const copy = h("button", { class: "epq-vis-btn", text: t("ed.copy"), onclick: async () => { try { await navigator.clipboard.writeText(work); new Notice(t("n.copied")); } catch { new Notice(t("n.copyFailed")); } } });
    const cancel = h("button", { class: "epq-vis-btn", text: t("ed.cancel"), onclick: () => dlg.close() });
    const dlg = openDialog({
      title: t("ed.title"), wide: true, themeId: this.state.theme, start: "visual", footer: [copy, cancel, save],
      onClose: () => yaml.destroy(),
      tabs: [
        { id: "visual", label: t("ed.visual"), render: (el) => { el.append(visual.el); visual.load(work); if (id) visual.select(pathFromId(id)); } },
        { id: "yaml", label: t("ed.yaml"), render: (el) => { el.append(yaml.el); yaml.setValue(work); yaml.focus(); } },
      ],
    });
  }

  // Puts new YAML into the chart block it came from, leaving the rest of the note alone. The block is found by its
  // position (and checked to still hold `oldText`), or else by searching the note for a chart block holding exactly
  // `oldText`. If neither works, nothing is written.
  async saveBlock(block, oldText, newText) {
    const body = String(newText).replace(/\s+$/, "");
    const want = String(oldText).trim();
    try {
      const file = this.app.vault.getAbstractFileByPath(block.ctx?.sourcePath ?? "");
      if (!(file instanceof TFile)) throw new Error(t("n.notFound"));
      let info = null;
      try { info = block.ctx?.getSectionInfo?.(block.containerEl); } catch { info = null; }
      let found = true;
      await this.app.vault.process(file, (data) => {
        const eol = data.includes("\r\n") ? "\r\n" : "\n";
        const lines = data.split(/\r?\n/);
        const blocks = []; // every chart block: { open, close, prefix }
        for (let i = 0; i < lines.length; i++) {
          const m = FENCE_RE.exec(lines[i]);
          if (!m) continue;
          const prefix = m[1] + m[2];
          let j = i + 1;
          for (; j < lines.length; j++) {
            const c = FENCE_RE.exec(lines[j]);
            if (c && c[3][0] === m[3][0] && c[3].length >= m[3].length && !c[4] && (c[1] + c[2]).trimEnd() === prefix.trimEnd()) break;
          }
          if (FENCE_LANGS.includes(m[4])) blocks.push({ open: i, close: j, prefix });
          i = j;
        }
        const bodyOf = (b) => lines.slice(b.open + 1, b.close).map((l) => (l.startsWith(b.prefix) ? l.slice(b.prefix.length) : l.startsWith(b.prefix.trimEnd()) ? l.slice(b.prefix.trimEnd().length) : l)).join("\n").trim();
        let hit = info ? blocks.find((b) => b.open === info.lineStart && bodyOf(b) === want) : null;
        if (!hit) {
          const same = blocks.filter((b) => bodyOf(b) === want);
          if (same.length === 1) hit = same[0];
          else if (same.length > 1) {
            const n = Number(/#(\d+)$/.exec(block.viewKey())?.[1]);
            hit = same.find((b) => blocks.indexOf(b) === n) ?? null;
          }
        }
        if (!hit || hit.close >= lines.length) { found = false; return data; }
        const out = body.split("\n").map((l) => (l === "" ? hit.prefix.trimEnd() : hit.prefix + l));
        lines.splice(hit.open + 1, hit.close - hit.open - 1, ...out);
        return lines.join(eol);
      });
      if (!found) throw new Error(t("n.changed"));
      return true;
    } catch (e) {
      console.error(e);
      try { await navigator.clipboard.writeText(body); } catch { /* clipboard unavailable */ }
      new Notice(t("n.saveFailed", { msg: e.message }), 8000);
      return false;
    }
  }

  // The theme picker and custom-CSS box. `deliver(blob, name)` saves a downloaded file (the CSS template).
  buildThemePanel(pop, deliver) {
    const plugin = this;
    pop.createDiv({ cls: "epq-pop-head" }).createSpan({ cls: "epq-pop-title", text: t("th.title") });
    const list = pop.createDiv({ cls: "epq-theme-list" });
    const paint = () => {
      list.empty();
      for (const th of themeList({ obsidian: true })) {
        const item = list.createEl("button", { cls: `epq-theme-item${plugin.state.theme === th.id ? " is-active" : ""}`, attr: { "aria-pressed": String(plugin.state.theme === th.id) } });
        const sw = item.createSpan({ cls: "epq-theme-sw" });
        for (const c of [th.vars["--og-bg"], th.vars["--og-accent"], th.vars["--tsg-chart-bar-color-1"], th.vars["--tsg-chart-bar-color-2"]]) sw.createEl("i").setAttr("style", `background:${c}`);
        item.createSpan({ text: themeName(th) });
        item.addEventListener("click", async () => { await plugin.setTheme(th.id); });
      }
    };
    paint();

    pop.createDiv({ cls: "epq-pop-sub", text: t("th.custom") });
    const acts = pop.createDiv({ cls: "epq-pop-actions" });
    const file = h("input", { type: "file", accept: ".css,text/css", hidden: true });
    pop.append(file);
    const area = h("textarea", { class: "epq-css-area", rows: 7, spellcheck: "false", placeholder: t("th.placeholder"), "aria-label": t("th.custom") });
    area.value = plugin.state.customCss ?? "";
    const status = h("div", { class: "epq-pop-note" });
    const showStatus = () => { status.textContent = (plugin.state.customCss ?? "").trim() ? t("th.on", { n: plugin.state.customCss.split("\n").length }) : t("th.off"); };
    showStatus();
    const setCss = async (css) => {
      plugin.state.customCss = css;
      await plugin.saveState();
      installThemeStyles(document, css);
      showStatus();
    };
    acts.createEl("button", { text: t("th.upload") }).addEventListener("click", () => file.click());
    acts.createEl("button", { text: t("th.template") }).addEventListener("click", () => deliver(new Blob([customCssTemplate()], { type: "text/css" }), "OpenGantt-theme.css"));
    acts.createEl("button", { text: t("th.clear") }).addEventListener("click", async () => { area.value = ""; await setCss(""); });
    file.addEventListener("change", async () => {
      const f = file.files?.[0];
      if (!f) return;
      area.value = await f.text();
      await setCss(area.value);
      file.value = "";
    });
    let timer = 0;
    area.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => setCss(area.value), 300);
    });
    pop.append(area, status);
  }

  openHelp(start = "help") {
    openDialog({
      title: t("help.title"), start, wide: true, themeId: this.state.theme,
      tabs: [
        { id: "help", label: t("help.help"), render: (el) => renderHelp(el, { standalone: false }) },
        { id: "about", label: t("help.about"), render: (el) => renderAbout(el, { version: this.version, standalone: false }) },
        { id: "credits", label: t("help.credits"), render: (el) => renderCredits(el) },
      ],
    });
  }

  async setOutput(patch) {
    this.state.output = { ...this.state.output, ...patch };
    await this.saveState();
    for (const b of this.blocks) b.schedulePrintPages();
  }
}
