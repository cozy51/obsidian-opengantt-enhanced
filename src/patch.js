// OpenGantt Enhanced: write an edited chart back into its YAML text while keeping everything the edit did not touch.
//
// The visual editor rewrites the whole block (serialize.js). That is fine for a form, but a drag on the chart should
// change one date, not reformat the note and drop its comments. So:
//
//   1. scanDoc() finds the `rows:` list in the original text: every task's lines, its keys and its children.
//   2. rebuild() writes the new rows: a task that did not change is copied verbatim (re-indented if it moved to
//      another level), a task whose own fields changed gets just those key lines replaced, a new task is written fresh.
//   3. The result is parsed again and compared with the edited document. Only if they are identical is it used;
//      otherwise the whole block is written by dumpYaml() (data is always right, only the layout may change).
//
// No DOM here, so it runs under Node tests.

import { canonicalDoc, dumpYaml, scalar, fieldLines, rowLines, ROW_FIELDS, walkRows } from "./serialize.js";
import { normalizeYaml } from "./model.js";

const indentOf = (l) => l.length - l.trimStart().length;
const isFiller = (l) => /^\s*(#.*)?$/.test(l); // blank or comment-only
const KEY_RE = /^\s*(?:-\s+)?("(?:[^"\\]|\\.)*"|'[^']*'|[^\s#'"{[\]-][^:#]*?|-[^\s:#][^:#]*?)\s*:(?:\s|$)/;
const ITEM_RE = /^\s*-(\s|$)/;

function keyName(raw) {
  if (raw.startsWith('"')) { try { return JSON.parse(raw); } catch { return raw.slice(1, -1); } }
  if (raw.startsWith("'")) return raw.slice(1, -1).replace(/''/g, "'");
  return raw.trim();
}

// Value text after "key:" on a key line ("" when the value is on the following lines).
const valueAfterKey = (line) => {
  const m = KEY_RE.exec(line);
  return m ? line.slice(m[0].length).replace(/\s+#.*$/, "").trim() : "";
};

class Unsupported extends Error {}
const fail = (why) => { throw new Unsupported(why); };

// A block sequence in lines[from, to). Returns [item].
function scanSeq(lines, from, to) {
  let i = from;
  while (i < to && isFiller(lines[i])) i++;
  if (i >= to) return [];
  const I = indentOf(lines[i]);
  if (!ITEM_RE.test(lines[i])) fail("not a list");
  const starts = [];
  for (let j = i; j < to; j++) {
    const l = lines[j];
    if (isFiller(l)) continue;
    const ind = indentOf(l);
    if (ind < I) fail("dedent inside list");
    if (ind === I) {
      if (!ITEM_RE.test(l)) fail("unexpected line in list");
      starts.push(j);
    }
  }
  return starts.map((s, k) => scanItem(lines, s, k + 1 < starts.length ? starts[k + 1] : to, I));
}

function scanItem(lines, start, end, I) {
  const dash = lines[start];
  const after = dash.slice(I + 1);
  let keyIndent;
  if (after.trim() === "" || after.trim().startsWith("#")) {
    let j = start + 1;
    while (j < end && isFiller(lines[j])) j++;
    if (j >= end) fail("empty item");
    keyIndent = indentOf(lines[j]);
  } else {
    keyIndent = I + 1 + (after.length - after.trimStart().length);
    if (!KEY_RE.test(dash)) fail("item is not a mapping");
  }
  if (keyIndent <= I) fail("bad indentation");
  const keys = [];
  for (let j = start; j < end; j++) {
    const l = lines[j];
    if (isFiller(l) && j !== start) continue;
    if (j === start) {
      if (after.trim() !== "" && !after.trim().startsWith("#")) {
        const m = KEY_RE.exec(l);
        keys.push({ name: keyName(m[1]), start: j });
      }
      continue;
    }
    const ind = indentOf(l);
    if (ind < keyIndent) fail("dedent inside item");
    if (ind === keyIndent) {
      if (ITEM_RE.test(l)) {
        // a compact list under the previous key ("children:" then "- label" at the same indent)
        if (!keys.length || valueAfterKey(lines[keys[keys.length - 1].start]) !== "") fail("stray list item");
        continue;
      }
      const m = KEY_RE.exec(l);
      if (!m) fail("not a key");
      keys.push({ name: keyName(m[1]), start: j });
    }
  }
  keys.forEach((k, n) => { k.end = n + 1 < keys.length ? keys[n + 1].start : end; });
  const names = keys.map((k) => k.name);
  if (new Set(names).size !== names.length) fail("duplicate key");
  const item = { start, end, dashIndent: I, keyIndent, keys, children: [], childrenKey: null };
  const ck = keys.find((k) => k.name === "children");
  if (ck) {
    const v = valueAfterKey(lines[ck.start]);
    if (v !== "") fail("inline children");
    item.childrenKey = ck;
    item.children = scanSeq(lines, ck.start + 1, ck.end);
    // comments between "children:" and the first child
    item.childLead = item.children.length ? lines.slice(ck.start + 1, item.children[0].start) : [];
  }
  return item;
}

// -> { lines, eol, rowsLine, regionEnd, items } or null when the layout is not one this can work with.
export function scanDoc(text) {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  if (lines.some((l) => /^\t| \t/.test(l.slice(0, indentOf(l) + 1)))) return null; // tabs in indentation
  const rowsLine = lines.findIndex((l) => /^rows\s*:\s*(#.*)?$/.test(l));
  if (rowsLine < 0) return null;
  if (lines.findIndex((l, i) => i > rowsLine && /^rows\s*:/.test(l)) >= 0) return null;
  let end = rowsLine + 1;
  while (end < lines.length) {
    const l = lines[end];
    if (!isFiller(l) && indentOf(l) === 0 && !ITEM_RE.test(l)) break;
    end++;
  }
  let regionEnd = end;
  while (regionEnd > rowsLine + 1 && isFiller(lines[regionEnd - 1])) regionEnd--;
  try {
    const items = scanSeq(lines, rowsLine + 1, regionEnd);
    return { lines, eol, rowsLine, regionEnd, items };
  } catch (e) {
    if (e instanceof Unsupported) return null;
    throw e;
  }
}

// ---- comparing -------------------------------------------------------------------------------------------------------

// JSON with sorted keys and without the identity tags, so two documents compare by content only.
export function stableJson(v) {
  return JSON.stringify(v, (k, x) => {
    if (k === "__src") return undefined;
    if (x && typeof x === "object" && !Array.isArray(x)) return Object.fromEntries(Object.keys(x).sort().filter((kk) => kk !== "__src").map((kk) => [kk, x[kk]]));
    return x;
  });
}
const same = (a, b) => stableJson(a) === stableJson(b);
const ownFields = (r) => ({ ...r, children: undefined });

// The canonical document with every row tagged by its chart task id ("r.0.2"), so edits can be traced back.
export function canonWithIds(parsed) {
  const canon = canonicalDoc(parsed);
  walkRows(canon.rows, (r, path) => { r.__src = `r.${path.join(".")}`; });
  return canon;
}

// Do the raw rows and the canonical rows line up one to one? (canonicalDoc drops entries that are not tasks.)
export function rowsAlign(parsed) {
  const ok = (list) => !Array.isArray(list) || list.every((r) => r && typeof r === "object" && !Array.isArray(r) && ok(r.children));
  return !!parsed && Array.isArray(parsed.rows) && ok(parsed.rows);
}

// ---- rebuilding ----------------------------------------------------------------------------------------------------

const reindent = (ls, shift) => (shift === 0 ? ls.slice() : ls.map((l) => {
  if (l.trim() === "") return l;
  if (shift > 0) return " ".repeat(shift) + l;
  const n = Math.min(-shift, indentOf(l));
  return l.slice(n);
}));

// A trailing " # comment" on a line, outside quotes and brackets' strings.
function trailingComment(line) {
  let q = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === q && line[i - 1] !== "\\") q = null; continue; }
    if (c === '"' || c === "'") q = c;
    else if (c === "#" && i > 0 && /\s/.test(line[i - 1])) return line.slice(i).trimEnd();
  }
  return "";
}

// Keys of a row's head (everything but its children) as [{ name, start, end }], indices into `head`.
function headKeys(head, keyIndent, dashHasKey) {
  const keys = [];
  head.forEach((l, j) => {
    if (j === 0) {
      if (dashHasKey) { const m = KEY_RE.exec(l); if (m) keys.push({ name: keyName(m[1]), start: 0 }); }
      return;
    }
    if (isFiller(l) || indentOf(l) !== keyIndent || ITEM_RE.test(l)) return;
    const m = KEY_RE.exec(l);
    if (m) keys.push({ name: keyName(m[1]), start: j });
  });
  keys.forEach((k, n) => { k.end = n + 1 < keys.length ? keys[n + 1].start : head.length; });
  return keys;
}

// Replace (or add, or remove) one field's lines inside a row head. Works in the row's original indentation.
function patchField(head, item, row, f) {
  const dashHasKey = !isFiller(head[0].slice(item.dashIndent + 1)) || KEY_RE.test(head[0]);
  const keys = headKeys(head, item.keyIndent, dashHasKey);
  const span = keys.find((k) => k.name === f) ?? (f === "tags" ? keys.find((k) => k.name === "tag") : null);
  const fresh = fieldLines(row, f, item.keyIndent);
  if (span) {
    let valueEnd = span.end;
    while (valueEnd > span.start + 1 && isFiller(head[valueEnd - 1])) valueEnd--;
    if (span.start === 0) {
      if (!fresh.length) fail("cannot remove the key on the dash line");
      fresh[0] = head[0].slice(0, item.keyIndent) + fresh[0].trimStart();
    }
    if (fresh.length === 1 && valueEnd - span.start === 1) {
      const c = trailingComment(head[span.start]);
      if (c && !trailingComment(fresh[0])) fresh[0] = `${fresh[0]}  ${c}`;
    }
    head.splice(span.start, valueEnd - span.start, ...fresh);
    return;
  }
  if (!fresh.length) return;
  let at = head.length;
  while (at > 1 && isFiller(head[at - 1])) at--;
  head.splice(at, 0, ...fresh);
}

function rebuildRows(lines, items, oldRows, newRows, rootDash) {
  const bySrc = new Map();
  const index = (its, rows) => {
    if (its.length !== rows.length) fail("rows do not line up with the text");
    rows.forEach((r, i) => { bySrc.set(r.__src, { orow: r, item: its[i] }); index(its[i].children, r.children); });
  };
  index(items, oldRows);

  const emit = (row, dash) => {
    const hit = row.__src ? bySrc.get(row.__src) : null;
    if (!hit) {
      const clean = JSON.parse(stableJson(row));
      return rowLines(clean, dash);
    }
    const { orow, item } = hit;
    const shift = dash - item.dashIndent;
    if (same(row, orow)) return reindent(lines.slice(item.start, item.end), shift);

    // own lines: the item without its children block
    let head = lines.slice(item.start, item.end);
    let childLine = null;
    let childDash = item.keyIndent + 2;
    if (item.childrenKey) {
      const a = item.childrenKey.start - item.start;
      const b = item.childrenKey.end - item.start;
      childLine = [head[a], ...(item.childLead ?? [])];
      if (item.children.length) childDash = item.children[0].dashIndent;
      head.splice(a, b - a);
    }
    if (!same(ownFields(row), ownFields(orow))) {
      if (!same(row.extra, orow.extra)) {
        head = rowLines({ ...JSON.parse(stableJson(row)), children: [] }, item.dashIndent);
      } else {
        for (const f of ROW_FIELDS) if (!same(row[f], orow[f])) patchField(head, item, row, f);
      }
    }
    const out = reindent(head, shift);
    if (row.children.length) {
      // keep the blank lines that ended the head after the children instead
      const tail = [];
      while (out.length > 1 && out[out.length - 1].trim() === "") tail.unshift(out.pop());
      if (childLine != null) out.push(...reindent(childLine, shift));
      else out.push(`${" ".repeat(item.keyIndent + shift)}children:`);
      for (const c of row.children) out.push(...emit(c, childDash + shift));
      out.push(...tail);
    }
    return out;
  };

  const out = [];
  for (const r of newRows) out.push(...emit(r, rootDash));
  return out;
}

// Set (or, with undefined, remove) one simple chart option such as `trackActual: true` in the text, touching only its line.
function patchOption(oldText, key, value) {
  const scan = scanDoc(String(oldText));
  if (!scan) return null;
  const lines = scan.lines.slice();
  const indent = indentOf(lines[scan.rowsLine]);
  const inRows = (i) => i >= scan.rowsLine && i < scan.regionEnd;
  const at = lines.findIndex((l, i) => !inRows(i) && !isFiller(l) && indentOf(l) === indent && keyName(KEY_RE.exec(l)?.[1] ?? "") === key);
  const line = value === undefined ? null : `${" ".repeat(indent)}${key}: ${scalar(value)}`;
  if (at >= 0) {
    const c = trailingComment(lines[at]);
    lines.splice(at, 1, ...(line == null ? [] : [c ? `${line}  ${c}` : line]));
  } else if (line != null) {
    let to = scan.rowsLine;
    while (to > 0 && isFiller(lines[to - 1])) to--;
    lines.splice(to, 0, line);
  }
  return lines.join(scan.eol);
}

// oldText: the block's YAML as it is in the note. next: the edited canonical document (rows tagged by canonWithIds
// and changed with serialize.ops, or untagged). parse: the YAML reader (Obsidian's parseYaml in the plugin).
// -> { text, exact } where exact = false means the layout could not be kept and the block was rewritten.
export function patchSource(oldText, next, parse) {
  const read = (t) => parse(normalizeYaml(t));
  const fallback = () => ({ text: dumpYaml(JSON.parse(stableJson(next))), exact: false });
  let old;
  try { old = read(oldText); } catch { return fallback(); }
  if (!rowsAlign(old)) return fallback();
  const oldCanon = canonWithIds(old);
  if (same(oldCanon.rows, next.rows) && same(oldCanon.markers, next.markers)) {
    const changed = [...new Set([...Object.keys(oldCanon.opts), ...Object.keys(next.opts)])].filter((k) => !same(oldCanon.opts[k] ?? null, next.opts[k] ?? null));
    if (changed.length === 1 && typeof (next.opts[changed[0]] ?? "") !== "object") {
      const text = patchOption(oldText, changed[0], next.opts[changed[0]]);
      try {
        if (text != null && same(canonicalDoc(read(text)), JSON.parse(stableJson(next)))) return { text, exact: true };
      } catch { /* fall through */ }
    }
  }
  if (!same(oldCanon.opts, next.opts) || !same(oldCanon.markers, next.markers)) return fallback();
  if (same(oldCanon.rows, next.rows)) return { text: oldText, exact: true };

  // Untagged rows (from the visual editor's text) are matched by position when the tree has the same shape.
  const tagged = (() => {
    let any = false;
    walkRows(next.rows, (r) => { if (r.__src) any = true; });
    if (any) return next;
    const shape = (rows) => rows.map((r) => shape(r.children));
    if (!same(shape(oldCanon.rows), shape(next.rows))) return null;
    const copy = JSON.parse(JSON.stringify(next));
    walkRows(copy.rows, (r, path) => { r.__src = `r.${path.join(".")}`; });
    return copy;
  })();
  if (!tagged) return fallback();

  const scan = scanDoc(String(oldText));
  if (!scan) return fallback();
  let text;
  try {
    const rootDash = scan.items[0]?.dashIndent ?? 2;
    const body = rebuildRows(scan.lines, scan.items, oldCanon.rows, tagged.rows, rootDash);
    const lead = scan.lines.slice(scan.rowsLine + 1, scan.items[0]?.start ?? scan.regionEnd); // comments before the first task
    const lines = [...scan.lines.slice(0, scan.rowsLine + 1), ...lead, ...body, ...scan.lines.slice(scan.regionEnd)];
    text = lines.join(scan.eol);
  } catch (e) {
    if (e instanceof Unsupported) return fallback();
    throw e;
  }
  // The one rule that matters: the text must read back as exactly the edited chart.
  try {
    const back = canonicalDoc(read(text));
    if (same(back, JSON.parse(stableJson(next)))) return { text, exact: true };
  } catch { /* fall through */ }
  return fallback();
}
