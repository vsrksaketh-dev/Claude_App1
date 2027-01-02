/**
 * Daily Driver sheet link. An Apps Script web app that lets the app (and Claude) trade tasks, spends and who-owes-whom with one Google Sheet.
 * Set it up once, in your own Google account (no keys or Sheet ids are kept in this repo):
 *  1. Create a Google Sheet. Open Extensions > Apps Script and paste this file.
 *  2. Project Settings > Script properties: add SYNC_KEY (a long random secret) and SHEET_ID (the id from the Sheet's address).
 *  3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Copy the web app URL.
 *  4. In the app: Settings > Sheet sync. Paste the URL and the same SYNC_KEY.
 * The three tabs (Tasks, Spends, Owed) are created on first use. Columns are the row fields plus `updated` (ms) and `deleted`.
 * The newer `updated` wins per row. Deleted rows stay as marked rows. Health entries are never sent here.
 */
var TABS = {
  tasks: ['Tasks', ['id', 'title', 'due', 'time', 'priority', 'status', 'link', 'note', 'updated', 'deleted']],
  spends: ['Spends', ['id', 'date', 'amt', 'cat', 'note', 'source', 'updated', 'deleted']],
  owes: ['Owed', ['id', 'who', 'amt', 'dir', 'note', 'date', 'done', 'updated', 'deleted']],
};
function props_() { return PropertiesService.getScriptProperties(); }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function sheet_(kind) {
  var ss = SpreadsheetApp.openById(props_().getProperty('SHEET_ID')), t = TABS[kind];
  var sh = ss.getSheetByName(t[0]) || ss.insertSheet(t[0]);
  if (sh.getLastRow() === 0) sh.appendRow(t[1]);
  return sh;
}
function rows_(kind) {
  var sh = sheet_(kind), cols = TABS[kind][1], vals = sh.getDataRange().getValues();
  return vals.slice(1).map(function (r) { var o = {}; cols.forEach(function (c, i) { o[c] = r[i]; }); return o; });
}
function ok_(e) { return e && e.key && e.key === props_().getProperty('SYNC_KEY'); }

// GET ?key=...&since=ms  ->  { ok, now, tasks: [...], spends: [...], owes: [...] }  (rows updated after `since`)
function doGet(e) {
  if (!ok_(e.parameter)) return out_({ ok: false, error: 'Wrong key.' });
  var since = Number(e.parameter.since) || 0, res = { ok: true, now: Date.now() };
  Object.keys(TABS).forEach(function (k) { res[k] = rows_(k).filter(function (r) { return Number(r.updated) > since; }); });
  return out_(res);
}
// POST { key, tasks: [...], spends: [...], owes: [...] }  -> { ok, now }
function doPost(e) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var body = JSON.parse(e.postData.contents);
    if (!ok_(body)) return out_({ ok: false, error: 'Wrong key.' });
    Object.keys(TABS).forEach(function (k) {
      var incoming = body[k] || []; if (!incoming.length) return;
      var sh = sheet_(k), cols = TABS[k][1], data = sh.getDataRange().getValues(), at = {};
      for (var i = 1; i < data.length; i++) at[String(data[i][0])] = i + 1;
      incoming.forEach(function (r) {
        var row = cols.map(function (c) { return r[c] === undefined ? '' : r[c]; }), line = at[String(r.id)];
        if (line) { var old = Number(sh.getRange(line, cols.indexOf('updated') + 1).getValue()) || 0; if (old > Number(r.updated)) return; sh.getRange(line, 1, 1, cols.length).setValues([row]); }
        else { sh.appendRow(row); at[String(r.id)] = sh.getLastRow(); }
      });
    });
    return out_({ ok: true, now: Date.now() });
  } finally { lock.releaseLock(); }
}
