// Search: one box over everything in the app: tasks (open and done), notes, habits, events from 30 days ago to 90 days ahead,
// today's news and saved stories, and the casebook. Not a tab; opened from the Search button at the top of every screen.
// Typing redraws through core's render(); Preact leaves the uncontrolled box alone, so the keyboard stays up.
import { h } from 'preact';
import MiniSearch from 'minisearch';
import { S, ui, app, register, go, render as rerender } from '../core.js';
import { today, addDays, fmtDay } from '../util.js';
import { agendaOn } from '../agenda.js';
import { pageText, pageTitle, bookName } from '../notes.js';
import { CASES, PRACTICE, TOOLKIT } from '../casebook.js';
import { Head, Empty, Meta } from '../kit.jsx';

const sr = ui.sr = { q: '' };

// The index is built once when Search opens (and again on the next open), so typing only queries it. MiniSearch gives word
// starts ("plac" finds "placement"), small typos and ranking by where the words sit (titles count most).
let idx = null;
function buildIndex() {
  const docs = []; let n = 0;
  const add = (group, title, text, sub, attrs) => docs.push({ id: ++n, group, title: String(title || ''), text: String(text || ''), sub: sub.filter(Boolean), attrs });
  const short = t => { const x = String(t || '').replace(/\s+/g, ' '); return x.length > 100 ? x.slice(0, 100) + '…' : x; };
  S.tasks.forEach(t => add('Tasks', t.title, [t.note, ...(t.subs || []).map(x => x.x)].filter(Boolean).join(' '), [t.done ? 'Done' : t.due ? 'Due ' + fmtDay(t.due) : 'No date', short(t.note)], { 'data-act': 'srTask', 'data-id': t.id }));
  S.pages.filter(p => !p.trashed).forEach(p => add('Notes', pageTitle(p), pageText(p), [bookName(p.bookId), short(pageText(p))], { 'data-act': 'srPage', 'data-id': p.id }));
  S.habits.filter(x => !x.archived).forEach(x => add('Habits', x.name, '', [], { 'data-nav': 'routine' }));
  for (let i = -30; i <= 90; i++) {
    const k = addDays(today(), i);
    agendaOn(k).filter(e => e.kind !== 'task').forEach(e => add('Calendar', e.title, [e.where, e.desc].filter(Boolean).join(' '), [fmtDay(k), !e.allDay && new Date(e.start).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }), e.where, k < today() && 'Past'], { 'data-go': `calendar:day:${k}` }));
  }
  [...(app.news.items || []), ...S.saved.filter(x => !(app.news.items || []).some(n2 => n2.title === x.title))].forEach(x => add('News', x.title, x.summary, [x.src, x.cat], /^https?:/.test(x.url || '') ? { href: x.url, target: '_blank', rel: 'noopener noreferrer' } : { 'data-go': 'learn:news' }));
  CASES.forEach(c => add('Casebook', c.title, c.situation + ' ' + c.lesson, [c.theme], { 'data-go': 'learn:cases' }));
  TOOLKIT.forEach(f => add('Casebook', f.name, f.summary, [f.area], { 'data-go': 'learn:cases' }));
  PRACTICE.forEach(q => add('Casebook', q.q, '', ['Practice'], { 'data-go': 'learn:cases' }));
  idx = new MiniSearch({ fields: ['title', 'text'], storeFields: ['group', 'title', 'sub', 'attrs'], searchOptions: { prefix: true, fuzzy: term => (term.length > 4 ? 0.2 : false), combineWith: 'AND', boost: { title: 3 } } });
  idx.addAll(docs);
}
const LIMIT = { Tasks: 12, Notes: 12, Habits: 20, Calendar: 15, News: 10, Casebook: 10 };

const Hit = ({ r }) => { const T = r.attrs.href ? 'a' : 'button'; return <li><T class="sr-item" {...r.attrs}><span class="title">{r.title}</span><Meta items={r.sub} /></T></li>; };

// Groups come in the order of their best match, so the best match of all is the first row.
function Results({ q: raw }) {
  const q = raw.trim();
  if (q.length < 2) return <Empty>Type two letters to search tasks, notes, habits, calendar, news and cases.</Empty>;
  if (!idx) buildIndex();
  const groups = new Map();
  idx.search(q).forEach(r => { const rows = groups.get(r.group) || []; if (rows.length < LIMIT[r.group]) rows.push(r); groups.set(r.group, rows); });
  if (!groups.size) return <Empty>Nothing matches "{q}".</Empty>;
  return [...groups].map(([name, rows]) => <section key={name} class="card"><div class="sec-h"><h2>{name} <span class="cnt">{rows.length}</span></h2></div><ul class="list sr-list">{rows.map(r => <Hit key={r.id} r={r} />)}</ul></section>);
}

function render() {
  if (!document.querySelector('#sres')) idx = null;   // opening Search: index what is there now
  return (
    <div class="v-search stackv">
      <Head title="Search" plain right={<button class="ghost" data-act="srBack">Done</button>} />
      <input class="search big" type="search" data-bind="srq" defaultValue={sr.q} placeholder="Search everything" aria-label="Search everything" autofocus />
      <div id="sres" class="stackv"><Results q={sr.q} /></div>
    </div>
  );
}

register({
  id: 'search', label: 'Search', render,
  actions: {
    srBack: () => { go('home'); },
    srTask: d => { const t = S.tasks.find(x => x.id === d.id); if (!t) return; ui.view = 'tasks'; if (ui.te) { ui.te.id = t.done ? null : t.id; ui.te.filter = 'all'; } },
    srPage: d => { ui.view = 'notes'; if (ui.nb) { ui.nb.page = d.id; ui.nb.more = false; } },
  },
  inputs: { srq: el => { sr.q = el.value; rerender(); } },
});
app.after.push(() => { if (ui.view === 'search') { const el = document.querySelector('[data-bind=srq]'); if (el && document.activeElement !== el && !sr.q) el.focus(); } });
