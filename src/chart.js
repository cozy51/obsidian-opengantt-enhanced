// Draws the whole Gantt chart (table + timeline) with plain DOM/SVG. No third-party chart library.
import { makeAxis, gapLabels, zigzagPath, taskStatus, headerShapes, bodyBars, markerDates, markerShapes, weekendSpans, daySpans, tagLabels, tagColor, TAG_ICON_D, DAY } from "./timeline.js";
import { cellText, columnWidths, WIDTH_LIMITS } from "./columns.js";
import { planSegsOf, factSegsOf } from "./model.js";
import { inkOn, INK_DARK, INK_LIGHT } from "./lanes.js";
import { t as tr, fmtDate, weekdayName, fmtTimeRange, fmtClock } from "./i18n.js";
import { MINUTE, durationText, segStop } from "./datetime.js";
import { paneWidths, thumbGeometry, posFromThumb, wheelDelta, isSideways, plainWheelSideways, clampScroll } from "./viewport.js";

const SVG_NS = "http://www.w3.org/2000/svg";
export const ROW_H = 40;
export const HEAD_H = 56;
export const NAME_W = 280; // the old fixed width; columns now size themselves (see columnWidths)
export const BAR_TOP = 7;
const statusTitle = (s) => tr(`st.${s}`);

const svg = (name, attrs = {}, parent) => {
  const el = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (parent) parent.appendChild(el);
  return el;
};
const html = (tag, cls, parent, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  if (parent) parent.appendChild(el);
  return el;
};

// Drag a header cell sideways to move its column. A thin marker shows where it will land; on release
// onReorder(id, slot) is called, where slot is the position among the other visible columns.
// Mouse and pen only: on touch the same drag would fight with scrolling, so touch uses the Columns panel.
function enableHeaderDrag(inner, cells, ctx, extentH) {
  if (!ctx.onReorder || !cells.length) return;
  let drag = null;
  let marker = null;

  const slotAt = (x) => {
    let slot = 0;
    for (const c of cells) {
      if (c.id === drag.id) continue;
      const r = c.el.getBoundingClientRect();
      if (x > r.left + r.width / 2) slot++;
    }
    return slot;
  };
  const markerX = (slot) => {
    const others = cells.filter((c) => c.id !== drag.id);
    const base = inner.getBoundingClientRect().left;
    if (slot < others.length) return others[slot].el.getBoundingClientRect().left - base;
    return others[others.length - 1].el.getBoundingClientRect().right - base;
  };
  const end = (commit) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    d.el.classList.remove("is-dragging");
    marker?.remove();
    marker = null;
    if (commit && d.active) ctx.onReorder(d.id, d.slot);
    else if (commit && !d.active && ctx.onHeaderClick) ctx.onHeaderClick(d.id); // a plain click
  };

  for (const c of cells) {
    c.el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.pointerType === "touch" || e.target.closest?.(".epq-resize, .epq-hbtn")) return;
      drag = { id: c.id, el: c.el, startX: e.clientX, active: false, slot: 0 };
      c.el.setPointerCapture?.(e.pointerId);
    });
    c.el.addEventListener("pointermove", (e) => {
      if (!drag || drag.id !== c.id) return;
      if (!drag.active) {
        if (Math.abs(e.clientX - drag.startX) < 5) return;
        drag.active = true;
        c.el.classList.add("is-dragging");
        marker = html("div", "epq-drop", inner);
        marker.style.height = `${extentH}px`;
      }
      if (cells.length < 2) return;
      drag.slot = slotAt(e.clientX);
      marker.style.left = `${markerX(drag.slot)}px`;
    });
    c.el.addEventListener("pointerup", (e) => { if (!e.target.closest?.(".epq-resize")) end(true); });
    c.el.addEventListener("pointercancel", () => end(false));
  }
}

// Enhanced: a small icon button in a header cell (hide this column, hide or show the table). Its clicks never reach
// the cell (no sorting, no column drag).
const ICONS = {
  eyeOff: '<path d="M9.9 4.2A9 9 0 0 1 12 4c7 0 10 8 10 8a13 13 0 0 1-1.7 2.7"/><path d="M6.6 6.6A13.5 13.5 0 0 0 2 12s3 8 10 8a9.7 9.7 0 0 0 5.4-1.6"/><path d="M14.1 14.1a3 3 0 1 1-4.2-4.2"/><path d="m2 2 20 20"/>',
  hide: '<path d="m11 17-5-5 5-5"/><path d="m18 17-5-5 5-5"/>',
  show: '<path d="m6 17 5-5-5-5"/><path d="m13 17 5-5-5-5"/>',
};
function headerButton(cell, icon, title, onClick, cls = "") {
  const b = html("button", `epq-hbtn${cls ? ` ${cls}` : ""}`, cell);
  b.type = "button";
  b.title = title;
  b.setAttribute("aria-label", title);
  b.innerHTML = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[icon]}</svg>`;
  for (const ev of ["pointerdown", "pointerup", "dblclick", "contextmenu"]) b.addEventListener(ev, (e) => e.stopPropagation());
  b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); onClick(); });
  return b;
}

// A thin grip on the right edge of a header cell. Drag to resize, double-click to go back to automatic width.
// Listens on the document while dragging (not pointer capture), because every resize step redraws the chart and
// replaces the grip under the pointer.
function addResizeGrip(cell, id, width, limits, ctx) {
  const g = html("div", "epq-resize", cell);
  g.title = tr("tip.resizeCol");
  g.addEventListener("click", (e) => e.stopPropagation());
  g.addEventListener("dblclick", (e) => { e.stopPropagation(); ctx.onResetWidth?.(id); });
  g.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !ctx.onResize) return;
    e.preventDefault();
    e.stopPropagation();
    const doc = g.ownerDocument;
    const x0 = e.clientX;
    let last = width;
    let frame = 0;
    let moved = false; // a plain click (or the first half of a double-click) must not change anything
    const next = (ev) => Math.min(limits[1], Math.max(limits[0], Math.round(width + ev.clientX - x0)));
    const move = (ev) => {
      if (!moved && Math.abs(ev.clientX - x0) < 3) return;
      moved = true;
      last = next(ev);
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; ctx.onResize(id, last, false); });
    };
    const up = (ev) => {
      doc.removeEventListener("pointermove", move);
      doc.removeEventListener("pointerup", up);
      doc.removeEventListener("pointercancel", up);
      doc.body.classList.remove("epq-resizing");
      cancelAnimationFrame(frame);
      if (!moved) return;
      last = next(ev);
      ctx.onResize(id, last, true);
    };
    doc.body.classList.add("epq-resizing");
    doc.addEventListener("pointermove", move);
    doc.addEventListener("pointerup", up);
    doc.addEventListener("pointercancel", up);
  });
}


// ---- Enhanced: editing on the chart ------------------------------------------------------------------------------------

const EDGE = 6; // px at either end of a bar that resize instead of move

// "12/17（木） – 12/21（月）（5日間）" for the label shown while dragging.
function dragText(start, end, open) {
  if (open) return `${fmtDate(start, "mdw")} – ${tr("tip.todayWord")}`;
  const days = Math.round((end - start) / DAY) + 1;
  const len = tr(days === 1 ? "dr.day" : "dr.days", { n: days });
  if (+start === +end) return `${fmtDate(start, "mdw")}  ${len}`;
  return `${fmtDate(start, "mdw")} – ${fmtDate(end, "mdw")}  ${len}`;
}

// Enhanced: the label for a timed range while dragging: "12/21（月） 08:30 – 10:00  1時間30分".
function dragTextTimed(start, stop, open) {
  if (open) return fmtTimeRange(start, stop, { openWord: tr("tip.nowWord") });
  return `${fmtTimeRange(start, stop)}  ${durationText(stop - start, tr)}`;
}

// Drag a bar to move it, or one of its ends to change the start or end. A date-only range snaps to whole days at every
// scale. A timed range snaps to the chart's snap interval on the hour scale (to whole days on the others), through the
// axis' own time(px), so hidden (compressed) hours are skipped correctly.
// Nothing is written while dragging: ctx.onBarDrag(taskId, { fact, seg }, change) runs once on release, where change is
// { dS, dE } in days (date-only) or { start, stop } in ms (timed). `place(x, w)` moves the bar with everything drawn on it.
function enableBarDrag(rect, bar, place, task, axis, host, ctx) {
  const seg = (bar.fact ? factSegsOf(task) : planSegsOf(task))[bar.seg];
  const derived = bar.fact ? task.factDerived : task.planDerived;
  if (!seg || derived || !ctx.onBarDrag) return;
  rect.classList.add("is-draggable");
  const canEnd = !bar.open;
  const timed = !!seg.timed;
  const fine = timed && axis.scale === "hour";
  const snapMs = (axis.snap ?? 15) * MINUTE;
  const snap = (ms) => Math.round(ms / snapMs) * snapMs;
  const zone = (e) => {
    const r = rect.getBoundingClientRect();
    const x = e.clientX - r.left;
    if (r.width >= 3 * EDGE) {
      if (x <= EDGE) return "start";
      if (canEnd && x >= r.width - EDGE) return "end";
    }
    return "move";
  };
  rect.addEventListener("pointermove", (e) => {
    if (rect.dataset.dragging) return;
    const z = zone(e);
    rect.style.cursor = z === "move" ? "grab" : "ew-resize";
  });
  rect.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.pointerType === "touch") return;
    e.preventDefault();
    e.stopPropagation();
    const mode = zone(e);
    const doc = rect.ownerDocument;
    const x0 = e.clientX;
    const bx = bar.x;
    const bw = bar.w;
    const spanDays = Math.round((seg.end - seg.start) / DAY); // end - start, in days
    const start0 = +seg.start;
    const stop0 = bar.open ? Math.max(+seg.end, start0) : segStop(seg);
    let dS = 0;
    let dE = 0;
    let ns = start0;
    let ne = stop0;
    let moved = false;
    const label = html("div", "epq-drag-label", host);
    label.style.display = "none";
    const placeLabel = (ev) => {
      const hb = host.getBoundingClientRect();
      label.style.left = `${Math.max(4, Math.min(hb.width - label.offsetWidth - 4, ev.clientX - hb.left + 12))}px`;
      label.style.top = `${Math.max(4, ev.clientY - hb.top - 34)}px`;
    };
    const move = (ev) => {
      const dx = ev.clientX - x0;
      if (!moved && Math.abs(dx) < 3) return;
      if (!moved) {
        moved = true;
        rect.dataset.dragging = "1";
        rect.classList.add("is-dragging");
        label.style.display = "";
        doc.body.classList.add(mode === "move" ? "epq-dragging-move" : "epq-dragging-resize");
      }
      if (fine) {
        // Positions -> instants through the axis (which knows about hidden hours), then snap.
        const minLen = stop0 > start0 ? snapMs : 0;
        if (mode === "move") { ns = snap(axis.time(axis.x(start0) + dx)); ne = ns + (stop0 - start0); }
        else if (mode === "start") { ns = Math.min(snap(axis.time(axis.x(start0) + dx)), stop0 - minLen); ne = stop0; }
        else { ns = start0; ne = Math.max(snap(axis.time(axis.x(stop0) + dx, true)), start0 + minLen); }
      } else {
        // through the axis when part of it is cut out, so a drag across the cut counts the hidden days too
        const days = axis.gap ? Math.round((axis.time(axis.x(start0) + dx) - start0) / DAY) : Math.round(dx / axis.ppd);
        if (mode === "move") { dS = days; dE = days; }
        else if (mode === "start") { dS = Math.min(days, spanDays); dE = 0; }
        else { dS = 0; dE = Math.max(days, -spanDays); }
        ns = start0 + dS * DAY;
        ne = stop0 + dE * DAY;
      }
      const x = axis.x(ns);
      // an unfinished bar keeps ending at now, whichever way it is dragged
      place(x, Math.max(5, (bar.open ? bx + bw : axis.x(ne)) - x));
      label.textContent = timed ? dragTextTimed(ns, ne, bar.open) : dragText(new Date(ns), new Date(+seg.end + dE * DAY), bar.open);
      placeLabel(ev);
    };
    const up = (ev) => {
      doc.removeEventListener("pointermove", move);
      doc.removeEventListener("pointerup", up);
      doc.removeEventListener("pointercancel", cancel);
      doc.body.classList.remove("epq-dragging-move", "epq-dragging-resize");
      label.remove();
      delete rect.dataset.dragging;
      rect.classList.remove("is-dragging");
      const changed = ns !== start0 || ne !== stop0;
      if (moved && ev && changed) ctx.onBarDrag(task.id, { fact: bar.fact, seg: bar.seg }, timed ? { start: ns, stop: ne } : { dS, dE });
      else if (moved) place(bx, bw);
    };
    const cancel = () => { ns = start0; ne = stop0; up(null); place(bx, bw); };
    doc.addEventListener("pointermove", move);
    doc.addEventListener("pointerup", up);
    doc.addEventListener("pointercancel", cancel);
  });
}

// Draws one bar: the solid bar itself (the only part the pointer sees), and for an actual bar its progress, laid over it
// from the left, then the outline and icon of a warning. Returns the bar's rect and a function that moves it all.
function drawBar(bs, b, y0, { patternId, hatch }) {
  const y = y0 + b.y;
  const moves = [];
  const g = svg("g", { class: `epq-barg${b.color ? " has-color" : ""}`, "data-kind": b.kind }, bs);
  if (b.color) g.style.setProperty("--oge-task-color", b.color);
  let rect = null;
  if (b.kind !== "note") {
    rect = svg("rect", { x: b.x, y, width: b.w, height: b.h, rx: b.rx, class: `epq-bar epq-bar-${b.kind}${b.squeezed ? " is-squeezed" : ""}`, "data-task": b.id }, g);
    moves.push((x, w) => { rect.setAttribute("x", x); rect.setAttribute("width", w); });
    if (hatch && b.kind === "actual") {
      const s = svg("rect", { x: b.x, y, width: b.w, height: b.h, rx: b.rx, class: "epq-bar-stripes" }, g);
      s.style.fill = `url(#${patternId})`;
      moves.push((x, w) => { s.setAttribute("x", x); s.setAttribute("width", w); });
    }
  }
  const lab = b.label;
  const text = (parent, cls, dx = 0, dy = 0) => {
    const el = svg("text", { x: lab.x - dx, y: y0 + lab.y - dy, class: `epq-bar-label ${cls}`, ...(lab.inside ? { "text-anchor": "middle" } : {}) }, parent);
    el.style.fontSize = `${lab.px}px`;
    el.textContent = lab.text;
    return el;
  };
  if (lab) {
    const el = text(g, lab.inside ? "is-inside" : "is-beside");
    const off = lab.x - b.x - b.w; // beside: a fixed distance from the bar's end
    moves.push((x, w) => el.setAttribute("x", lab.inside ? x + w / 2 : x + w + off));
  }
  if (b.fill > 0) {
    // A window over the left part of the bar: the same rounded shape in the progress colour, and the number once more in
    // a colour that reads on it (so a number half on, half off the progress stays legible).
    const share = b.fill / b.w;
    const win = svg("svg", { x: b.x, y, width: b.fill, height: b.h, class: "epq-bar-done" }, g);
    const done = svg("rect", { x: 0, y: 0, width: b.w, height: b.h, rx: b.rx, class: "epq-bar-progress" }, win);
    const el = lab?.inside ? text(win, "is-inside is-on-progress", b.x, y) : null;
    moves.push((x, w) => {
      win.setAttribute("x", x);
      win.setAttribute("width", w * share);
      done.setAttribute("width", w);
      el?.setAttribute("x", w / 2);
    });
  }
  if (b.alert) {
    const o = svg("rect", { x: b.x, y, width: b.w, height: b.h, rx: b.rx, class: `epq-bar-alert is-${b.alert}` }, g);
    moves.push((x, w) => { o.setAttribute("x", x); o.setAttribute("width", w); });
  }
  return { g, rect, place: (x, w) => { for (const f of moves) f(x, w); } };
}

// Dark or white for the numbers on the bars, from the colours as they ended up (theme, settings, custom CSS, the task's
// own colour). Bars of one colour are measured once.
function inkBars(bs) {
  const css = bs.ownerDocument.defaultView?.getComputedStyle;
  if (!css) return;
  const seen = new Map();
  for (const el of bs.querySelectorAll(".epq-bar-label.is-inside")) {
    const g = el.closest(".epq-barg");
    const on = el.classList.contains("is-on-progress");
    const key = `${on}|${g.style.getPropertyValue("--oge-task-color")}`;
    if (!seen.has(key)) {
      const under = g.querySelector(on ? ".epq-bar-progress" : ".epq-bar");
      seen.set(key, inkOn(css.call(bs.ownerDocument.defaultView, under).fill, on ? INK_LIGHT : INK_DARK));
    }
    el.style.fill = seen.get(key);
  }
}

// Double-click a name to rename it in place. Enter keeps, Escape cancels, clicking away keeps.
function startRename(nameEl, task, ctx) {
  if (nameEl.querySelector("input")) return;
  const input = document.createElement("input");
  input.type = "text";
  input.className = "epq-rename";
  input.value = task.name;
  const old = nameEl.textContent;
  nameEl.textContent = "";
  nameEl.appendChild(input);
  nameEl.closest(".epq-nc")?.classList.add("is-renaming");
  input.focus();
  input.select();
  let done = false;
  const finish = (keep) => {
    if (done) return;
    done = true;
    const value = input.value.trim();
    nameEl.closest(".epq-nc")?.classList.remove("is-renaming");
    nameEl.textContent = keep && value ? value : old;
    if (keep && value && value !== task.name) ctx.onRename(task.id, value);
  };
  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); finish(true); }
    else if (e.key === "Escape") { e.preventDefault(); finish(false); }
  });
  input.addEventListener("blur", () => finish(true));
  for (const ev of ["pointerdown", "click", "dblclick", "contextmenu"]) input.addEventListener(ev, (e) => e.stopPropagation());
}

// Drag the grip at the left of a row up or down; ctx.onRowDrop(taskId, gap) gets the gap between visible rows (0 = above
// the first row) it was dropped in.
function enableRowDrag(grip, task, index, body, scroller, rows, rowH, ctx) {
  grip.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const doc = grip.ownerDocument;
    const line = html("div", "epq-row-drop", body);
    line.style.display = "none";
    const rowEl = grip.closest(".epq-row");
    rowEl?.classList.add("is-dragging");
    let gap = null;
    const move = (ev) => {
      const sb = scroller.getBoundingClientRect();
      if (ev.clientY < sb.top + 30) scroller.scrollTop -= 12;
      else if (ev.clientY > sb.bottom - 30) scroller.scrollTop += 12;
      const y = ev.clientY - body.getBoundingClientRect().top;
      gap = Math.max(0, Math.min(rows, Math.round(y / rowH)));
      const useless = gap === index || gap === index + 1;
      line.style.display = useless ? "none" : "";
      line.style.top = `${gap * rowH - 1}px`;
    };
    const up = () => {
      doc.removeEventListener("pointermove", move);
      doc.removeEventListener("pointerup", up);
      doc.removeEventListener("pointercancel", cancel);
      doc.body.classList.remove("epq-dragging-row");
      line.remove();
      rowEl?.classList.remove("is-dragging");
      if (gap != null && gap !== index && gap !== index + 1) ctx.onRowDrop(task.id, gap);
    };
    const cancel = () => { gap = null; up(); };
    doc.body.classList.add("epq-dragging-row");
    doc.addEventListener("pointermove", move);
    doc.addEventListener("pointerup", up);
    doc.addEventListener("pointercancel", cancel);
  });
}

// ctx: { tasks (visible rows, in order), collapsed:Set, scale, mode, opts, today, patternId,
//        columns (visible column definitions, in order), showTable:boolean,
//        onToggle(id), onReorder(id, slot), onHeaderMenu(event, column), scrollToToday:boolean,
//        measure(text, px, bold), widths { name?, [columnId]? } (manual), onResize(id, px, final), onResetWidth(id),
//        onHeaderClick(id), sort { id, dir }, nameColors Map(taskId -> css colour), scheme "dark"|"light",
//        Enhanced: rowH, barH, planH, actualH, barGap, barRadius, fontSize, ppd (fit-all override), holidays Map(iso -> {name, kind}),
//        shadeDays { saturday, sunday } | null, holidayNames, selectedId, scroll { left, top } (restore),
//        onScroll(left, top), onSelect(id), onBarDrag, onBarOpen(id), onContextMenu(e, id), onRename(id, name),
//        onRowDrop(id, gap) (null = rows can't be dragged right now), rowDragHint }
export function drawChart(host, ctx) {
  const { tasks, collapsed, scale, mode, opts, today, patternId } = ctx;
  const now = ctx.now ?? today;
  const env = { today, now };
  const ROW = ctx.rowH ?? ROW_H;
  const barH = Math.max(6, Math.min(ROW - 4, ctx.barH ?? ROW - BAR_TOP * 2));
  const barTop = (ROW - barH) / 2;
  const px = ctx.fontSize ?? 13;
  const measure = ctx.measure ?? ((t, size, bold) => String(t).length * size * (bold ? 0.6 : 0.55));
  const shown = ctx.showTable === false ? [] : ctx.columns ?? [];
  // Widths: automatic (fit the text) unless the user dragged a column to a size.
  const W = columnWidths({ tasks, columns: shown, measure, env, px, manual: ctx.widths ?? {} });
  const cols = shown.map((c) => ({ ...c, width: W.cols.get(c.id) }));
  const detailW = cols.reduce((a, c) => a + c.width, 0);

  // What was on screen before this redraw: keep it (an edit, a fold, a new column must not jump the view).
  const old = host.querySelector(".epq-chart");
  const oldInfo = old ? parseFloat(old.firstElementChild?.style.getPropertyValue("--epq-info-x")) || 0 : 0;
  // Kept as the moment at the timeline's left edge (t), not as pixels: a changed axis (hour settings, compressed
  // time, an earlier task, a fold) must still show the same dates, not whatever now lies at the old pixel offset.
  const oldAxis = old ? host.__epqAxis : null;
  const oldT = oldAxis?.time ? oldAxis.time(old.scrollLeft - (host.__epqBase ?? 0)) : undefined;
  const keep = ctx.scroll ? ctx.scroll : old && !ctx.scrollToToday && ctx.centerTime == null ? { left: old.scrollLeft, top: old.scrollTop, info: oldInfo, t: oldT } : null;
  const keepTop = ctx.scroll?.top ?? (old ? old.scrollTop : 0);
  host.__epqDispose?.();
  host.textContent = "";

  const axis = makeAxis(tasks, today, scale, opts.padding, ctx.ppd, markerDates(opts), opts.time, !!opts.collapseGap);
  const gapText = axis.gap ? gapLabels(axis.gap, today) : null;
  const hour = axis.scale === "hour";
  // Enhanced: the name column and the information columns stay on the left while the timeline scrolls; the
  // information columns get a pane of their own (with its own scrollbar) so they never squeeze the timeline away.
  const hostW = ctx.hostWidth ?? host.clientWidth ?? 0;
  const pinned = ctx.pinNames !== false;
  const pane = paneWidths({ hostW, nameW: W.name, detailW, axisW: axis.width, infoPref: ctx.infoW ?? null, pinNames: pinned });
  const nameW = pane.nameW;
  const infoW = pane.infoW;
  const leftW = nameW + infoW;
  const infoMax = Math.max(0, detailW - infoW);
  let infoX = clampScroll(keep?.info ?? ctx.infoX ?? 0, infoMax);
  const totalW = leftW + axis.width;
  const bodyH = Math.max(1, tasks.length) * ROW;
  const byId = new Map(tasks.map((t) => [t.id, t]));

  const scroller = html("div", `epq-chart${pane.pinned ? " is-pinned" : ""}${ctx.pan !== false ? " is-pannable" : ""}`, host);
  scroller.style.fontSize = `${px}px`;
  if (ctx.scrollerMax > 0) scroller.style.maxHeight = `${ctx.scrollerMax}px`;
  const inner = html("div", "epq-inner", scroller);
  inner.style.width = `${totalW}px`;
  inner.style.setProperty("--epq-info-x", `${infoX}px`);
  inner.style.setProperty("--epq-name-w", `${nameW}px`);

  // ---- header ----
  const arrow = (id) => (ctx.sort?.id === id ? (ctx.sort.dir === "desc" ? " ▼" : " ▲") : "");
  const head = html("div", "epq-head", inner);
  head.style.height = `${HEAD_H}px`;
  const nh = html("div", "epq-nh epq-hcell", head, `${tr("col.name")}${arrow("name")}`);
  nh.style.width = `${nameW}px`;
  nh.classList.toggle("is-sorted", ctx.sort?.id === "name");
  if (ctx.onHeaderClick) {
    nh.classList.add("is-sortable");
    nh.addEventListener("click", (e) => { if (!e.target.closest(".epq-resize, .epq-hbtn")) ctx.onHeaderClick("name"); });
  }
  // One click hides the whole table (only names stay) or brings it back.
  if (ctx.onTableToggle && ctx.tableState) {
    const st = ctx.tableState; // "hide": columns shown; "show": table hidden; "choose": no column chosen
    headerButton(nh, st === "hide" ? "hide" : "show", tr(`tip.tbl.${st}`), () => ctx.onTableToggle(), `epq-tbl-toggle is-${st}`);
  }
  addResizeGrip(nh, "name", nameW, WIDTH_LIMITS.name, ctx);
  const headCells = [];
  if (cols.length) {
    const dhw = html("div", "epq-dhw", head);
    dhw.style.width = `${infoW}px`;
    const dh = html("div", "epq-dh", dhw);
    dh.style.width = `${detailW}px`;
    for (const col of cols) {
      const c = html("div", "epq-hcell epq-hcol", dh, `${col.label}${arrow(col.id)}`);
      c.style.width = `${col.width}px`;
      c.dataset.col = col.id;
      c.classList.toggle("is-sorted", ctx.sort?.id === col.id);
      if (ctx.onHeaderClick) c.classList.add("is-sortable");
      c.addEventListener("contextmenu", (e) => {
        if (!ctx.onHeaderMenu) return;
        e.preventDefault();
        ctx.onHeaderMenu(e, col);
      });
      if (ctx.onHideColumn) headerButton(c, "eyeOff", tr("tip.hideCol", { label: col.label }), () => ctx.onHideColumn(col.id), "epq-col-hide");
      addResizeGrip(c, col.id, col.width, WIDTH_LIMITS.column, ctx);
      headCells.push({ id: col.id, el: c });
    }
  }
  enableHeaderDrag(inner, headCells, ctx, HEAD_H + bodyH);

  const ch = html("div", "epq-ch", head);
  ch.style.width = `${axis.width}px`;
  const hs = svg("svg", { width: axis.width, height: HEAD_H, class: "epq-hsvg" }, ch);
  const tier = HEAD_H / 2;

  // Saturday, Sunday and holiday columns (Enhanced), or the original weekend shading.
  const days = ctx.shadeDays ? daySpans(axis, { ...ctx.shadeDays, holidays: ctx.holidays }) : [];
  const dayKind = new Map(days.map((d) => [+d.date, d]));
  for (const d of days) {
    const r = svg("rect", { x: d.x, y: tier, width: d.w, height: tier, class: `epq-hday epq-day-${d.kind}` }, hs);
    if (d.name) svg("title", {}, r).textContent = `${fmtDate(d.date, "mdw")} ${d.name}`;
  }

  // Hour scale: non-working time in the time row too, so the header reads like the body.
  if (hour) for (const o of axis.offSpans) svg("rect", { x: o.x, y: tier, width: o.w, height: tier, class: `epq-off epq-off-${o.kind}` }, hs);
  // Free time: a green strip along the bottom of the header (with the slot on hover) over the green body bands.
  const freeTitle = (f) => `${tr("free.label")} ${tr("free.line", { r: fmtTimeRange(f.a, f.b), d: durationText(f.b - f.a, tr) })}`;
  if (hour) for (const f of axis.freeSpans ?? []) svg("title", {}, svg("rect", { x: f.x, y: HEAD_H - 5, width: f.w, height: 5, class: "epq-free-mark" }, hs)).textContent = freeTitle(f);
  const hdr = headerShapes(axis, HEAD_H);
  for (const l of hdr.lines) svg("line", { x1: l.x1, x2: l.x2, y1: l.y1, y2: l.y2, class: `epq-hline${l.day ? " epq-hdaysep" : ""}${l.minor ? " is-minor" : ""}${l.tick ? " is-tick" : ""}` }, hs);
  for (const t of hdr.texts) {
    // Hour scale: each date label takes the colour of its day (Saturday blue, Sunday and holidays red).
    if (hour && t.top && t.date) {
      const kind = dayKind.get(+t.date)?.kind ?? (t.date.getUTCDay() === 0 ? "sunday" : t.date.getUTCDay() === 6 ? "saturday" : "");
      const g = svg("g", { class: `epq-hdaytext${kind ? ` is-${kind}` : ""}` }, hs);
      svg("text", { x: t.x, y: t.y, class: "epq-htext epq-htop" }, g).textContent = t.text;
      const hol = dayKind.get(+t.date);
      svg("title", {}, g).textContent = `${fmtDate(t.date, "ymdw")}${hol?.name ? ` ${hol.name}` : ""}`;
      continue;
    }
    // Day scale: the date over its weekday ("17" / "木"), Saturday blue, Sunday and holidays red.
    if (scale === "day" && !t.top && axis.ppd >= 18) {
      const cell = axis.bottom.find((b) => Math.abs((b.from + b.to) / 2 - t.x) < 0.5);
      if (cell) {
        const kind = dayKind.get(+cell.date)?.kind ?? (cell.date.getUTCDay() === 0 ? "sunday" : cell.date.getUTCDay() === 6 ? "saturday" : "");
        const g = svg("g", { class: `epq-hdaytext${kind ? ` is-${kind}` : ""}` }, hs);
        svg("text", { x: t.x, y: tier + tier * 0.34, "text-anchor": "middle", class: "epq-htext" }, g).textContent = t.text;
        svg("text", { x: t.x, y: tier + tier * 0.76, "text-anchor": "middle", class: "epq-htext epq-hwd" }, g).textContent = weekdayName(cell.date);
        const hol = dayKind.get(+cell.date);
        svg("title", {}, g).textContent = `${fmtDate(cell.date, "ymdw")}${hol?.name ? ` ${hol.name}` : ""}`;
        continue;
      }
    }
    const attrs = { x: t.x, y: t.y, class: `epq-htext${t.top ? " epq-htop" : ""}${t.edge ? ` is-${t.edge}` : ""}` };
    if (t.anchor === "middle" || t.anchor === "end") attrs["text-anchor"] = t.anchor;
    svg("text", attrs, hs).textContent = t.text;
  }
  // Enhanced: the cut-out empty stretch, with how long ago the schedule ended (or how long until it starts).
  if (axis.gap) {
    const g = axis.gap;
    const hg = svg("g", { class: "epq-gap-head" }, hs);
    svg("rect", { x: g.x, y: 0, width: g.w, height: HEAD_H, class: "epq-gap-band" }, hg);
    svg("path", { d: zigzagPath(g.x + 2, 0, HEAD_H), class: "epq-gap-cut" }, hg);
    svg("path", { d: zigzagPath(g.x + g.w - 2, 0, HEAD_H), class: "epq-gap-cut" }, hg);
    svg("text", { x: g.x + g.w / 2, y: tier * 0.55, "text-anchor": "middle", class: "epq-htext epq-gap-dur" }, hg).textContent = gapText.dur;
    svg("text", { x: g.x + g.w / 2, y: tier + tier * 0.55, "text-anchor": "middle", class: "epq-htext epq-gap-word" }, hg).textContent = gapText.head;
    svg("title", {}, hg).textContent = `${gapText.body}\n${gapText.tip}`;
  }
  svg("path", { d: `M${axis.todayX - 6},${HEAD_H} L${axis.todayX + 6},${HEAD_H} L${axis.todayX},${HEAD_H - 9} Z`, class: "epq-today-mark" }, hs);
  const markers = markerShapes(axis, opts);
  for (const m of markers) svg("path", { d: `M${m.x},${HEAD_H - 11} L${m.x + 5},${HEAD_H - 6} L${m.x},${HEAD_H - 1} L${m.x - 5},${HEAD_H - 6} Z`, class: "epq-marker-mark" }, hs);

  // ---- body: table rows (HTML) ----
  const body = html("div", "epq-body", inner);
  body.style.height = `${bodyH}px`;
  const select = (id) => {
    for (const el of body.querySelectorAll(".epq-row.is-selected")) el.classList.remove("is-selected");
    if (id) body.querySelector(`.epq-row[data-task="${CSS.escape(id)}"]`)?.classList.add("is-selected");
    ctx.onSelect?.(id);
  };
  tasks.forEach((t, i) => {
    const row = html("div", "epq-row", body);
    row.style.height = `${ROW}px`;
    row.style.top = `${i * ROW}px`;
    row.dataset.task = t.id;
    if (ctx.selectedId === t.id) row.classList.add("is-selected");
    // Name colouring: "tree" gives every branch its own family colour and shows status as a dot; "status" colours the
    // text by status; "none" leaves it plain.
    const status = taskStatus(t, today, now);
    const mode_ = opts.nameColors ?? "tree";
    const nc = html("div", `epq-nc${mode_ === "status" ? ` epq-st-${status}` : ""}`, row);
    nc.style.width = `${nameW}px`;
    nc.dataset.task = t.id;
    nc.style.paddingLeft = `${10 + (t.depth ?? 0) * 18}px`;
    if (ctx.onRowDrop !== undefined) {
      const grip = html("span", `epq-rowgrip${ctx.onRowDrop ? "" : " is-off"}`, nc, "⠿");
      grip.title = ctx.onRowDrop ? tr("tip.dragRow") : ctx.rowDragHint ?? "";
      if (ctx.onRowDrop) enableRowDrag(grip, t, i, body, scroller, tasks.length, ROW, ctx);
    }
    const chev = html("span", "epq-chev", nc, t.hasChildren ? (collapsed.has(t.id) ? "▸" : "▾") : "");
    if (mode_ === "tree") html("span", `epq-sdot epq-st-${status}`, nc).title = statusTitle(status);
    const nm = html("span", "epq-nname", nc, t.name);
    const tint = mode_ === "tree" ? ctx.nameColors?.get(t.id) : null;
    if (tint) nm.style.color = tint;
    if (t.hasChildren) {
      nc.classList.add("has-children");
      chev.classList.add("is-toggle");
      chev.addEventListener("click", (e) => { e.stopPropagation(); ctx.onToggle?.(t.id); });
    }
    nc.addEventListener("click", (e) => {
      if (e.target.closest(".epq-rename, .epq-rowgrip")) return;
      // Without inline editing, a click on a parent's row still folds it, as in the original.
      if (!ctx.onRename && t.hasChildren) { ctx.onToggle?.(t.id); return; }
      select(t.id);
    });
    nc.addEventListener("dblclick", (e) => {
      if (e.target.closest(".epq-rename, .epq-rowgrip, .epq-chev")) return;
      if (ctx.onRename) startRename(nm, t, ctx);
      else if (!t.hasChildren || e.target === nm) ctx.onActivate?.(t.id);
    });
    if (ctx.onContextMenu) nc.addEventListener("contextmenu", (e) => { if (e.target.closest(".epq-rename")) return; e.preventDefault(); select(t.id); ctx.onContextMenu(e, t.id); });
    if (cols.length) {
      const dcw = html("div", "epq-dcw", row);
      dcw.style.width = `${infoW}px`;
      const dc = html("div", "epq-dc", dcw);
      dc.style.width = `${detailW}px`;
      for (const col of cols) {
        const extra = col.cls ? ` ${col.cls(t, env)}` : "";
        const c = html("div", `epq-cell${extra}`, dc);
        c.style.width = `${col.width}px`;
        html("span", "epq-ct", c, cellText(col, t, env));
      }
      if (ctx.onContextMenu) dc.addEventListener("contextmenu", (e) => { e.preventDefault(); select(t.id); ctx.onContextMenu(e, t.id); });
      dc.addEventListener("click", () => select(t.id));
    }
  });

  // ---- body: timeline (one SVG) ----
  const bs = svg("svg", { width: axis.width, height: bodyH, class: "epq-bsvg" }, body);
  bs.style.left = `${leftW}px`;
  const defs = svg("defs", {}, bs);
  const pat = svg("pattern", { id: patternId, patternUnits: "userSpaceOnUse", width: 8, height: 8, patternTransform: "rotate(45)" }, defs);
  svg("rect", { width: 3.5, height: 8, class: "epq-stripe" }, pat);
  const bars = bodyBars(tasks, axis, mode, opts, today, { rowH: ROW, barTop, radius: ctx.barRadius, planH: ctx.planH, actualH: ctx.actualH, gap: ctx.barGap, now });

  if (ctx.shadeDays) {
    for (const d of days) svg("rect", { x: d.x, y: 0, width: d.w, height: bodyH, class: `epq-day epq-day-${d.kind}` }, bs);
  } else {
    for (const w of weekendSpans(axis, opts)) svg("rect", { x: w.x, y: 0, width: w.w, height: bodyH, class: "epq-weekend" }, bs);
  }
  if (hour) for (const o of axis.offSpans) svg("rect", { x: o.x, y: 0, width: o.w, height: bodyH, class: `epq-off epq-off-${o.kind}` }, bs);
  if (hour) for (const f of axis.freeSpans ?? []) svg("rect", { x: f.x, y: 0, width: f.w, height: bodyH, class: "epq-free" }, bs);
  for (const b of axis.bottom) svg("line", { x1: b.to, x2: b.to, y1: 0, y2: bodyH, class: b.minor ? "epq-grid is-minor" : "epq-grid" }, bs);
  if (hour) {
    // A clear line between days, and a seam wherever hidden time was cut out of the axis.
    for (const d of axis.top) if (d.from > 0) svg("line", { x1: d.from, x2: d.from, y1: 0, y2: bodyH, class: "epq-daysep" }, bs);
    for (const sm of axis.seams) {
      const g = svg("g", { class: `epq-seam epq-seam-${sm.kind}` }, bs);
      svg("rect", { x: sm.x - 2, y: 0, width: 4, height: bodyH, class: "epq-seam-hit" }, g);
      svg("line", { x1: sm.x - 1.5, x2: sm.x - 1.5, y1: 0, y2: bodyH }, g);
      svg("line", { x1: sm.x + 1.5, x2: sm.x + 1.5, y1: 0, y2: bodyH }, g);
      svg("title", {}, g).textContent = `${fmtTimeRange(sm.from, sm.to)} (${tr("tm.hide")})`;
    }
  }
  if (axis.gap) {
    const g = axis.gap;
    const bg = svg("g", { class: "epq-gap" }, bs);
    svg("rect", { x: g.x, y: 0, width: g.w, height: bodyH, class: "epq-gap-band" }, bg);
    svg("path", { d: zigzagPath(g.x + 2, 0, bodyH), class: "epq-gap-cut" }, bg);
    svg("path", { d: zigzagPath(g.x + g.w - 2, 0, bodyH), class: "epq-gap-cut" }, bg);
  }
  tasks.forEach((t, i) => {
    const y = i * ROW;
    if (ctx.selectedId === t.id) svg("rect", { x: 0, y, width: axis.width, height: ROW, class: "epq-rowsel" }, bs);
    svg("rect", { x: 0, y, width: axis.width, height: ROW, class: "epq-rowhit", "data-task": t.id }, bs);
    svg("line", { x1: 0, x2: axis.width, y1: y + ROW, y2: y + ROW, class: "epq-grid" }, bs);
  });
  // Free time: "Free" and its length at the top of each green band, where it fits (no task is in a free slot).
  if (hour) {
    for (const f of axis.freeSpans ?? []) {
      const d = durationText(f.b - f.a, tr);
      const textW = (x) => [...x].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 11 : 6.5), 0);
      if (f.w < Math.max(textW(tr("free.label")), textW(d)) + 8 || bodyH < 30) continue;
      const g = svg("g", { class: "epq-free-label" }, bs);
      svg("text", { x: f.x + f.w / 2, y: 12, "text-anchor": "middle" }, g).textContent = tr("free.label");
      svg("text", { x: f.x + f.w / 2, y: 25, "text-anchor": "middle" }, g).textContent = d;
    }
  }
  // Holiday names, running down from the top of the day columns (day scale only).
  if (ctx.holidayNames && scale === "day") {
    for (const d of days) {
      if (!d.name) continue;
      const room = Math.max(0, Math.floor((bodyH - 8) / 11));
      if (room < 2) continue;
      const text = d.name.length > room ? `${d.name.slice(0, room - 1)}…` : d.name;
      svg("text", { transform: `translate(${d.x + d.w / 2 - 4} 4) rotate(90)`, class: `epq-holiday-text epq-day-${d.kind}` }, bs).textContent = text;
    }
  }

  for (const b of bars) {
    const { rect, place } = drawBar(bs, b, b.row * ROW, { patternId, hatch: opts.hatch });
    const task = byId.get(b.id);
    if (rect && task) enableBarDrag(rect, b, place, task, axis, host, ctx);
  }
  inkBars(bs);

  // Bars and empty timeline: click selects, double-click opens the quick editor, right-click the menu.
  const taskAt = (e) => e.target.closest?.("[data-task]")?.getAttribute("data-task");
  bs.addEventListener("click", (e) => { const id = taskAt(e); if (id) select(id); });
  bs.addEventListener("dblclick", (e) => { const id = taskAt(e); if (id && ctx.onBarOpen) { e.preventDefault(); ctx.onBarOpen(id, e); } });
  if (ctx.onContextMenu) bs.addEventListener("contextmenu", (e) => { const id = taskAt(e); if (!id) return; e.preventDefault(); select(id); ctx.onContextMenu(e, id); });

  // Tag labels: a small icon and the task's tags just beyond its bars; quiet on purpose, the tooltip has the full list.
  if (opts.tagLabels !== false) {
    const scheme = ctx.scheme ?? "dark";
    const labels = tagLabels(tasks, bars, axis, (t, size) => measure(t, size, false));
    tasks.forEach((t, i) => {
      const lab = labels.get(t.id);
      if (!lab) return;
      const g = svg("g", { class: "epq-tag", "data-task": t.id, transform: `translate(${lab.x} ${i * ROW + ROW / 2 - 6})` }, bs);
      svg("path", { d: TAG_ICON_D, class: "epq-tag-icon" }, g).style.fill = tagColor(t.tags[0], scheme);
      svg("text", { x: 13, y: 9.5, class: "epq-tag-text" }, g).textContent = lab.text;
    });
  }

  // Marker lines: a dashed line the full height of the chart with its label running down beside it.
  for (const m of markers) {
    const line = svg("line", { x1: m.x, x2: m.x, y1: 0, y2: bodyH, class: "epq-marker" }, bs);
    if (m.label) {
      svg("title", {}, line).textContent = m.label;
      const room = Math.max(0, Math.floor((bodyH - 12) / 6.5));
      const text = m.label.length > room ? `${m.label.slice(0, Math.max(0, room - 1))}…` : m.label;
      if (room > 0) svg("text", { transform: `translate(${m.x + 3} 6) rotate(90)`, class: "epq-marker-text" }, bs).textContent = text;
    }
  }

  // The sentence down the cut-out band, over the row lines (cut short when the chart is not tall enough).
  if (axis.gap) {
    const g = axis.gap;
    const room = Math.max(0, Math.floor((bodyH - 16) / 12));
    const chars = [...gapText.body];
    const text = chars.length > room ? `${chars.slice(0, Math.max(0, room - 1)).join("")}…` : gapText.body;
    if (room > 3) {
      const el = svg("text", { transform: `translate(${g.x + g.w / 2 - 5} 10) rotate(90)`, class: "epq-gap-text" }, bs);
      el.textContent = text;
      svg("title", {}, el).textContent = `${gapText.body}\n${gapText.tip}`;
    }
  }

  // Today line: same axis as the bars, drawn last so it is always on top.
  svg("line", { x1: axis.todayX, x2: axis.todayX, y1: 0, y2: bodyH, class: "epq-today" }, bs);
  svg("line", { x1: axis.todayX, x2: axis.todayX, y1: HEAD_H - 9, y2: HEAD_H, class: "epq-today" }, hs);

  // ---- scrolling (Enhanced) ----
  // The timeline's position is scroller.scrollLeft; with the left panes pinned, scrollLeft 0 shows the axis from its
  // start right beside them. `base` is where the timeline begins in the scroller's coordinates when nothing is pinned.
  const base = pane.pinned ? 0 : leftW;
  const timelineView = () => Math.max(1, (scroller.clientWidth || hostW || 800) - (pane.pinned ? leftW : 0));
  const disposers = [];
  const win = host.ownerDocument.defaultView ?? window;
  const doc = host.ownerDocument;
  const leftTime = () => axis.time?.(scroller.scrollLeft - base);
  const report = () => ctx.onScroll?.(scroller.scrollLeft, scroller.scrollTop, infoX, leftTime());

  // Horizontal scrollbars of our own: always visible when there is something to scroll (overlay scrollbars and
  // theme colours can hide the native ones), right under the last row, one per pane.
  const hbar = html("div", `epq-hbar${ctx.alwaysHBar === false ? " is-autohide" : ""}`, host);
  const makeTrack = (cls, get, set) => {
    const track = html("div", `epq-htrack ${cls}`, hbar);
    const thumb = html("div", "epq-hthumb", track);
    let geo = null;
    const update = () => {
      const g = get();
      geo = g.track > 0 ? thumbGeometry(g.track, g.view, g.content, g.pos) : null;
      track.style.left = `${g.left}px`;
      track.style.width = `${Math.max(0, g.track)}px`;
      track.classList.toggle("is-idle", !geo);
      if (geo) { thumb.style.width = `${geo.size}px`; thumb.style.transform = `translateX(${geo.offset}px)`; }
      return !!geo;
    };
    thumb.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !geo) return;
      e.preventDefault();
      e.stopPropagation();
      const x0 = e.clientX;
      const o0 = geo.offset;
      const g0 = { ...geo, track: get().track };
      thumb.classList.add("is-dragging");
      doc.body.classList.add("epq-hscrolling");
      const move = (ev) => set(posFromThumb(o0 + ev.clientX - x0, g0.track, g0.size, g0.max));
      const up = () => {
        doc.removeEventListener("pointermove", move);
        doc.removeEventListener("pointerup", up);
        doc.removeEventListener("pointercancel", up);
        thumb.classList.remove("is-dragging");
        doc.body.classList.remove("epq-hscrolling");
      };
      doc.addEventListener("pointermove", move);
      doc.addEventListener("pointerup", up);
      doc.addEventListener("pointercancel", up);
    });
    // A click on the track pages towards the click.
    track.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !geo || e.target === thumb) return;
      e.preventDefault();
      const r = track.getBoundingClientRect();
      const g = get();
      const dir = e.clientX - r.left < geo.offset ? -1 : 1;
      set(g.pos + dir * g.view * 0.9);
    });
    return { track, update };
  };
  const setInfo = (v) => {
    const nx = clampScroll(v, infoMax);
    if (nx === infoX) return;
    infoX = nx;
    inner.style.setProperty("--epq-info-x", `${infoX}px`);
    info?.update();
    report();
  };
  const vbarW = () => Math.max(0, scroller.offsetWidth - scroller.clientWidth);
  const info = pane.pinned && infoMax > 0
    ? makeTrack("is-info", () => ({ left: nameW, track: infoW, view: infoW, content: detailW, pos: infoX }), setInfo)
    : null;
  const time = makeTrack("is-time", () => {
    const left = pane.pinned ? leftW : 0;
    // not laid out yet (drawn before it is put in the note): go by the expected width, so the bar doesn't come later
    const view = (scroller.clientWidth || hostW) - left;
    const content = (scroller.clientWidth ? scroller.scrollWidth : totalW) - left;
    return { left, track: view, view, content, pos: scroller.scrollLeft };
  }, (v) => { scroller.scrollLeft = v; });
  const syncBars = () => {
    const a = info ? info.update() : false;
    const b = time.update();
    hbar.style.paddingRight = `${vbarW()}px`;
    hbar.classList.toggle("is-empty", !a && !b);
  };

  // Drag the border between the information pane and the timeline to widen or narrow the pane.
  let split = null;
  if (pane.pinned && detailW > 0 && ctx.onInfoResize) {
    split = html("div", "epq-split", host);
    split.title = tr("tip.split");
    split.addEventListener("dblclick", (e) => { e.preventDefault(); ctx.onInfoResize(null, true); });
    split.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const x0 = e.clientX;
      let last = infoW;
      let frame = 0;
      let moved = false;
      split.classList.add("is-dragging");
      doc.body.classList.add("epq-resizing");
      const move = (ev) => {
        if (!moved && Math.abs(ev.clientX - x0) < 3) return;
        moved = true;
        last = Math.max(0, Math.round(infoW + ev.clientX - x0));
        if (!frame) frame = requestAnimationFrame(() => { frame = 0; ctx.onInfoResize(last, false); });
      };
      const up = () => {
        doc.removeEventListener("pointermove", move);
        doc.removeEventListener("pointerup", up);
        doc.removeEventListener("pointercancel", up);
        doc.body.classList.remove("epq-resizing");
        split?.classList.remove("is-dragging");
        cancelAnimationFrame(frame);
        if (moved) ctx.onInfoResize(last, true);
      };
      doc.addEventListener("pointermove", move);
      doc.addEventListener("pointerup", up);
      doc.addEventListener("pointercancel", up);
    });
  }
  const placeSplit = () => {
    if (!split) return;
    split.style.left = `${leftW - 3}px`;
    split.style.height = `${scroller.clientHeight}px`;
  };

  // Wheel: a sideways wheel (touchpad swipe, Shift+wheel) moves the timeline, or the information pane when the
  // pointer is over it. A plain wheel scrolls the rows, then the note; but when the rows have nothing to scroll, it
  // moves the timeline (or the information pane) sideways until an end is reached (ctx.wheelSideways).
  scroller.addEventListener("wheel", (e) => {
    let d = wheelDelta(e, { shiftWheel: ctx.shiftWheel !== false });
    const overInfo = !!(info && e.target.closest?.(".epq-dhw, .epq-dcw"));
    if (!isSideways(d)) {
      const canY = scroller.scrollHeight - scroller.clientHeight > 1;
      const side = overInfo
        ? plainWheelSideways(d, e, { canY, x: infoX, max: infoMax, enabled: ctx.wheelSideways !== false })
        : plainWheelSideways(d, e, { canY, x: scroller.scrollLeft, max: scroller.scrollWidth - scroller.clientWidth, enabled: ctx.wheelSideways !== false });
      if (!side) return;
      d = side;
    }
    if (overInfo) {
      e.preventDefault();
      setInfo(infoX + d.dx);
      return;
    }
    const max = scroller.scrollWidth - scroller.clientWidth;
    if (max <= 0) return;
    e.preventDefault();
    scroller.scrollLeft = clampScroll(scroller.scrollLeft + d.dx, max);
  }, { passive: false });

  // Drag the empty timeline (or its header) to pan, like a CAD view. Bars keep their own drag (move, resize), and
  // a press that doesn't move stays a click.
  if (ctx.pan !== false) {
    scroller.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      // empty timeline = the row hit areas (they select on click) but not bars, tags or handles
      if (!t.closest?.(".epq-bsvg, .epq-ch") || t.closest("[data-task]:not(.epq-rowhit), .epq-resize, button, input")) return;
      const x0 = e.clientX, y0 = e.clientY;
      const l0 = scroller.scrollLeft, t0 = scroller.scrollTop;
      const vertical = scroller.scrollHeight > scroller.clientHeight + 1;
      let active = false;
      const move = (ev) => {
        const dx = ev.clientX - x0, dy = ev.clientY - y0;
        if (!active) {
          if (Math.hypot(dx, dy) < 4) return;
          active = true;
          doc.body.classList.add("epq-panning");
          scroller.classList.add("is-panning");
        }
        ev.preventDefault();
        scroller.scrollLeft = l0 - dx;
        if (vertical && e.pointerType !== "touch") scroller.scrollTop = t0 - dy;
      };
      const up = () => {
        doc.removeEventListener("pointermove", move);
        doc.removeEventListener("pointerup", up);
        doc.removeEventListener("pointercancel", up);
        doc.body.classList.remove("epq-panning");
        scroller.classList.remove("is-panning");
        if (!active) return;
        // the click that ends a pan selects nothing
        const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
        scroller.addEventListener("click", swallow, { capture: true, once: true });
        setTimeout(() => scroller.removeEventListener("click", swallow, { capture: true }), 0);
      };
      doc.addEventListener("pointermove", move);
      doc.addEventListener("pointerup", up);
      doc.addEventListener("pointercancel", up);
    });
  }

  // Where to start: as it was; else around a given moment (a new scale keeps the same dates in view); else today
  // in the middle (the hour scale: the first task, when "now" is on another day).
  // Obsidian takes what is scrolled out of sight out of the page and puts the same elements back later. Without a
  // layout there is no size to go by, and the scroll positions are lost: `away` until it is back, then restore `last`.
  let away = !host.clientWidth;
  let last = null;
  const remember = () => { last = { left: scroller.scrollLeft, top: scroller.scrollTop }; };
  const apply = () => {
    if (keep) {
      scroller.scrollLeft = Number.isFinite(keep.t) ? Math.round(axis.x(keep.t) + base) : keep.left;
      scroller.scrollTop = keep.top;
    } else {
      const view = timelineView();
      let want;
      if (ctx.centerTime != null) want = axis.x(ctx.centerTime) - view / 2;
      else if (hour && !axis.nowInside && bars.length) want = Math.min(...bars.map((b) => b.x)) - 40;
      else want = axis.todayX - view * 0.5;
      want += base;
      scroller.scrollLeft = !pane.pinned && want < leftW / 2 ? 0 : Math.max(0, want);
      scroller.scrollTop = keepTop;
    }
    if (host.clientWidth) remember();
    syncBars();
    placeSplit();
  };
  apply();
  const raf = requestAnimationFrame(apply);
  disposers.push(() => cancelAnimationFrame(raf));
  let frame = 0;
  scroller.addEventListener("scroll", () => {
    if (away || !host.clientWidth) return; // the reset that comes with leaving the page
    remember();
    time.update();
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; report(); });
  }, { passive: true });
  disposers.push(() => cancelAnimationFrame(frame));

  // The note got wider or narrower (window, sidebar, full screen): the panes may need new widths.
  if (win.ResizeObserver) {
    let lastW = hostW;
    const ro = new win.ResizeObserver(() => {
      const w = host.clientWidth;
      if (!w) { away = true; return; }
      if (away) {
        away = false;
        if (last) { scroller.scrollLeft = last.left; scroller.scrollTop = last.top; }
        else apply();
      }
      syncBars();
      placeSplit();
      if (Math.abs(w - lastW) > 1) { lastW = w; ctx.onWidthChange?.(w); }
    });
    ro.observe(host);
    ro.observe(scroller);
    disposers.push(() => ro.disconnect());
  }
  host.__epqAxis = axis;
  host.__epqBase = base;
  host.__epqDispose = () => { for (const f of disposers.splice(0)) f(); host.__epqDispose = null; };
  return { scroller, axis, detailW: infoW, fullDetailW: detailW, nameW, leftW, rowH: ROW, pinned: pane.pinned, hostW, timelineView, infoX: () => infoX, leftTime, dispose: host.__epqDispose };
}
