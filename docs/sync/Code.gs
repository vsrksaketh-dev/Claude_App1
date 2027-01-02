/**
 * Daily Driver sheet link. An Apps Script web app that lets the app (and Claude) trade tasks, spends and who-owes-whom with one Google Sheet.
 * Set it up once, in your own Google account (no keys or Sheet ids are kept in this repo):
 *  1. Create a Google Sheet. Open Extensions > Apps Script and paste this file.
 *  2. Project Settings > Script properties: add SYNC_KEY (a long random secret) and SHEET_ID (the id from the Sheet's address).
 *  3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Copy the web app URL.
 *  4. In the app: Settings > Sheet sync. Paste the URL and the same SYNC_KEY.
 * Notes (only when switched on in the app) are saved as Markdown files in a Drive folder named "Daily Driver notes", made on first use.
 * The tabs (Tasks, Spends, Owed, Raw) are created on first use. Bank spends from PennyWise arrive too: see docs/sync/PENNYWISE.md. Columns are the row fields plus `updated` (ms) and `deleted`.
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
  if (e.parameter && e.parameter.source === 'pennywise') return pennywise_(e);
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
    return out_({ ok: true, now: Date.now(), notes: saveNotes_(body.notes || []) });
  } finally { lock.releaseLock(); }
}

// One Markdown file per page, in one folder. Script properties remember which file belongs to which page, so a renamed page keeps its file.
function saveNotes_(notes) {
  if (!notes.length) return 0;
  var p = props_(), id = p.getProperty('NOTES_FOLDER'), dir = null, n = 0;
  if (id) { try { dir = DriveApp.getFolderById(id); } catch (x) { dir = null; } }
  if (!dir) { dir = DriveApp.createFolder('Daily Driver notes'); p.setProperty('NOTES_FOLDER', dir.getId()); }
  notes.forEach(function (r) {
    var key = 'note_' + r.id, fid = p.getProperty(key), f = null, name = String(r.title || 'Untitled').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) + '.md';
    if (fid) { try { f = DriveApp.getFileById(fid); } catch (x) { f = null; } }
    if (r.deleted) { if (f) f.setTrashed(true); p.deleteProperty(key); n++; return; }
    if (f) { f.setContent(String(r.md)); f.setName(name); } else p.setProperty(key, dir.createFile(name, String(r.md), 'text/markdown').getId());
    n++;
  });
  return n;
}

// ---- PennyWise (bank SMS spends) ----
// PennyWise posts batches of transactions to this same URL when the webhook address ends in  ?key=YOUR_SYNC_KEY&source=pennywise  (Apps Script cannot read
// request headers, so the key travels in the address). Each expense becomes a row on the Spends tab with source "pennywise"; the app shows it under
// "What was this?" if the category is unclear. Every raw body is also kept (shortened) on the Raw tab, newest first, so the mapping can be fixed if
// PennyWise's fields differ from what normalizeTx_ expects. Income and transfers are skipped.
var CATEGORY_WORDS = [
  ['food', /swiggy|zomato|restaurant|cafe|coffee|pizza|burger|bakery|food|mess|canteen|dominos|kfc|mcdonald|starbucks|grocer|bigbasket|blinkit|zepto/i],
  ['travel', /uber|ola\b|rapido|irctc|metro|railway|redbus|makemytrip|indigo|air india|fuel|petrol|diesel|toll|fastag|cab|taxi|auto\b/i],
  ['bills', /airtel|jio|vodafone|vi\b|electric|power|water|gas|broadband|recharge|bill|insurance|rent|emi|loan|bescom|tata play/i],
  ['shop', /amazon|flipkart|myntra|ajio|meesho|nykaa|shopping|mall|store|decathlon|croma/i],
  ['fun', /netflix|spotify|hotstar|prime video|youtube|bookmyshow|movie|game|steam|pvr|inox|subscription/i],
  ['health', /pharm|medical|hospital|clinic|apollo|medplus|1mg|netmeds|doctor|lab|health|gym|cult/i],
  ['study', /course|udemy|coursera|book|college|tuition|exam|fee|library|stationery|xerox|print/i],
];
function categoryFor_(text) {
  for (var i = 0; i < CATEGORY_WORDS.length; i++) if (CATEGORY_WORDS[i][1].test(text)) return CATEGORY_WORDS[i][0];
  return 'other';
}
function pickFirst_(o, keys) { for (var i = 0; i < keys.length; i++) if (o[keys[i]] !== undefined && o[keys[i]] !== null && o[keys[i]] !== '') return o[keys[i]]; return ''; }
function dateOf_(v) {
  if (v === '' || v === undefined) return '';
  var d = typeof v === 'number' || /^\d{10,13}$/.test(String(v)) ? new Date(Number(v) < 1e12 ? Number(v) * 1000 : Number(v)) : new Date(v);
  if (isNaN(d.getTime())) return '';
  return Utilities ? Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd') : d.toISOString().slice(0, 10);
}
// One transaction object from PennyWise -> a Spends row object, or null when it is not an expense.
function normalizeTx_(t) {
  if (!t || typeof t !== 'object') return null;
  var type = String(pickFirst_(t, ['type', 'transactionType', 'direction', 'kind'])).toLowerCase();
  if (/income|credit|refund|received|deposit|salary|transfer_in|cashback/.test(type)) return null;
  var amt = Math.abs(Number(String(pickFirst_(t, ['amount', 'amt', 'value', 'total'])).replace(/[^\d.\-]/g, '')));
  if (!amt) return null;
  var who = String(pickFirst_(t, ['merchant', 'merchantName', 'description', 'title', 'name', 'payee', 'note'])).slice(0, 80);
  var cat = String(pickFirst_(t, ['category', 'categoryName']));
  var mapped = categoryFor_(cat + ' ' + who);
  var date = dateOf_(pickFirst_(t, ['date', 'timestamp', 'transactionDate', 'createdAt', 'time', 'dateTime'])) || dateOf_(Date.now());
  var rawId = pickFirst_(t, ['id', 'transactionId', 'uuid', 'smsId', 'reference']);
  var id = 'pw-' + (rawId !== '' ? String(rawId) : date + '-' + amt + '-' + who.replace(/\W+/g, '').slice(0, 12));
  return { id: id, date: date, amt: amt, cat: mapped, note: who, source: 'pennywise' };
}
// Find the list of transactions wherever PennyWise put it.
function txList_(body) {
  if (Array.isArray(body)) return body;
  var keys = ['transactions', 'data', 'items', 'records', 'expenses'];
  for (var i = 0; i < keys.length; i++) {
    var v = body && body[keys[i]];
    if (Array.isArray(v)) return v;
    if (v && typeof v === 'object') { var inner = txList_(v); if (inner.length) return inner; }
  }
  return body && typeof body === 'object' && (body.amount !== undefined || body.amt !== undefined) ? [body] : [];
}
function pennywise_(e) {
  if (!ok_(e.parameter)) return out_({ ok: false, error: 'Wrong key.' });
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var raw = e.postData ? e.postData.contents : '', body = {};
    try { body = JSON.parse(raw); } catch (x) { body = {}; }
    var raws = props_().getProperty('SHEET_ID') ? SpreadsheetApp.openById(props_().getProperty('SHEET_ID')) : null;
    var log = raws.getSheetByName('Raw') || raws.insertSheet('Raw');
    log.insertRowAfter(1 <= log.getLastRow() ? 1 : 1); if (log.getLastRow() === 0) log.appendRow(['at', 'body']);
    log.insertRowBefore(2); log.getRange(2, 1, 1, 2).setValues([[new Date(), raw.slice(0, 4000)]]);
    if (log.getLastRow() > 200) log.deleteRows(202, log.getLastRow() - 201);
    var sh = sheet_('spends'), cols = TABS.spends[1], data = sh.getDataRange().getValues(), at = {}, added = 0, now = Date.now();
    for (var i = 1; i < data.length; i++) at[String(data[i][0])] = i + 1;
    txList_(body).forEach(function (t) {
      var r = normalizeTx_(t); if (!r) return;
      r.updated = now; r.deleted = '';
      var row = cols.map(function (c) { return r[c] === undefined ? '' : r[c]; });
      if (at[r.id]) return;   // already have it: never overwrite a category you fixed in the app
      sh.appendRow(row); at[r.id] = sh.getLastRow(); added++;
    });
    return out_({ ok: true, added: added, now: now });
  } finally { lock.releaseLock(); }
}
