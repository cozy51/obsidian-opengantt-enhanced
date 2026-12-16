import assert from "node:assert/strict";
import { japaneseHolidays, parseCompanyHolidays, holidayMap } from "../src/holidays.js";

const y = (n) => Object.fromEntries(japaneseHolidays(n));
const h2026 = y(2026);
assert.equal(h2026["2026-01-01"], "元日");
assert.equal(h2026["2026-01-12"], "成人の日");
assert.equal(h2026["2026-03-20"], "春分の日");
assert.equal(h2026["2026-05-06"], "振替休日"); // 5/3 is a Sunday
assert.equal(h2026["2026-09-21"], "敬老の日");
assert.equal(h2026["2026-09-22"], "国民の休日");
assert.equal(h2026["2026-09-23"], "秋分の日");
assert.equal(h2026["2026-11-23"], "勤労感謝の日");
assert.equal(Object.keys(h2026).length, 18);
const h2025 = y(2025);
assert.equal(h2025["2025-02-24"], "振替休日");
assert.equal(h2025["2025-11-24"], "振替休日");
assert.equal(y(2019)["2019-05-01"], "天皇の即位の日");
assert.equal(y(2020)["2020-07-24"], "スポーツの日");
assert.equal(y(2027)["2027-03-21"], "春分の日");
assert.equal(y(2027)["2027-03-22"], "振替休日");

const c = parseCompanyHolidays("# 会社\n2026-12-29..2027-01-03 年末年始\n08-13~08-16 夏季休暇\n2026-07-01\nbad line");
const m = holidayMap(new Date(Date.UTC(2026, 6, 1)), new Date(Date.UTC(2027, 0, 10)), { japan: true, company: c });
assert.equal(m.get("2026-12-31").name, "年末年始");
assert.equal(m.get("2026-12-31").kind, "company");
assert.equal(m.get("2027-01-01").kind, "holiday"); // national holiday wins
assert.equal(m.get("2026-08-14").name, "夏季休暇");
assert.equal(m.get("2026-07-01").kind, "company");
assert.ok(!m.has("2027-01-04"));
const off = holidayMap(new Date(Date.UTC(2026, 0, 1)), new Date(Date.UTC(2026, 0, 31)), { japan: false, company: [] });
assert.equal(off.size, 0);
console.log("holidays ok");
