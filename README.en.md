# OpenGantt Enhanced

English | [日本語](README.md)

An Obsidian plugin that draws Gantt charts from YAML in your notes. It is a fork of
[OpenGantt](https://github.com/jebbycodes/OpenGantt) by JebbyCodes (Unlicense), adding a **Japanese UI, Japanese holidays,
editing directly on the chart, and Obsidian theme support**.

- Everything from OpenGantt keeps working, with the same YAML (data compatible).
- Fully offline (holidays are computed inside the plugin).
- Plugin id `opengantt-enhanced`: it installs as a separate plugin from the original (`gantt`).

## Features

- **Languages**: Auto (follows Obsidian) / 日本語 / English. All UI text is in `src/i18n.js`; YAML keys are never translated.
- **Calendar**: weeks start on Monday; Saturday/Sunday colours; Japanese public holidays (incl. substitute and citizens' holidays) with names; company holidays (`2026-12-29..2027-01-03 Year end`, or yearly `12-29..01-03 Year end`). Display only: holidays never change date calculations.
- **Editing on the chart**: drag a bar to move it, drag its left/right edge to change the start/end (snaps to days at every scale, shows the dates while dragging, saves once when you let go); double-click a bar for quick edit; double-click a name to rename (Enter/Esc); right-click for edit, duplicate, add above/below, add subtask, move up/down, indent/outdent, colour, delete; drag the ⠿ grip to reorder rows (subtasks move with their parent); Ctrl/Cmd+Z and Ctrl+Shift+Z / Ctrl+Y.
- **Safe saving**: only the chart's own block is rewritten, keeping comments, key order, custom keys, other blocks and the rest of the note. The block is checked before writing; if it changed, nothing is written and the new YAML goes to the clipboard.
- **Design**: the default "Match Obsidian" preset follows your Obsidian theme (light, dark, Minimal...) and updates when it changes. Presets: Match Obsidian / Light / Dark / Ivory / Blue (plus the original themes). Per-colour overrides, row height, font size, name column width, bar height and radius in the settings. CSS snippets can override `--og-*`, `--tsg-*` and `--oge-*` variables.
- **Toolbar**: Simple (default), Standard, or Custom (choose each button). Everything hidden is in the ⋯ menu; the toolbar wraps instead of overflowing.
- **Display**: sticky name column and date header (optional sticky toolbar), day/week/month/year, today centred, fit all tasks, legend toggle, full screen (inside the Obsidian window, so menus and dialogs keep working).
- **Remembered per chart**: scale, mode, fit zoom, column widths and layout, table, sort, legend, height, scroll position, collapsed rows. Charts in the same note never share state (identified by position, or by an optional `id:` key in the YAML). Follows note renames and deletes. Reset per chart (⋯ menu) or for all charts (settings).

## Install

**BRAT**: install "Obsidian42 - BRAT", choose *Add Beta plugin* and enter `cozy51/obsidian-opengantt-enhanced`, then enable **OpenGantt Enhanced**.

**Manually**: download `main.js`, `manifest.json` and `styles.css` from [Releases](https://github.com/cozy51/obsidian-opengantt-enhanced/releases) into `<vault>/.obsidian/plugins/opengantt-enhanced/` and enable the plugin.

**With the original OpenGantt**: only one plugin can own ` ```gantt ` blocks. Enhanced warns at start-up and in its settings when the original is enabled. Disabling the original is recommended; otherwise use ` ```gantt-enhanced ` blocks (same syntax). Both share `.epq-*` CSS classes, so their styles can affect each other.

## Usage

### Start from a command
Open the command palette (Ctrl/Cmd+P), or type `/` in the editor (with the core "Slash commands" plugin on), and search for "gantt":

| Command | What it does |
| --- | --- |
| Insert sample Gantt chart | Inserts a sample at the cursor, dated around today (subtasks, actuals, progress, a milestone, tags and a marker) |
| Insert empty Gantt chart | Inserts a chart with one task starting today |
| Create new note with sample Gantt chart | Creates and opens a new note containing the sample |

Then edit it on the chart by dragging or right-clicking. When the original OpenGantt is enabled, the block is inserted as ` ```gantt-enhanced `.
Command names are registered in the language active at start-up; reload Obsidian after changing the language.

### Write it by hand

````markdown
```gantt
title: Release
rows:
  - label: Design
    plan: [2026-12-10, 2026-12-18]
    children:
      - label: Wireframes
        plan: [2026-12-10, 3d]
  - label: Build
    plan: [2026-12-21, 2027-01-15]
    fact: [2026-12-21]
    owner: Sato
```
````

The YAML is the same as OpenGantt's: see the [YAML reference](docs/ORIGINAL-README.md#-yaml-reference). Enhanced adds one optional top-level key, `id`.

## Development

```bash
npm ci
```

```bash
npm test
```

```bash
npm run build
```

```bash
npm run test:e2e
```

`npm run test:e2e` drives the real plugin code in Chromium against a stand-in for Obsidian's API; it is not a test inside Obsidian. Releases: bump `package.json`, `manifest.json`, `versions.json` and `CHANGELOG.md`, then push a tag equal to the version (e.g. `1.0.1`). See [CLAUDE.md](CLAUDE.md).

The standalone web/desktop app of the original (`app/`, `src-tauri/`) is not maintained in this fork.

## Licence

[Unlicense](LICENSE), like the original. Bundled libraries: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Thanks to JebbyCodes for OpenGantt.
