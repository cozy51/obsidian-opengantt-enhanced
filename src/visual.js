// The visual (form-based) editor. It edits the same chart as the YAML text editor, and every change is written back
// to the text straight away, so the two never disagree.
//
//   createVisualEditor({ parse, setText })
//     parse(text)   -> the parsed YAML document (throws on a YAML error)
//     setText(text, structural) -> called with the new YAML after every change; structural = a row or range was added,
//                              removed or moved (a host that keeps undo history should make it a step of its own)
//   returns { el, load(text), select(path), getSelected() }
//
// It works on the canonical document from serialize.js, so every YAML feature has a control: chart options, markers,
// and per task the label, any number of planned and actual ranges (dates, durations or open), progress, colour, tags,
// notes, custom fields, and nesting. Options the editor does not know are kept as they are.
import { h, clear } from "./dom.js";
import { canonicalDoc, dumpYaml, emptyRow, ops, rowAt, walkRows } from "./serialize.js";
import { parseDuration, readBlockOptions, readSwitch } from "./model.js";
import { parseSpan, durationText, MINUTE } from "./datetime.js";
import { FREE_CHOICES } from "./sample.js";
import { buildColumns, humanize } from "./columns.js";
import { parseSortSpec } from "./arrange.js";
import { t as tr } from "./i18n.js";

const DEFAULTS = readBlockOptions({});
const todayIso = () => new Date().toISOString().slice(0, 10);
const COLOR_OK = /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i;
const SCALES = () => ["hour", "day", "week", "month", "year"].map((k) => [k, tr(`tb.${k}`)]);
const STEPS = () => [5, 10, 15, 30, 60].map((n) => [`${n}m`, tr("tm.min", { n })]);
// Enhanced: `freeTime:` as written -> the choice shown ("" not set, "false" off, "60m" ...).
const freeValue = (v) => (v == null ? "" : v === true ? "30m" : v === false ? "false" : typeof v === "number" ? `${v}m` : String(v));
const FREES = (cur) => {
  const list = [["", "–"], ["false", tr("free.off")], ...FREE_CHOICES.map((n) => [`${n}m`, tr("free.atLeast", { d: durationText(n * MINUTE, tr) })])];
  if (cur && !list.some(([v]) => v === cur)) list.push([cur, cur]);
  return list;
};

// Enhanced: a date input and a time input for one value ("2026-12-21" or "2026-12-21 08:30"). An empty time keeps the
// value date-only, so a chart without times never gains them by being edited here.
function dateTime(value, onChange, aria) {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?/.exec(String(value ?? ""));
  const date = h("input", { type: "date", value: m ? m[1] : "", "aria-label": aria });
  const time = h("input", { type: "time", value: m?.[2] ? m[2].padStart(5, "0") : "", "aria-label": `${aria} ${tr("ve.time")}`, class: "epq-vis-time" });
  const fire = () => onChange(date.value ? (time.value ? `${date.value} ${time.value}` : date.value) : "");
  date.addEventListener("input", fire);
  time.addEventListener("input", fire);
  return [date, time];
}
const MODES = () => [["both", tr("ve.both")], ["planned", tr("ve.planned")], ["actual", tr("ve.actual")], ["split", tr("ve.split")], ["overlay", tr("ve.overlay")]];

const field = (label, control, hint) => h("label", { class: "epq-vis-field" }, h("span", { class: "epq-vis-label", text: label }), control, hint ? h("span", { class: "epq-vis-hint", text: hint }) : null);
const btn = (text, title, onclick, cls = "") => h("button", { type: "button", class: `epq-vis-btn ${cls}`, title, "aria-label": title, text, onclick });
const select = (items, value, onchange) => h("select", { onchange: (e) => onchange(e.target.value) }, items.map(([v, t]) => h("option", { value: v, text: t, selected: v === value })));

export function createVisualEditor({ parse, setText }) {
  const el = h("div", { class: "epq-vis" });
  let canon = null;
  let sel = null; // path of the selected task
  let last = null; // the text we last wrote or loaded
  let metaRefs = new Map(); // path key -> element showing the row's summary

  const key = (p) => p.join(".");
  const same = (a, b) => a && b && key(a) === key(b);

  // ---- loading and committing --------------------------------------------------------------------------------------
  function load(text) {
    if (text === last && canon) return;
    try {
      const doc = parse(text);
      if (!doc || typeof doc !== "object") throw new Error(tr("ve.empty"));
      canon = canonicalDoc(doc);
      last = text;
      if (sel && !rowAt(canon.rows, sel)) sel = null;
      render();
    } catch (e) {
      canon = null;
      last = null;
      clear(el);
      el.append(h("div", { class: "epq-vis-error" },
        h("b", { text: tr("ve.cantRead") }),
        h("p", { text: String(e.message ?? e).split("\n")[0] }),
        h("p", { text: tr("ve.fixIt") })));
    }
  }

  // text: the new YAML. structural: rebuild the form (a row was added, a control swapped); otherwise just refresh the summaries.
  function commit({ structural = false } = {}) {
    const text = dumpYaml(canon);
    last = text;
    setText(text, structural); // structural changes (add, remove, move) are always their own undo step
    if (structural) render();
    else refreshMeta();
  }

  // ---- small pieces -----------------------------------------------------------------------------------------------
  function setOpt(k, v, def) {
    if (v === def || v === "" || v == null || (Array.isArray(v) && !v.length)) delete canon.opts[k];
    else canon.opts[k] = v;
    commit();
  }
  const text = (value, onInput, attrs = {}) => h("input", { type: "text", value: value ?? "", oninput: (e) => onInput(e.target.value), ...attrs });
  const number = (value, onInput, attrs = {}) => h("input", { type: "number", value: value ?? "", oninput: (e) => onInput(e.target.value === "" ? "" : Number(e.target.value)), ...attrs });
  const check = (label, value, onChange) => h("label", { class: "epq-vis-check" }, h("input", { type: "checkbox", checked: !!value, onchange: (e) => onChange(e.target.checked) }), h("span", { text: label }));

  // Enhanced: `workingHours:` is a small map; unknown keys in it are kept.
  const workOpt = (k) => (canon.opts.workingHours && typeof canon.opts.workingHours === "object" ? canon.opts.workingHours[k] : undefined);
  const breakOf = (i) => { const b = workOpt("breaks"); const x = Array.isArray(b) ? (Array.isArray(b[0]) ? b[i] : i === 0 ? b : null) : null; return Array.isArray(x) ? x : []; };
  function setWork(patch) {
    const cur = { ...(typeof canon.opts.workingHours === "object" && canon.opts.workingHours ? canon.opts.workingHours : {}) };
    for (const [k, v] of Object.entries(patch)) { if (v === undefined) delete cur[k]; else cur[k] = v; }
    if (Object.keys(cur).length) canon.opts.workingHours = cur; else delete canon.opts.workingHours;
    commit();
  }
  function clockPair(a, b, onChange) {
    const x = h("input", { type: "time", value: a ?? "", class: "epq-vis-time" });
    const y = h("input", { type: "time", value: b ?? "", class: "epq-vis-time" });
    const fire = () => onChange(x.value, y.value);
    x.addEventListener("change", fire);
    y.addEventListener("change", fire);
    return h("span", { class: "epq-vis-clocks" }, x, h("span", { text: "–" }), y);
  }

  // ---- chart settings ------------------------------------------------------------------------------------------------
  function settingsSection() {
    const o = canon.opts;
    const columns = buildColumns([]).filter((c) => c.builtin);
    const customKeys = new Set();
    walkRows(canon.rows, (r) => Object.keys(r.extra ?? {}).forEach((k) => customKeys.add(k)));
    const colChoices = [...columns.map((c) => [c.id, c.label]), ...[...customKeys].map((k) => [k, humanize(k)])];
    const sortSpec = parseSortSpec(o.sort);

    const pinned = Array.isArray(o.columns);
    const colBox = h("div", { class: "epq-vis-cols" }, pinned ? colChoices.map(([id, label]) =>
      check(label, o.columns.includes(id), (on) => {
        const set = new Set(o.columns);
        if (on) set.add(id); else set.delete(id);
        o.columns = colChoices.map(([x]) => x).filter((x) => set.has(x));
        commit();
      })) : null);

    return h("details", { class: "epq-vis-sec" }, h("summary", { text: tr("ve.settings") }),
      h("div", { class: "epq-vis-grid" },
        field(tr("ve.title"), text(o.title, (v) => setOpt("title", v.trim(), ""), { placeholder: tr("ve.titlePh") })),
        field(tr("ve.scale"), select(SCALES(), o.scale ?? DEFAULTS.scale, (v) => setOpt("scale", v, DEFAULTS.scale))),
        field(tr("tm.step"), select([["", "–"], ...STEPS()], o.timeStep ?? "", (v) => setOpt("timeStep", v, ""))),
        field(tr("tm.nonWorking"), select([["", "–"], ["normal", tr("tm.normal")], ["shade", tr("tm.shade")], ["hide", tr("tm.hide")]], workOpt("nonWorking") ?? (workOpt("hideNonWorkingHours") === true ? "hide" : ""), (v) => setWork({ nonWorking: v || undefined, hideNonWorkingHours: undefined }))),
        field(tr("tm.work"), clockPair(workOpt("start"), workOpt("end"), (a, b) => setWork({ start: a || undefined, end: b || undefined }))),
        field(tr("tm.break"), clockPair(breakOf(0)[0], breakOf(0)[1], (a, b) => setWork({ breaks: a && b ? [[a, b]] : undefined }))),
        field(tr("free.show"), select(FREES(freeValue(o.freeTime)), freeValue(o.freeTime), (v) => setOpt("freeTime", v === "false" ? false : v, ""))),
        field(tr("ve.show"), select(MODES(), o.mode ?? DEFAULTS.mode, (v) => setOpt("mode", v, DEFAULTS.mode))),
        field(tr("ve.height"), number(o.height ?? DEFAULTS.height, (v) => setOpt("height", v, DEFAULTS.height), { min: 200, step: 20 })),
        field(tr("ve.padding"), number(o.padding ?? DEFAULTS.padding, (v) => setOpt("padding", v, DEFAULTS.padding), { min: 0 })),
        field(tr("ve.nameColors"), select([["tree", tr("ve.ncTree")], ["status", tr("ve.ncStatus")], ["none", tr("ve.ncNone")]], o.nameColors ?? "tree", (v) => setOpt("nameColors", v, "tree"))),
        field(tr("ve.table"), select([["", tr("ve.tableSaved")], ["true", tr("ve.tableShow")], ["false", tr("ve.tableHide")]], o.table == null ? "" : String(o.table), (v) => setOpt("table", v === "" ? "" : v === "true", ""))),
        field(tr("ve.sortBy"), select([["", tr("sp.original")], ["name", tr("col.name")], ...colChoices], sortSpec?.key ?? "", (v) => setOpt("sort", v ? `${v}${sortSpec?.dir === "desc" ? " desc" : ""}` : "", ""))),
        field(tr("ve.sortOrder"), select([["asc", tr("sp.asc")], ["desc", tr("sp.desc")]], sortSpec?.dir ?? "asc", (v) => { if (sortSpec) setOpt("sort", `${sortSpec.key}${v === "desc" ? " desc" : ""}`, ""); }))),
      h("div", { class: "epq-vis-checks" },
        check(tr("ve.track"), readSwitch(o.trackActual), (v) => setOpt("trackActual", v, false)),
        check(tr("ve.hatch"), o.hatch ?? DEFAULTS.hatch, (v) => setOpt("hatch", v, false)),
        check(tr("ve.progressBars"), o.progress ?? DEFAULTS.progress, (v) => setOpt("progress", v, true)),
        check(tr("ve.weekends"), o.weekends, (v) => setOpt("weekends", v, false)),
        check(tr("ve.tagLabels"), o.tagLabels ?? true, (v) => setOpt("tagLabels", v, true)),
        check(tr("ve.startCollapsed"), o.collapsed, (v) => setOpt("collapsed", v, false))),
      h("div", { class: "epq-vis-cols-head" },
        check(tr("ve.chooseCols"), pinned, (on) => {
          if (on) o.columns = ["progress", "planStart", "planEnd", "actualStart", "actualEnd"]; else delete o.columns;
          commit({ structural: true });
        })),
      colBox);
  }

  function markersSection() {
    const list = h("div", { class: "epq-vis-markers" }, canon.markers.map((m, i) =>
      h("div", { class: "epq-vis-marker" },
        h("input", { type: "date", value: m.date, "aria-label": tr("ve.markerDate"), oninput: (e) => { m.date = e.target.value; commit(); } }),
        text(m.label, (v) => { m.label = v; commit(); }, { placeholder: tr("ve.markerLabel"), "aria-label": tr("ve.markerLabelAria") }),
        btn("\u00d7", tr("ve.removeMarker"), () => { canon.markers.splice(i, 1); commit({ structural: true }); }, "is-danger"))));
    return h("details", { class: "epq-vis-sec", open: canon.markers.length > 0 }, h("summary", { text: tr("ve.markers", { n: canon.markers.length }) }),
      list,
      btn(tr("ve.addMarker"), tr("ve.addMarkerTip"), () => { canon.markers.push({ date: todayIso(), label: "" }); commit({ structural: true }); }, "is-add"));
  }

  // ---- ranges ---------------------------------------------------------------------------------------------------------
  function rangesEditor(row, kind) {
    const ranges = row[kind];
    const isFact = kind === "fact";
    const wrap = h("div", { class: "epq-vis-ranges" });
    ranges.forEach((r, i) => {
      const end = r[1] ?? "";
      const mode = !end ? "none" : parseDuration(end) || parseSpan(end) ? "dur" : "date";
      const open = isFact && i === ranges.length - 1;
      const noneLabel = isFact ? (open ? tr("ve.stillOpen") : tr("ve.singleDay")) : tr("ve.milestone");
      const valueInput = mode === "date"
        ? dateTime(end, (v) => { r[1] = v; if (!r[1]) r.length = 1; commit(); }, tr("ve.endDate"))
        : mode === "dur"
          ? text(end, (v) => { r[1] = v.trim(); if (!r[1]) r.length = 1; commit(); }, { placeholder: tr("ve.durPh"), size: 9, "aria-label": tr("ve.duration") })
          : h("span", { class: "epq-vis-dim", text: "" });
      wrap.append(h("div", { class: "epq-vis-range" },
        ...dateTime(r[0], (v) => { r[0] = v; commit(); }, tr("ve.startDate")),
        select([["date", tr("ve.toDate")], ["dur", tr("ve.forLength")], ["none", noneLabel]], mode, (m) => {
          if (m === "none") r.length = 1;
          else if (m === "date") r[1] = /^\d{4}-\d{2}-\d{2}/.test(r[0]) ? r[0] : todayIso();
          else r[1] = "5d";
          commit({ structural: true });
        }),
        valueInput,
        btn("\u00d7", tr("ve.removeRange"), () => { ranges.splice(i, 1); commit({ structural: true }); }, "is-danger")));
    });
    wrap.append(btn(tr(isFact ? "ve.addActual" : "ve.addPlanned"), tr("ve.addRangeTip"), () => { ranges.push([todayIso()]); commit({ structural: true }); }, "is-add"));
    return wrap;
  }

  // ---- tags -------------------------------------------------------------------------------------------------------------
  function tagsEditor(row) {
    const all = new Set();
    walkRows(canon.rows, (r) => r.tags.forEach((t) => all.add(t)));
    const listId = `epq-tags-${Math.random().toString(36).slice(2, 8)}`;
    const wrap = h("div", { class: "epq-vis-tags" });
    const add = (raw) => {
      let changed = false;
      for (const t of String(raw).split(/[,;]/).map((x) => x.trim().replace(/^#/, "")).filter(Boolean)) {
        if (!row.tags.some((x) => x.toLowerCase() === t.toLowerCase())) { row.tags.push(t); changed = true; }
      }
      if (changed) commit({ structural: true });
    };
    row.tags.forEach((t, i) => wrap.append(h("span", { class: "epq-vis-chip" }, t, h("button", { type: "button", "aria-label": tr("ve.removeTag", { t }), text: "\u00d7", onclick: () => { row.tags.splice(i, 1); commit({ structural: true }); } }))));
    const input = h("input", { type: "text", list: listId, placeholder: row.tags.length ? tr("ve.addTag") : tr("ve.addTags"), class: "epq-vis-taginput",
      onkeydown: (e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(input.value); } else if (e.key === "Backspace" && !input.value && row.tags.length) { row.tags.pop(); commit({ structural: true }); } },
      onchange: () => add(input.value) });
    wrap.append(input, h("datalist", { id: listId }, [...all].map((t) => h("option", { value: t }))));
    return wrap;
  }

  // ---- one task's form ---------------------------------------------------------------------------------------------
  function taskForm(row, path) {
    const go = (fn) => { sel = fn(); commit({ structural: true }); };

    const colorText = text(row.color, (v) => { row.color = v.trim(); colorText.classList.toggle("is-bad", !!row.color && !COLOR_OK.test(row.color)); commit(); }, { placeholder: tr("ve.colorPh"), "aria-label": tr("ve.colorAria") });
    colorText.classList.toggle("is-bad", !!row.color && !COLOR_OK.test(row.color));
    const picker = h("input", { type: "color", value: /^#[0-9a-f]{6}$/i.test(row.color) ? row.color : "#7fc4e8", "aria-label": tr("ve.pickColor"), oninput: (e) => { row.color = e.target.value; colorText.value = row.color; colorText.classList.remove("is-bad"); commit(); } });

    const extras = h("div", { class: "epq-vis-extras" }, Object.entries(row.extra).map(([k, v]) =>
      h("div", { class: "epq-vis-extra" },
        text(k, (nk) => {
          nk = nk.trim();
          if (!nk || nk === k || nk in row.extra) return;
          const entries = Object.entries(row.extra).map(([a, b]) => (a === k ? [nk, b] : [a, b]));
          row.extra = Object.fromEntries(entries);
          k = nk;
          commit();
        }, { "aria-label": tr("ve.fieldName"), class: "epq-vis-extra-k" }),
        text(String(v), (nv) => { row.extra[k] = nv; commit(); }, { "aria-label": tr("ve.fieldValue") }),
        btn("\u00d7", tr("ve.removeField"), () => { delete row.extra[k]; commit({ structural: true }); }, "is-danger"))));

    return h("div", { class: "epq-vis-form" },
      h("div", { class: "epq-vis-actions" },
        btn("\u2191", tr("ve.up"), () => go(() => ops.move(canon.rows, path, -1))), btn("\u2193", tr("ve.down"), () => go(() => ops.move(canon.rows, path, 1))),
        btn("\u21e4", tr("ve.outdent"), () => go(() => ops.outdent(canon.rows, path))), btn("\u21e5", tr("ve.indent"), () => go(() => ops.indent(canon.rows, path))),
        btn(tr("ve.subtask"), tr("ve.subtaskTip"), () => go(() => ops.add(canon.rows, path, { child: true, row: emptyRow(tr("ve.newTask")) }))), btn(tr("ve.below"), tr("ve.belowTip"), () => go(() => ops.add(canon.rows, path, { row: emptyRow(tr("ve.newTask")) }))),
        btn(tr("ve.duplicate"), tr("ve.duplicateTip"), () => go(() => ops.duplicate(canon.rows, path))),
        btn(tr("ve.delete"), tr("ve.deleteTip"), () => go(() => ops.remove(canon.rows, path)), "is-danger")),
      field(tr("ve.name"), text(row.label, (v) => { row.label = v; commit(); const n = metaRefs.get(`${key(path)}:name`); if (n) n.textContent = v || tr("ve.untitled"); }, { class: "epq-vis-name-input" })),
      h("div", { class: "epq-vis-block" }, h("div", { class: "epq-vis-label", text: tr("ve.planned") }), rangesEditor(row, "plan")),
      h("div", { class: "epq-vis-block" }, h("div", { class: "epq-vis-label", text: tr("ve.actual") }), rangesEditor(row, "fact")),
      h("div", { class: "epq-vis-grid" },
        field(tr("ve.progress"), text(row.progress, (v) => { row.progress = v.trim(); commit(); }, { placeholder: tr("ve.progressPh") }), tr("ve.progressHint")),
        field(tr("tk.title"), select([["", tr("ve.trackFollow")], ["true", tr("tk.on")], ["false", tr("tk.off")]], String(readSwitch(row.trackActual) ?? ""), (v) => { row.trackActual = v === "" ? "" : v === "true"; commit(); })),
        field(tr("ve.barColor"), h("div", { class: "epq-vis-colorrow" }, picker, colorText, btn(tr("ve.clear"), tr("ve.clearTip"), () => { row.color = ""; commit({ structural: true }); })))),
      h("div", { class: "epq-vis-block" }, h("div", { class: "epq-vis-label", text: tr("ve.tags") }), tagsEditor(row)),
      field(tr("ve.notes"), h("textarea", { rows: 3, value: row.notes, "aria-label": tr("ve.notes"), oninput: (e) => { row.notes = e.target.value; commit(); } })),
      h("div", { class: "epq-vis-block" }, h("div", { class: "epq-vis-label", text: tr("ve.customFields") }), extras,
        btn(tr("ve.addField"), tr("ve.addFieldTip"), () => { let n = "field"; for (let i = 2; n in row.extra; i++) n = `field${i}`; row.extra[n] = ""; commit({ structural: true }); }, "is-add")));
  }

  // ---- the task list ---------------------------------------------------------------------------------------------------
  const summary = (r) => {
    const f = (r.plan[0]?.[0]) ? `${r.plan[0][0]}${r.plan[0][1] ? ` \u2192 ${r.plan[0][1]}` : ""}${r.plan.length > 1 ? ` +${r.plan.length - 1}` : ""}` : "";
    return f;
  };
  function refreshMeta() {
    walkRows(canon.rows, (r, p) => { const m = metaRefs.get(`${key(p)}:meta`); if (m) m.textContent = summary(r); });
  }

  function tasksSection() {
    metaRefs = new Map();
    const list = h("div", { class: "epq-vis-tasks", role: "tree" });
    walkRows(canon.rows, (row, path) => {
      const isSel = same(path, sel);
      const name = h("span", { class: "epq-vis-rowname", text: row.label || tr("ve.untitled") });
      const meta = h("span", { class: "epq-vis-rowmeta", text: summary(row) });
      metaRefs.set(`${key(path)}:name`, name);
      metaRefs.set(`${key(path)}:meta`, meta);
      const head = h("button", { type: "button", class: `epq-vis-row${isSel ? " is-sel" : ""}`, style: { paddingLeft: `${8 + (path.length - 1) * 16}px` }, role: "treeitem", "aria-expanded": String(isSel),
        dataset: { path: key(path) },
        onclick: () => { sel = isSel ? null : path; render(); } },
        h("span", { class: "epq-vis-caret", text: isSel ? "\u25BE" : "\u25B8" }), name, row.children.length ? h("span", { class: "epq-vis-count", text: String(row.children.length) }) : null, meta);
      list.append(head);
      if (isSel) list.append(h("div", { class: "epq-vis-formwrap", style: { marginLeft: `${(path.length - 1) * 16}px` } }, taskForm(row, path)));
    });
    return h("section", { class: "epq-vis-tasksec" },
      h("div", { class: "epq-vis-taskhead" }, h("span", { class: "epq-vis-title", text: tr("ve.tasks") }),
        btn(tr("ve.addTask"), tr("ve.addTaskTip"), () => { sel = ops.add(canon.rows, null, { row: emptyRow(tr("ve.newTask")) }); commit({ structural: true }); }, "is-add")),
      canon.rows.length ? list : h("p", { class: "epq-vis-dim", text: tr("ve.noTasks") }));
  }

  function render() {
    const keepScroll = el.scrollTop;
    clear(el);
    if (!canon) return;
    el.append(settingsSection(), markersSection(), tasksSection());
    el.scrollTop = keepScroll;
  }

  return {
    el,
    load,
    getSelected: () => sel,
    // Select a task by its path (used when you double-click a task in the chart).
    select(path) {
      if (!canon || !path || !rowAt(canon.rows, path)) return;
      sel = path;
      render();
      el.querySelector(".epq-vis-row.is-sel")?.scrollIntoView?.({ block: "center" });
    },
  };
}

// "r.0.2" (a task id from the chart) -> [0, 2]
export const pathFromId = (id) => String(id).split(".").slice(1).map(Number).filter((n) => Number.isInteger(n));
