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
- **Long empty stretches**: on an old chart (or one far in the future) the empty time between the schedule and today is cut down to a narrow band marked with zigzags, showing how long ago the schedule ended ("1 yr 8 mo since end"). Day to year scales; "Shorten long empty stretches" in the settings turns it off. Display only.
- **Calendar**: weeks start on Monday; Saturday/Sunday colours; Japanese public holidays (incl. substitute and citizens' holidays) with names; company holidays (`2026-12-29..2027-01-03 Year end`, or yearly `12-29..01-03 Year end`). Display only: holidays never change date calculations.
- **Editing on the chart**: drag a bar to move it, drag its left/right edge to change the start/end (snaps to days at every scale, shows the dates while dragging, saves once when you let go); double-click a bar for quick edit; double-click a name to rename (Enter/Esc); right-click for edit, duplicate, add above/below, add subtask, move up/down, indent/outdent, colour, delete; drag the ⠿ grip to reorder rows (subtasks move with their parent); Ctrl/Cmd+Z and Ctrl+Shift+Z / Ctrl+Y.
- **Safe saving**: only the chart's own block is rewritten, keeping comments, key order, custom keys, other blocks and the rest of the note. The block is checked before writing; if it changed, nothing is written and the new YAML goes to the clipboard.
- **Design**: the default "Match Obsidian" preset follows your Obsidian theme (light, dark, Minimal...) and updates when it changes. Presets: Match Obsidian / Light / Dark / Ivory / Blue (plus the original themes). Per-colour overrides, row height, font size, name column width, bar height and radius in the settings. CSS snippets can override `--og-*`, `--tsg-*` and `--oge-*` variables.
- **Planned, actual and progress**: planned (blue) above actual (light green), with the progress as a dark green fill and a number inside the actual bar. A task without actual dates has its planned bar in the middle of the row. Four modes: planned, actual, stacked (`mode: split`, the default) and overlaid (`mode: overlay`); `mode: both` still works. Progress is only what you enter, never worked out from dates. Work in progress is drawn up to today. Managing actual work is off by default, so a plan-only chart never warns; turn it on per chart (⋯ menu or `trackActual: true`) or per task (quick edit, or `trackActual` on the task) and late tasks are outlined in orange, overdue ones in red. Colours, bar heights, gap, number, legend and default mode are in the settings. `hatch: true` brings the stripes back.
- **Hour scale** (`scale: hour`): Hour | Day | Week | Month | Year in the toolbar; ticks every 5/10/15/30/60 minutes (default 30) with labels that never overlap; a two-row header (date and weekday above, time below), day boundaries, schedules over several days and a "now" line. Working hours (default 8:00–18:00) and a lunch break (12:00–13:00); time outside them can be shown normally, shaded, or hidden (the axis is compressed for display only: saved times never change, and tasks running overnight stay visible with a dashed outline). Lunch, weekends, holidays and company holidays can be shown or hidden. Dragging snaps to 15 minutes by default (move, either end, plan and actual, across days), shows start, end and duration while dragging and saves once on release, with Undo/Redo. Quick edit takes dates and times and a duration (`2h`, `90m`) kept in step with the end, showing elapsed and working time. Tooltips show planned and actual start, end and duration and the differences. Date-only and timed tasks mix freely; switching the scale never rewrites a task. The clock button (or ⋯ → Hour scale) changes the tick, snap, non-working display, working hours and lunch for one chart without touching the note; defaults are in the settings.
- **Free time for meetings**: on the hour scale, the working time when no row is busy (less lunch and days off, from now on) is shown in green with its length. The shortest slot (30 min to 2 h) is set with the clock button or `freeTime: 60m`; ⋯ → Copy free time copies the slots as text for a message. A "meeting scheduler" template is in the command palette.
- **Toolbar**: Simple (default), Standard, or Custom (choose each button). Everything hidden is in the ⋯ menu; the toolbar wraps instead of overflowing.
- **Height and scrolling**: a chart is as tall as its visible rows (toolbar, header, rows and scrollbar, no empty space below), and follows adding, deleting, folding, filtering and row-height changes. Past the maximum height (600 px by default, 0 = no limit) the rows scroll inside the chart under a fixed header; otherwise the wheel scrolls the note as usual. Drag the bottom edge to fix a chart's height (double-click: automatic again); a chart with `height:` in its YAML keeps it. A clearly visible horizontal scrollbar sits right under the last row whenever the timeline is wider than the chart; Shift + wheel, a touchpad swipe and dragging the empty timeline also scroll sideways, while bars keep their own drag. When all the rows fit (nothing to scroll up and down), the plain mouse wheel scrolls sideways without Shift; at either end the note scrolls on (can be turned off in the settings). The information columns (progress, dates...) get a pinned pane of their own beside the names, so the timeline keeps at least half the width; the pane scrolls on its own and its border can be dragged. Scroll positions, pane width and height settings are remembered per chart and kept through edits, folding, column changes and full screen; switching the scale keeps the same dates in view.
- **Hide columns in one click**: hover a column header and click its eye button to hide that column; « in the name header hides all the table columns (names only) and » brings them back (with no column chosen, » opens the column list). No menu needed; remembered per chart, the note is not changed.
- **Display**: sticky name column and date header (optional sticky toolbar), hour/day/week/month/year, today centred, fit all tasks, legend toggle, full screen (inside the Obsidian window, so menus and dialogs keep working).
- **Remembered per chart**: scale, height (automatic/fixed, fixed height, maximum height), information pane width, hour-scale settings, mode, fit zoom, column widths and layout, table, sort, legend, height, scroll position, collapsed rows. Charts in the same note never share state (identified by position, or by an optional `id:` key in the YAML). Follows note renames and deletes. Reset per chart (⋯ menu) or for all charts (settings).

## Install

**BRAT**: install "Obsidian42 - BRAT", choose *Add Beta plugin* and enter `cozy51/obsidian-opengantt-enhanced`, then enable **OpenGantt Enhanced**. To update, run BRAT's *Check for updates to all beta plugins and UPDATE* command, or turn on auto-update at startup in BRAT's settings. A plugin added with a frozen version is not updated. If you installed manually, adding the repository to BRAT lets BRAT update it from then on (settings are kept).

**Manually**: download `main.js`, `manifest.json` and `styles.css` from [Releases](https://github.com/cozy51/obsidian-opengantt-enhanced/releases) into `<vault>/.obsidian/plugins/opengantt-enhanced/` and enable the plugin.

**With the original OpenGantt**: only one plugin can own ` ```gantt ` blocks. Enhanced warns at start-up and in its settings when the original is enabled. Disabling the original is recommended; otherwise use ` ```gantt-enhanced ` blocks (same syntax). Both share `.epq-*` CSS classes, so their styles can affect each other.

## Usage

### Start from a command
Open the command palette (Ctrl/Cmd+P), or type `/` in the editor (with the core "Slash commands" plugin on), and search for "gantt":

| Command | What it does |
| --- | --- |
| Insert sample Gantt chart | Inserts a sample at the cursor, dated around today (subtasks, actuals, progress, a milestone, tags and a marker) |
| Insert empty Gantt chart | Inserts a chart with one task starting today |
| Insert one-day work schedule | Inserts today's 8:00–18:00 schedule on the hour scale (30-minute ticks, lunch break) |
| Insert three-day work schedule | Inserts a three-day schedule from today (a parent per day, plan and actual, an overnight test, non-working hours hidden) |
| Insert meeting scheduler (find free time) | Inserts a chart of each member's busy times over the next three weekdays, with the time when everyone is free (an hour or more) in green |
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

The YAML is the same as OpenGantt's: see the [YAML reference](docs/ORIGINAL-README.md#-yaml-reference). Enhanced adds the optional top-level keys `id`, `maxHeight` (the most an automatic height grows to, in px; `none` for no limit), and `timeStep`, `snap`, `workingHours` and `freeTime` for the hour scale. A chart that sets the original `height` keeps that fixed height.

### Schedules with times

````markdown
```gantt
title: Performance test
scale: hour
timeStep: 30m          # 5m, 10m, 15m, 30m or 60m
snap: 15m              # drag snap (optional)
workingHours:
  start: "08:00"
  end: "18:00"
  breaks: [["12:00", "13:00"]]
  hideNonWorkingHours: true   # compress the time outside working hours (false shades it)
  # showBreaks: false         # compress the lunch break too
  # hideOffDays: true         # and weekends, holidays and company holidays
rows:
  - label: Prepare
    plan: ["2026-12-21 08:30", "2026-12-21 10:00"]
    fact: ["2026-12-21 08:35", "2026-12-21 10:15"]
  - label: Check
    plan: ["2026-12-21 10:00", 2h]
  - label: Evaluate
    plan: ["2026-12-22 09:00", 90m]
  - label: Endurance test
    plan: ["2026-12-22 13:00", "2026-12-23 10:00"]   # overnight
  - label: Witness day
    plan: [2026-12-23, 2026-12-23]                   # date-only tasks mix in
```
````

- Write times as `"YYYY-MM-DD HH:MM"` (quoted; a `T` also works). The end is a date and time or a length (`30m`, `90m`, `2h`, `1h30m`, `1.5h`, `3d`). An end before the start is swapped for display; impossible dates and times (`2026-02-30`, `25:00`) are ignored.
- A date without a time still means the whole day. `markers` take times too (`"2026-12-23 15:00 Witness"`).
- On the day, week, month and year scales timed tasks are drawn on the day grid.

### Finding a free slot for a meeting

Give each person a row and list the times they are busy under `plan` (one row takes several ranges). With `freeTime`, the time when everyone is free is shown in green, with its length.

````markdown
```gantt
title: Meeting scheduling
scale: hour
freeTime: 60m          # free slots of 60 min or more (30m, 90m, 2h ...; false: off)
workingHours:
  hideNonWorkingHours: true
  hideOffDays: true
rows:
  - label: Me
    plan:
      - ["2026-12-21 09:00", 1h]
      - ["2026-12-21 14:00", 2h]
  - label: Member A
    plan:
      - ["2026-12-21 08:00", 3h]
```
````

- Free time is working time (from `workingHours` or the settings) less the lunch break, days off (weekends, holidays and company holidays as set) and every row's planned and actual time, from now on.
- Parent bars don't count (their children do); folded rows do. A date-only range (`[2026-12-22]`) fills its whole day.
- The clock button chooses the shortest slot (30 min to 2 h) for one chart without touching the note. ⋯ → Copy free time copies the slots as text (`Mon 21 Dec 11:00 – 12:00 (1 h)`) to paste into a message. PNG and SVG exports show them too.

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

`npm run test:e2e` drives the real plugin code in Chromium against a stand-in for Obsidian's API; it is not a test inside Obsidian. Releases: bump `package.json`, `manifest.json`, `versions.json` and `CHANGELOG.md`, then merge to `main`: GitHub Actions tests, builds and publishes the tag and release (pushing a matching tag or running the workflow by hand also works). Changes without a version bump are not published, so BRAT does not see them. See [CLAUDE.md](CLAUDE.md).

The standalone web/desktop app of the original (`app/`, `src-tauri/`) is not maintained in this fork.

## Licence

[Unlicense](LICENSE), like the original. Bundled libraries: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Thanks to JebbyCodes for OpenGantt.
