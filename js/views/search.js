// Search: one box over everything in the app: tasks (open and done), notes, habits, events from 30 days ago to 90 days ahead,
// today's news and saved stories, and the casebook. Not a tab; opened from the Search button at the top of every screen.
// Results redraw as you type without redrawing the page, so the keyboard stays up.
import MiniSearch from 'minisearch';
import { S, ui, app, register, go } from '../core.js';
import { today, addDays, esc, fmtDay } from '../util.js';
import { head, chip, empty } from '../ui.js';
import { agendaOn } from '../agenda.js';
import { pageText, pageTitle, bookName } from '../notes.js';
import { CASES, PRACTICE, TOOLKIT } from '../casebook.js';

const sr = ui.sr = { q: '' };
const item = (title, sub, attrs, tag) => `<li><button class="sr-item" ${attrs}><span class="title">${esc(title)}</span>${sub ? `<span class="muted">${esc(sub)}</span>` : ''}</button>${tag ? chip(esc(tag), 'plain') : ''}</li>`;

// The index is built once when Search opens (and again on the next open), so typing only queries it. MiniSearch gives word
// starts ("plac" finds "placement"), small typos and ranking by where the words sit (titles count most).
let idx = null;
function buildIndex() {
  const docs = []; let n = 0;
  const add = (group, title, text, html) => docs.push({ id: ++n, group, title: String(title || ''), text: String(text || ''), html });
  const short = t => { const x = String(t || '').replace(/\s+/g, ' '); return x.length > 100 ? x.slice(0, 100) + '…' : x; };
  S.tasks.forEach(t => add('Tasks', t.title, [t.note, ...(t.subs || []).map(x => x.x)].filter(Boolean).join(' '), item(t.title, [t.done ? 'done' : t.due ? 'due ' + fmtDay(t.due) : 'no date', short(t.note)].filter(Boolean).join(' · '), `data-act="srTask" data-id="${esc(t.id)}"`, t.done ? 'Done' : '')));
  S.pages.filter(p => !p.trashed).forEach(p => add('Notes', pageTitle(p), pageText(p), item(pageTitle(p), short(pageText(p)), `data-act="srPage" data-id="${esc(p.id)}"`, bookName(p.bookId))));
  S.habits.filter(h => !h.archived).forEach(h => add('Habits', h.name, '', item(h.name, '', 'data-nav="routine"', '')));
  for (let i = -30; i <= 90; i++) {
    const k = addDays(today(), i);
    agendaOn(k).filter(e => e.kind !== 'task').forEach(e => add('Calendar', e.title, [e.where, e.desc].filter(Boolean).join(' '), item(e.title, `${fmtDay(k)}${e.allDay ? '' : ' · ' + new Date(e.start).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}${e.where ? ' · ' + e.where : ''}`, `data-go="calendar:day:${k}"`, k < today() ? 'Past' : '')));
  }
  [...(app.news.items || []), ...S.saved.filter(x => !(app.news.items || []).some(n2 => n2.title === x.title))].forEach(x => add('News', x.title, x.summary, /^https?:/.test(x.url || '') ? `<li><a class="sr-item" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer"><span class="title">${esc(x.title)}</span><span class="muted">${esc(x.src || '')}</span></a>${chip(esc(x.cat), 'plain')}</li>` : item(x.title, x.src || '', 'data-go="learn:news"', x.cat)));
  CASES.forEach(c => add('Casebook', c.title, c.situation + ' ' + c.lesson, item(c.title, '', 'data-go="learn:cases"', c.theme)));
  TOOLKIT.forEach(f => add('Casebook', f.name, f.summary, item(f.name, '', 'data-go="learn:cases"', f.area)));
  PRACTICE.forEach(q => add('Casebook', q.q, '', item(q.q, '', 'data-go="learn:cases"', 'Practice')));
  idx = new MiniSearch({ fields: ['title', 'text'], storeFields: ['group', 'html'], searchOptions: { prefix: true, fuzzy: term => (term.length > 4 ? 0.2 : false), combineWith: 'AND', boost: { title: 3 } } });
  idx.addAll(docs);
}
const LIMIT = { Tasks: 12, Notes: 12, Habits: 20, Calendar: 15, News: 10, Casebook: 10 };

export function results(qRaw) {
  const q = qRaw.trim();
  if (q.length < 2) return `<p class="muted">Type at least two letters. Searches tasks, notes, habits, your calendar, news and the casebook.</p>`;
  if (!idx) buildIndex();
  const found = idx.search(q), groups = [];
  Object.keys(LIMIT).forEach(g => { const rows = found.filter(r => r.group === g).slice(0, LIMIT[g]).map(r => r.html); if (rows.length) groups.push([g, rows]); });
  if (!groups.length) return empty(`Nothing matches "${esc(q)}".`);
  return groups.map(([name, rows]) => `<section class="card"><h3 class="group-h" style="margin-top:0">${name} ${chip(String(rows.length), 'plain')}</h3><ul class="list sr-list">${rows.join('')}</ul></section>`).join('');
}

function render() {
  if (!document.querySelector('#sres')) idx = null;   // opening Search: index what is there now
  return `${head('Search', 'Everything in one place', '<button class="pill" data-act="srBack">Done</button>')}
  <input class="search big" type="search" data-bind="srq" value="${esc(sr.q)}" placeholder="Search tasks, notes, calendar, news" aria-label="Search everything" autofocus>
  <div id="sres">${results(sr.q)}</div>`;
}

register({
  id: 'search', label: 'Search', render,
  actions: {
    srBack: () => { go('home'); },
    srTask: d => { const t = S.tasks.find(x => x.id === d.id); if (!t) return; ui.view = 'tasks'; if (ui.te) { ui.te.id = t.done ? null : t.id; ui.te.filter = 'all'; } },
    srPage: d => { ui.view = 'notes'; if (ui.nb) { ui.nb.page = d.id; ui.nb.more = false; } },
  },
  inputs: { srq: el => { sr.q = el.value; const box = document.getElementById('sres'); if (box) box.innerHTML = results(sr.q); } },
});
app.after.push(() => { if (ui.view === 'search') { const el = document.querySelector('[data-bind=srq]'); if (el && document.activeElement !== el && !sr.q) el.focus(); } });
