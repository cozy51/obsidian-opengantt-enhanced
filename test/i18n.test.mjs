import assert from "node:assert/strict";
import { STRINGS, setLocale, resolveLocale, t, fmtDate, weekdayName } from "../src/i18n.js";

// every key exists in both languages, with the same {placeholders}
const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
for (const k of Object.keys(STRINGS.en)) {
  assert.ok(k in STRINGS.ja, `ja is missing ${k}`);
  assert.equal(vars(STRINGS.ja[k]), vars(STRINGS.en[k]), `placeholders differ for ${k}`);
}
for (const k of Object.keys(STRINGS.ja)) assert.ok(k in STRINGS.en, `en is missing ${k}`);

assert.equal(resolveLocale("ja"), "ja");
assert.equal(resolveLocale("en"), "en");
setLocale("ja");
for (const [k, v] of Object.entries({ "tb.day": "日", "tb.week": "週", "tb.month": "月", "tb.year": "年", "tb.planned": "予定", "tb.actual": "実績", "tb.split": "予定・実績（上下）", "tb.overlay": "予定・実績（重ね合わせ）", "tb.table": "表", "tb.columns": "表示列", "tb.sort": "並べ替え", "tb.filter": "タスク検索", "tb.today": "今日", "tb.edit": "編集", "tb.legend": "凡例", "tb.print": "印刷", "tb.export": "出力", "tb.fullscreen": "全画面", "tb.theme": "テーマ", "tb.help": "ヘルプ", "tb.reset": "リセット", "tb.add": "タスク追加", "st.idle": "未着手", "st.progress": "進行中", "st.overdue": "期限超過", "st.done": "完了", "st.late": "遅延完了" })) {
  assert.equal(t(k), v, k);
}
const d = new Date(Date.UTC(2026, 11, 17));
assert.equal(fmtDate(d, "mdw"), "12/17（木）");
assert.equal(fmtDate(d, "month"), "12月");
assert.equal(fmtDate(d, "year"), "2026年");
assert.equal(fmtDate(d, "ym"), "2026年12月");
assert.equal(weekdayName(d), "木");
assert.equal(t("no.such.key"), "no.such.key");
setLocale("en");
assert.equal(t("tb.day"), "Day");
console.log("i18n ok");
