// OpenGantt Enhanced: every user-facing string lives here, so the UI can be translated in one place.
//
//   t("toolbar.today")                 -> "今日" / "Today"
//   t("tip.days", { n: 5 })            -> "5日間" / "5 days"
//   fmtDate(date, "mdw")               -> "12/17（木）" / "Thu 17 Dec"
//
// To add a language: add a table to STRINGS (missing keys fall back to English) and a branch to the date
// helpers at the bottom. Keys and YAML syntax are never translated, so charts stay compatible everywhere.

const en = {
  // toolbar
  "tb.add": "Add task",
  "tb.edit": "Edit",
  "tb.today": "Today",
  "tb.day": "Day", "tb.week": "Week", "tb.month": "Month", "tb.year": "Year",
  "tb.planned": "Plan", "tb.actual": "Actual", "tb.split": "Both (stacked)", "tb.overlay": "Both (overlaid)",
  "tb.fullscreen": "Full screen", "tb.exitFullscreen": "Exit full screen",
  "tb.settings": "Settings",
  "tb.more": "More",
  "tb.expandAll": "Expand all", "tb.collapseAll": "Collapse all",
  "tb.table": "Table", "tb.columns": "Columns", "tb.sort": "Sort",
  "tb.filter": "Filter tasks", "tb.allTags": "All tags",
  "tb.legend": "Legend", "tb.print": "Print", "tb.export": "Export", "tb.theme": "Theme", "tb.help": "Help",
  "tb.reset": "Reset", "tb.undo": "Undo", "tb.redo": "Redo", "tb.fit": "Fit all",
  "tb.resetView": "Reset view settings",
  "tip.add": "Add a task at the end",
  "tip.edit": "Edit this chart with forms or YAML",
  "tip.today": "Scroll so today is in the middle",
  "tip.fullscreen": "Show the chart over the whole window",
  "tip.settings": "OpenGantt Enhanced settings",
  "tip.more": "More commands",
  "tip.table": "Show or hide the left-hand table",
  "tip.columns": "Choose, add and reorder table columns",
  "tip.sort": "Sort the rows (or click a column heading)",
  "tip.filter": "Filter tasks by name, notes or tag",
  "tip.print": "Print the whole chart (or save it as a PDF)",
  "tip.export": "Export as PNG, SVG or CSV",
  "tip.theme": "Colour theme and custom CSS",
  "tip.help": "Help, about and credits",
  "tip.reset": "Back to the chart as the YAML describes it",
  "tip.undo": "Undo (Ctrl+Z)", "tip.redo": "Redo (Ctrl+Shift+Z)",
  "tip.fit": "Fit every task into the visible width",
  "tip.resize": "Drag to set the chart's height (double-click: automatic height)",
  "tip.split": "Drag to change the width of the information columns (double-click: automatic)",
  "ly.title": "Chart height and scrolling", "ly.mode": "Height", "ly.auto": "Automatic (fit the rows)", "ly.fixed": "Fixed",
  "ly.height": "Fixed height", "ly.max": "Maximum height", "ly.none": "No limit", "ly.toAuto": "Automatic height",
  "ly.infoReset": "Reset column pane width", "ly.note": "Saved for this chart only. Automatic: as tall as the visible rows, up to the maximum, then the rows scroll inside the chart.",
  "tip.resizeCol": "Drag to resize, double-click to fit",
  "tip.dragRow": "Drag to reorder",
  "tip.sortedNoDrag": "Clear sorting and filtering to reorder by dragging",

  // legend
  "lg.planned": "Planned", "lg.actual": "Actual",
  "lg.progress": "Progress", "lg.delay": "Delayed", "lg.overdue": "Overdue", "lg.today": "Today", "lg.more": "More", "lg.less": "Less", "lg.marker": "Marker (deadline, holiday...)",
  "lg.markerShort": "Marker",
  "lg.text": "Task text", "lg.note1": "A one-date actual, ", "lg.note2": ", is work still in progress: its bar runs from that date to now.",
  "lg.saturday": "Saturday", "lg.sunday": "Sunday / holiday", "lg.companyHoliday": "Company holiday",

  // status
  "st.idle": "Not started", "st.progress": "In progress", "st.overdue": "Overdue", "st.done": "Completed", "st.late": "Completed late",

  // columns
  "col.name": "Name",
  "col.progress": "Progress", "col.planStart": "Start planned", "col.planEnd": "End planned",
  "col.actualStart": "Start actual", "col.actualEnd": "End actual", "col.planDays": "Planned days",
  "col.actualDays": "Actual days", "col.variance": "Variance", "col.status": "Status", "col.tags": "Tags",
  "col.notes": "Notes", "col.planRanges": "Planned ranges", "col.actualRanges": "Actual ranges",
  "col.custom": "{label} (custom)",
  "cell.ongoing": "ongoing", "cell.onTime": "On time", "cell.days": "{n} d",

  // tooltip
  "tip.planned": "Planned", "tip.actual": "Actual", "tip.dates": "Dates", "tip.fromSubtasks": "from subtasks",
  "tip.progress": "Progress", "tip.todayWord": "today", "tip.days": "{n} day", "tip.daysPl": "{n} days",
  "tip.planStart": "Planned start", "tip.planEnd": "Planned end", "tip.actualStart": "Actual start", "tip.actualEnd": "Actual end",
  "tip.status": "Status", "tip.startGap": "Start vs plan", "tip.endGap": "End vs plan", "tip.over": "{d} past the plan", "tip.statusWhy": "{s} ({a})",
  "al.overdue": "past the planned end", "al.notStarted": "past the planned start", "al.lateStart": "started late", "al.lateEnd": "finished late", "al.sep": ", ",

  // header menu / columns panel
  "hm.hide": "Hide \"{label}\"", "hm.left": "Move left", "hm.right": "Move right",
  "hm.asc": "Sort ascending", "hm.desc": "Sort descending", "hm.fit": "Fit width to text", "hm.choose": "Choose columns…",
  "cp.title": "Table columns", "cp.showAll": "Show all", "cp.reset": "Reset", "cp.fitWidths": "Fit widths",
  "cp.fitTip": "Forget dragged column widths; every column fits its text again",
  "cp.note": "Name is always shown. Drag ⠇ or use the arrows to reorder; you can also drag a column heading in the chart. Extra keys on a task (e.g. owner: Sam) appear here as their own columns.",
  "cp.yaml": "YAML", "cp.up": "Move {label} up", "cp.down": "Move {label} down",
  "sp.title": "Sort rows", "sp.by": "By", "sp.original": "Original order", "sp.order": "Order",
  "sp.asc": "Ascending", "sp.desc": "Descending",
  "sp.note": "Subtasks stay under their parent; only tasks with the same parent change places. Rows with nothing in that column go last. You can also click a column heading: once for ascending, again for descending, a third time to clear.",

  // export panel
  "ex.title": "Export", "ex.png": "PNG image", "ex.svg": "SVG (vector)", "ex.csv": "CSV table", "ex.options": "Options",
  "ex.page": "Print page", "ex.landscape": "Landscape", "ex.portrait": "Portrait", "ex.colours": "Image colours",
  "ex.light": "Light", "ex.dark": "Dark", "ex.incTitle": "Include title", "ex.incLegend": "Include legend",
  "ex.toVault": "Save into the vault, next to this note",
  "ex.note": "Print and exports show the whole chart with the rows and columns you have now. To make a PDF, choose Save as PDF in the print dialog. CSV lists every task and the columns shown in the table.",
  "ex.task": "Task", "ex.level": "Level",
  "ex.viewPlanned": "Planned", "ex.viewActual": "Actual", "ex.scale": "{s} scale",

  // theme panel
  "th.title": "Theme", "th.custom": "Custom CSS", "th.upload": "Upload .css…", "th.template": "Template", "th.clear": "Clear",
  "th.placeholder": "/* Paste CSS here, or upload a .css file */",
  "th.on": "Custom CSS is on ({n} lines). It is applied after the theme.",
  "th.off": "No custom CSS. Download the template to see every variable you can change.",

  // context menu & inline editing
  "cm.edit": "Edit…", "cm.duplicate": "Duplicate", "cm.addAbove": "Add task above", "cm.addBelow": "Add task below",
  "cm.addChild": "Add subtask", "cm.moveUp": "Move up", "cm.moveDown": "Move down", "cm.indent": "Make subtask of task above",
  "cm.outdent": "Move out of parent", "cm.color": "Colour", "cm.colorDefault": "Default colour", "cm.colorCustom": "Custom colour…",
  "cm.progress": "Progress", "cm.progressAuto": "Automatic", "cm.delete": "Delete", "cm.rename": "Rename",
  "cm.deleteConfirm": "Delete \"{name}\" and its {n} subtasks?",
  "cm.newTask": "New task",
  "tk.title": "Manage actual work", "tk.follow": "As the chart ({v})", "tk.stateOn": "on", "tk.stateOff": "off", "tk.on": "Managed", "tk.off": "Not managed",
  "ve.track": "Manage actual work (warn about delays and overdue tasks)", "ve.trackFollow": "As the chart",
  "qe.title": "Edit task", "qe.name": "Name", "qe.planned": "Planned", "qe.actual": "Actual", "qe.start": "Start", "qe.end": "End",
  "qe.progress": "Progress", "qe.auto": "none", "qe.color": "Colour", "qe.details": "More…", "qe.save": "Save", "qe.cancel": "Cancel",
  "qe.delete": "Delete", "qe.multi": "This task has several ranges; use More… to edit them.", "qe.open": "open (to today)",
  "dr.days": "{n} days", "dr.day": "{n} day",

  // notices / errors
  "n.saved": "Gantt: chart saved to the note.",
  "n.saveFailed": "Gantt: couldn't save into the note ({msg}). The new YAML is on your clipboard.",
  "n.notFound": "this block's place in the note could not be found",
  "n.changed": "the note changed since this chart was drawn",
  "n.noUndo": "Nothing to undo.", "n.noRedo": "Nothing to redo.",
  "n.undoConflict": "The chart was changed elsewhere, so the undo history was cleared.",
  "n.notEditable": "This chart can't be edited directly (its rows contain non-task entries). Use Edit instead.",
  "n.reformatted": "Gantt: the YAML layout of this chart could not be kept exactly, so it was rewritten.",
  "n.conflictOriginal": "OpenGantt Enhanced: the original OpenGantt plugin is also enabled. Both draw ```gantt blocks; disable one of them (or use ```gantt-enhanced).",
  "n.viewReset": "View settings for this chart were reset.",
  "n.copied": "Copied the YAML.", "n.copyFailed": "Couldn't copy.",

  // commands and samples (sample labels go into YAML values, so avoid ":" and "#")
  "cmd.insertSample": "Insert sample Gantt chart",
  "cmd.insertBlank": "Insert empty Gantt chart",
  "cmd.newSampleNote": "Create new note with sample Gantt chart",
  "n.sampleNoteName": "Gantt sample",
  "smp.title": "Project plan (sample)", "smp.design": "Design", "smp.research": "Research", "smp.spec": "Write spec",
  "smp.review": "Review", "smp.build": "Build", "smp.tag": "dev", "smp.test": "Test", "smp.release": "Release",
  "smp.task1": "Task 1",

  // Enhanced: hour scale
  "tb.hour": "Hour", "tip.timeSettings": "Hour scale settings (ticks, snapping, working hours)", "tip.now": "Scroll so now is in the middle",
  "dur.d": "{n} d", "dur.h": "{n} h", "dur.m": "{n} min", "dur.sep": " ",
  "tip.planDur": "Planned time", "tip.actualDur": "Actual time", "tip.working": "{e} elapsed, {w} working",
  "tip.durDiff": "Duration", "tip.later": "{d} later", "tip.earlier": "{d} earlier", "tip.longer": "{d} longer", "tip.shorter": "{d} shorter", "tip.same": "as planned",
  "tip.nowWord": "now", "tip.squeezed": "Partly in hidden non-working hours",
  // Enhanced: a long empty stretch cut out of the time axis
  "gap.y": "{n} yr", "gap.mo": "{n} mo", "gap.d": "{n} d", "gap.sep": " ",
  "gap.headAfter": "since end", "gap.headBefore": "to start",
  "gap.bodyAfter": "{d} since the last date ({date})", "gap.bodyBefore": "{d} until the first date ({date})",
  "gap.tip": "{from} – {to} is not shown (nothing scheduled)",
  "tip.hideCol": "Hide the {label} column", "tip.tbl.hide": "Hide the table columns (names only)", "tip.tbl.show": "Show the table columns", "tip.tbl.choose": "Choose the columns to show",
  "tm.title": "Hour scale", "tm.step": "Ticks", "tm.snap": "Snap", "tm.nonWorking": "Non-working hours", "tm.normal": "Normal", "tm.shade": "Shaded", "tm.hide": "Hidden (compressed)",
  "tm.work": "Working hours", "tm.break": "Lunch break", "tm.showBreaks": "Show lunch break", "tm.hideOffDays": "Hide days off when compressed", "tm.defaults": "Use defaults", "tm.min": "{n} min", "tm.note": "Saved for this chart only. Hiding time never changes the dates.",
  "tm.badRange": "The end time must be after the start time.", "tm.noBreak": "No lunch break is set.", "tm.offDaysHint": "Only when non-working hours are hidden (compressed).",
  "tm.about.normal": "Normal: every hour is shown alike (the lunch break is shaded when shown).", "tm.about.shade": "Shaded: hours outside working hours are shaded.", "tm.about.hide": "Hidden: only working hours are shown; dashed lines mark the hidden time.",
  "lg.offHours": "Non-working hours", "lg.break": "Break", "lg.squeezed": "Includes hidden hours",
  "qe.time": "Time", "qe.duration": "Duration", "qe.durationNone": "–", "qe.withTime": "with time", "qe.timeTip": "Leave the time empty for a whole day",
  "ve.time": "Time", "ve.durPh": "5d, 2h, 90m",
  "cmd.insertDay": "Insert one-day work schedule", "cmd.insertDays": "Insert three-day work schedule", "cmd.insertMeeting": "Insert meeting scheduler (find free time)",
  "smp.meetTitle": "Meeting scheduling", "smp.me": "Me", "smp.memberA": "Member A", "smp.memberB": "Member B",
  "smp.meetHint1": "List the times each person is busy under plan: the time when everyone is free (60 min or more, in working hours) is shown in green.",
  "smp.meetHint2": "\u22ef \u2192 Copy free time copies the list. freeTime: 30m shows 30 min or more; false turns it off.",
  "free.show": "Free time", "free.off": "Don't show", "free.atLeast": "{d} or more", "free.showMenu": "Show free time", "free.hide": "Hide free time",
  "free.copy": "Copy free time", "free.head": "Free time ({d} or more)", "free.none": "No free time on this chart's days.", "free.copied": "Copied {n} free slots.", "free.label": "Free", "free.line": "{r} ({d})",
  "free.about": "Green: working hours (less the lunch break and days off) with no task in any row, from now on. Tasks that are folded away count too; a date-only task fills its whole day.",
  "smp.dayTitle": "Work schedule", "smp.mail": "Email", "smp.design2": "Mechanical design", "smp.dreview": "Design review", "smp.drawing": "Drawings", "smp.perf": "Performance evaluation", "smp.docs": "Documents",
  "smp.daysTitle": "Witness test schedule", "smp.prep": "Test preparation", "smp.check": "Function check", "smp.endurance": "Endurance test", "smp.results": "Review results", "smp.dayN": "Day {n}", "smp.hoursHint": "Ticks, working hours and lunch follow the plugin settings and the clock button. To fix them for this chart:", "smp.report": "Report",
  "err.yaml": "YAML problem - {msg}", "err.noRows": "no rows found. Put tasks under rows:", "err.draw": "could not draw the chart - {msg}",
  "err.prefix": "Gantt: {msg}",
  "err.print": "Gantt: could not prepare the print layout - {msg}",
  "err.printFallback": "Gantt: printing isn't available here, so the chart is being exported as a PNG instead.",
  "err.png": "Gantt: could not export the image - {msg}", "err.svg": "Gantt: could not export the SVG - {msg}",
  "err.csv": "Gantt: could not export the table - {msg}", "n.savedFile": "Gantt: saved {path}",

  // editor dialog
  "ed.title": "Edit chart", "ed.visual": "Visual", "ed.yaml": "YAML", "ed.save": "Save to note", "ed.copy": "Copy YAML", "ed.cancel": "Cancel",
  "dlg.close": "Close", "dlg.closeTip": "Close (Esc)",
  "help.title": "OpenGantt Enhanced", "help.help": "Help", "help.about": "About", "help.credits": "Credits",

  // visual editor
  "ve.cantRead": "The YAML can't be read yet.", "ve.fixIt": "Fix it in the YAML tab, then come back here. Nothing has been changed.",
  "ve.empty": "the chart is empty",
  "ve.settings": "Chart settings", "ve.title": "Title", "ve.titlePh": "Defaults to the note name", "ve.scale": "Scale", "ve.show": "Show",
  "ve.planned": "Planned", "ve.actual": "Actual", "ve.both": "Default (from the settings)", "ve.split": "Both (stacked)", "ve.overlay": "Both (overlaid)",
  "ve.height": "Height (px)", "ve.padding": "Padding (days)", "ve.nameColors": "Name colours", "ve.ncTree": "By branch (family colours)",
  "ve.ncStatus": "By status", "ve.ncNone": "None", "ve.table": "Table", "ve.tableSaved": "Use my saved layout", "ve.tableShow": "Always show",
  "ve.tableHide": "Hide", "ve.sortBy": "Sort rows by", "ve.sortOrder": "Sort order",
  "ve.hatch": "Stripes on actual bars", "ve.progressBars": "Progress inside actual bars", "ve.weekends": "Shade weekends", "ve.tagLabels": "Tags on bars",
  "ve.startCollapsed": "Start collapsed", "ve.chooseCols": "Choose which columns this chart shows",
  "ve.markers": "Markers ({n})", "ve.markerDate": "Marker date", "ve.markerLabel": "Label (Deadline, Holiday...)", "ve.markerLabelAria": "Marker label",
  "ve.removeMarker": "Remove marker", "ve.addMarker": "+ Add marker", "ve.addMarkerTip": "Add a dated line for a deadline or holiday",
  "ve.endDate": "End date", "ve.startDate": "Start date", "ve.duration": "Duration",
  "ve.toDate": "to date", "ve.forLength": "for length", "ve.stillOpen": "still open (to today)", "ve.singleDay": "single day", "ve.milestone": "single day / milestone",
  "ve.removeRange": "Remove this range", "ve.addActual": "+ Add actual range", "ve.addPlanned": "+ Add planned range", "ve.addRangeTip": "Add another stretch of work",
  "ve.removeTag": "Remove tag {t}", "ve.addTag": "add tag", "ve.addTags": "Add tags (Enter or comma)",
  "ve.colorPh": "#d3869b or a name", "ve.colorAria": "Colour", "ve.pickColor": "Pick a colour",
  "ve.fieldName": "Field name", "ve.fieldValue": "Field value", "ve.removeField": "Remove field",
  "ve.up": "Move up", "ve.down": "Move down", "ve.outdent": "Outdent (make it a sibling of its parent)", "ve.indent": "Indent (make it a subtask of the task above)",
  "ve.subtask": "+ Subtask", "ve.subtaskTip": "Add a subtask", "ve.below": "+ Below", "ve.belowTip": "Add a task below",
  "ve.duplicate": "Duplicate", "ve.duplicateTip": "Duplicate this task and its subtasks", "ve.delete": "Delete", "ve.deleteTip": "Delete this task and its subtasks",
  "ve.name": "Name", "ve.progress": "Progress", "ve.progressPh": "60%", "ve.progressHint": "0–100%. Not worked out from the dates",
  "ve.barColor": "Bar colour", "ve.clear": "Clear", "ve.clearTip": "Use the default colour", "ve.tags": "Tags", "ve.notes": "Notes",
  "ve.customFields": "Custom fields (each becomes a table column)", "ve.addField": "+ Add field", "ve.addFieldTip": "Add a custom field such as owner or cost",
  "ve.untitled": "(untitled)", "ve.tasks": "Tasks", "ve.addTask": "+ Add task", "ve.addTaskTip": "Add a task at the end", "ve.noTasks": "No tasks yet. Add one to start.",
  "ve.copySuffix": " (copy)", "ve.newTask": "New task",
};

const ja = {
  "tb.add": "タスク追加",
  "tb.edit": "編集",
  "tb.today": "今日",
  "tb.day": "日", "tb.week": "週", "tb.month": "月", "tb.year": "年",
  "tb.planned": "予定", "tb.actual": "実績", "tb.split": "予定・実績（上下）", "tb.overlay": "予定・実績（重ね合わせ）",
  "tb.fullscreen": "全画面", "tb.exitFullscreen": "全画面終了",
  "tb.settings": "設定",
  "tb.more": "詳細",
  "tb.expandAll": "すべて展開", "tb.collapseAll": "すべて折りたたむ",
  "tb.table": "表", "tb.columns": "表示列", "tb.sort": "並べ替え",
  "tb.filter": "タスク検索", "tb.allTags": "すべてのタグ",
  "tb.legend": "凡例", "tb.print": "印刷", "tb.export": "出力", "tb.theme": "テーマ", "tb.help": "ヘルプ",
  "tb.reset": "リセット", "tb.undo": "元に戻す", "tb.redo": "やり直し", "tb.fit": "全体表示",
  "tb.resetView": "表示設定をリセット",
  "tip.add": "末尾にタスクを追加",
  "tip.edit": "フォームまたはYAMLでこのチャートを編集",
  "tip.today": "今日が中央に来るようにスクロール",
  "tip.fullscreen": "ウィンドウ全体にチャートを表示",
  "tip.settings": "OpenGantt Enhanced の設定",
  "tip.more": "その他のコマンド",
  "tip.table": "左側の表の表示・非表示",
  "tip.columns": "表の列の表示・追加・並べ替え",
  "tip.sort": "行を並べ替え（列見出しのクリックでも可）",
  "tip.filter": "タスク名・メモ・タグで検索",
  "tip.print": "チャート全体を印刷（PDF保存も可）",
  "tip.export": "PNG・SVG・CSVで出力",
  "tip.theme": "配色テーマとカスタムCSS",
  "tip.help": "ヘルプ・バージョン情報・クレジット",
  "tip.reset": "YAMLに書かれた状態に戻す",
  "tip.undo": "元に戻す（Ctrl+Z）", "tip.redo": "やり直し（Ctrl+Shift+Z）",
  "tip.fit": "すべてのタスクが表示幅に収まるように調整",
  "tip.resize": "ドラッグでチャートの高さを固定（ダブルクリックで自動調整に戻す）",
  "tip.split": "ドラッグでタスク情報の列の幅を変更（ダブルクリックで自動）",
  "ly.title": "高さとスクロールの設定", "ly.mode": "高さ", "ly.auto": "自動調整（行数に合わせる）", "ly.fixed": "固定",
  "ly.height": "固定の高さ", "ly.max": "最大の高さ", "ly.none": "制限なし", "ly.toAuto": "高さを自動調整に戻す",
  "ly.infoReset": "情報列の幅を自動に戻す", "ly.note": "このチャートだけに保存されます。自動調整では表示中の行に合わせた高さになり、最大の高さを超えるとチャート内でスクロールします。",
  "tip.resizeCol": "ドラッグで幅を変更、ダブルクリックで自動調整",
  "tip.dragRow": "ドラッグで並べ替え",
  "tip.sortedNoDrag": "ドラッグで並べ替えるには、並べ替えと検索を解除してください",

  "lg.planned": "予定", "lg.actual": "実績",
  "lg.progress": "進捗率", "lg.delay": "遅延", "lg.overdue": "期限超過", "lg.today": "本日", "lg.more": "詳細", "lg.less": "閉じる", "lg.marker": "マーカー（締切・休日など）",
  "lg.markerShort": "マーカー",
  "lg.text": "タスク名の色", "lg.note1": "日付が1つだけの実績 ", "lg.note2": " は進行中を表し、その日から現在までの実績バーで表示されます。",
  "lg.saturday": "土曜日", "lg.sunday": "日曜日・祝日", "lg.companyHoliday": "会社休日",

  "st.idle": "未着手", "st.progress": "進行中", "st.overdue": "期限超過", "st.done": "完了", "st.late": "遅延完了",

  "col.name": "タスク名",
  "col.progress": "進捗", "col.planStart": "予定開始", "col.planEnd": "予定終了",
  "col.actualStart": "実績開始", "col.actualEnd": "実績終了", "col.planDays": "予定日数",
  "col.actualDays": "実績日数", "col.variance": "差異", "col.status": "状態", "col.tags": "タグ",
  "col.notes": "メモ", "col.planRanges": "予定期間", "col.actualRanges": "実績期間",
  "col.custom": "{label}（独自）",
  "cell.ongoing": "進行中", "cell.onTime": "予定通り", "cell.days": "{n}日",

  "tip.planned": "予定", "tip.actual": "実績", "tip.dates": "日付", "tip.fromSubtasks": "子タスクから算出",
  "tip.progress": "進捗率", "tip.todayWord": "今日", "tip.days": "{n}日間", "tip.daysPl": "{n}日間",
  "tip.planStart": "予定開始日", "tip.planEnd": "予定終了日", "tip.actualStart": "実績開始日", "tip.actualEnd": "実績終了日",
  "tip.status": "タスク状態", "tip.startGap": "開始日の差", "tip.endGap": "終了日の差", "tip.over": "{d}超過", "tip.statusWhy": "{s}（{a}）",
  "al.overdue": "予定終了日を超過", "al.notStarted": "予定開始日を超過", "al.lateStart": "開始遅れ", "al.lateEnd": "終了遅れ", "al.sep": "・",

  "hm.hide": "「{label}」を非表示", "hm.left": "左へ移動", "hm.right": "右へ移動",
  "hm.asc": "昇順で並べ替え", "hm.desc": "降順で並べ替え", "hm.fit": "幅を文字に合わせる", "hm.choose": "表示列を選択…",
  "cp.title": "表の列", "cp.showAll": "すべて表示", "cp.reset": "リセット", "cp.fitWidths": "幅を自動調整",
  "cp.fitTip": "ドラッグで変更した列幅を解除し、文字に合わせます",
  "cp.note": "タスク名は常に表示されます。⠇ をドラッグするか矢印で並べ替えます。チャートの列見出しをドラッグしても並べ替えられます。タスクに独自の項目（例: owner: 山田）を書くと、ここに列として表示されます。",
  "cp.yaml": "YAML", "cp.up": "{label} を上へ", "cp.down": "{label} を下へ",
  "sp.title": "行の並べ替え", "sp.by": "基準", "sp.original": "元の順序", "sp.order": "順序",
  "sp.asc": "昇順", "sp.desc": "降順",
  "sp.note": "子タスクは親の下に残り、同じ親を持つタスク同士だけが入れ替わります。値のない行は最後になります。列見出しのクリックでも並べ替えられます（1回目: 昇順、2回目: 降順、3回目: 解除）。",

  "ex.title": "出力", "ex.png": "PNG画像", "ex.svg": "SVG（ベクター）", "ex.csv": "CSV表", "ex.options": "オプション",
  "ex.page": "印刷の向き", "ex.landscape": "横", "ex.portrait": "縦", "ex.colours": "画像の配色",
  "ex.light": "ライト", "ex.dark": "ダーク", "ex.incTitle": "タイトルを含める", "ex.incLegend": "凡例を含める",
  "ex.toVault": "このノートと同じ場所に保存",
  "ex.note": "印刷と出力には、現在の行と列でチャート全体が含まれます。PDFにするには印刷ダイアログで「PDFとして保存」を選びます。CSVにはすべてのタスクと表示中の列が含まれます。",
  "ex.task": "タスク", "ex.level": "階層",
  "ex.viewPlanned": "予定", "ex.viewActual": "実績", "ex.scale": "{s}単位",

  "th.title": "テーマ", "th.custom": "カスタムCSS", "th.upload": ".cssを読み込む…", "th.template": "テンプレート", "th.clear": "クリア",
  "th.placeholder": "/* ここにCSSを貼り付けるか、.cssファイルを読み込みます */",
  "th.on": "カスタムCSSが有効です（{n}行）。テーマの後に適用されます。",
  "th.off": "カスタムCSSはありません。変更できる変数はテンプレートで確認できます。",

  "cm.edit": "編集…", "cm.duplicate": "複製", "cm.addAbove": "上に追加", "cm.addBelow": "下に追加",
  "cm.addChild": "子タスク追加", "cm.moveUp": "上へ移動", "cm.moveDown": "下へ移動", "cm.indent": "上のタスクの子にする",
  "cm.outdent": "親から外す", "cm.color": "色変更", "cm.colorDefault": "既定の色", "cm.colorCustom": "任意の色…",
  "cm.progress": "進捗", "cm.progressAuto": "自動", "cm.delete": "削除", "cm.rename": "名前を変更",
  "cm.deleteConfirm": "「{name}」と子タスク{n}件を削除しますか？",
  "cm.newTask": "新しいタスク",
  "tk.title": "実績管理", "tk.follow": "ガントチャートの設定に従う（{v}）", "tk.stateOn": "ON", "tk.stateOff": "OFF", "tk.on": "実績管理あり", "tk.off": "実績管理なし",
  "ve.track": "実績管理（遅延・期限超過を警告）", "ve.trackFollow": "ガントチャートの設定に従う",
  "qe.title": "タスクの編集", "qe.name": "タスク名", "qe.planned": "予定", "qe.actual": "実績", "qe.start": "開始", "qe.end": "終了",
  "qe.progress": "進捗", "qe.auto": "未入力", "qe.color": "色", "qe.details": "詳細…", "qe.save": "保存", "qe.cancel": "キャンセル",
  "qe.delete": "削除", "qe.multi": "複数の期間があります。「詳細…」から編集してください。", "qe.open": "進行中（今日まで）",
  "dr.days": "{n}日間", "dr.day": "{n}日間",

  "n.saved": "Gantt: ノートに保存しました。",
  "n.saveFailed": "Gantt: ノートに保存できませんでした（{msg}）。新しいYAMLをクリップボードにコピーしました。",
  "n.notFound": "ノート内でこのブロックの位置が見つかりません",
  "n.changed": "チャートの表示後にノートが変更されました",
  "n.noUndo": "元に戻す操作はありません。", "n.noRedo": "やり直す操作はありません。",
  "n.undoConflict": "チャートが別の場所で変更されたため、操作履歴を消去しました。",
  "n.notEditable": "このチャートは直接編集できません（行にタスク以外の項目があります）。「編集」を使ってください。",
  "n.reformatted": "Gantt: このチャートのYAMLの書式を保持できなかったため、整形し直しました。",
  "n.conflictOriginal": "OpenGantt Enhanced: オリジナルの OpenGantt プラグインも有効です。どちらも ```gantt ブロックを描画するため、どちらかを無効にしてください（または ```gantt-enhanced を使用）。",
  "n.viewReset": "このチャートの表示設定をリセットしました。",
  "n.copied": "YAMLをコピーしました。", "n.copyFailed": "コピーできませんでした。",

  // コマンドとサンプル（サンプルの名前は YAML の値になるので「:」「#」を使わない）
  "cmd.insertSample": "ガントチャートのサンプルを挿入",
  "cmd.insertBlank": "空のガントチャートを挿入",
  "cmd.newSampleNote": "サンプルのガントチャートで新規ノートを作成",
  "n.sampleNoteName": "ガントチャートのサンプル",
  "smp.title": "プロジェクト計画（サンプル）", "smp.design": "設計", "smp.research": "調査", "smp.spec": "仕様書作成",
  "smp.review": "レビュー", "smp.build": "実装", "smp.tag": "開発", "smp.test": "テスト", "smp.release": "リリース",
  "smp.task1": "タスク1",

  // Enhanced: 時間表示
  "tb.hour": "時間", "tip.timeSettings": "時間表示の設定（目盛り・スナップ・稼働時間）", "tip.now": "現在時刻が中央に来るようにスクロール",
  "dur.d": "{n}日", "dur.h": "{n}時間", "dur.m": "{n}分", "dur.sep": "",
  "tip.planDur": "予定作業時間", "tip.actualDur": "実績作業時間", "tip.working": "経過 {e}・稼働 {w}",
  "tip.durDiff": "作業時間", "tip.later": "{d}遅れ", "tip.earlier": "{d}早い", "tip.longer": "{d}長い", "tip.shorter": "{d}短い", "tip.same": "予定通り",
  "tip.nowWord": "現在", "tip.squeezed": "非表示の非稼働時間を含みます",
  // Enhanced: 時間軸から省略した長い空白期間
  "gap.y": "{n}年", "gap.mo": "{n}か月", "gap.d": "{n}日", "gap.sep": "",
  "gap.headAfter": "経過", "gap.headBefore": "開始まで",
  "gap.bodyAfter": "最後の予定（{date}）から {d} 経過", "gap.bodyBefore": "最初の予定（{date}）まで あと {d}",
  "gap.tip": "{from} – {to} は予定がないため省略しています",
  "tip.hideCol": "「{label}」列を非表示", "tip.tbl.hide": "表の列をすべて隠す（タスク名だけにする）", "tip.tbl.show": "表の列を表示", "tip.tbl.choose": "表示する列を選ぶ",
  "tm.title": "時間表示の設定", "tm.step": "目盛り間隔", "tm.snap": "スナップ", "tm.nonWorking": "非稼働時間", "tm.normal": "通常表示", "tm.shade": "背景色で区別", "tm.hide": "非表示（圧縮）",
  "tm.work": "稼働時間", "tm.break": "昼休み", "tm.showBreaks": "昼休みを表示", "tm.hideOffDays": "圧縮時に休日を詰める", "tm.defaults": "既定に戻す", "tm.min": "{n}分", "tm.note": "このチャートだけに保存されます。表示を詰めても日時は変わりません。",
  "tm.badRange": "終了時刻は開始時刻より後にしてください。", "tm.noBreak": "昼休みが設定されていません。", "tm.offDaysHint": "非稼働時間を「非表示（圧縮）」にしたときに使えます。",
  "tm.about.normal": "通常表示：すべての時間を同じように表示します（昼休みは表示する場合に色分け）。", "tm.about.shade": "背景色で区別：稼働時間外を背景色で示します。", "tm.about.hide": "非表示（圧縮）：稼働時間だけを表示し、詰めた位置を破線で示します。",
  "lg.offHours": "非稼働時間", "lg.break": "休憩", "lg.squeezed": "非表示時間を含む",
  "qe.time": "時刻", "qe.duration": "作業時間", "qe.durationNone": "–", "qe.withTime": "時刻あり", "qe.timeTip": "時刻を空にすると終日になります",
  "ve.time": "時刻", "ve.durPh": "5d, 2h, 90m",
  "cmd.insertDay": "1日の作業スケジュールを挿入", "cmd.insertDays": "3日間の作業スケジュールを挿入", "cmd.insertMeeting": "打ち合わせの日程調整（空き時間の確認）を挿入",
  "smp.meetTitle": "打ち合わせの日程調整", "smp.me": "自分", "smp.memberA": "Aさん", "smp.memberB": "Bさん",
  "smp.meetHint1": "各メンバーの予定が入っている時間を plan に並べると、全員が空いている時間（稼働時間内で60分以上）が緑で表示されます。",
  "smp.meetHint2": "「⋯」→「空き時間をコピー」で一覧をコピーできます。freeTime: 30m で30分以上、false で非表示。",
  "free.show": "空き時間", "free.off": "表示しない", "free.atLeast": "{d}以上", "free.showMenu": "空き時間を表示", "free.hide": "空き時間を隠す",
  "free.copy": "空き時間をコピー", "free.head": "空き時間（{d}以上）", "free.none": "このチャートの日付には空き時間がありません。", "free.copied": "空き時間を {n} 件コピーしました。", "free.label": "空き", "free.line": "{r}（{d}）",
  "free.about": "緑：どの行にも予定がない稼働時間（昼休み・休日を除く、現在以降）。折りたたんだ行の予定も含みます。日付だけの予定はその日全体をふさぎます。",
  "smp.dayTitle": "1日の作業スケジュール", "smp.mail": "メール確認", "smp.design2": "機械設計", "smp.dreview": "設計レビュー", "smp.drawing": "図面作成", "smp.perf": "性能評価", "smp.docs": "資料作成",
  "smp.daysTitle": "立会試験スケジュール", "smp.prep": "試験準備", "smp.check": "動作確認", "smp.endurance": "耐久試験", "smp.results": "結果確認", "smp.dayN": "{n}日目", "smp.hoursHint": "目盛り間隔・稼働時間・昼休みは設定画面と時計ボタンに従います。このチャートで固定する場合：", "smp.report": "報告書作成",
  "err.yaml": "YAMLの記述に問題があります - {msg}", "err.noRows": "タスクがありません。rows: の下にタスクを記述してください", "err.draw": "チャートを描画できませんでした - {msg}",
  "err.prefix": "Gantt: {msg}",
  "err.print": "Gantt: 印刷レイアウトを作成できませんでした - {msg}",
  "err.printFallback": "Gantt: この環境では印刷できないため、PNG画像として出力します。",
  "err.png": "Gantt: 画像を出力できませんでした - {msg}", "err.svg": "Gantt: SVGを出力できませんでした - {msg}",
  "err.csv": "Gantt: 表を出力できませんでした - {msg}", "n.savedFile": "Gantt: {path} に保存しました",

  "ed.title": "チャートの編集", "ed.visual": "フォーム", "ed.yaml": "YAML", "ed.save": "ノートに保存", "ed.copy": "YAMLをコピー", "ed.cancel": "キャンセル",
  "dlg.close": "閉じる", "dlg.closeTip": "閉じる（Esc）",
  "help.title": "OpenGantt Enhanced", "help.help": "ヘルプ", "help.about": "バージョン情報", "help.credits": "クレジット",

  "ve.cantRead": "YAMLを読み込めません。", "ve.fixIt": "YAMLタブで修正してから戻ってください。何も変更されていません。",
  "ve.empty": "チャートが空です",
  "ve.settings": "チャートの設定", "ve.title": "タイトル", "ve.titlePh": "省略時はノート名", "ve.scale": "表示単位", "ve.show": "表示",
  "ve.planned": "予定", "ve.actual": "実績", "ve.both": "既定（設定画面の表示モード）", "ve.split": "予定・実績（上下）", "ve.overlay": "予定・実績（重ね合わせ）",
  "ve.height": "高さ（px）", "ve.padding": "余白（日）", "ve.nameColors": "タスク名の色", "ve.ncTree": "系統ごと（ファミリーカラー）",
  "ve.ncStatus": "状態ごと", "ve.ncNone": "なし", "ve.table": "表", "ve.tableSaved": "保存した設定に従う", "ve.tableShow": "常に表示",
  "ve.tableHide": "非表示", "ve.sortBy": "並べ替えの基準", "ve.sortOrder": "並べ替えの順序",
  "ve.hatch": "実績バーに斜線を重ねる", "ve.progressBars": "実績バー内に進捗率を表示", "ve.weekends": "週末を網掛け", "ve.tagLabels": "バーの横にタグ",
  "ve.startCollapsed": "折りたたんで開始", "ve.chooseCols": "このチャートで表示する列を指定する",
  "ve.markers": "マーカー（{n}）", "ve.markerDate": "マーカーの日付", "ve.markerLabel": "ラベル（締切、休日など）", "ve.markerLabelAria": "マーカーのラベル",
  "ve.removeMarker": "マーカーを削除", "ve.addMarker": "+ マーカー追加", "ve.addMarkerTip": "締切や休日を示す縦線を追加",
  "ve.endDate": "終了日", "ve.startDate": "開始日", "ve.duration": "期間",
  "ve.toDate": "終了日指定", "ve.forLength": "期間指定", "ve.stillOpen": "進行中（今日まで）", "ve.singleDay": "1日のみ", "ve.milestone": "1日のみ・マイルストーン",
  "ve.removeRange": "この期間を削除", "ve.addActual": "+ 実績期間を追加", "ve.addPlanned": "+ 予定期間を追加", "ve.addRangeTip": "作業期間を追加",
  "ve.removeTag": "タグ {t} を削除", "ve.addTag": "タグ追加", "ve.addTags": "タグを追加（Enterまたはカンマ）",
  "ve.colorPh": "#d3869b または色名", "ve.colorAria": "色", "ve.pickColor": "色を選択",
  "ve.fieldName": "項目名", "ve.fieldValue": "値", "ve.removeField": "項目を削除",
  "ve.up": "上へ移動", "ve.down": "下へ移動", "ve.outdent": "字上げ（親と同じ階層にする）", "ve.indent": "字下げ（上のタスクの子にする）",
  "ve.subtask": "+ 子タスク", "ve.subtaskTip": "子タスクを追加", "ve.below": "+ 下に追加", "ve.belowTip": "下にタスクを追加",
  "ve.duplicate": "複製", "ve.duplicateTip": "このタスクと子タスクを複製", "ve.delete": "削除", "ve.deleteTip": "このタスクと子タスクを削除",
  "ve.name": "タスク名", "ve.progress": "進捗", "ve.progressPh": "60%", "ve.progressHint": "0〜100%（日程からは計算しません）",
  "ve.barColor": "バーの色", "ve.clear": "クリア", "ve.clearTip": "既定の色に戻す", "ve.tags": "タグ", "ve.notes": "メモ",
  "ve.customFields": "独自項目（それぞれ表の列になります）", "ve.addField": "+ 項目追加", "ve.addFieldTip": "担当者や費用などの独自項目を追加",
  "ve.untitled": "（無題）", "ve.tasks": "タスク", "ve.addTask": "+ タスク追加", "ve.addTaskTip": "末尾にタスクを追加", "ve.noTasks": "タスクがありません。追加してください。",
  "ve.copySuffix": "（コピー）", "ve.newTask": "新しいタスク",
};

export const STRINGS = { en, ja };
export const LOCALES = Object.keys(STRINGS);

let current = "en";

export const getLocale = () => current;
export function setLocale(locale) {
  current = STRINGS[locale] ? locale : "en";
  return current;
}

// "auto" follows Obsidian's own language (stored in localStorage as "language"; empty means English).
export function resolveLocale(setting = "auto") {
  if (setting && setting !== "auto" && STRINGS[setting]) return setting;
  let lang = "";
  try { lang = globalThis.localStorage?.getItem("language") ?? ""; } catch { /* no storage */ }
  if (!lang) { try { lang = globalThis.moment?.locale?.() ?? ""; } catch { /* no moment */ } }
  lang = String(lang).toLowerCase();
  return lang.startsWith("ja") ? "ja" : "en";
}

export function t(key, vars) {
  let s = STRINGS[current]?.[key] ?? en[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
  return s;
}

// ---- dates (all dates in this program are UTC midnights) -------------------------------------------------------

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MON_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WD_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WD_JA = ["日", "月", "火", "水", "木", "金", "土"];

export const weekdayName = (d) => (current === "ja" ? WD_JA : WD_EN)[d.getUTCDay()];

// styles: d (day number), md, mdw, ymd, ymdw, ymdShort, month, monthShort, year, yearShort, ym, ymShort
export function fmtDate(d, style = "ymd") {
  if (!d) return "";
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  if (current === "ja") {
    switch (style) {
      case "d": return String(day);
      case "md": return `${m + 1}/${day}`;
      case "mdw": return `${m + 1}/${day}（${WD_JA[d.getUTCDay()]}）`;
      case "ymdw": return `${y}/${m + 1}/${day}（${WD_JA[d.getUTCDay()]}）`;
      case "ymdShort": return `${String(y).slice(2)}/${m + 1}/${day}`;
      case "month": return `${m + 1}月`;
      case "monthShort": return `${m + 1}`;
      case "year": return `${y}年`;
      case "yearShort": return `${String(y).slice(2)}年`;
      case "ym": return `${y}年${m + 1}月`;
      case "ymShort": return `${String(y).slice(2)}年${m + 1}月`;
      default: return `${y}/${m + 1}/${day}`;
    }
  }
  switch (style) {
    case "d": return String(day);
    case "md": return `${day} ${MON[m]}`;
    case "mdw": return `${WD_EN[d.getUTCDay()]} ${day} ${MON[m]}`;
    case "ymdw": return `${WD_EN[d.getUTCDay()]} ${day} ${MON[m]} ${y}`;
    case "ymdShort": return `${day} ${MON[m]} ${String(y).slice(2)}`;
    case "month": return MON[m];
    case "monthShort": return MON[m][0];
    case "year": return String(y);
    case "yearShort": return `'${String(y).slice(2)}`;
    case "ym": return `${MON_LONG[m]} ${y}`;
    case "ymShort": return `${MON[m]} ${y}`;
    default: return `${day} ${MON[m]} ${y}`;
  }
}

export const scaleName = (s) => t(`tb.${s}`);

// Enhanced: a moment with its time, "12/21（月） 08:30", and a timed range, "12/21（月） 08:30 – 10:00" (the date is
// repeated only when the range ends on another day). Wall-clock dates are UTC (see datetime.js).
export const fmtClock = (d) => new Date(+d).toISOString().slice(11, 16);
export const fmtDateTime = (d) => `${fmtDate(new Date(+d), "mdw")} ${fmtClock(d)}`;
export function fmtTimeRange(start, stop, { openWord = null } = {}) {
  const a = new Date(+start);
  if (openWord) return `${fmtDateTime(a)} – ${openWord}`;
  if (+stop === +a) return fmtDateTime(a);
  // An end at midnight is "24:00" of the day before, so 13:00 – 24:00 stays one day.
  const midnight = fmtClock(stop) === "00:00";
  const endDay = new Date(+stop - (midnight ? 1 : 0));
  const endClock = midnight ? "24:00" : fmtClock(stop);
  const sameDay = endDay.toISOString().slice(0, 10) === a.toISOString().slice(0, 10);
  return `${fmtDateTime(a)} – ${sameDay ? endClock : `${fmtDate(endDay, "mdw")} ${endClock}`}`;
}

// Enhanced: a calendar length between two dates, "1年9か月" / "1 yr 9 mo"; under a month, in days.
export function spanText(from, to) {
  let a = new Date(+from);
  let b = new Date(+to);
  if (b < a) [a, b] = [b, a];
  let months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
  if (b.getUTCDate() < a.getUTCDate()) months -= 1;
  if (months < 1) return t("gap.d", { n: Math.round((+b - +a) / 86400000) });
  const y = Math.floor(months / 12);
  const m = months % 12;
  const parts = [];
  if (y) parts.push(t("gap.y", { n: y }));
  if (m) parts.push(t("gap.mo", { n: m }));
  return parts.join(t("gap.sep"));
}
