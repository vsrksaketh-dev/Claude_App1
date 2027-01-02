// Entry point: loads modules, wires events, boots the app.
import { ui, app, render, commit, go } from './core.js';
import { mount } from './shell.jsx';
import { icon } from './icons.js';
import { quickNote } from './notes.js';
import { toast, buzz } from './ui.js';
import { save } from './store.js';
import { countdownText } from './util.js';
import { parseQuick, describe } from './nlp.js';
import { watchErrors, logProblem } from './log.js';
watchErrors(() => ui.view);
mount(document.getElementById('root'));
import { initLock } from './lock.js';
initLock();
import { isNative, initBackButton, autoBackup, initNotificationActions, readStateFile, writeStateFile } from './native.js';
import { completeTask, toggleHabit, habitDone } from './logic.js';
import { exportJSON, setMirror, adopt } from './store.js';
import { S } from './core.js';
import { today, addDays } from './util.js';
import { refreshReminders } from './reminders-run.js';
import { syncAll, onCalendarChange } from './calendar.js';
import { pushSoon, pushNow, syncFromWidgets, openTarget } from './widgets.js';
import { syncNow, syncSoon } from './sync.js';
import { voiceAdd, hear } from './voice.js';
import { refreshGlance } from './glance.js';
import './gestures.js';
import './views/home.jsx';
import './views/learn.jsx';
import './taskui.jsx';
import './views/tasks.jsx';
import './views/notes.jsx';
import './views/routine.jsx';
import './views/money.jsx';
import './views/search.jsx';
import './views/academics.jsx';
import './views/review.jsx';
import './views/calendar.jsx';
import './sections/settings.jsx';

// Live preview under any quick-add box: what the typed words will set (date, time, priority, repeat).
app.inputs.nlp = el => { const out = (el.closest('form') || el.parentElement).querySelector('.parsed'); if (!out) return; const d = describe(parseQuick(el.value)); out.textContent = d; out.hidden = !d; };
Object.assign(app.actions, {
  sheetClose: () => { ui.sheet = null; },
  // Listen: the phone's own voice reads a story aloud; tap again to stop. Quiet where the browser has no speech.
  listen: d => { const ss = window.speechSynthesis; if (!ss) { toast('This phone has no speech voice set up.'); return; } if (ss.speaking) { ss.cancel(); return; } const u = new SpeechSynthesisUtterance(d.say || ''); u.lang = 'en-IN'; ss.speak(u); },
  voiceAdd: () => { voiceAdd(commit); },
  // A mic beside a text field: speak, and the words land in the field (the live preview reads them).
  voiceFill: async d => { const i = document.querySelector(d.sel || '[data-form=capture] input[name=text]'); if (!i) return; try { const t = await hear(); if (t) { i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); i.focus(); } else toast('I did not catch that. Try again.'); } catch (e) { toast(e.message || 'Voice is not available here.'); } },
  capture: () => { ui.sheet = { kind: 'capture', as: ui.view === 'notes' ? 'note' : 'task' }; },
  sub: d => { ui.sub[d.group] = d.id; },
  openSource: d => { ui.view = d.view; if (d.section) ui.sub[d.view] = d.section; },
});

// The round add button: one field in plain words ("Submit DHRM fri 5pm !"), saved as a task or a note.
app.sheets.capture = s => `<h2>Add</h2><form data-form="capture" class="capture-sheet" autocomplete="off">
  <div class="with-mic"><input name="text" placeholder="Try: Submit DHRM fri 5pm !" aria-label="What to add" maxlength="200" required data-bind="nlp"><button type="button" class="iconbtn mic" data-act="voiceFill" aria-label="Speak">${icon('mic', 22)}</button></div><em class="parsed" hidden></em>
  <div class="seg pills choose" role="radiogroup" aria-label="Save as"><label><input type="radio" name="as" value="task" ${s.as !== 'note' ? 'checked' : ''}><span>Task</span></label><label><input type="radio" name="as" value="note" ${s.as === 'note' ? 'checked' : ''}><span>Note</span></label></div>
  <button class="primary wide">Add</button></form>`;
app.forms.capture = f => {
  const text = String(f.text || '').trim(); if (!text) return;
  if (f.as === 'note') quickNote(text); else app.forms.task({ title: text });
  ui.sheet = null; toast(f.as === 'note' ? 'Note saved' : 'Task added');
};
app.after.push(() => { if (ui.sheet && ui.sheet.kind === 'capture' && !ui.sheet.focused) { ui.sheet.focused = true; const i = document.querySelector('[data-form=capture] input[name=text]'); if (i) i.focus({ preventScroll: true }); } });

document.addEventListener('click', e => {
  const to = e.target.closest('[data-go]');
  if (to) { openTarget(to.dataset.go); return; }
  const nav = e.target.closest('[data-nav]');
  if (nav) { go(nav.dataset.nav, nav.dataset.sub ? { [nav.dataset.nav]: nav.dataset.sub } : undefined); return; }
  const el = e.target.closest('[data-act]');
  if (!el || !app.actions[el.dataset.act]) return;
  if (el.type === 'checkbox' && el.checked) { app.pop = el.closest('[data-flip]')?.dataset.flip || ''; buzz(); }
  app.vtSource = el.closest('li[data-flip], li.sw') || null;
  try { app.actions[el.dataset.act](el.dataset, el); } catch (err) { logProblem('action', err, `${ui.view} · ${el.dataset.act}`); }
  if (el.dataset.close) { if (ui.sheet && ui.sheet.kind === 'menu') ui.sheet = null; }
  commit();
});
document.addEventListener('submit', e => {
  const form = e.target.closest('[data-form]');
  if (!form || !app.forms[form.dataset.form]) return;
  e.preventDefault();
  try { app.forms[form.dataset.form](Object.fromEntries(new FormData(form)), form); } catch (err) { logProblem('form', err, `${ui.view} · ${form.dataset.form}`); }
  commit();
  // An add form empties itself once its words are saved; quick-add bars also keep the keyboard open so several can be typed in a row.
  if (form.isConnected && (form.hasAttribute('data-keep') || form.hasAttribute('data-clear'))) { form.reset(); const ps = form.querySelector('.parsed'); if (ps) ps.hidden = true; }
  if (form.hasAttribute('data-keep')) { const again = document.querySelector(`[data-form="${form.dataset.form}"] input, [data-form="${form.dataset.form}"] textarea`); if (again) again.focus({ preventScroll: true }); }
});
document.addEventListener('input', e => {
  const h = app.inputs[e.target.dataset.bind];
  if (h) { h(e.target); save(); }
});

// News is public, so a GitHub Action commits data/news.json to the repo and the app reads the newest copy from there.
// Order: live copy from GitHub, then the last copy cached on the device, then the file bundled with the app.
const NEWS_URL = 'https://raw.githubusercontent.com/vsrksaketh-dev/Claude_App1/refs/heads/claude/zealous-cerf-fnwxob/data/news.json';
const NEWS_KEY = 'daily-driver-news';
async function loadNews() {
  const pick = j => (j && Array.isArray(j.items) && (app.news = j, true));
  try { const r = await fetch(NEWS_URL, { cache: 'no-cache' }); if (r.ok && pick(await r.json())) { try { localStorage.setItem(NEWS_KEY, JSON.stringify(app.news)); } catch { /* storage full */ } return; } } catch { /* offline */ }
  try { if (pick(JSON.parse(localStorage.getItem(NEWS_KEY)))) return; } catch { /* nothing cached */ }
  try { pick(await (await fetch('data/news.json')).json()); } catch { /* no news */ }
}

(async function boot() {
  // In the app, the phone file holds the newest copy if the web view's storage was full or cleared: take it before drawing anything.
  if (isNative()) {
    const file = await readStateFile();
    if (file && (file.meta?.savedAt || 0) > (S.meta.savedAt || 0)) { adopt(file); logProblem('info', 'Loaded the newer copy from the phone file', 'boot'); }
    setMirror(writeStateFile);
    writeStateFile(exportJSON());
  }
  try { app.brief = await (await fetch('data/brief.json', { cache: 'no-cache' })).json(); } catch { /* offline: render without brief */ }
  await loadNews();
  render();
  refreshReminders();
  // Calendar: sync now, whenever the app comes back to the front, and every 10 minutes while it is open.
  // Never re-render while the user is typing, or the form would be wiped.
  const typing = () => ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  onCalendarChange(() => { if (!typing()) render(); refreshReminders(); pushSoon(); });
  syncAll();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncAll(); });
  setInterval(() => { if (!document.hidden) syncAll(true); }, 10 * 60e3);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { refreshReminders(); pushNow(); } });
  app.afterCommit = () => { pushSoon(); syncSoon(() => { if (!typing()) render(); }); };
  const glance = () => (S.showGlance === false ? Promise.resolve(false) : refreshGlance()).then(fresh => { if (fresh && !typing()) render(); }).catch(() => {});
  glance(); setInterval(() => { if (!document.hidden) glance(); }, 30 * 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) glance(); });
  const sheetSync = () => syncNow().then(r => { if (r && r.received && !typing()) commit(); });
  sheetSync(); setInterval(() => { if (!document.hidden) sheetSync(); }, 5 * 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sheetSync(); });
  syncFromWidgets();
  pushSoon();
  window.addEventListener('widgetOpen', syncFromWidgets);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncFromWidgets(); });
  initBackButton(() => ui.view === 'home' && !ui.nb.page && !ui.sheet, () => { if (ui.sheet) { ui.sheet = null; render(); } else if (ui.view === 'notes' && ui.nb.page) { ui.nb.page = null; render(); } else go('home'); });
  // Live countdowns (Next up on Home) tick without redrawing the page, so nothing being typed is disturbed.
  setInterval(() => document.querySelectorAll('[data-countdown]').forEach(el => { el.textContent = countdownText(Number(el.dataset.countdown)); }), 20000);
  // Reopening the app after a while: refresh the news and the widgets so neither shows yesterday.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadNews().then(() => { if (!typing()) render(); pushSoon(); }); });
  // Done / Snooze pressed on a notification.
  initNotificationActions(({ action, extra }) => {
    const t = extra.task && S.tasks.find(x => x.id === extra.task);
    if (t && action === 'done') completeTask(t.id);
    if (t && action === 'snooze') { const n = new Date(Date.now() + 36e5); t.due = today() < (t.due || '') ? t.due : today(); if (n.getDate() !== new Date().getDate()) t.due = addDays(today(), 1); t.time = `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`; }
    const h = extra.habit && S.habits.find(x => x.id === extra.habit);
    if (h && action === 'done' && !habitDone(h, extra.day || today())) toggleHabit(h, extra.day || today());
    if (t && action === 'tap') go('tasks');
    commit(); refreshReminders();
  });
  // Once a day, keep a copy of everything in the phone's private storage (Settings > Automatic backups can restore it).
  const daily = () => { if (S.meta.autoAt === today()) return; autoBackup(`dd-${today()}.json`, exportJSON()).then(ok => { if (ok) { S.meta.autoAt = today(); save(); } }).catch(() => {}); };
  setTimeout(daily, 4000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) daily(); });
  // Every minute, redraw the screens that show time (Home, Calendar) so "Next up", past events and the now line stay current; never while typing.
  setInterval(() => { if (!document.hidden && !typing() && ['home', 'calendar'].includes(ui.view)) render(); }, 60e3);
  if ('serviceWorker' in navigator && !isNative()) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
