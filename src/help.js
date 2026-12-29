// The Help, About and Credits text, shown in a dialog from both the Obsidian block and the standalone app.
import { h } from "./dom.js";
import { getLocale } from "./i18n.js";

export const REPO_URL = "https://github.com/JebbyCodes/OpenGantt";
export const ENHANCED_URL = "https://github.com/cozy51/obsidian-opengantt-enhanced";

const code = (text) => h("pre", { class: "epq-help-code" }, h("code", { text }));
const sec = (title, ...kids) => h("section", { class: "epq-help-sec" }, h("h3", { text: title }), ...kids);
const p = (...kids) => h("p", {}, ...kids);
const k = (text) => h("kbd", { text });

// Enhanced: the chart's own GUI (drag, right-click, inline rename) and a Japanese version of the help.
function enhancedHelp(ja) {
  const items = ja ? [
    ["バーをドラッグ", "日程を移動（日単位でスナップ）。左端・右端のドラッグで開始日・終了日を変更します。"],
    ["バーをダブルクリック", "タスクの簡易編集（日付・進捗・色）。「詳細…」でフォーム編集を開きます。"],
    ["タスク名をダブルクリック", "名前をその場で編集。Enterで確定、Escでキャンセル。"],
    ["右クリック", "編集・複製・上下に追加・子タスク追加・移動・色変更・削除など。"],
    ["行の左端の ⠿ をドラッグ", "行を並べ替え（並べ替え・検索中は無効）。"],
    ["Ctrl+Z / Ctrl+Shift+Z", "チャートにフォーカスがあるときに元に戻す／やり直し。"],
  ] : [
    ["Drag a bar", "move it (snaps to whole days). Drag its left or right edge to change the start or end date."],
    ["Double-click a bar", "quick edit (dates, progress, colour). More… opens the full form editor."],
    ["Double-click a task name", "rename it in place. Enter saves, Esc cancels."],
    ["Right-click", "edit, duplicate, add above/below, add subtask, move, colour, delete and more."],
    ["Drag ⠿ at the left of a row", "reorder rows (off while sorting or filtering)."],
    ["Ctrl+Z / Ctrl+Shift+Z", "undo / redo while the chart has focus."],
  ];
  return sec(ja ? "チャート上での編集（Enhanced）" : "Editing on the chart (Enhanced)",
    h("ul", {}, ...items.map(([a, b]) => h("li", {}, h("b", { text: a }), ja ? "：" : ": ", b))),
    p(ja ? "変更はすぐにノートのコードブロックへ保存されます。コメントや書式は可能な限り保持され、ガントチャート以外の本文は変更されません。" : "Changes are saved straight into the note's code block. Comments and layout are kept wherever possible, and nothing outside the chart is touched."));
}

function renderHelpJa(el) {
  el.append(
    enhancedHelp(true),
    sec("はじめに",
      p("チャートは短いYAMLで記述します。ノートに ", h("code", { text: "gantt" }), " コードブロックを作成してください（オリジナル版と同時に使う場合は ", h("code", { text: "gantt-enhanced" }), "）。"),
      code(`title: 開発スケジュール
scale: week
rows:
  - label: 構想設計
    plan: [2026-12-17, 2026-12-21]
    fact: [2026-12-17, 2026-12-22]
  - label: 詳細設計
    plan: [2026-12-22, 3w]
    fact: [2026-12-23]            # 開始済み・未完了`)),
    sec("タスクの項目",
      h("ul", {},
        h("li", {}, h("code", { text: "label" }), " タスク名"),
        h("li", {}, h("code", { text: "plan" }), " / ", h("code", { text: "fact" }), " 予定と実績： ", h("code", { text: "[開始, 終了]" }), "、", h("code", { text: "[開始, 5d]" }), "（期間：d=日、w=週、h=時間、m=分）、", h("code", { text: "[開始]" }), "。日付が1つだけの実績は進行中を表します。時刻付き： ", h("code", { text: '["2026-12-21 08:30", 90m]' }), "。"),
        h("li", {}, "複数の期間： ", h("code", { text: "plan: [2026-09-07, 2026-09-10], [2026-09-21, 2026-09-25]" })),
        h("li", {}, h("code", { text: "progress" }), " 進捗（", h("code", { text: "60%" }), "）、", h("code", { text: "color" }), " バーの色、", h("code", { text: "tags" }), " タグ、", h("code", { text: "notes" }), " メモ（ホバーで表示）"),
        h("li", {}, h("code", { text: "children" }), " 子タスク。日付のない親は子タスクの期間に合わせて表示されます。"),
        h("li", {}, "その他の項目（", h("code", { text: "owner: 山田" }), "）は表の列として表示できます。"))),
    sec("チャートの設定",
      h("ul", {},
        h("li", {}, h("code", { text: "scale" }), " hour・day・week・month・year、", h("code", { text: "mode" }), " planned・actual・split（上下）・overlay（重ね合わせ）"),
        h("li", {}, "時間表示： ", h("code", { text: "timeStep: 30m" }), "、", h("code", { text: "snap: 15m" }), "、", h("code", { text: 'workingHours: { start: "08:00", end: "18:00", breaks: [["12:00", "13:00"]], hideNonWorkingHours: true }' })),
        h("li", {}, h("code", { text: "freeTime: 60m" }), " 全員の予定が入っていない時間（打ち合わせの候補）を緑で表示。「⋯」→「空き時間をコピー」で一覧をコピー"),
        h("li", {}, h("code", { text: "markers" }), " 締切などの縦線、", h("code", { text: "weekends: true" }), " 週末の網掛け（祝日・会社休日はプラグイン設定で表示）"),
        h("li", {}, h("code", { text: "trackActual: true" }), " 実績管理をオン（予定と実績を比べて遅延・期限超過を枠線で警告。既定はオフ、タスクごとにも指定可）"),
        h("li", {}, h("code", { text: "sort: -progress" }), " 並べ替え、", h("code", { text: "columns" }), "、", h("code", { text: "table" }), "、", h("code", { text: "collapsed" }), "、", h("code", { text: "padding" })),
        h("li", {}, h("code", { text: "height: 400" }), " 高さを固定、", h("code", { text: "maxHeight: 800" }), " 自動調整の最大高さ（", h("code", { text: "none" }), " で制限なし）")),
      p("ツールバーで切り替えた表示単位・表示モード・列幅・折りたたみ・スクロール位置などはチャートごとに保存され、ノートを開き直すと復元されます。YAMLは書き換えません。")),
    sec("表の操作",
      h("ul", {},
        h("li", {}, h("b", { text: "列幅の変更" }), "：列見出しの右端をドラッグ。ダブルクリックで自動調整。"),
        h("li", {}, h("b", { text: "並べ替え" }), "：列見出しをクリック（昇順→降順→解除）。"),
        h("li", {}, h("b", { text: "列の移動" }), "：列見出しを左右にドラッグ。右クリックでその他の操作。"),
        h("li", {}, h("b", { text: "折りたたみ" }), "：親タスクの ▾ をクリック。"),
        h("li", {}, h("b", { text: "横スクロール" }), "：チャート下のスクロールバー、Shift＋ホイール、タッチパッドの左右操作、空白部分のドラッグ。"),
        h("li", {}, h("b", { text: "列の領域の幅" }), "：タスク情報の列とチャートの境目をドラッグ（ダブルクリックで自動）。"),
        h("li", {}, h("b", { text: "高さ" }), "：既定は表示中の行数に合わせた自動調整。下端をドラッグすると固定（ダブルクリックで自動に戻す）。「⋯」→「高さとスクロールの設定」でも変更できます。"))),
    sec("キーボード",
      h("table", { class: "epq-help-keys" },
        ...[["Ctrl Z / Ctrl Shift Z", "元に戻す／やり直し"], ["Enter / Esc", "名前の編集を確定／キャンセル"], ["Tab / Shift Tab", "YAMLエディターで字下げ／字上げ"], ["Ctrl /", "行をコメント化／解除"], ["Esc", "ダイアログを閉じる・全画面を終了"]]
          .map(([a, b]) => h("tr", {}, h("td", {}, ...a.split(" / ").flatMap((x, i) => (i ? [" / ", k(x)] : [k(x)]))), h("td", { text: b }))))),
    sec("テーマと配色",
      p("設定画面でデザインプリセット（Obsidian標準・ライト・ダーク・アイボリー・ブルー）や各部の色・行の高さ・文字サイズを変更できます。個別の色を指定しない場合はObsidianのテーマに追従します。CSSスニペットからは ", h("code", { text: "--og-*" }), "・", h("code", { text: "--tsg-*" }), "・", h("code", { text: "--oge-*" }), " 変数で調整できます。")),
    sec("YAMLのヒント",
      h("ul", {},
        h("li", {}, "字下げはスペースで行い、タブは使わないでください。コロンを含む文字列や # で始まる文字列は引用符で囲みます（", h("code", { text: 'color: "#d3869b"' }), "）。"),
        h("li", {}, "フォーム編集ではYAMLが標準的な書式に整形されます。チャート上での直接編集では書式とコメントを可能な限り保持します。"))),
  );
}

export function renderHelp(el, { standalone = false } = {}) {
  if (getLocale() === "ja") return renderHelpJa(el);
  el.append(enhancedHelp(false));
  el.append(
    sec("Quick start",
      p("A chart is a short YAML description. Put it in a ", h("code", { text: "gantt" }), " code block in an Obsidian note, or edit it here. Use the ", h("b", { text: "Visual" }), " tab to edit with forms and the ", h("b", { text: "YAML" }), " tab to type it. Both change the same chart."),
      code(`title: Website relaunch
scale: week
rows:
  - label: Design
    plan: [2026-09-07, 2026-09-18]
    fact: [2026-09-07, 2026-09-20]
    tags: [ui, review]
  - label: Build
    plan: [2026-09-21, 4w]
    fact: [2026-09-21]            # started, not finished`)),
    sec("Task keys",
      h("ul", {},
        h("li", {}, h("code", { text: "label" }), " the task name."),
        h("li", {}, h("code", { text: "plan" }), " / ", h("code", { text: "fact" }), " planned and actual dates: ", h("code", { text: "[start, end]" }), ", ", h("code", { text: "[start, 5d]" }), " (a length: d, w, h, m), or ", h("code", { text: "[start]" }), ". A one-date ", h("code", { text: "fact" }), " is a task still in progress. With times: ", h("code", { text: '["2026-12-21 08:30", 90m]' }), "."),
        h("li", {}, "Several ranges: ", h("code", { text: "plan: [2026-09-07, 2026-09-10], [2026-09-21, 2026-09-25]" }), "."),
        h("li", {}, h("code", { text: "progress" }), " set progress by hand (", h("code", { text: "60%" }), "); ", h("code", { text: "color" }), " the bar colour; ", h("code", { text: "tags" }), " labels; ", h("code", { text: "notes" }), " shown on hover."),
        h("li", {}, h("code", { text: "children" }), " nested tasks. A parent with no dates of its own spans its children."),
        h("li", {}, "Any other key (", h("code", { text: "owner: Sam" }), ") becomes its own table column."))),
    sec("Chart options",
      h("ul", {},
        h("li", {}, h("code", { text: "scale" }), " hour, day, week, month, year; ", h("code", { text: "mode" }), " planned, actual, split (stacked), overlay."),
        h("li", {}, "Hour scale: ", h("code", { text: "timeStep: 30m" }), ", ", h("code", { text: "snap: 15m" }), ", ", h("code", { text: 'workingHours: { start: "08:00", end: "18:00", breaks: [["12:00", "13:00"]], hideNonWorkingHours: true }' }), "."),
        h("li", {}, h("code", { text: "freeTime: 60m" }), " shows in green the time when no row is busy (meeting slots); ⋯ → Copy free time copies them."),
        h("li", {}, h("code", { text: "markers" }), " dated lines for deadlines and holidays; ", h("code", { text: "weekends: true" }), " shades weekends."),
        h("li", {}, h("code", { text: "trackActual: true" }), " manages actual work: late and overdue tasks are outlined (off by default; can also be set on a task)."),
        h("li", {}, h("code", { text: "sort: -progress" }), " sort rows (a leading ", h("code", { text: "-" }), " is descending); ", h("code", { text: "nameColors" }), " tree, status or none; ", h("code", { text: "tagLabels: false" }), " hides tags on the bars."),
        h("li", {}, h("code", { text: "columns" }), ", ", h("code", { text: "table" }), ", ", h("code", { text: "collapsed" }), ", ", h("code", { text: "padding" }), ", ", h("code", { text: "hatch" }), ", ", h("code", { text: "progress" }), " (see the README for all of them)."),
        h("li", {}, h("code", { text: "height: 400" }), " a fixed height; ", h("code", { text: "maxHeight: 800" }), " the most an automatic height grows to (", h("code", { text: "none" }), ": no limit)."))),
    sec("Using the chart",
      h("ul", {},
        h("li", {}, h("b", { text: "Resize a column" }), ": drag the right edge of its heading. Double-click the edge to fit the text again. Columns grow to fit their text by default."),
        h("li", {}, h("b", { text: "Sort" }), ": click a column heading (click again to reverse, once more to clear), or use the Sort button."),
        h("li", {}, h("b", { text: "Reorder columns" }), ": drag a heading sideways, or use Columns. Right-click a heading for more."),
        h("li", {}, h("b", { text: "Filter" }), ": type in the filter box or choose a tag. Matching tasks keep their parents."),
        h("li", {}, h("b", { text: "Collapse" }), ": click a parent task. Hover any bar or row for details, including tags."),
        h("li", {}, h("b", { text: "Edit a task" }), ": double-click its name."),
        h("li", {}, h("b", { text: "Scroll sideways" }), ": the scrollbar under the rows, Shift + wheel, a touchpad swipe, or drag the empty timeline."),
        h("li", {}, h("b", { text: "Column pane width" }), ": drag the border between the information columns and the timeline (double-click: automatic)."),
        h("li", {}, h("b", { text: "Resize the chart" }), ": by default it fits the visible rows. Drag the bottom edge to fix a height (double-click: automatic again)" + (standalone ? ", or the divider between editor and chart." : "; or ⋯ → Chart height and scrolling.")))),
    sec("Name colours",
      p("Each top-level task gets its own colour and its subtasks drift gradually away from it, so a branch reads as one family. The colour is generated from the chart, so it is the same every time, and chosen to stay readable on the current theme. A small dot shows status (not started, in progress, overdue, completed). Set ", h("code", { text: "nameColors: status" }), " to colour the text by status instead, or ", h("code", { text: "none" }), ".")),
    sec("Keyboard",
      h("table", { class: "epq-help-keys" },
        ...(standalone ? [
          ["Ctrl S", "Save"], ["Ctrl Shift S", "Save as\u2026"], ["Ctrl O", "Open\u2026"], ["Ctrl P", "Print the chart"],
          ["Ctrl Z / Ctrl Shift Z", "Undo / redo, also for Visual edits"],
        ] : []).concat([
          ["Tab / Shift Tab", "Indent / outdent lines in the YAML editor"], ["Ctrl /", "Comment or uncomment lines"], ["Esc", "Close a dialog or leave full screen"],
        ]).map(([a, b]) => h("tr", {}, h("td", {}, ...a.split(" / ").flatMap((x, i) => (i ? [" / ", k(x)] : [k(x)]))), h("td", { text: b })))),
    ),
    sec("Themes",
      p("Open ", h("b", { text: "Theme" }), " to pick a built-in theme, or upload your own CSS. Download the template there to see every variable you can change. Custom CSS is saved " + (standalone ? "in this browser." : "with the plugin's data.") + " It can restyle anything in the chart, not just colours.")),
    sec("YAML tips",
      h("ul", {},
        h("li", {}, "Indent with spaces, never tabs. Quote text that contains a colon or starts with ", h("code", { text: "#" }), ", like ", h("code", { text: 'color: "#d3869b"' }), "."),
        h("li", {}, "Use the line numbers: the editor marks the line YAML complains about."),
        h("li", {}, "Edits made in the Visual tab rewrite the YAML in a tidy standard layout, and comments are not kept. Edits in the YAML tab never lose anything."))),
  );
}

export function renderAbout(el, { version = "", standalone = false } = {}) {
  const ja = getLocale() === "ja";
  el.append(
    h("div", { class: "epq-about" },
      h("div", { class: "epq-about-name", text: "OpenGantt Enhanced" }),
      h("div", { class: "epq-about-ver", text: version ? (ja ? `バージョン ${version}` : `Version ${version}`) : "" }),
      p(ja ? "OpenGantt をフォークし、日本語対応・テーマ連携・チャート上での直接編集・日本の祝日表示などを追加した版です。" : "A fork of OpenGantt with Japanese support, theme integration, direct editing on the chart and Japanese holidays."),
      h("p", {}, h("a", { href: ENHANCED_URL, target: "_blank", rel: "noopener noreferrer", text: ENHANCED_URL.replace("https://", "") })),
      h("div", { class: "epq-about-ver", text: ja ? "オリジナル: OpenGantt" : "Original: OpenGantt" }),
      p("Gantt charts from plain YAML: planned and actual work, live progress, nested tasks, tags and printing. Runs inside Obsidian, as a single offline HTML file, or as a desktop app."),
      h("table", { class: "epq-about-table" },
        h("tr", {}, h("td", { text: "Author" }), h("td", { text: "JebbyCodes" })),
        h("tr", {}, h("td", { text: "Licence" }), h("td", { text: "Public domain (Unlicense)" })),
        h("tr", {}, h("td", { text: "Source" }), h("td", {}, h("a", { href: REPO_URL, target: "_blank", rel: "noopener noreferrer", text: REPO_URL.replace("https://", "") }))),
        h("tr", {}, h("td", { text: "Running as" }), h("td", { text: standalone ? "Standalone app" : "Obsidian plugin" }))),
      h("p", { class: "epq-dim" }, "Most of the code was written with AI assistance.")));
}

export const CREDITS = [
  { name: "js-yaml", by: "Vitaly Puzrin and contributors", license: "MIT", url: "https://github.com/nodeca/js-yaml", use: "Reads the YAML in the standalone app (Obsidian supplies its own parser)." },
  { name: "Tauri", by: "The Tauri Contributors", license: "Apache-2.0 or MIT", url: "https://tauri.app", use: "The desktop app shell." },
  { name: "esbuild", by: "Evan Wallace", license: "MIT", url: "https://esbuild.github.io", use: "Builds the Obsidian plugin (development only)." },
  { name: "Obsidian", by: "Obsidian (Dynalist Inc.)", license: "Plugin API", url: "https://obsidian.md", use: "The note-taking app OpenGantt runs inside." },
  { name: "Gruvbox", by: "Pavel Pertsev", license: "MIT", url: "https://github.com/morhetz/gruvbox", use: "Default colour palette (dark and light)." },
  { name: "Nord", by: "Arctic Ice Studio / Sven Greb", license: "MIT", url: "https://www.nordtheme.com", use: "The Nord theme colours." },
  { name: "Dracula", by: "Zeno Rocha and contributors", license: "MIT", url: "https://draculatheme.com", use: "The Dracula theme colours." },
  { name: "Solarized", by: "Ethan Schoonover", license: "MIT", url: "https://ethanschoonover.com/solarized", use: "The Solarized themes' colours." },
];

export function renderCredits(el) {
  el.append(
    p("OpenGantt stands on other people's work. Thank you to:"),
    h("div", { class: "epq-credits" }, ...CREDITS.map((c) => h("div", { class: "epq-credit" },
      h("div", {}, h("a", { href: c.url, target: "_blank", rel: "noopener noreferrer", text: c.name }), h("span", { class: "epq-credit-lic", text: c.license })),
      h("div", { class: "epq-credit-by", text: c.by }),
      h("div", { class: "epq-credit-use", text: c.use })))),
    p("The colour themes only borrow each palette's colours; none of their code is included. Full licence texts for bundled software are in THIRD-PARTY-NOTICES.md."));
}
