// OpenGantt Enhanced: plugin-wide settings (one set for the whole vault) and the settings tab.
// What a single chart remembers (its scale, columns, scroll position...) lives in `views` instead, see main.js.
import { PluginSettingTab, Setting, Notice } from "obsidian";
import { t, getLocale } from "./i18n.js";
import { themeList, themeName, getTheme, BAR_COLORS } from "./themes.js";
import { VIEW_MODES, DEFAULT_MODE, LANE_DEFAULTS } from "./lanes.js";

// Toolbar buttons, in the order they appear. "scale" and "mode" are button groups; "more" is always shown.
export const TOOLBAR_BUTTONS = ["add", "undo", "redo", "edit", "today", "fit", "scale", "mode", "expand", "table", "columns", "sort", "filter", "legend", "print", "export", "theme", "help", "reset", "fullscreen", "settings"];
export const TOOLBAR_PRESETS = {
  simple: ["add", "edit", "today", "scale", "mode", "fullscreen", "settings"],
  standard: ["add", "undo", "redo", "edit", "today", "fit", "scale", "mode", "expand", "table", "columns", "sort", "filter", "legend", "print", "export", "theme", "help", "reset", "fullscreen", "settings"],
};

// Custom colours -> the CSS variables they set on every chart. Empty = follow the theme (by default Obsidian's).
export const COLOR_VARS = {
  bg: ["--og-bg", "--tsg-background-color"],
  headerBg: ["--tsg-header-color"],
  text: ["--og-fg", "--og-fg-2", "--tsg-foreground-color"],
  plan: ["--tsg-chart-bar-color-1"],
  actual: ["--tsg-chart-bar-color-2"],
  progress: ["--oge-progress-color"],
  delay: ["--oge-delay-color"],
  overdue: ["--oge-overdue-color"],
  today: ["--tsg-today-line-color"],
  saturday: ["--oge-sat-bg"],
  sunday: ["--oge-sun-bg"],
  holiday: ["--oge-holiday-bg"],
  company: ["--oge-company-bg"],
  grid: ["--tsg-separator-color", "--og-line-2"],
  selected: ["--oge-selected-bg"],
  hover: ["--tsg-selection-color"],
};

// The colours of the "Planned, actual and progress" section; the others are under Custom colours.
export const BAR_COLOR_KEYS = ["plan", "actual", "progress", "delay", "overdue", "today"];

export const DEFAULT_SETTINGS = {
  language: "auto",
  toolbarMode: "simple",
  toolbarButtons: Object.fromEntries(TOOLBAR_BUTTONS.map((b) => [b, TOOLBAR_PRESETS.standard.includes(b)])),
  legend: "show", // show | hide ("auto", an older value, means show)
  stickyToolbar: false,
  theme: "obsidian",
  colors: Object.fromEntries(Object.keys(COLOR_VARS).map((k) => [k, ""])),
  rowHeight: 40,
  fontSize: 13,
  nameWidth: 0, // 0 = fit the names
  barHeight: 26, // one kind of bar, and the planned bar behind the actual one
  // Enhanced: planned above actual
  planBarHeight: LANE_DEFAULTS.planH,
  actualBarHeight: LANE_DEFAULTS.actualH,
  barGap: LANE_DEFAULTS.gap,
  showProgressText: true,
  defaultMode: DEFAULT_MODE,
  barRadius: 5,
  shadeDays: true,
  saturday: true,
  sunday: true,
  japaneseHolidays: true,
  holidayNames: true,
  companyHolidays: "",
  customCss: "",
  // Enhanced: hour scale defaults (each chart can override them in its YAML or from its toolbar)
  timeStep: 30,
  timeSnap: 15,
  workStart: "08:00",
  workEnd: "18:00",
  breakStart: "12:00",
  breakEnd: "13:00",
  nonWorking: "shade", // normal | shade | hide
  showBreaks: true,
  hideOffDays: false,
  // Enhanced: height and scrolling (each chart can override the height from its ⋯ menu, or `height` / `maxHeight`)
  heightMode: "auto", // auto | fixed
  maxHeight: 600, // px, 0 = no limit
  alwaysHBar: true,
  shiftWheel: true,
  wheelSideways: true,
  dragPan: true,
  keepScroll: true,
  pinNames: true,
  // Enhanced: cut a long empty stretch between the schedule and today out of the time axis
  collapseGap: true,
};

export const TIME_STEP_CHOICES = [5, 10, 15, 30, 60];
export const SNAP_CHOICES = [1, 5, 10, 15, 30, 60];

export const LIMITS = { rowHeight: [24, 80], fontSize: [10, 20], nameWidth: [0, 900], barHeight: [6, 70], planBarHeight: [4, 40], actualBarHeight: [4, 50], barGap: [0, 20], barRadius: [0, 20] };
// What "Reset the display settings" puts back.
const DISPLAY_KEYS = ["legend", "barHeight", "planBarHeight", "actualBarHeight", "barGap", "showProgressText", "defaultMode"];

// The colour a preset gives a bar, as #rrggbb for the colour picker.
function presetColor(theme, key) {
  const v = String(getTheme(theme)?.vars?.[COLOR_VARS[key][0]] ?? "");
  if (/^#[0-9a-f]{6}$/i.test(v)) return v;
  const half = /#([0-9a-f]{6}) 50%, #000/i.exec(v); // the original themes' progress, see chart() in themes.js
  if (half) return `#${[0, 2, 4].map((i) => Math.round(parseInt(half[1].slice(i, i + 2), 16) / 2).toString(16).padStart(2, "0")).join("")}`;
  return BAR_COLORS[key];
}

export const clampSetting = (k, v) => {
  const [lo, hi] = LIMITS[k];
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : DEFAULT_SETTINGS[k];
};

// The labels of the settings tab. Kept here (not in i18n.js) because only this tab uses them.
const L = {
  en: {
    general: "General", language: "Language", languageDesc: "Language of the chart interface.", auto: "Automatic (follow Obsidian)", ja: "日本語", en: "English",
    toolbar: "Toolbar", tbMode: "Toolbar mode", tbModeDesc: "Simple shows only the everyday buttons; everything else is in the ⋯ menu.",
    simple: "Simple", standard: "Standard", custom: "Custom", tbButtons: "Buttons shown in custom mode",
    legend: "Show the legend", legendDesc: "A short key under the toolbar. Each chart can still toggle it with its Legend button.",
    display: "Planned, actual and progress", displayDesc: "Defaults for every chart; changes show at once.",
    defaultMode: "Default display mode", defaultModeDesc: "For charts without a mode of their own. What was chosen on a chart's toolbar, or written as mode: in its YAML, comes first.",
    planBarHeight: "Planned bar height (px)", actualBarHeight: "Actual bar height (px)", actualBarHeightDesc: "Also the height of the actual bar in front of the planned one.", barGap: "Gap between planned and actual when stacked (px)", stackedFit: "When stacked. Scaled down if the row is too low.",
    showProgressText: "Show the progress number", showProgressTextDesc: "The percentage on (or next to) the actual bar.",
    resetDisplay: "Reset the display settings", resetDisplayDesc: "Puts back the colours, sizes, legend, number and mode of this section only.", resetDisplayDone: "Display settings were reset.",
    sticky: "Keep the toolbar visible", stickyDesc: "The toolbar sticks to the top while you scroll the note.",
    scrolling: "Height and scrolling", scrollingDesc: "Defaults for every chart. A chart can change its height from the ⋯ menu (Chart height and scrolling) or with height / maxHeight in its YAML.",
    heightMode: "Height", heightModeDesc: "Automatic: as tall as the visible rows. Fixed: the YAML's height (or 520 px); dragging a chart's bottom edge fixes that chart's height.",
    hmAuto: "Automatic", hmFixed: "Fixed",
    maxHeight: "Maximum height (px)", maxHeightDesc: "Automatic height stops here and the rows scroll inside the chart. 0 = no limit.",
    alwaysHBar: "Always show the horizontal scrollbar", alwaysHBarDesc: "When the timeline is wider than the chart. Off: shown while the pointer is over the chart.",
    shiftWheel: "Shift + wheel scrolls sideways", wheelSideways: "Wheel scrolls sideways when there is nothing to scroll up and down", wheelSidewaysDesc: "Over a chart whose rows all fit, the wheel moves the timeline (or the information columns) without Shift; at either end the note scrolls on.", dragPan: "Drag the empty timeline to scroll sideways",
    keepScroll: "Remember scroll positions", keepScrollDesc: "Each chart reopens where you left it.",
    pinNames: "Keep the task name column in place", pinNamesDesc: "The names (and the information columns) stay on the left while the timeline scrolls.",
    design: "Design", theme: "Design preset", themeDesc: "Obsidian standard follows your Obsidian theme (light, dark, Minimal...).",
    colors: "Custom colours", colorsDesc: "Leave a colour empty to use the preset's colour.", reset: "Reset",
    c_bg: "Background", c_headerBg: "Header background", c_text: "Text", c_plan: "Planned colour", c_actual: "Actual colour", c_progress: "Progress colour", c_delay: "Delay warning colour", c_overdue: "Overdue warning colour",
    c_today: "Today line colour", c_saturday: "Saturday background", c_sunday: "Sunday background", c_holiday: "Public holiday background", c_company: "Company holiday background",
    c_grid: "Grid lines", c_selected: "Selected row", c_hover: "Row under the mouse",
    sizes: "Sizes", rowHeight: "Row height (px)", fontSize: "Font size (px)", nameWidth: "Task name column width (px)", nameWidthDesc: "0 = fit the longest name. Dragging the column edge in a chart overrides this for that chart.",
    barHeight: "Bar height, single or overlaid (px)", barHeightDesc: "When only planned or only actual bars show, and for the planned bar behind the actual one.", barRadius: "Bar corner radius (px)",
    css: "Custom CSS", cssDesc: "Applied after the preset. CSS snippets in Obsidian work too; see README for the variables.",
    calendar: "Calendar", shade: "Shade holidays", shadeDesc: "Colour Saturdays, Sundays, public and company holidays (day and week scales). Only the shading changes; dates are not affected.",
    collapseGap: "Shorten long empty stretches", collapseGapDesc: "On an old chart (or one far in the future), the empty time between the schedule and today is cut down to a narrow band that says how long ago the schedule ended. Day to year scales; dates are not affected.",
    sat: "Saturday", sun: "Sunday", jp: "Japanese public holidays", names: "Show holiday names", company: "Company holidays",
    companyDesc: "One per line: 2026-12-29, 2026-12-29..2027-01-03 Year-end, or 12-29..01-03 Year-end (every year).",
    hours: "Hour scale", hoursDesc: "Defaults for the hour scale. A chart can override them (timeStep, snap, workingHours in its YAML, or the clock button on its toolbar).",
    timeStep: "Tick interval", timeSnap: "Drag snaps to", workStart: "Working day starts", workEnd: "Working day ends", breakStart: "Lunch break starts", breakEnd: "Lunch break ends",
    nonWorking: "Non-working hours", nwNormal: "Normal", nwShade: "Shaded", nwHide: "Hidden (compress the time axis)", showBreaks: "Show the lunch break", showBreaksDesc: "Off: hidden when non-working hours are hidden, otherwise not shaded.",
    hideOffDays: "Hide days off when compressing", hideOffDaysDesc: "Saturdays, Sundays and holidays (as shaded above) disappear when non-working hours are hidden.", minutes: "{n} min", badTime: "Use HH:MM, e.g. 08:30.",
    data: "Saved view settings", views: "Per-chart view settings", viewsDesc: "{n} charts remember their scale, columns, scroll position and more.",
    clearViews: "Clear all", resetAll: "Reset all settings", resetAllDesc: "Back to the defaults. Charts and notes are not changed.", resetDone: "Settings were reset.", cleared: "Saved view settings were cleared.",
    conflict: "The original OpenGantt plugin is also enabled. Both draw ```gantt blocks; disable one of them, or use ```gantt-enhanced blocks.",
    b_add: "Add task", b_undo: "Undo", b_redo: "Redo", b_edit: "Edit", b_today: "Today", b_fit: "Fit all", b_scale: "Hour / Day / Week / Month / Year", b_mode: "Display mode (plan / actual / both)",
    b_expand: "Expand / collapse all", b_table: "Table", b_columns: "Columns", b_sort: "Sort", b_filter: "Filter tasks", b_legend: "Legend", b_print: "Print", b_export: "Export",
    b_theme: "Theme", b_help: "Help", b_reset: "Reset", b_fullscreen: "Full screen", b_settings: "Settings",
  },
  ja: {
    general: "全般", language: "言語", languageDesc: "チャートの表示言語。", auto: "自動（Obsidianの言語設定に追従）", ja: "日本語", en: "English",
    toolbar: "ツールバー", tbMode: "ツールバーの表示モード", tbModeDesc: "シンプルは日常的に使うボタンだけを表示し、それ以外は「⋯」メニューから使います。",
    simple: "シンプル", standard: "標準", custom: "カスタム", tbButtons: "カスタムモードで表示するボタン",
    legend: "凡例を表示", legendDesc: "ツールバーの下にコンパクトな凡例を表示します。チャートごとに「凡例」ボタンで切り替えることもできます。",
    display: "予定・実績・進捗の表示", displayDesc: "全チャート共通の初期値です。変更はすぐに反映されます。",
    defaultMode: "デフォルトの表示モード", defaultModeDesc: "表示モードを個別に選んでいないチャートに適用します。ツールバーで選んだモードと YAML の mode: が優先されます。",
    planBarHeight: "予定バーの高さ（px）", actualBarHeight: "実績バーの高さ（px）", actualBarHeightDesc: "重ね合わせ表示の前面の実績バーにも使います。", barGap: "上下分離時のバーの間隔（px）", stackedFit: "上下分離表示のときの高さ。行に収まらない場合は自動で縮めます。",
    showProgressText: "進捗率の数値を表示", showProgressTextDesc: "実績バーの上（入りきらない場合は横）に「60%」のように表示します。",
    resetDisplay: "表示設定を初期値に戻す", resetDisplayDesc: "このセクションの色・高さ・間隔・数値・凡例・表示モードだけを初期値に戻します。", resetDisplayDone: "表示設定を初期値に戻しました。",
    sticky: "ツールバーを固定", stickyDesc: "ノートをスクロールしてもツールバーを上部に表示し続けます。",
    scrolling: "高さとスクロール", scrollingDesc: "全チャートの初期値です。チャートごとに「⋯」→「高さとスクロールの設定」または YAML の height・maxHeight で変更できます。",
    heightMode: "高さ設定モード", heightModeDesc: "自動調整：表示中の行数に合わせた高さ。固定：YAML の height（なければ 520px）。チャート下端をドラッグするとそのチャートは固定になります。",
    hmAuto: "自動調整", hmFixed: "固定",
    maxHeight: "最大高さ（px）", maxHeightDesc: "自動調整はこの高さまで。超えるとチャート内で縦スクロールします。0 で制限なし。",
    alwaysHBar: "横スクロールバーを常に表示", alwaysHBarDesc: "時間軸がチャートの幅より長いとき。オフにするとチャートにポインターを乗せたときだけ表示します。",
    shiftWheel: "Shift＋ホイールで横移動", wheelSideways: "縦スクロールがないときはホイールで横移動", wheelSidewaysDesc: "行がすべて収まっているチャートでは、Shift を押さなくてもホイールで時間軸（またはタスク情報の列）を横に動かします。端まで行くとノートのスクロールに戻ります。", dragPan: "空白部分のドラッグで横移動",
    keepScroll: "スクロール位置を保存", keepScrollDesc: "チャートごとに前回のスクロール位置で開きます。",
    pinNames: "タスク名列を固定", pinNamesDesc: "横スクロールしてもタスク名（とタスク情報の列）を左に表示し続けます。",
    design: "デザイン", theme: "デザインプリセット", themeDesc: "「Obsidian標準」はObsidianのテーマ（ライト・ダーク・Minimalなど）に追従します。",
    colors: "カスタム配色", colorsDesc: "空欄の色はプリセットの色を使います。", reset: "リセット",
    c_bg: "背景色", c_headerBg: "ヘッダー背景色", c_text: "文字色", c_plan: "予定の色", c_actual: "実績の色", c_progress: "進捗の色", c_delay: "遅延警告の色", c_overdue: "期限超過警告の色",
    c_today: "本日ラインの色", c_saturday: "土曜日の背景色", c_sunday: "日曜日の背景色", c_holiday: "祝日の背景色", c_company: "会社休日の背景色",
    c_grid: "罫線の色", c_selected: "選択行の背景色", c_hover: "マウスホバー時の背景色",
    sizes: "サイズ", rowHeight: "行の高さ（px）", fontSize: "文字サイズ（px）", nameWidth: "タスク名の列幅（px）", nameWidthDesc: "0 = 最長のタスク名に合わせる。チャート上で列の端をドラッグすると、そのチャートではそちらが優先されます。",
    barHeight: "単独表示・重ね合わせ時のバーの高さ（px）", barHeightDesc: "予定だけ・実績だけの表示と、重ね合わせ表示の背面の予定バーに使います。", barRadius: "バーの角丸（px）",
    css: "カスタムCSS", cssDesc: "プリセットの後に適用されます。ObsidianのCSSスニペットも使えます（変数はREADMEを参照）。",
    calendar: "カレンダー", shade: "休日を色分け表示", shadeDesc: "土曜・日曜・祝日・会社休日を色分けします（日・週表示）。表示の色だけが変わり、日付計算には影響しません。",
    collapseGap: "長い空白期間を省略", collapseGapDesc: "古いチャート（または遠い先のチャート）では、予定と今日の間の何もない期間を細い帯に縮め、予定が終わってからどれくらい経ったかを表示します。日〜年表示が対象で、日付は変わりません。",
    sat: "土曜日", sun: "日曜日", jp: "日本の祝日", names: "祝日名を表示", company: "会社休日",
    companyDesc: "1行に1件：2026-12-29、2026-12-29..2027-01-03 年末年始、または 12-29..01-03 年末年始（毎年）。",
    hours: "時間表示", hoursDesc: "時間表示の初期値です。チャートごとに YAML（timeStep・snap・workingHours）またはツールバーの時計ボタンで変更できます。",
    timeStep: "目盛り間隔", timeSnap: "ドラッグのスナップ間隔", workStart: "作業開始時刻", workEnd: "作業終了時刻", breakStart: "昼休み開始", breakEnd: "昼休み終了",
    nonWorking: "非稼働時間の表示", nwNormal: "通常表示", nwShade: "背景色で区別", nwHide: "非表示（時間軸を圧縮）", showBreaks: "昼休みを表示", showBreaksDesc: "オフ：非稼働時間を非表示にしているときは昼休みも詰め、それ以外では色を付けません。",
    hideOffDays: "圧縮時に休日を詰める", hideOffDaysDesc: "非稼働時間を非表示にしているとき、土日・祝日・会社休日（上の色分け設定に従う）も詰めて表示します。", minutes: "{n}分", badTime: "HH:MM 形式で入力してください（例 08:30）。",
    data: "保存された表示設定", views: "チャートごとの表示設定", viewsDesc: "{n} 件のチャートが表示単位・表示列・スクロール位置などを記憶しています。",
    clearViews: "すべて消去", resetAll: "すべての設定を初期化", resetAllDesc: "初期設定に戻します。チャートやノートは変更されません。", resetDone: "設定を初期化しました。", cleared: "保存された表示設定を消去しました。",
    conflict: "オリジナルの OpenGantt プラグインも有効になっています。どちらも ```gantt ブロックを描画するため、どちらかを無効にするか、```gantt-enhanced ブロックを使ってください。",
    b_add: "タスク追加", b_undo: "元に戻す", b_redo: "やり直し", b_edit: "編集", b_today: "今日", b_fit: "全体表示", b_scale: "時間・日・週・月・年", b_mode: "表示モード（予定・実績）",
    b_expand: "すべて展開・折りたたみ", b_table: "表", b_columns: "表示列", b_sort: "並べ替え", b_filter: "タスク検索", b_legend: "凡例", b_print: "印刷", b_export: "出力",
    b_theme: "テーマ", b_help: "ヘルプ", b_reset: "リセット", b_fullscreen: "全画面", b_settings: "設定",
  },
};
const s = (k, vars) => {
  let v = (L[getLocale()] ?? L.en)[k] ?? L.en[k] ?? k;
  if (vars) v = v.replace(/\{(\w+)\}/g, (m, x) => (vars[x] != null ? String(vars[x]) : m));
  return v;
};
export const buttonLabel = (id) => s(`b_${id}`);

export class GanttSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const p = this.plugin;
    const st = p.state;
    const el = this.containerEl;
    el.empty();
    el.addClass("oge-settings");
    const save = async (patch, { rerender = true, redisplay = false } = {}) => {
      Object.assign(st, patch);
      await p.saveState();
      if (rerender) p.refreshAll();
      if (redisplay) this.display();
    };

    if (p.originalEnabled()) el.createDiv({ cls: "oge-settings-warn", text: s("conflict") });

    // ---- general ----
    new Setting(el).setName(s("general")).setHeading();
    new Setting(el).setName(s("language")).setDesc(s("languageDesc")).addDropdown((d) => d
      .addOptions({ auto: s("auto"), ja: s("ja"), en: s("en") })
      .setValue(st.language)
      .onChange(async (v) => { st.language = v; await p.saveState(); p.applyLocale(); this.display(); }));

    // ---- toolbar ----
    new Setting(el).setName(s("toolbar")).setHeading();
    new Setting(el).setName(s("tbMode")).setDesc(s("tbModeDesc")).addDropdown((d) => d
      .addOptions({ simple: s("simple"), standard: s("standard"), custom: s("custom") })
      .setValue(st.toolbarMode)
      .onChange((v) => save({ toolbarMode: v }, { redisplay: true })));
    if (st.toolbarMode === "custom") {
      const box = el.createDiv({ cls: "oge-settings-buttons" });
      box.createDiv({ cls: "setting-item-name", text: s("tbButtons") });
      const grid = box.createDiv({ cls: "oge-settings-grid" });
      for (const id of TOOLBAR_BUTTONS) {
        const lab = grid.createEl("label", { cls: "oge-settings-check" });
        const cb = lab.createEl("input", { type: "checkbox" });
        cb.checked = st.toolbarButtons[id] !== false;
        lab.createSpan({ text: buttonLabel(id) });
        cb.addEventListener("change", () => save({ toolbarButtons: { ...st.toolbarButtons, [id]: cb.checked } }));
      }
    }
    new Setting(el).setName(s("sticky")).setDesc(s("stickyDesc")).addToggle((tg) => tg
      .setValue(!!st.stickyToolbar)
      .onChange((v) => save({ stickyToolbar: v })));

    // Rows shared by several sections: a number and a colour, each with its own reset button.
    const num = (key, desc) => new Setting(el).setName(s(key)).setDesc(desc ?? "").addText((tx) => {
      tx.inputEl.type = "number";
      tx.inputEl.min = String(LIMITS[key][0]);
      tx.inputEl.max = String(LIMITS[key][1]);
      tx.setValue(String(st[key]));
      tx.inputEl.addEventListener("change", () => {
        const v = clampSetting(key, tx.getValue());
        tx.setValue(String(v));
        save({ [key]: v });
      });
    }).addExtraButton((b) => b.setIcon("rotate-ccw").setTooltip(s("reset")).onClick(() => save({ [key]: DEFAULT_SETTINGS[key] }, { redisplay: true })));
    const color = (key, unset = "#000000") => {
      const set = new Setting(el).setName(s(`c_${key}`)).setClass("oge-color-setting");
      const value = st.colors?.[key] ?? "";
      set.addColorPicker((c) => c
        .setValue(/^#[0-9a-f]{6}$/i.test(value) ? value : unset)
        .onChange((v) => save({ colors: { ...st.colors, [key]: v } }, { redisplay: false })));
      set.addExtraButton((b) => b.setIcon("rotate-ccw").setTooltip(s("reset"))
        .onClick(() => save({ colors: { ...st.colors, [key]: "" } }, { redisplay: true })));
      if (!value) set.settingEl.addClass("is-unset");
    };
    const without = (keys) => ({ ...st.colors, ...Object.fromEntries(keys.map((k) => [k, ""])) });

    // ---- planned, actual and progress (Enhanced) ----
    new Setting(el).setName(s("display")).setDesc(s("displayDesc")).setHeading();
    new Setting(el).setName(s("defaultMode")).setDesc(s("defaultModeDesc")).addDropdown((d) => {
      for (const m of VIEW_MODES) d.addOption(m, t(`tb.${m}`));
      d.setValue(VIEW_MODES.includes(st.defaultMode) ? st.defaultMode : DEFAULT_MODE).onChange((v) => save({ defaultMode: v }));
    });
    for (const key of BAR_COLOR_KEYS) color(key, presetColor(st.theme, key));
    num("planBarHeight", s("stackedFit"));
    num("actualBarHeight", s("actualBarHeightDesc"));
    num("barGap");
    num("barHeight", s("barHeightDesc"));
    new Setting(el).setName(s("showProgressText")).setDesc(s("showProgressTextDesc")).addToggle((tg) => tg
      .setValue(st.showProgressText !== false).onChange((v) => save({ showProgressText: v })));
    new Setting(el).setName(s("legend")).setDesc(s("legendDesc")).addToggle((tg) => tg
      .setValue(st.legend !== "hide").onChange((v) => save({ legend: v ? "show" : "hide" })));
    new Setting(el).setName(s("resetDisplay")).setDesc(s("resetDisplayDesc")).addButton((b) => b
      .setButtonText(s("resetDisplay"))
      .onClick(async () => {
        await save({ ...Object.fromEntries(DISPLAY_KEYS.map((k) => [k, DEFAULT_SETTINGS[k]])), colors: without(BAR_COLOR_KEYS) }, { redisplay: true });
        new Notice(s("resetDisplayDone"));
      }));

    // ---- height and scrolling (Enhanced) ----
    new Setting(el).setName(s("scrolling")).setDesc(s("scrollingDesc")).setHeading();
    new Setting(el).setName(s("heightMode")).setDesc(s("heightModeDesc")).addDropdown((d) => d
      .addOptions({ auto: s("hmAuto"), fixed: s("hmFixed") })
      .setValue(st.heightMode === "fixed" ? "fixed" : "auto")
      .onChange((v) => save({ heightMode: v })));
    new Setting(el).setName(s("maxHeight")).setDesc(s("maxHeightDesc")).addText((tx) => {
      tx.inputEl.type = "number";
      tx.inputEl.min = "0";
      tx.inputEl.step = "20";
      tx.setValue(String(st.maxHeight ?? 600));
      tx.inputEl.addEventListener("change", () => {
        const n = Math.round(Number(tx.getValue()));
        const v = Number.isFinite(n) && n > 0 ? Math.min(4000, Math.max(160, n)) : 0;
        tx.setValue(String(v));
        save({ maxHeight: v });
      });
    }).addExtraButton((b) => b.setIcon("rotate-ccw").setTooltip(s("reset")).onClick(() => save({ maxHeight: DEFAULT_SETTINGS.maxHeight }, { redisplay: true })));
    for (const key of ["alwaysHBar", "shiftWheel", "wheelSideways", "dragPan", "keepScroll", "pinNames"]) {
      const set = new Setting(el).setName(s(key));
      if (L.en[`${key}Desc`]) set.setDesc(s(`${key}Desc`));
      set.addToggle((tg) => tg.setValue(st[key] !== false).onChange((v) => save({ [key]: v })));
    }

    // ---- design ----
    new Setting(el).setName(s("design")).setHeading();
    new Setting(el).setName(s("theme")).setDesc(s("themeDesc")).addDropdown((d) => {
      for (const th of themeList({ obsidian: true })) d.addOption(th.id, themeName(th));
      d.setValue(st.theme).onChange(async (v) => { await p.setTheme(v); });
    });
    const otherColors = Object.keys(COLOR_VARS).filter((k) => !BAR_COLOR_KEYS.includes(k));
    new Setting(el).setName(s("colors")).setDesc(s("colorsDesc")).addButton((b) => b
      .setButtonText(s("reset"))
      .onClick(() => save({ colors: without(otherColors) }, { redisplay: true })));
    for (const key of otherColors) color(key);
    new Setting(el).setName(s("sizes")).setHeading();
    num("rowHeight");
    num("fontSize");
    num("nameWidth", s("nameWidthDesc"));
    num("barRadius");
    new Setting(el).setName(s("css")).setDesc(s("cssDesc")).setClass("oge-css-setting").addTextArea((ta) => {
      ta.inputEl.rows = 6;
      ta.inputEl.spellcheck = false;
      ta.setPlaceholder(t("th.placeholder")).setValue(st.customCss ?? "");
      let timer = 0;
      ta.onChange((v) => { clearTimeout(timer); timer = window.setTimeout(() => p.setCustomCss(v), 400); });
    });

    // ---- calendar ----
    new Setting(el).setName(s("calendar")).setHeading();
    new Setting(el).setName(s("collapseGap")).setDesc(s("collapseGapDesc")).addToggle((tg) => tg.setValue(st.collapseGap !== false).onChange((v) => save({ collapseGap: v })));
    new Setting(el).setName(s("shade")).setDesc(s("shadeDesc")).addToggle((tg) => tg.setValue(!!st.shadeDays).onChange((v) => save({ shadeDays: v })));
    new Setting(el).setName(s("sat")).addToggle((tg) => tg.setValue(!!st.saturday).onChange((v) => save({ saturday: v })));
    new Setting(el).setName(s("sun")).addToggle((tg) => tg.setValue(!!st.sunday).onChange((v) => save({ sunday: v })));
    new Setting(el).setName(s("jp")).addToggle((tg) => tg.setValue(!!st.japaneseHolidays).onChange((v) => save({ japaneseHolidays: v })));
    new Setting(el).setName(s("names")).addToggle((tg) => tg.setValue(!!st.holidayNames).onChange((v) => save({ holidayNames: v })));
    new Setting(el).setName(s("company")).setDesc(s("companyDesc")).setClass("oge-css-setting").addTextArea((ta) => {
      ta.inputEl.rows = 5;
      ta.setPlaceholder("2026-12-29..2027-01-03 年末年始\n2026-08-13..2026-08-16 夏季休暇").setValue(st.companyHolidays ?? "");
      let timer = 0;
      ta.onChange((v) => { clearTimeout(timer); timer = window.setTimeout(() => save({ companyHolidays: v }), 500); });
    });

    // ---- hour scale ----
    new Setting(el).setName(s("hours")).setDesc(s("hoursDesc")).setHeading();
    const minutes = (key, choices) => new Setting(el).setName(s(key)).addDropdown((d) => {
      for (const n of choices) d.addOption(String(n), s("minutes", { n }));
      d.setValue(String(st[key])).onChange((v) => save({ [key]: Number(v) }));
    });
    minutes("timeStep", TIME_STEP_CHOICES);
    minutes("timeSnap", SNAP_CHOICES);
    const clock = (key) => new Setting(el).setName(s(key)).addText((tx) => {
      tx.inputEl.type = "time";
      tx.setValue(st[key]);
      tx.inputEl.addEventListener("change", () => {
        const v = tx.getValue().trim();
        if (!/^\d{1,2}:\d{2}$/.test(v)) { new Notice(s("badTime")); tx.setValue(st[key]); return; }
        save({ [key]: v.padStart(5, "0") });
      });
    });
    for (const k of ["workStart", "workEnd", "breakStart", "breakEnd"]) clock(k);
    new Setting(el).setName(s("nonWorking")).addDropdown((d) => d
      .addOption("normal", s("nwNormal")).addOption("shade", s("nwShade")).addOption("hide", s("nwHide"))
      .setValue(st.nonWorking).onChange((v) => save({ nonWorking: v })));
    new Setting(el).setName(s("showBreaks")).setDesc(s("showBreaksDesc")).addToggle((tg) => tg.setValue(!!st.showBreaks).onChange((v) => save({ showBreaks: v })));
    new Setting(el).setName(s("hideOffDays")).setDesc(s("hideOffDaysDesc")).addToggle((tg) => tg.setValue(!!st.hideOffDays).onChange((v) => save({ hideOffDays: v })));

    // ---- saved state ----
    new Setting(el).setName(s("data")).setHeading();
    new Setting(el).setName(s("views")).setDesc(s("viewsDesc", { n: Object.keys(p.views).length })).addButton((b) => b
      .setButtonText(s("clearViews"))
      .onClick(async () => { await p.clearViews(); new Notice(s("cleared")); this.display(); }));
    new Setting(el).setName(s("resetAll")).setDesc(s("resetAllDesc")).addButton((b) => b
      .setButtonText(s("resetAll")).setWarning()
      .onClick(async () => { await p.resetSettings(); new Notice(s("resetDone")); this.display(); }));
  }
}
