// Enhanced: the numbers behind the chart's scrolling and sizing, kept apart from the DOM so they can be tested.
//
// Layout (see chart.js):
//   .epq-gantt-host
//     .epq-chart        the one scroller: scrolls up and down natively, sideways only by script (overflow-x: hidden)
//       .epq-inner      name column + information columns (both pinned on the left) + timeline
//     .epq-hbar         our own horizontal scrollbars, right under the last row: one for the information columns,
//                       one for the timeline
// The timeline's horizontal position is the scroller's scrollLeft. The information columns slide on their own
// (a CSS variable, --epq-info-x), inside a pane whose width the reader can drag.

export const HBAR_H = 14; // height of the strip that holds the horizontal scrollbars
export const MIN_THUMB = 32;
export const MIN_NAME = 100;
export const MIN_INFO = 60;
export const HEIGHT_LIMITS = { fixed: [120, 4000], max: [160, 4000] };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// How wide the name column, the information pane and the timeline are, for a host `hostW` px wide.
//   nameW, detailW: the widths the columns want; axisW: the full timeline; infoPref: the pane width the reader chose
//   (null = automatic); pinNames: the name column (and the information pane) stay put while the timeline scrolls.
// The timeline always keeps a usable width: the information pane gives way first, then the name column.
export function paneWidths({ hostW, nameW, detailW, axisW, infoPref = null, pinNames = true }) {
  const known = hostW > 0;
  if (!pinNames || !known) return { nameW, infoW: detailW, minTimeline: 0, infoMax: 0, pinned: pinNames && known };
  const minTimeline = Math.round(Math.min(axisW, clamp(hostW * 0.5, 160, 640)));
  const name = Math.round(Math.min(nameW, Math.max(MIN_NAME, hostW - minTimeline)));
  const roomAuto = Math.max(0, hostW - name - minTimeline); // automatic: leave the timeline its share
  const roomHard = Math.max(0, hostW - name - 120); // chosen by dragging: allow more, but never the whole width
  let info;
  if (detailW <= 0) info = 0;
  else if (infoPref != null && Number.isFinite(infoPref)) info = Math.round(clamp(infoPref, Math.min(MIN_INFO, detailW), Math.min(detailW, roomHard)));
  else info = Math.round(Math.min(detailW, roomAuto));
  return { nameW: name, infoW: Math.max(0, info), minTimeline, infoMax: Math.max(0, detailW - info), pinned: true };
}

// Height of the chart area (header + rows + the scrollbar strip), as CSS:
//   auto:  as tall as the visible rows need, up to maxHeight (0 = no limit), then the rows scroll inside;
//   fixed: exactly `height`, whatever the number of rows (the rows scroll inside when there are more);
//   full:  full screen, the window decides (CSS).
// Returns { host, scroller }: the host's height and the scroller's max-height, in px (null = none).
export function heightPlan({ mode = "auto", height = null, maxHeight = 600, full = false, barH = HBAR_H }) {
  if (full) return { host: null, scroller: null };
  if (mode === "fixed" && height > 0) {
    const h = clamp(Math.round(height), ...HEIGHT_LIMITS.fixed);
    return { host: h, scroller: Math.max(40, h - barH) };
  }
  if (maxHeight > 0) return { host: null, scroller: Math.max(40, clamp(Math.round(maxHeight), ...HEIGHT_LIMITS.max) - barH) };
  return { host: null, scroller: null };
}

// "600", 600, "none", 0 -> px (0 = no limit), else null.
export function readMaxHeight(v) {
  if (v === false || v === 0 || (typeof v === "string" && /^(none|off|unlimited|0)$/i.test(v.trim()))) return 0;
  const n = typeof v === "number" ? v : typeof v === "string" ? parseFloat(v) : NaN;
  return Number.isFinite(n) && n > 0 ? clamp(Math.round(n), ...HEIGHT_LIMITS.max) : null;
}

// A scrollbar thumb on a track `track` px long, for a view `view` px wide over `content` px, scrolled to `pos`.
// null when there is nothing to scroll.
export function thumbGeometry(track, view, content, pos) {
  const max = content - view;
  if (!(max > 0.5) || !(track > 0)) return null;
  const size = Math.min(track, Math.max(MIN_THUMB, Math.round((track * view) / content)));
  const room = Math.max(0, track - size);
  return { size, offset: room * clamp(pos / max, 0, 1), max };
}

// The scroll position for a thumb moved to `offset`.
export function posFromThumb(offset, track, size, max) {
  const room = track - size;
  return room > 0 ? clamp((offset / room) * max, 0, max) : 0;
}

// A wheel event -> { dx, dy } in px. Shift+wheel turns a vertical wheel into a sideways one (when allowed); a
// touchpad's sideways swipe already arrives as deltaX.
export function wheelDelta(e, { shiftWheel = true } = {}) {
  const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
  let dx = (e.deltaX || 0) * k;
  let dy = (e.deltaY || 0) * k;
  if (e.shiftKey && !dx && dy) {
    if (shiftWheel) { dx = dy; dy = 0; } else dy = 0;
  }
  return { dx, dy };
}

// Should this wheel move the chart sideways (and not the note)? Only when it is mostly sideways.
export const isSideways = ({ dx, dy }) => dx !== 0 && Math.abs(dx) >= Math.abs(dy);

// A plain (up/down) wheel over a chart that has nothing to scroll up and down moves it sideways instead, so Shift is
// not needed. At either end it is left to the note again, so the wheel never gets stuck on a chart.
//   d: wheelDelta(...), e: the event (Shift/Ctrl), canY: the rows can scroll up/down, x/max: the sideways position.
export function plainWheelSideways(d, e, { canY, x, max, enabled = true }) {
  if (!enabled || canY || max <= 0 || d.dx !== 0 || d.dy === 0 || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return null;
  if ((d.dy < 0 && x <= 0) || (d.dy > 0 && x >= max)) return null; // at the end: the note scrolls on
  return { dx: d.dy, dy: 0 };
}

export const clampScroll = (v, max) => clamp(Math.round(v) || 0, 0, Math.max(0, max));
