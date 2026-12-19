// Enhanced: chart height, panes and scrolling (src/viewport.js).
import assert from "node:assert/strict";
import { paneWidths, heightPlan, readMaxHeight, thumbGeometry, posFromThumb, wheelDelta, isSideways, plainWheelSideways, clampScroll, HBAR_H, MIN_THUMB } from "../src/viewport.js";
import { readBlockOptions } from "../src/model.js";

// ---- panes ----------------------------------------------------------------------------------------------------------
// wide note: everything fits, nothing is squeezed
let p = paneWidths({ hostW: 1600, nameW: 200, detailW: 400, axisW: 3000 });
assert.deepEqual([p.nameW, p.infoW, p.infoMax], [200, 400, 0]);
// many columns: the timeline keeps half the width, the information pane scrolls
p = paneWidths({ hostW: 1200, nameW: 200, detailW: 900, axisW: 3000 });
assert.equal(p.minTimeline, 600);
assert.equal(p.infoW, 400);
assert.equal(p.infoMax, 500);
assert.ok(1200 - p.nameW - p.infoW >= p.minTimeline);
// a short schedule needs no more room than it has
p = paneWidths({ hostW: 1200, nameW: 200, detailW: 900, axisW: 300 });
assert.equal(p.infoW, 700);
// the reader's width wins, within limits
assert.equal(paneWidths({ hostW: 1200, nameW: 200, detailW: 900, axisW: 3000, infoPref: 650 }).infoW, 650);
assert.equal(paneWidths({ hostW: 1200, nameW: 200, detailW: 900, axisW: 3000, infoPref: 5000 }).infoW, 880); // leaves 120 px of timeline
assert.equal(paneWidths({ hostW: 1200, nameW: 200, detailW: 900, axisW: 3000, infoPref: 10 }).infoW, 60);
assert.equal(paneWidths({ hostW: 1200, nameW: 200, detailW: 300, axisW: 3000, infoPref: 800 }).infoW, 300); // never wider than the columns
// narrow note: the name column gives way too, the timeline stays usable
p = paneWidths({ hostW: 420, nameW: 300, detailW: 500, axisW: 3000 });
assert.equal(p.infoW, 0);
assert.ok(p.nameW >= 100 && 420 - p.nameW >= 200, JSON.stringify(p));
// no table, or not pinned, or not laid out yet: as before
assert.equal(paneWidths({ hostW: 1200, nameW: 200, detailW: 0, axisW: 3000 }).infoW, 0);
assert.deepEqual(paneWidths({ hostW: 1200, nameW: 200, detailW: 900, axisW: 3000, pinNames: false }), { nameW: 200, infoW: 900, minTimeline: 0, infoMax: 0, pinned: false });
assert.equal(paneWidths({ hostW: 0, nameW: 200, detailW: 900, axisW: 3000 }).infoW, 900);
console.log("panes ok");

// ---- height ---------------------------------------------------------------------------------------------------------
assert.deepEqual(heightPlan({}), { host: null, scroller: 600 - HBAR_H });
assert.deepEqual(heightPlan({ maxHeight: 0 }), { host: null, scroller: null }); // no limit
assert.deepEqual(heightPlan({ maxHeight: 50 }), { host: null, scroller: 160 - HBAR_H }); // clamped
assert.deepEqual(heightPlan({ mode: "fixed", height: 400 }), { host: 400, scroller: 400 - HBAR_H });
assert.deepEqual(heightPlan({ mode: "fixed", height: 10 }), { host: 120, scroller: 120 - HBAR_H });
assert.deepEqual(heightPlan({ mode: "fixed", height: 400, full: true }), { host: null, scroller: null }); // full screen: the window
assert.deepEqual(heightPlan({ mode: "fixed", height: null, maxHeight: 300 }), { host: null, scroller: 300 - HBAR_H }); // no height: automatic
assert.equal(readMaxHeight("800"), 800);
assert.equal(readMaxHeight(700), 700);
assert.equal(readMaxHeight("none"), 0);
assert.equal(readMaxHeight(0), 0);
assert.equal(readMaxHeight("abc"), null);
assert.equal(readMaxHeight(undefined), null);
// YAML: a chart with its own height keeps it (fixed); maxHeight per chart
assert.equal(readBlockOptions({}).heightSet, false);
assert.equal(readBlockOptions({ height: 300 }).heightSet, true);
assert.equal(readBlockOptions({ maxHeight: 900 }).maxHeight, 900);
assert.equal(readBlockOptions({ maxHeight: "none" }).maxHeight, 0);
assert.equal(readBlockOptions({}).maxHeight, null);
console.log("height ok");

// ---- scrollbars ------------------------------------------------------------------------------------------------------
assert.equal(thumbGeometry(500, 500, 500, 0), null); // nothing to scroll
assert.equal(thumbGeometry(500, 500, 500.3, 0), null);
let g = thumbGeometry(500, 500, 1000, 0);
assert.deepEqual(g, { size: 250, offset: 0, max: 500 });
g = thumbGeometry(500, 500, 1000, 500);
assert.equal(g.offset, 250); // at the end
g = thumbGeometry(500, 500, 100000, 0);
assert.equal(g.size, MIN_THUMB); // a long schedule still has a thumb you can grab
assert.equal(posFromThumb(250, 500, 250, 500), 500);
assert.equal(posFromThumb(125, 500, 250, 500), 250);
assert.equal(posFromThumb(-40, 500, 250, 500), 0);
assert.equal(posFromThumb(9999, 500, 250, 500), 500);
// thumb and position agree both ways
for (const pos of [0, 37, 250, 499, 500]) {
  const t = thumbGeometry(400, 600, 2600, pos);
  assert.ok(Math.abs(posFromThumb(t.offset, 400, t.size, t.max) - pos) < 1e-9);
}
assert.equal(clampScroll(-5, 100), 0);
assert.equal(clampScroll(150, 100), 100);
assert.equal(clampScroll(NaN, 100), 0);
console.log("scrollbars ok");

// ---- wheel ---------------------------------------------------------------------------------------------------------
assert.deepEqual(wheelDelta({ deltaX: 0, deltaY: 100 }), { dx: 0, dy: 100 }); // a plain wheel scrolls up and down
assert.equal(isSideways(wheelDelta({ deltaX: 0, deltaY: 100 })), false);
assert.deepEqual(wheelDelta({ deltaX: 0, deltaY: 100, shiftKey: true }), { dx: 100, dy: 0 }); // Shift+wheel: sideways
assert.deepEqual(wheelDelta({ deltaX: 0, deltaY: 100, shiftKey: true }, { shiftWheel: false }), { dx: 0, dy: 0 }); // turned off
assert.deepEqual(wheelDelta({ deltaX: 3, deltaY: 0, deltaMode: 1 }), { dx: 48, dy: 0 }); // lines
assert.ok(isSideways(wheelDelta({ deltaX: 30, deltaY: 10 }))); // touchpad swipe
assert.ok(!isSideways(wheelDelta({ deltaX: 5, deltaY: 40 }))); // mostly vertical: left to the note
assert.deepEqual(wheelDelta({ deltaX: 40, deltaY: 0, shiftKey: true }), { dx: 40, dy: 0 }); // macOS sends Shift+wheel as deltaX
// a plain wheel goes sideways when the rows have nothing to scroll, until an end is reached
{
  const down = { dx: 0, dy: 100 };
  const up = { dx: 0, dy: -100 };
  const ev = {};
  assert.deepEqual(plainWheelSideways(down, ev, { canY: false, x: 0, max: 500 }), { dx: 100, dy: 0 });
  assert.deepEqual(plainWheelSideways(up, ev, { canY: false, x: 200, max: 500 }), { dx: -100, dy: 0 });
  assert.equal(plainWheelSideways(down, ev, { canY: true, x: 0, max: 500 }), null); // rows scroll: up and down as usual
  assert.equal(plainWheelSideways(down, ev, { canY: false, x: 0, max: 0 }), null); // nothing to scroll sideways
  assert.equal(plainWheelSideways(down, ev, { canY: false, x: 500, max: 500 }), null); // right end: the note scrolls on
  assert.equal(plainWheelSideways(up, ev, { canY: false, x: 0, max: 500 }), null); // left end
  assert.equal(plainWheelSideways(down, ev, { canY: false, x: 0, max: 500, enabled: false }), null); // setting off
  for (const k of ["shiftKey", "ctrlKey", "metaKey", "altKey"]) assert.equal(plainWheelSideways(down, { [k]: true }, { canY: false, x: 0, max: 500 }), null, k);
  assert.equal(plainWheelSideways({ dx: 30, dy: 10 }, ev, { canY: false, x: 0, max: 500 }), null); // already sideways
}
console.log("viewport ok");
