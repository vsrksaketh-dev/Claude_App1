// Persistent state. One JSON blob, versioned so it can be migrated as the app grows. It lives in IndexedDB (through Dexie), which has
// no 5 MB limit; a copy is also kept in localStorage as a safety net, so an older build of the app still finds the data.
import Dexie from 'dexie';
import { DEFAULT_HABITS } from './data.js';
import { today, uid } from './util.js';

const KEY = 'daily-driver-v2';
const OLD_KEY = 'daily-driver-v1';
export const SCHEMA = 2;

export const blank = () => ({
  v: SCHEMA,
  profile: { name: '', roll: '', company: '', joining: '' },   // company and joining date feed the countdown on Home
  theme: 'system',                            // 'light', 'dark' or 'system'
  glass: true,                                // frosted-glass look; false gives solid panes
  modules: { career: true, money: true },     // legacy: those screens were removed, the data below is kept untouched
  meta: { lastBackup: '', since: today(), autoAt: '', savedAt: 0 },   // since: first run, so the backup nudge waits a couple of weeks
  reminders: { on: false, morning: '07:30', evening: '21:00', briefing: true, wrap: true, comeback: true, weekly: true, backup: true, deadlines: true, cards: false, events: true },   // Android app only
  habits: DEFAULT_HABITS.map(([name, when]) => ({ id: uid(), name, when, days: [0, 1, 2, 3, 4, 5, 6], created: today() })),
  exams: [],                   // { id, subject, date, time, where, topics: [{ id, x, d }] }  end-terms and quizzes with a revision checklist
  attend: {},                  // { 'title|start': 'y' | 'n' }  attendance marked on past classes
  study: { minAttend: 75 },    // attendance below this is flagged
  saved: [],                   // news stories kept by the user: { cat, title, summary, why, src, url, at }
  books: [],                   // { id, name, at }  notebooks (pages with no book sit in the built-in Inbox)
  pages: [],                   // { id, title, bookId, blocks[], pinned, at, upd, tp, src, shared, trashed?, files?: [{ id, name, type, size }] }  blocks: { id, t: p|h|b|n|c|q, x, d, l }  (trashed: time it went to Trash; purged after 30 days)  (Notes)
  notes: [],                   // legacy flat notes: converted to pages on load, kept empty afterwards
  habitLog: {},                // { date: { habitId: true } }  done or not, per day
  habitInfo: {},               // { date: { habitId: { n, tag } } }  count so far and what was done (Push, Run...)
  // habits: { id, name, when, days, created, goal?: times a week, target?: count a day, time?: 'HH:MM' nudge, options?: ['Push','Pull'] }
  mits: {},                    // { date: [{ id, text, done, taskId }] }  top three for the day
  tasks: [],                   // { id, title, due, time?: 'HH:MM' (a reminder fires then), repeat?: daily|weekdays|weekly|monthly, link?, note?, subs?: [{ id, x, d }], important, done, doneAt, kind, goalId }  (triage is legacy: such tasks now count as ordinary open tasks)
  // Legacy areas below have no screen any more (Track, Goals, Career, Money). Their data stays in the file and in backups, never dropped.
  goals: [],                   // { id, title, why, area, horizon, due, status, milestones[], habitIds[] }
  journal: {},                 // { date: { mood, energy, wins, lessons, grateful, tomorrow } }
  reviews: {},                 // { weekStart: { well, improve, focus, at, top: [taskIds] } }  (top: the week's three, picked in the Sunday review)
  learnLog: [],                // { id, date, text, topic }
  library: [],                 // { id, title, kind, status, rating, notes[] }
  cards: [],                   // { id, front, back, deck, due, interval, ease, reps, seen }
  learnDone: {},               // { date: { guess, framework, jargon, model, news } }
  guess: {},                   // { date: { text, revealed } }
  noteSearches: [],            // searches kept in Notes (words, #tags or @people)
  lessons: { done: {} },       // Learn > Lessons: { done: { 'YYYY-MM-DD': lessonId } }
  stats: { tasksDone: {}, cardsReviewed: {} },
  focus: {},                   // { date: minutes }
  focusTags: {},               // { date: { tag: minutes } }
  timer: { mode: 'focus', len: 25, remaining: 25 * 60, endsAt: null, running: false, tag: '' },
  events: [], inboxDone: {},   // events: { id, title, date, time, mins, repeat?, until?, skip?: [dates], where, link } typed into the app
  apps: [], contacts: [], stars: [],                  // career module
  subs: [], expenses: [], budget: 0,                  // money module
  spends: [],                  // { id, date, amt (rupees), cat, note, src }  money spent (Life > Money); syncs to the Sheet when sync is on
  owes: [],                    // { id, who, amt, dir: 'owed' (they owe me) | 'owe' (I owe them), note, date, done }
  health: {},                  // { date: { sleep, water, mood } }  phone only: never synced, never sent anywhere
  sync: { last: 0, hashes: {} },  // what the Sheet link has already seen (ids and fingerprints), so only changes are sent
  place: null,                 // { name, lat, lon } for the weather on Today (Settings); null means the default (Goa)
  clocks: [],                  // { id, name, tz }  up to four places whose time shows on Today, e.g. family abroad
  showGlance: true,            // the weather and clocks line on Today (Settings can switch it off)
  watchCurrency: 'BRL',        // the rupee rate shown beside the clocks
  workouts: [],                // { id, date, type, min, note }
  meals: [], calGoal: 2200,    // meals: { id, date, meal, name, kcal }
});

function migrate(o) {
  const base = blank();
  if (!o.v) {                 // v1 -> v2
    o.habits = (o.routineItems || []).map(r => ({ id: r.id, name: r.label, when: 'morning', days: [0, 1, 2, 3, 4, 5, 6], created: today() }));
    o.habitLog = o.routineLog || {};
    o.tasks = [...(o.tasks || []), ...(o.deadlines || []).map(d => ({ id: d.id, title: d.title, due: d.date, important: true, done: false, kind: d.kind }))];
    ['routineItems', 'routineLog', 'deadlines', 'guess'].forEach(k => k === 'guess' ? 0 : delete o[k]);
  }
  const n = { ...base, ...o, v: SCHEMA };
  // The old flat notes become pages (talking points go in their own book); nothing is dropped.
  if (Array.isArray(o.notes) && o.notes.length) {
    n.books = [...(o.books || [])]; n.pages = [...(o.pages || [])];
    let tp = n.books.find(b => b.name === 'Talking points');
    o.notes.forEach(x => {
      if (x.tp && !tp) { tp = { id: uid(), name: 'Talking points', at: Date.now() }; n.books.push(tp); }
      const lines = String(x.text || '').split('\n');
      const hasTitle = lines[0].trim() && lines[0].length <= 80;
      const first = hasTitle ? lines[0].replace(/^Talking point:\s*/, '') : '', body = hasTitle ? lines.slice(1) : lines;
      n.pages.push({ id: x.id || uid(), title: first, bookId: x.tp ? tp.id : '', pinned: !!x.pinned, at: x.at || Date.now(), upd: x.at || Date.now(), tp: !!x.tp, src: x.src || '', shared: !!x.shared,
        blocks: (body.length ? body : ['']).map(t => ({ id: uid(), t: 'p', x: t })) });
    });
    n.notes = [];
  }
  ['profile', 'modules', 'meta', 'stats', 'timer', 'reminders', 'study'].forEach(k => { n[k] = { ...base[k], ...(o[k] || {}) }; });
  return n;
}

// Start-up: read both copies and keep the newer one (an older app wrote only localStorage; the first run after the move has only that).
// Nothing is deleted from localStorage, so going back to an older build loses nothing that was saved before the move.
export let storageFull = false;   // true when the newest save could not be written anywhere
let db = null;
try { db = new Dexie('daily-driver'); db.version(1).stores({ kv: 'key' }); } catch { db = null; }
const readDexie = async () => { try { const row = db && await db.kv.get('state'); return row ? row.value : null; } catch { db = null; return null; } };
const writeDexie = json => { if (!db) return Promise.resolve(); return db.kv.put({ key: 'state', value: json }).then(() => { storageFull = false; }).catch(() => { storageFull = true; }); };
const stamp = raw => { try { return (JSON.parse(raw).meta || {}).savedAt || 0; } catch { return -1; } };
let state;
{
  const fromDb = await readDexie();
  let local = null;
  try { local = localStorage.getItem(KEY) || localStorage.getItem(OLD_KEY); } catch { /* blocked */ }
  const pick = fromDb && (!local || stamp(fromDb) >= stamp(local)) ? fromDb : local;
  try { state = pick ? migrate(JSON.parse(pick)) : blank(); } catch { state = blank(); }
  if (pick && pick === local && db) writeDexie(JSON.stringify(state));   // first run on the new storage: copy everything across
}

let timeout;
export const save = () => {
  clearTimeout(timeout);
  timeout = setTimeout(flush, 100);
};
// Every save also goes to a file in the app's private storage on the phone (see setMirror in main.js). The web view's storage
// holds about 5 MB; the file has no such limit, and at start-up the newer of the two wins, so a full or cleared web view loses nothing.
let mirror = null, mirrorTimer = 0;
export const setMirror = f => { mirror = f; };
export const flush = () => {
  state.meta.savedAt = Date.now();
  const json = JSON.stringify(state);
  try { localStorage.setItem(KEY, json); } catch { /* the safety copy is best effort; IndexedDB holds the real one */ }
  if (db) writeDexie(json); else { try { localStorage.setItem(KEY, json); storageFull = false; } catch { storageFull = true; } }
  if (mirror) { clearTimeout(mirrorTimer); mirrorTimer = setTimeout(() => mirror(JSON.stringify(state)), storageFull ? 0 : 1500); }
};
// Take over a state read from elsewhere (the phone file) without replacing the object every module already holds.
export function adopt(o) {
  const n = migrate(o);
  Object.keys(state).forEach(k => delete state[k]);
  Object.assign(state, n);
  const json = JSON.stringify(state);
  try { localStorage.setItem(KEY, json); } catch { /* best effort */ }
  writeDexie(json);
}
window.addEventListener('pagehide', flush);
export const get = () => state;
export const reset = () => { state = blank(); flush(); };
export const exportJSON = () => JSON.stringify(state, null, 2);
export const importJSON = text => { state = migrate(JSON.parse(text)); flush(); };
