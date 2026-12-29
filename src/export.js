// Static (non-interactive) renderings of the chart: one standalone SVG per printed page, one SVG/PNG for
// image export, and CSV. Pure string building with no DOM, so it runs under Node tests.
//
// The whole chart is laid out here (no scrolling, no viewport), using the same axis and bar geometry as the
// live chart (see timeline.js), so what you print is what you see.
import { makeAxis, gapLabels, zigzagPath, headerShapes, bodyBars, taskStatus, markerDates, markerShapes, weekendSpans, tagLabels, tagColor, TAG_ICON_D, ALERT_ICON_D, DAY } from "./timeline.js";
import { cellText, columnWidths } from "./columns.js";
import { nameColors } from "./tree-colors.js";
import { BAR_COLORS } from "./themes.js";
import { inkOn, INK_DARK, INK_LIGHT } from "./lanes.js";
import { t as tr, fmtDate, scaleName } from "./i18n.js";

export const FONT = "Inter, 'Segoe UI', system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif";
export const PAD = 8;

export const THEMES = {
  dark: {
    bg: "#1d2021", fg: "#fbf1c7", muted: "#d5c4a1", line: "#7c6f64", lineAlpha: 0.5, headBg: "#504945",
    ...BAR_COLORS, accent: "#fabd2f", edge: { start: "#8ab4ff", end: "#ff8a80" },
    status: { idle: "#d5c4a1", progress: "#fabd2f", overdue: "#ff6b5a", done: "#b8e04a", late: "#ffa040" },
  },
  light: {
    bg: "#ffffff", fg: "#282828", muted: "#504945", line: "#a89984", lineAlpha: 0.65, headBg: "#ebdbb2",
    ...BAR_COLORS, accent: "#b57614", edge: { start: "#1d4ed8", end: "#c81e1e" },
    status: { idle: "#504945", progress: "#b57614", overdue: "#cc241d", done: "#5f7a0a", late: "#af3a03" },
  },
};

const n = (v) => Math.round(v * 100) / 100;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
// Strip characters XML cannot hold, then escape.
const esc = (s) =>
  String(s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Text width. The plugin passes a real canvas measurement; this rough estimate keeps Node tests simple.
export const estimate = (text, px, bold) => String(text).length * px * (bold ? 0.6 : 0.54);

// Longest prefix of `text` that fits `maxW`, with an ellipsis if cut.
export function fitText(text, maxW, px, bold, measure = estimate) {
  text = String(text);
  if (maxW <= 0) return "";
  if (measure(text, px, bold) <= maxW) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (measure(text.slice(0, mid) + "\u2026", px, bold) <= maxW) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? text.slice(0, lo).trimEnd() + "\u2026" : "\u2026";
}

export const longDate = (d) => fmtDate(d, "ymd");

// ---- Layout ----------------------------------------------------------------------------------

// Works out every size once: row height, column widths, the axis and the bars.
// density "screen" matches the on-screen chart; "print" is more compact.
// fit = { width, minTimeline } squeezes the timeline so the whole chart is about `width` px wide.
export function layoutChart({ tasks, collapsed = new Set(), columns, scale, mode, opts, today, now = today, density = "screen", fit = null, measure = estimate, widths = {}, allTasks = null, colorSeed = "", sizes = null }) {
  const print = density === "print";
  const rowH = print ? 30 : 40;
  const barTop = print ? 6 : 7;
  const headH = print ? 48 : 56;
  const px = print ? 12 : 13;
  const env = { today, now };

  // Same widths as on screen: fit the text, unless a column was dragged to a size.
  const W = columnWidths({ tasks, columns, measure, env, px, manual: widths, headPad: 22 });
  const nameW = W.name;
  let x = nameW;
  const cols = columns.map((col) => {
    const w = W.cols.get(col.id);
    const c = { col, x, w };
    x += w;
    return c;
  });
  const tableTotal = x; // name + detail columns

  let axis = makeAxis(tasks, today, scale, opts.padding, undefined, markerDates(opts), opts.time, !!opts.collapseGap);
  if (fit) {
    const target = Math.max(fit.minTimeline ?? 360, fit.width - tableTotal);
    if (axis.scale === "hour") {
      // the hour scale's override is pixels per hour; the axis (and its labels) are laid out again at that size
      const pph = Math.min(axis.pph, (axis.pph * target) / Math.max(1, axis.width));
      if (pph < axis.pph - 1e-9) axis = makeAxis(tasks, today, scale, opts.padding, pph, markerDates(opts), opts.time, !!opts.collapseGap);
    } else {
      // a cut-out empty stretch keeps its fixed width (and if the squeeze makes it too short to cut, it is drawn again)
      const span = axis.spanDays;
      let ppd = Math.min(axis.ppd, (axis.gap ? Math.max(60, target - axis.gap.w) : target) / span);
      if (ppd < axis.ppd - 1e-9) {
        const had = !!axis.gap;
        axis = makeAxis(tasks, today, scale, opts.padding, ppd, markerDates(opts), opts.time, !!opts.collapseGap);
        if (had && !axis.gap) {
          ppd = Math.min(ppd, target / axis.spanDays);
          axis = makeAxis(tasks, today, scale, opts.padding, ppd, markerDates(opts), opts.time, !!opts.collapseGap);
        }
      }
    }
  }
  // Enhanced: the bar heights from the settings, to the scale of this layout's rows.
  const k = sizes ? rowH / sizes.rowH : 1;
  const heights = sizes ? { barH: sizes.barH * k, planH: sizes.planH * k, actualH: sizes.actualH * k, gap: sizes.barGap * k } : {};
  const bars = bodyBars(tasks, axis, mode, opts, today, { rowH, barTop, now, ...heights });
  const tags = opts.tagLabels === false ? new Map() : tagLabels(tasks, bars, axis, (t, size) => measure(t, size, false), px - 3);
  return { tasks, allTasks: allTasks ?? tasks, colorSeed, collapsed, cols, nameW, tableTotal, axis, bars, tags, rowH, headH, barTop, px, width: tableTotal + axis.width, scale, mode, opts, today, now, env, density };
}

// ---- Legend ----------------------------------------------------------------------------------

function legendItems(model) {
  const items = [
    { kind: "plan", text: tr("lg.planned") },
    { kind: "actual", text: tr("lg.actual") },
  ];
  if (model.opts.progress) items.push({ kind: "progress", text: tr("lg.progress") });
  items.push({ kind: "delay", text: tr("lg.delay") }, { kind: "overdue", text: tr("lg.overdue") });
  items.push({ kind: "today", text: tr("lg.today") });
  if (model.opts.markers?.length) items.push({ kind: "marker", text: tr("lg.markerShort") });
  items.push(
    { kind: "dot", status: "idle", text: tr("st.idle") },
    { kind: "dot", status: "progress", text: tr("st.progress") },
    { kind: "dot", status: "overdue", text: tr("st.overdue") },
    { kind: "dot", status: "done", text: tr("st.done") },
    { kind: "dot", status: "late", text: tr("st.late") },
  );
  return items;
}

const SWATCH_W = { plan: 26, actual: 26, progress: 26, delay: 12, overdue: 12, today: 2, marker: 2, dot: 9 };

// Flows the legend onto as many lines as needed for `width`.
export function legendLayout(model, width, measure = estimate) {
  const px = 11;
  const lineH = 18;
  const gap = 18;
  let x = 0;
  let y = 0;
  const placed = [];
  for (const it of legendItems(model)) {
    const w = SWATCH_W[it.kind] + 6 + Math.ceil(measure(it.text, px, false));
    if (x > 0 && x + w > width) { x = 0; y += lineH; }
    placed.push({ ...it, x, y, w });
    x += w + gap;
  }
  return { items: placed, h: y + lineH, px };
}

// ---- Pages -----------------------------------------------------------------------------------

const TITLE_H = 46;
const FOOTER_H = 18;

// Page content sizes in CSS px for the smaller of A4/Letter (h) and the larger (wMax), 10 mm margins.
const PAPER = {
  landscape: { h: 718, wMax: 1047, design: 1000 },
  portrait: { h: 980, wMax: 740, design: 720 },
};
export const printDesignWidth = (orientation) => (PAPER[orientation] ?? PAPER.landscape).design;

// Splits rows over pages so no row is cut and every page (header repeated) fits the paper.
// Rows are spread evenly, so the last page is never a stray row or two.
export function planPages(rowCount, { overhead, rowH, width, orientation }) {
  const paper = PAPER[orientation] ?? PAPER.landscape;
  const maxH = paper.h * Math.max(1, width / paper.wMax); // a wider chart is scaled down, so it may be taller
  const cap = Math.max(3, Math.floor((maxH - overhead) / rowH));
  const pages = Math.max(1, Math.ceil(rowCount / cap));
  const base = Math.floor(rowCount / pages);
  const extra = rowCount % pages; // the first `extra` pages take one more row
  const out = [];
  let at = 0;
  for (let p = 0; p < pages; p++) {
    const size = base + (p < extra ? 1 : 0);
    out.push([at, at + size]);
    at += size;
  }
  return out;
}

// ---- SVG -------------------------------------------------------------------------------------

// One bar with its progress, number and warning (the same parts as on screen, see drawBar in chart.js). What lies outside
// the axis is left out: here it would be drawn over the table.
function barSvg(b, y0, axisW, T, { hatch }) {
  const out = [];
  const y = y0 + b.y;
  const x = Math.max(0, b.x);
  const w = Math.min(axisW, b.x + b.w) - x;
  const col = b.color ? esc(b.color) : null;
  const lab = b.label;
  const text = (cx, cy, fill, halo = "") => `<text x="${n(cx)}" y="${n(cy)}" dy=".35em"${lab.inside ? ' text-anchor="middle"' : ""} font-size="${n(lab.px)}" font-weight="700" fill="${fill}"${halo}>${esc(lab.text)}</text>`;
  if (b.kind !== "note" && w > 0) {
    const geo = `x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(b.h)}" rx="${n(b.rx)}"`;
    const squeeze = b.squeezed ? ` stroke="${T.accent}" stroke-width="1.5" stroke-dasharray="3 2"` : "";
    // A task's own colour is mixed with white (actual) or black (progress) by laying it over them: image viewers don't
    // know color-mix().
    if (b.kind === "plan") out.push(`<rect ${geo} fill="${col ?? T.plan}"${squeeze}/>`);
    else if (col) out.push(`<rect ${geo} fill="#fff"/><rect ${geo} fill="${col}" fill-opacity=".45"${squeeze}/>`);
    else out.push(`<rect ${geo} fill="${T.actual}"${squeeze}/>`);
    if (hatch && b.kind === "actual") out.push(`<rect ${geo} fill="url(#${hatch})" fill-opacity=".3"/>`);
    const shown = lab?.inside && lab.x >= 0 && lab.x <= axisW;
    if (shown) out.push(text(lab.x, y0 + lab.y, col ? INK_DARK : inkOn(T.actual)));
    const doneW = b.fill > 0 ? Math.min(axisW, b.x + b.fill) - x : 0;
    if (doneW > 0) {
      const full = `x="${n(b.x - x)}" y="0" width="${n(b.w)}" height="${n(b.h)}" rx="${n(b.rx)}"`;
      out.push(`<svg x="${n(x)}" y="${n(y)}" width="${n(doneW)}" height="${n(b.h)}" overflow="hidden">`);
      out.push(col ? `<rect ${full} fill="#000"/><rect ${full} fill="${col}" fill-opacity=".6"/>` : `<rect ${full} fill="${T.progress}"/>`);
      if (shown) out.push(text(lab.x - x, lab.y - b.y, col ? INK_LIGHT : inkOn(T.progress, INK_LIGHT)));
      out.push(`</svg>`);
    }
    if (b.alert) out.push(`<rect ${geo} fill="none" stroke="${T[b.alert]}" stroke-width="2"/>`);
  }
  if (b.alert && b.iconX != null && w > 0) out.push(`<path transform="translate(${n(b.iconX)} ${n(y0 + b.iconY)})" d="${ALERT_ICON_D}" fill-rule="evenodd" fill="${T[b.alert]}" stroke="${T.bg}" stroke-width="2" stroke-linejoin="round" paint-order="stroke"/>`);
  if (lab && !lab.inside && lab.x >= 0 && lab.x <= axisW) out.push(text(lab.x, y0 + lab.y, T.fg, ` stroke="${T.bg}" stroke-width="3" stroke-linejoin="round" paint-order="stroke"`));
  return out.join("");
}

// One SVG for rows [rowStart, rowEnd) of the model.
export function renderSvg(model, o = {}) {
  const T = { ...(THEMES[o.theme] ?? THEMES.light), ...(o.colors ?? {}) }; // colors: the bar colours chosen in the settings
  const measure = o.measure ?? estimate;
  const { rowH, headH, px, axis, nameW, tableTotal, cols } = model;
  const tasks = model.tasks;
  const rowStart = o.rowStart ?? 0;
  const rowEnd = o.rowEnd ?? tasks.length;
  const uid = esc(o.uid ?? "g");
  const rows = Math.max(0, rowEnd - rowStart);
  const bodyH = rows * rowH;

  const W = model.width + PAD * 2;
  const hasTitle = !!(o.title || o.subtitle);
  const legend = o.legend ? legendLayout(model, W - PAD * 2, measure) : null;
  const footer = o.page && o.page.of > 1 ? FOOTER_H : 0;
  const y0 = PAD + (hasTitle ? TITLE_H : 0);
  const legendY = y0 + headH + bodyH + 12;
  const H = Math.ceil((legend ? legendY + legend.h : y0 + headH + bodyH) + footer + PAD);
  const tier = headH / 2;
  const tints = (model.opts.nameColors ?? "tree") === "tree" ? nameColors(model.allTasks, { scheme: o.theme === "light" ? "light" : "dark", seed: model.colorSeed }) : new Map();

  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}" font-size="${px}">`);
  if (model.opts.hatch) out.push(`<defs><pattern id="${uid}-hatch" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(45)"><rect width="3.5" height="8" fill="${esc(T.progress)}"/></pattern></defs>`);
  out.push(`<rect width="${W}" height="${H}" fill="${T.bg}"/>`);

  if (o.title) out.push(`<text x="${PAD}" y="${PAD + 16}" font-size="18" font-weight="700" fill="${T.fg}">${esc(fitText(o.title, W - PAD * 2, 18, true, measure))}</text>`);
  if (o.subtitle) out.push(`<text x="${PAD}" y="${PAD + 34}" font-size="11" fill="${T.muted}">${esc(fitText(o.subtitle, W - PAD * 2, 11, false, measure))}</text>`);

  out.push(`<g transform="translate(${PAD} ${y0})">`);

  // header band
  out.push(`<rect width="${n(model.width)}" height="${headH}" fill="${T.headBg}"/>`);
  const line = (x1, y1, x2, y2, extra = "") =>
    `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${T.line}"${extra}/>`;
  const dim = ` stroke-opacity="${T.lineAlpha}"`;

  out.push(`<text x="10" y="${headH / 2}" dy=".35em" font-weight="600" fill="${T.fg}">${esc(tr("col.name"))}</text>`);
  for (const c of cols) {
    out.push(`<text x="${n(c.x + 10)}" y="${headH / 2}" dy=".35em" font-weight="600" fill="${T.fg}">${esc(fitText(c.col.label, c.w - 14, px, true, measure))}</text>`);
  }

  // timeline header; bottom-tier ticks are dropped when a unit is too narrow to read (a squeezed print)
  const unit = axis.bottom.length ? axis.bottom[0].to - axis.bottom[0].from : 0;
  const thin = unit < 6;
  const hfont = px - 1;
  const variant = (c, v) => (v === 0 ? c.label : c.alts?.[v - 1]);
  // Bottom tier: every cell shares one label style (or none) so the row never looks patchy.
  let bv = -1;
  for (let v = 0; v <= 2 && bv < 0; v++) {
    // (a cell cut short by a cut-out stretch doesn't count: it just goes without a label when it is too narrow)
    const whole = axis.bottom.filter((c) => !c.clipped);
    if (whole.length && whole.every((c) => { const t = variant(c, v); return t && measure(t, hfont, false) <= c.to - c.from - 3; })) bv = v;
  }
  // Top tier: cells differ in width (partial months at the ends), so each takes the longest label that fits.
  const hour = axis.scale === "hour";
  const hdr = headerShapes(axis, headH, (c, isTop) => {
    if (!isTop && hour) return c.labelOK && measure(c.label, hfont, false) <= 60 ? c.label : null; // the axis spaced these
    if (!isTop) { const t = bv >= 0 ? variant(c, bv) : null; return t && (!c.clipped || measure(t, hfont, false) <= c.to - c.from - 3) ? t : null; }
    for (let v = 0; v <= 2; v++) {
      const t = variant(c, v);
      if (t && measure(t, hfont, true) <= c.to - c.from - 12) return t;
    }
    return null;
  });
  out.push(`<g transform="translate(${n(tableTotal)} 0)">`);
  for (const l of hdr.lines) {
    if (thin && l.x1 === l.x2 && l.y1 >= hdr.tier) continue;
    if (l.minor && thin) continue;
    const tick = l.tick && !l.day ? `<line x1="${n(l.x1)}" y1="${n(l.y1)}" x2="${n(l.x2)}" y2="${n(l.y2)}" stroke="${T.muted}"${l.minor ? ' stroke-opacity=".45"' : ""}/>` : null;
    out.push(tick ?? line(l.x1, l.y1, l.x2, l.y2, l.minor ? dim : l.day ? ' stroke-width="1.5"' : ""));
  }
  for (const t of hdr.texts) {
    out.push(`<text x="${n(t.x)}" y="${n(t.y)}" dy=".35em"${t.anchor === "middle" || t.anchor === "end" ? ` text-anchor="${t.anchor}"` : ""}${t.top || t.edge ? ' font-weight="600"' : ""} fill="${T.edge[t.edge] ?? T.fg}" font-size="${px - 1}">${esc(t.text)}</text>`);
  }
  const gapText = axis.gap ? gapLabels(axis.gap, model.today) : null;
  if (axis.gap) {
    const g = axis.gap;
    out.push(`<rect x="${n(g.x)}" y="0" width="${n(g.w)}" height="${headH}" fill="${T.headBg}"/>`);
    for (const gx of [g.x + 2, g.x + g.w - 2]) out.push(`<path d="${zigzagPath(n(gx), 0, headH)}" fill="none" stroke="${T.muted}" stroke-opacity=".6"/>`);
    out.push(`<text x="${n(g.x + g.w / 2)}" y="${n(hdr.tier * 0.55)}" dy=".35em" text-anchor="middle" font-weight="700" fill="${T.today}" font-size="${px - 1}">${esc(fitText(gapText.dur, g.w - 8, px - 1, true, measure))}</text>`);
    out.push(`<text x="${n(g.x + g.w / 2)}" y="${n(hdr.tier * 1.55)}" dy=".35em" text-anchor="middle" fill="${T.muted}" font-size="${px - 2}">${esc(fitText(gapText.head, g.w - 8, px - 2, false, measure))}</text>`);
  }
  // The screen clips what lies outside the axis (hidden hours before its first window or after its last); here it would
  // be drawn over the table, so it is left out.
  const inside = (x) => x >= 0 && x <= axis.width;
  if (inside(axis.todayX)) out.push(`<path d="M${n(axis.todayX - 6)},${headH} L${n(axis.todayX + 6)},${headH} L${n(axis.todayX)},${headH - 9} Z" fill="${T.today}"/>`);
  out.push(`</g>`);

  // body
  out.push(`<g transform="translate(0 ${headH})">`);
  const grid = thin ? axis.top.map((t) => t.to) : axis.bottom.map((b) => b.to);
  out.push(`<g transform="translate(${n(tableTotal)} 0)">`);
  for (const w of weekendSpans(axis, model.opts)) out.push(`<rect x="${n(w.x)}" y="0" width="${n(w.w)}" height="${n(bodyH)}" fill="${T.fg}" fill-opacity="0.06"/>`);
  if (hour) {
    // non-working hours (shaded), breaks, and the minor ticks drawn fainter
    for (const s of axis.offSpans) out.push(`<rect x="${n(s.x)}" y="0" width="${n(s.w)}" height="${n(bodyH)}" fill="${s.kind === "break" ? "#f59e0b" : T.fg}" fill-opacity="${s.kind === "break" ? 0.1 : 0.06}"/>`);
    for (const f of axis.freeSpans ?? []) out.push(`<rect x="${n(f.x)}" y="0" width="${n(f.w)}" height="${n(bodyH)}" fill="#16a34a" fill-opacity=".14"/>`);
    for (const b of thin ? [] : axis.bottom) out.push(line(b.to, 0, b.to, bodyH, b.minor ? ` stroke-opacity="${T.lineAlpha / 2.5}"` : dim));
    for (const d of axis.top) if (d.from > 0) out.push(line(d.from, 0, d.from, bodyH, ' stroke-width="1.5"'));
    for (const sm of axis.seams) out.push(`<line x1="${n(sm.x)}" y1="0" x2="${n(sm.x)}" y2="${n(bodyH)}" stroke="${T.accent}" stroke-opacity=".55" stroke-dasharray="3 3"/>`);
  } else for (const gx of grid) out.push(line(gx, 0, gx, bodyH, dim));
  if (axis.gap) {
    const g = axis.gap;
    out.push(`<rect x="${n(g.x)}" y="0" width="${n(g.w)}" height="${n(bodyH)}" fill="${T.bg}"/>`);
    out.push(`<rect x="${n(g.x)}" y="0" width="${n(g.w)}" height="${n(bodyH)}" fill="${T.fg}" fill-opacity="0.045"/>`);
    for (const gx of [g.x + 2, g.x + g.w - 2]) out.push(`<path d="${zigzagPath(n(gx), 0, bodyH)}" fill="none" stroke="${T.muted}" stroke-opacity=".6"/>`);
    if (bodyH > 60) out.push(`<text transform="translate(${n(g.x + g.w / 2 - 4)} 8) rotate(90)" fill="${T.muted}" font-size="${px - 2}">${esc(fitText(gapText.body, bodyH - 16, px - 2, false, measure))}</text>`);
  }
  out.push(`</g>`);
  for (let i = 1; i <= rows; i++) out.push(line(0, i * rowH, model.width, i * rowH, dim));

  for (let r = rowStart; r < rowEnd; r++) {
    const t = tasks[r];
    const cy = (r - rowStart) * rowH + rowH / 2;
    const status = taskStatus(t, model.today, model.now);
    const ix = 10 + (t.depth ?? 0) * 18;
    const mode_ = model.opts.nameColors ?? "tree";
    const chevColor = mode_ === "status" ? T.status[status] : T.fg;
    if (t.hasChildren) out.push(`<text x="${ix}" y="${cy}" dy=".35em" fill="${chevColor}">${model.collapsed.has(t.id) ? "\u25B8" : "\u25BE"}</text>`);
    let tx = ix + 18;
    let nameFill = mode_ === "status" ? T.status[status] : T.fg;
    if (mode_ === "tree") {
      out.push(`<circle cx="${tx + 4}" cy="${cy}" r="4" fill="${T.status[status]}"/>`);
      tx += 14;
      nameFill = tints.get(t.id) ?? T.fg;
    }
    out.push(`<text x="${tx}" y="${cy}" dy=".35em" fill="${nameFill}">${esc(fitText(t.name, nameW - tx - 8, px, false, measure))}</text>`);
    for (const c of cols) {
      const colour = c.col.cls ? T.status[c.col.cls(t, model.env).replace("epq-st-", "")] ?? T.muted : T.muted;
      out.push(`<text x="${n(c.x + 10)}" y="${cy}" dy=".35em" fill="${colour}">${esc(fitText(cellText(c.col, t, model.env), c.w - 20, px, false, measure))}</text>`);
    }
  }

  // table column rules (over the full header + body height)
  out.push(line(nameW, -headH, nameW, bodyH));
  for (const c of cols) out.push(line(c.x + c.w, -headH, c.x + c.w, bodyH));
  out.push(line(0, 0, model.width, 0));

  // bars
  out.push(`<g transform="translate(${n(tableTotal)} 0)">`);
  for (const b of model.bars) if (b.row >= rowStart && b.row < rowEnd) out.push(barSvg(b, (b.row - rowStart) * rowH, axis.width, T, { hatch: model.opts.hatch ? `${uid}-hatch` : null }));
  for (const [id, lab] of model.tags) {
    const r = tasks.findIndex((t) => t.id === id);
    if (r < rowStart || r >= rowEnd || lab.x < 0) continue;
    const ty = (r - rowStart) * rowH + rowH / 2;
    out.push(`<g opacity=".72"><path transform="translate(${n(lab.x)} ${n(ty - 6)})" d="${TAG_ICON_D}" fill="${tagColor(lab.tags[0], o.theme === "light" ? "light" : "dark")}"/><text x="${n(lab.textX)}" y="${n(ty)}" dy=".35em" font-size="${px - 3}" fill="${T.muted}">${esc(lab.text)}</text></g>`);
  }
  for (const m of markerShapes(axis, model.opts)) {
    if (!inside(m.x)) continue;
    out.push(`<path d="M${n(m.x)},-11 L${n(m.x + 5)},-6 L${n(m.x)},-1 L${n(m.x - 5)},-6 Z" fill="${T.accent}"/>`);
    out.push(`<line x1="${n(m.x)}" y1="0" x2="${n(m.x)}" y2="${n(bodyH)}" stroke="${T.accent}" stroke-width="1.5" stroke-dasharray="5 3"/>`);
    const label = m.label ? fitText(m.label, bodyH - 12, px - 2, true, measure) : "";
    if (label && bodyH > 24) out.push(`<text transform="translate(${n(m.x + 3)} 6) rotate(90)" font-size="${px - 2}" font-weight="600" fill="${T.accent}" stroke="${T.bg}" stroke-width="3" paint-order="stroke">${esc(label)}</text>`);
  }
  if (inside(axis.todayX)) out.push(`<line x1="${n(axis.todayX)}" y1="${-9}" x2="${n(axis.todayX)}" y2="${n(bodyH)}" stroke="${T.today}" stroke-width="2"/>`);
  out.push(`</g>`);
  out.push(`</g>`); // body

  out.push(`</g>`); // chart origin

  if (legend) {
    out.push(`<g transform="translate(${PAD} ${n(legendY)})" font-size="${legend.px}" fill="${T.fg}">`);
    for (const it of legend.items) {
      const cy = it.y + 9;
      const sw = SWATCH_W[it.kind];
      let shape;
      if (it.kind === "plan") shape = `<rect x="${it.x}" y="${cy - 4}" width="${sw}" height="8" rx="3" fill="${T.plan}"/>`;
      else if (it.kind === "actual") shape = `<rect x="${it.x}" y="${cy - 4}" width="${sw}" height="8" rx="3" fill="${T.actual}"/>`;
      else if (it.kind === "progress") shape = `<rect x="${it.x}" y="${cy - 4}" width="${sw}" height="8" rx="3" fill="${T.actual}"/><rect x="${it.x}" y="${cy - 4}" width="${n(sw * 0.6)}" height="8" rx="3" fill="${T.progress}"/>`;
      else if (it.kind === "delay" || it.kind === "overdue") shape = `<path transform="translate(${it.x} ${cy - 6})" d="${ALERT_ICON_D}" fill-rule="evenodd" fill="${T[it.kind]}"/>`;
      else if (it.kind === "marker") shape = `<rect x="${it.x}" y="${cy - 6}" width="2" height="12" fill="${T.accent}"/>`;
      else if (it.kind === "today") shape = `<rect x="${it.x}" y="${cy - 6}" width="2" height="12" fill="${T.today}"/>`;
      else shape = `<circle cx="${it.x + 4.5}" cy="${cy}" r="4.5" fill="${T.status[it.status]}"/>`;
      out.push(shape);
      out.push(`<text x="${it.x + sw + 6}" y="${cy}" dy=".35em">${esc(it.text)}</text>`);
    }
    out.push(`</g>`);
  }

  if (footer) out.push(`<text x="${W - PAD}" y="${H - PAD}" text-anchor="end" font-size="10" fill="${T.muted}">Page ${o.page.n} of ${o.page.of}</text>`);
  out.push(`</svg>`);
  return { svg: out.join(""), width: W, height: H };
}

export function describeView(model) {
  const what = tr(model.mode === "planned" ? "ex.viewPlanned" : model.mode === "actual" ? "ex.viewActual" : model.mode === "overlay" ? "tb.overlay" : "tb.split");
  return `${what} \u00B7 ${tr("ex.scale", { s: scaleName(model.scale) })} \u00B7 ${longDate(model.today)}`;
}

// One standalone SVG for the whole chart (PNG and SVG export). Pass a model laid out with density "screen".
export function buildImageSvg(model, { theme = "light", uid = "img", title = "", legend = true, measure = estimate, colors = null } = {}) {
  return renderSvg(model, { theme, uid, title, subtitle: title ? describeView(model) : "", legend, measure, colors });
}

// SVG strings, one per printed page, for a model laid out with density "print" and `fit`.
export function buildPrintPages(model, { title = "", legend = true, orientation = "landscape", uid = "pg", measure = estimate, colors = null } = {}) {
  const W = model.width + PAD * 2;
  const overhead = PAD * 2 + (title ? TITLE_H : 0) + model.headH + (legend ? 12 + legendLayout(model, W - PAD * 2, measure).h : 0) + FOOTER_H;
  const ranges = planPages(model.tasks.length, { overhead, rowH: model.rowH, width: W, orientation });
  return ranges.map(([a, b], i) =>
    renderSvg(model, {
      theme: "light", uid: `${uid}-${i}`, rowStart: a, rowEnd: b,
      title: i === 0 ? title : "", subtitle: i === 0 && title ? describeView(model) : "",
      legend, page: { n: i + 1, of: ranges.length }, measure, colors,
    }).svg,
  );
}

// A standalone HTML document that prints those pages: landscape or portrait, one SVG per page, scaled down
// (never up) to the page width.
export function buildPrintHtml(pages, { title = "Gantt", orientation = "landscape" } = {}) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page{size:${orientation === "portrait" ? "portrait" : "landscape"};margin:10mm}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{break-after:page;page-break-after:always}
.page:last-child{break-after:auto;page-break-after:auto}
.page svg{display:block;max-width:100%;height:auto}
</style></head><body>${pages.map((p) => `<div class="page">${p}</div>`).join("")}</body></html>`;
}

// ---- CSV -------------------------------------------------------------------------------------

const csvCell = (v) => {
  const s = v == null ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// Every task (collapsed or not) with its level, then the chosen columns as plain values: ISO dates, numbers.
export function buildCsv(tasks, columns, today, now = today) {
  const env = { today, now };
  const rows = [[tr("ex.task"), tr("ex.level"), ...columns.map((c) => c.label)]];
  for (const t of tasks) {
    rows.push([t.name, (t.depth ?? 0) + 1, ...columns.map((c) => (c.raw ? c.raw(t, env) : cellText(c, t, env)))]);
  }
  return "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function exportFileName(title, ext, today) {
  const base = String(title || "Gantt").replace(/[\\/:*?"<>|\u0000-\u001F]+/g, "-").replace(/\s+/g, " ").trim() || "Gantt";
  return `${base} gantt ${today.toISOString().slice(0, 10)}.${ext}`;
}
