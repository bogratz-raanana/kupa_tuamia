#!/usr/bin/env node
// בדיקת ה-API של השרת (פונקציות kupa_* ב-supabase/migrations) מול Supabase המקומי בלבד.
//   npm run db:start   (פעם אחת)
//   npm run test:db
// הבדיקה פותחת וסוגרת ערב ניסיון בתאריך 1999-01-01 ומחזירה את ההגדרות למה שהיו.
// צריך מסד בלי ערב פתוח ובלי קוד מנהל. אם יש, מריצים npm run db:reset (מוחק נתונים מקומיים).
import { loadEnv } from "./config.mjs";

const env = loadEnv();
const URL_ = (env.SUPABASE_URL || "").replace(/\/+$/, "");
const KEY = env.SUPABASE_PUBLISHABLE_KEY || "";
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(URL_)) {
  console.error(`✗ הבדיקה רצה רק מול Supabase מקומי. SUPABASE_URL כרגע: "${URL_ || "(ריק)"}"`);
  process.exit(1);
}

async function call(name, body = {}) {
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const t = await r.json().catch(() => null);
  return { ok: r.ok, status: r.status, data: t };
}
const ok = async (name, body) => {
  const r = await call(name, body);
  if (!r.ok) throw new Error(`${name} נכשל (${r.status}): ${JSON.stringify(r.data)}`);
  return r.data;
};
const fails = async (name, body, msg) => {
  const r = await call(name, body);
  if (r.ok) throw new Error(`${name} היה אמור להיכשל, והצליח`);
  if (msg && r.data?.message !== msg) throw new Error(`${name}: ציפיתי ל-"${msg}", קיבלתי "${r.data?.message}"`);
};

let passed = 0;
const failures = [];
async function step(title, fn) {
  try { await fn(); passed++; console.log("✅ " + title); }
  catch (e) { failures.push(title); console.log(`❌ ${title}\n   ${e.message}`); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };

let orig;
const PIN = "4321";
const evId = "TEST-" + Date.now().toString(36);
const ent = (id, o = {}) => ({ id, eventId: evId, ts: Date.now(), gender: "m", count: 1, kind: "returning",
  payMethod: "cash", amount: 15, code: "", voided: false, ...o });

await step("getBootstrap: מסד נקי, בלי קוד מנהל ובלי ערב פתוח", async () => {
  const b = await ok("kupa_get_bootstrap");
  orig = b.settings;
  assert(b.event === null, "יש ערב פתוח. סגרו אותו או הריצו npm run db:reset");
  assert(b.settings.hasPin === false, "כבר מוגדר קוד מנהל. הריצו npm run db:reset");
  assert(!("managerPin" in b.settings), "managerPin נשלח לדפדפן");
});
if (failures.length) process.exit(1);

await step("saveSettings: קביעת קוד מנהל; הקוד לא חוזר לדפדפן, רק hasPin", async () => {
  await ok("kupa_save_settings", { p_pin: "", p_settings: { defaultPrice: 20, t1: "21:00", t2: "22:00", managerPin: PIN, yeshivot: "", costs: { food: 1 } } });
  const b = await ok("kupa_get_bootstrap");
  assert(b.settings.hasPin === true, "hasPin לא true");
  assert(!JSON.stringify(b).includes(PIN), "הקוד מופיע בתשובה");
  assert(b.settings.defaultPrice === 20, "המחיר לא נשמר");
  assert(!("yeshivot" in b.settings), "רשימת ישיבות ריקה צריכה להיעלם (ברירת מחדל בדפדפן)");
});

await step("checkPin: קוד שגוי נדחה, קוד נכון עובר", async () => {
  await fails("kupa_check_pin", { p_pin: "0000" }, "קוד מנהל שגוי");
  await fails("kupa_check_pin", { p_pin: null }, "קוד מנהל שגוי");
  assert((await ok("kupa_check_pin", { p_pin: PIN })) === true, "לא החזיר true");
});

await step("saveSettings: בלי הקוד הנכון נדחה", async () => {
  await fails("kupa_save_settings", { p_pin: "0000", p_settings: { managerPin: "" } }, "קוד מנהל שגוי");
});

const ev = { id: evId, date: "1999-01-01", price: 15, rabbi1: "א", rabbi2: "ב", t1: "21:15", t2: "22:15",
  status: "open", openedTs: Date.now(), costs: { food: 100 }, close: {}, accent: 2 };

await step("openEvent: קוד שגוי נדחה, ערב בלי תאריך נדחה, ערב תקין נפתח עם כל השדות", async () => {
  await fails("kupa_open_event", { p_pin: "0000", p_event: ev }, "קוד מנהל שגוי");
  await fails("kupa_open_event", { p_pin: PIN, p_event: { ...ev, date: "" } }, "חסר תאריך לערב");
  const r = await ok("kupa_open_event", { p_pin: PIN, p_event: ev });
  assert(r.id === evId && r.accent === 2 && r.costs.food === 100, "הערב חזר חסר");
  const b = await ok("kupa_get_bootstrap");
  assert(b.event && b.event.id === evId, "getBootstrap לא מחזיר את הערב הפתוח");
});

await step("openEvent: ערב פתוח שני נדחה", async () => {
  await fails("kupa_open_event", { p_pin: PIN, p_event: { ...ev, id: evId + "-2" } }, "כבר יש ערב פתוח");
});

await step("applyOps: הוספה, הוספה כפולה, עדכון, ופעולות פגומות שמדולגות", async () => {
  await ok("kupa_apply_ops", { p_ops: [
    { t: "add", e: ent(evId + "-a") },
    { t: "add", e: ent(evId + "-b", { kind: "new", payMethod: "pending", code: "123", region: "center" }) },
    { t: "add", e: ent(evId + "-a", { amount: 999 }) },
    { t: "patch", id: evId + "-a", p: { amount: 30, count: 2, eventId: "HACK", id: "HACK" } },
    { t: "add", e: { id: "" } }, { t: "add" }, { t: "patch", id: evId + "-a", p: "x" }, { t: "zzz" }, 5,
    { t: "add", e: ent(evId + "-big", { pad: "x".repeat(5000) }) },
  ] });
  const s = await ok("kupa_get_event_state", { p_id: evId });
  assert(s.event.id === evId, "getEventState בלי הערב");
  assert(s.entries.length === 2, `ציפיתי ל-2 כניסות, יש ${s.entries.length}`);
  const a = s.entries.find((e) => e.id === evId + "-a");
  assert(a.amount === 30 && a.count === 2 && a.eventId === evId, "העדכון לא חל נכון: " + JSON.stringify(a));
});

await step("applyOps: הרצה חוזרת של אותה אצווה לא מכפילה", async () => {
  await ok("kupa_apply_ops", { p_ops: [{ t: "add", e: ent(evId + "-a") }] });
  const s = await ok("kupa_get_event_state", { p_id: evId });
  assert(s.entries.length === 2, "הוכפל");
});

await step("getEntryStatus: מחזיר רק סטטוס תשלום, ומתעדכן כשהקופאי מסמן", async () => {
  let st = await ok("kupa_get_entry_status", { p_id: evId + "-b" });
  assert(st.payMethod === "pending" && st.code === "123" && st.voided === false, JSON.stringify(st));
  assert(!("region" in st), "נשלחו שדות מיותרים");
  await ok("kupa_apply_ops", { p_ops: [{ t: "patch", id: evId + "-b", p: { payMethod: "bit", paidTs: Date.now() } }] });
  st = await ok("kupa_get_entry_status", { p_id: evId + "-b" });
  assert(st.payMethod === "bit", "הסטטוס לא התעדכן");
  assert((await ok("kupa_get_entry_status", { p_id: "nope" })) === null, "id לא קיים צריך להחזיר null");
});

await step("אין גישה ישירה לטבלאות ולפונקציית העזר מהדפדפן", async () => {
  for (const t of ["kupa_entries", "kupa_events", "kupa_settings"]) {
    const r = await fetch(`${URL_}/rest/v1/${t}?select=*`, { headers: { apikey: KEY } });
    assert(!r.ok, `${t} נגישה ישירות (${r.status})`);
  }
  await fails("kupa_assert_pin_", { p_pin: PIN });
});

await step("updateEvent: קוד שגוי נדחה; סגירת ערב", async () => {
  await fails("kupa_update_event", { p_pin: "0000", p_id: evId, p_patch: { status: "closed" } }, "קוד מנהל שגוי");
  await fails("kupa_update_event", { p_pin: PIN, p_id: "nope", p_patch: {} }, "הערב לא נמצא");
  const r = await ok("kupa_update_event", { p_pin: PIN, p_id: evId, p_patch: { status: "closed", closedTs: Date.now(), close: { cash: 15 }, id: "HACK" } });
  assert(r.status === "closed" && r.id === evId && r.close.cash === 15 && r.accent === 2, JSON.stringify(r));
  const b = await ok("kupa_get_bootstrap");
  assert(b.event === null, "הערב עדיין פתוח");
});

await step("getReport: קוד שגוי נדחה; טווח תאריכים מחזיר ערבים וכניסות", async () => {
  await fails("kupa_get_report", { p_pin: "0000", p_from: "1999-01-01", p_to: "1999-01-31" }, "קוד מנהל שגוי");
  const r = await ok("kupa_get_report", { p_pin: PIN, p_from: "1999-01-01", p_to: "1999-01-31" });
  const mine = r.events.filter((e) => e.id === evId);
  assert(mine.length === 1, "הערב לא בדוח");
  assert(r.entries.filter((e) => e.eventId === evId).length === 2, "הכניסות לא בדוח");
  const empty = await ok("kupa_get_report", { p_pin: PIN, p_from: "1990-01-01", p_to: "1990-12-31" });
  assert(empty.events.length === 0 && empty.entries.length === 0, "טווח ריק לא ריק");
});

await step("ניקוי: ההגדרות חוזרות למצב ההתחלתי (בלי קוד מנהל)", async () => {
  const { hasPin, ...rest } = orig;
  await ok("kupa_save_settings", { p_pin: PIN, p_settings: { ...rest, managerPin: "" } });
  const b = await ok("kupa_get_bootstrap");
  assert(b.settings.hasPin === false, "הקוד לא הוסר");
});

console.log(`\n${passed} עברו, ${failures.length} נכשלו.`);
process.exit(failures.length ? 1 : 0);
