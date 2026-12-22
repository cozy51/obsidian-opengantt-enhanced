// Live Preview: a click in the empty space beside a chart puts the text cursor on the nearest line, which is the chart's
// own code block, so Obsidian swaps the chart for its YAML. Swallow those clicks. The "</>" button, the keyboard and
// clicks on anything else (text, line numbers, scrollbars, the chart itself) work as before.

// The editor's bare layout elements: what a click on empty space hits.
const EMPTY = ["cm-editor", "cm-scroller", "cm-sizer", "cm-contentContainer", "cm-content", "cm-embed-block"];

// The live chart block whose rows `e` is level with, when `e` is on the empty space of that chart's editor.
export function chartBeside(e, blocks) {
  const el = e.target;
  if (!el?.classList || !EMPTY.some((c) => el.classList.contains(c))) return null;
  const editor = el.closest(".cm-editor");
  if (!editor) return null;
  const box = el.getBoundingClientRect();
  if (el.clientWidth && (e.clientX >= box.left + el.clientLeft + el.clientWidth || e.clientY >= box.top + el.clientTop + el.clientHeight)) return null; // its scrollbar
  for (const b of blocks) {
    const embed = b.containerEl.closest(".cm-embed-block");
    // a chart inside a callout or an embedded note is only a part of what is shown there
    if (!embed || embed.closest(".cm-editor") !== editor || b.containerEl.closest(".callout, .internal-embed")) continue;
    const r = embed.getBoundingClientRect();
    // the chart's outer margins leave a gap up to the next line, which counts as the chart too
    const top = Math.min(r.top, embed.previousElementSibling?.getBoundingClientRect().bottom ?? r.top);
    const bottom = Math.max(r.bottom, embed.nextElementSibling?.getBoundingClientRect().top ?? r.bottom);
    if (e.clientY > top && e.clientY < bottom) return b;
  }
  return null;
}

// Listens on `doc` (one per window) for as long as `owner`, a Component, is loaded.
export function guardSideClicks(owner, doc, blocks) {
  const swallow = (e) => {
    if (e.button !== 0 && e.button !== 2) return;
    const b = chartBeside(e, blocks);
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    // Coming from another pane: still make this one the active pane, as any click in it does.
    const active = doc.activeElement;
    if (e.type === "mousedown" && !b.containerEl.closest(".cm-editor").contains(active)) b.blockEl?.focus({ preventScroll: true });
  };
  for (const type of ["mousedown", "click", "dblclick", "contextmenu"]) owner.registerDomEvent(doc, type, swallow, { capture: true });
}
