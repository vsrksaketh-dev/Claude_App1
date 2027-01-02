// Sheet sync. The phone keeps its own copy and, when a link is set in Settings, trades changed rows with the private Apps Script web app
// (docs/sync/Code.gs) that writes them to the note-to-self Sheet, where Claude and other tools can read them too.
//   Tasks, spends and who-owes-whom sync. Health never does. Notes go one way, and only if you switch it on: a Markdown copy of each page
//   that changed is written to a folder in your own Drive, so Claude can search them there. Nothing comes back from that folder.
//   The link (URL and key) is kept in its own storage key, never in the app's state, so it is not in backups or the public repo.
// Rules: only rows that changed since the last sync are sent; a row deleted here is sent as a deleted mark; the newer `updated` wins on the Sheet;
// rows that arrive from elsewhere (a task Claude added) are added or updated here. Offline or failing: nothing is lost, the next sync sends it again.
import { S } from './core.js';
import { uid } from './util.js';
import { pageTitle, bookName } from './notes.js';
import { pageMd } from './markdown.js';

const KEY = 'daily-driver-sync';
export const getLink = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && v.url && v.key ? v : null; } catch { return null; } };
export const setLink = (url, key, notes = false) => { try { if (url && key) localStorage.setItem(KEY, JSON.stringify({ url: url.trim(), key: key.trim(), notes })); else localStorage.removeItem(KEY); } catch { /* storage blocked */ } };
export const syncStatus = { at: 0, error: '', busy: false };

// One list's row shape, both ways.
const KINDS = {
  tasks: {
    list: () => S.tasks.filter(t => !t.derived),
    set: rows => { S.tasks = rows; },
    row: t => ({ id: t.id, title: t.title, due: t.due || '', time: t.time || '', priority: t.important ? 'high' : '', status: t.done ? 'done' : 'open', link: t.link || '', note: t.note || '' }),
    make: r => ({ id: r.id, title: String(r.title || '').slice(0, 160), due: r.due || '', time: r.time || '', important: r.priority === 'high', done: r.status === 'done', doneAt: r.status === 'done' ? (r.due || '') : undefined, link: r.link || '', note: r.note || '', kind: 'Task', repeat: '' }),
    merge: (t, r) => Object.assign(t, { title: String(r.title || t.title).slice(0, 160), due: r.due || '', time: r.time || '', important: r.priority === 'high', done: r.status === 'done', link: r.link || '', note: r.note || '' }),
  },
  spends: {
    list: () => S.spends, set: rows => { S.spends = rows; },
    row: x => ({ id: x.id, date: x.date, amt: x.amt, cat: x.cat || 'other', note: x.note || '', source: x.src || 'app' }),
    make: r => ({ id: r.id, date: r.date, amt: Number(r.amt) || 0, cat: r.cat || 'other', note: r.note || '', src: r.source || 'sheet' }),
    merge: (x, r) => Object.assign(x, { date: r.date, amt: Number(r.amt) || 0, cat: r.cat || 'other', note: r.note || '' }),
  },
  owes: {
    list: () => S.owes, set: rows => { S.owes = rows; },
    row: o => ({ id: o.id, who: o.who, amt: o.amt, dir: o.dir, note: o.note || '', date: o.date || '', done: o.done ? '1' : '' }),
    make: r => ({ id: r.id, who: r.who, amt: Number(r.amt) || 0, dir: r.dir === 'owe' ? 'owe' : 'owed', note: r.note || '', date: r.date || '', done: !!r.done }),
    merge: (o, r) => Object.assign(o, { who: r.who, amt: Number(r.amt) || 0, dir: r.dir === 'owe' ? 'owe' : 'owed', note: r.note || '', date: r.date || '', done: !!r.done }),
  },
};
const fp = (kind, x) => JSON.stringify(KINDS[kind].row(x));

// What changed here since the last sync: new or edited rows, and ids that were there before and are gone now.
function localChanges(now) {
  const out = { tasks: [], spends: [], owes: [] }, seen = S.sync.hashes;
  for (const kind of Object.keys(KINDS)) {
    const ids = new Set();
    for (const x of KINDS[kind].list()) {
      ids.add(x.id);
      const h = fp(kind, x);
      if (seen[kind + ':' + x.id] !== h) out[kind].push({ ...KINDS[kind].row(x), updated: now, deleted: '' });
    }
    for (const k of Object.keys(seen)) if (k.startsWith(kind + ':') && !ids.has(k.slice(kind.length + 1))) out[kind].push({ id: k.slice(kind.length + 1), updated: now, deleted: '1' });
  }
  return out;
}
// Pages changed since their last copy, at most 20 a sync so one request never grows too large; a page in Trash takes its copy with it.
function noteChanges() {
  const seen = S.sync.hashes, mark = p => `${p.upd || p.at}${p.trashed ? 'x' : ''}`;
  return S.pages.filter(p => seen['note:' + p.id] !== mark(p) && !(p.trashed && !seen['note:' + p.id])).slice(0, 20).map(p => ({ id: p.id, title: pageTitle(p), deleted: p.trashed ? '1' : '', md: p.trashed ? '' : pageMd(p, pageTitle(p), bookName(p.bookId)), mark: mark(p) }));
}
const count = c => c.tasks.length + c.spends.length + c.owes.length;

export async function syncNow() {
  const link = getLink();
  if (!link) return { skipped: true };
  if (syncStatus.busy) return { skipped: true };
  syncStatus.busy = true; syncStatus.error = '';
  try {
    const now = Date.now(), changes = localChanges(now);
    const notes = link.notes ? noteChanges() : [];
    if (count(changes) || notes.length) {
      const r = await fetch(link.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: link.key, ...changes, ...(notes.length ? { notes } : {}) }) });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || 'The Sheet link refused the changes.');
      if (notes.length && j.notes === undefined) syncStatus.error = 'The link works, but it is an older script: paste the new docs/sync/Code.gs to keep notes in Drive.';
      else notes.forEach(x => { S.sync.hashes['note:' + x.id] = x.mark; });
      for (const kind of Object.keys(KINDS)) for (const row of changes[kind]) { const hk = kind + ':' + row.id; if (row.deleted) delete S.sync.hashes[hk]; else { const x = KINDS[kind].list().find(y => y.id === row.id); if (x) S.sync.hashes[hk] = fp(kind, x); } }
    }
    const r2 = await fetch(`${link.url}${link.url.includes('?') ? '&' : '?'}key=${encodeURIComponent(link.key)}&since=${S.sync.last || 0}`);
    const j2 = await r2.json();
    if (!j2.ok) throw new Error(j2.error || 'The Sheet link did not answer.');
    let changed = 0;
    for (const kind of Object.keys(KINDS)) {
      const K = KINDS[kind], list = K.list().slice();
      for (const row of j2[kind] || []) {
        if (!row.id) continue;
        const hk = kind + ':' + row.id, mine = list.find(x => x.id === row.id);
        if (row.deleted) { if (mine) { K.set(K.list().filter(x => x.id !== row.id)); changed++; } delete S.sync.hashes[hk]; continue; }
        if (mine) { if (fp(kind, mine) !== JSON.stringify({ ...K.row(K.make(row)) })) { K.merge(mine, row); changed++; } S.sync.hashes[hk] = fp(kind, mine); }
        else { const x = K.make(row); if (!x.id) x.id = uid(); K.list(); (kind === 'tasks' ? S.tasks : kind === 'spends' ? S.spends : S.owes).push(x); S.sync.hashes[hk] = fp(kind, x); changed++; }
      }
    }
    S.sync.last = Number(j2.now) || now;
    syncStatus.at = Date.now();
    return { sent: count(changes), received: changed };
  } catch (e) {
    syncStatus.error = e && e.message ? e.message : 'Sync failed.';
    return { error: syncStatus.error };
  } finally { syncStatus.busy = false; }
}
let t = 0;
export const syncSoon = cb => { if (!getLink()) return; clearTimeout(t); t = setTimeout(() => syncNow().then(r => { if (cb && r && (r.received || r.error === undefined)) cb(r); }), 8000); };
