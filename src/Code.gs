/**
 * קופת טועמיה — צד השרת (Google Apps Script)
 * הנתונים נשמרים בגיליון שהסקריפט מחובר אליו. אין שמות ואין טלפונים, רק רשומות אנונימיות.
 * הפונקציות כאן הן בדיוק אותן פונקציות שה-LocalBackend מדמה במצב ההדגמה.
 */

var SHEET_EVENTS = 'ערבים';
var SHEET_ENTRIES = 'כניסות';
var SHEET_SETTINGS = 'הגדרות';

var EVENT_COLS = ['id','date','price','rabbi1','rabbi2','t1','t2','askAll','status','openedTs','closedTs','costs','close'];
var ENTRY_COLS = ['id','eventId','ts','device','station','gender','count','kind','source','rabbi','region','age','yeshiva','payIntent','payMethod','amount','paidTs','paidBy','code','voided','updatedTs'];
var JSON_COLS = {costs: true, close: true};

var DEFAULT_SETTINGS = {
  defaultPrice: 15, t1: '21:15', t2: '22:15', bitLink: '', managerPin: '',
  yeshivot: '',
  costs: {food: 2700, rabbi1: 700, rabbi2: 1000, cleaning: 350, sound: 80, venue: 0, other: 0}
};

/* ---------- הגשת האפליקציה ---------- */
function doGet() {
  var html = HtmlService.createHtmlOutputFromFile('index').getContent();
  var url = ScriptApp.getService().getUrl();
  html = html.replace('<div id="app"></div>',
    '<script>window.__APP_URL=' + JSON.stringify(url) + ';</script><div id="app"></div>');
  return HtmlService.createHtmlOutput(html)
    .setTitle('קופת טועמיה')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ---------- הקמה חד-פעמית: מריצים פעם אחת מהעורך ---------- */
function setup() {
  var ss = SpreadsheetApp.getActive();
  ensureSheet_(ss, SHEET_EVENTS, EVENT_COLS);
  ensureSheet_(ss, SHEET_ENTRIES, ENTRY_COLS);
  var s = ss.getSheetByName(SHEET_SETTINGS) || ss.insertSheet(SHEET_SETTINGS);
  if (!s.getRange('A1').getValue()) s.getRange('A1').setValue(JSON.stringify(DEFAULT_SETTINGS));
}
function ensureSheet_(ss, name, cols) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
  sh.setFrozenRows(1);
  sh.getRange('A:Z').setNumberFormat('@'); // טקסט פשוט, כדי שתאריכים לא יומרו
  return sh;
}

/* ---------- עזרים ---------- */
function sheet_(name) { return SpreadsheetApp.getActive().getSheetByName(name); }
function readAll_(name, cols) {
  var sh = sheet_(name), n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, cols.length).getValues().map(function (r, i) {
    var o = {_row: i + 2};
    cols.forEach(function (c, j) { o[c] = fromCell_(c, r[j]); });
    return o;
  });
}
var NUM = {price:1, openedTs:1, closedTs:1, ts:1, count:1, amount:1, paidTs:1, updatedTs:1};
var BOOL = {askAll:1, voided:1};
function fromCell_(c, v) {
  if (JSON_COLS[c]) { try { return v ? JSON.parse(v) : {}; } catch (e) { return {}; } }
  if (NUM[c]) return Number(v) || 0;
  if (BOOL[c]) return v === true || v === 'TRUE' || v === 'true';
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), c === 'date' ? 'yyyy-MM-dd' : 'HH:mm');
  return v === null || v === undefined ? '' : String(v);
}
function toRow_(o, cols) {
  return cols.map(function (c) {
    var v = o[c];
    if (JSON_COLS[c]) return JSON.stringify(v || {});
    if (BOOL[c]) return v ? 'TRUE' : 'FALSE';
    return v === undefined || v === null ? '' : String(v);
  });
}
function strip_(o) { var r = {}; for (var k in o) if (k !== '_row') r[k] = o[k]; return r; }
function settings_() {
  var v = sheet_(SHEET_SETTINGS).getRange('A1').getValue();
  var s = {}; try { s = JSON.parse(v || '{}'); } catch (e) {}
  var out = {}; for (var k in DEFAULT_SETTINGS) out[k] = DEFAULT_SETTINGS[k];
  for (var k2 in s) out[k2] = s[k2];
  return out;
}
function pin_(pin) {
  var p = settings_().managerPin;
  if (p && String(p) !== String(pin || '')) throw new Error('קוד מנהל שגוי');
}
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

/* ---------- API (נקרא מהדפדפן דרך google.script.run) ---------- */
function getBootstrap() {
  var s = settings_();
  if (!s.yeshivot) delete s.yeshivot; // הדפדפן ישתמש ברשימת ברירת המחדל
  var open = readAll_(SHEET_EVENTS, EVENT_COLS).filter(function (e) { return e.status === 'open'; })[0];
  return {settings: s, event: open ? strip_(open) : null};
}
function checkPin(pin) { pin_(pin); return true; }

function saveSettings(pin, s) {
  pin_(pin);
  sheet_(SHEET_SETTINGS).getRange('A1').setValue(JSON.stringify(s));
  return true;
}

function openEvent(pin, ev) {
  pin_(pin);
  return withLock_(function () {
    var open = readAll_(SHEET_EVENTS, EVENT_COLS).some(function (e) { return e.status === 'open'; });
    if (open) throw new Error('כבר יש ערב פתוח');
    sheet_(SHEET_EVENTS).appendRow(toRow_(ev, EVENT_COLS));
    return ev;
  });
}

function updateEvent(pin, id, patch) {
  pin_(pin);
  return withLock_(function () {
    var e = readAll_(SHEET_EVENTS, EVENT_COLS).filter(function (x) { return x.id === id; })[0];
    if (!e) throw new Error('הערב לא נמצא');
    for (var k in patch) e[k] = patch[k];
    sheet_(SHEET_EVENTS).getRange(e._row, 1, 1, EVENT_COLS.length).setValues([toRow_(e, EVENT_COLS)]);
    return strip_(e);
  });
}

/** מקבל אצווה של פעולות מהמכשיר (הוספה/עדכון). בטוח להריץ שוב: הוספה כפולה של אותו id מדולגת. */
function applyOps(ops) {
  return withLock_(function () {
    var sh = sheet_(SHEET_ENTRIES);
    var all = readAll_(SHEET_ENTRIES, ENTRY_COLS);
    var byId = {}; all.forEach(function (e) { byId[e.id] = e; });
    var adds = [];
    ops.forEach(function (op) {
      if (op.t === 'add') {
        if (!byId[op.e.id]) { byId[op.e.id] = op.e; adds.push(toRow_(op.e, ENTRY_COLS)); }
      } else if (op.t === 'patch') {
        var e = byId[op.id];
        if (!e) return;
        for (var k in op.p) e[k] = op.p[k];
        if (e._row) sh.getRange(e._row, 1, 1, ENTRY_COLS.length).setValues([toRow_(e, ENTRY_COLS)]);
        else adds[adds.length - 1] && rewriteAdd_(adds, e);
      }
    });
    if (adds.length) sh.getRange(sh.getLastRow() + 1, 1, adds.length, ENTRY_COLS.length).setValues(adds);
    return true;
  });
}
// עדכון לרשומה שנוספה באותה אצווה ועדיין לא נכתבה
function rewriteAdd_(adds, e) {
  for (var i = 0; i < adds.length; i++) if (adds[i][0] === e.id) adds[i] = toRow_(e, ENTRY_COLS);
}

function getEventState(id) {
  var ev = readAll_(SHEET_EVENTS, EVENT_COLS).filter(function (x) { return x.id === id; })[0];
  var entries = readAll_(SHEET_ENTRIES, ENTRY_COLS).filter(function (e) { return e.eventId === id; }).map(strip_);
  return {event: ev ? strip_(ev) : null, entries: entries};
}

function getReport(pin, from, to) {
  pin_(pin);
  var evs = readAll_(SHEET_EVENTS, EVENT_COLS).filter(function (e) { return e.date >= from && e.date <= to; }).map(strip_);
  var ids = {}; evs.forEach(function (e) { ids[e.id] = 1; });
  var entries = readAll_(SHEET_ENTRIES, ENTRY_COLS).filter(function (e) { return ids[e.eventId]; }).map(strip_);
  return {events: evs, entries: entries};
}
