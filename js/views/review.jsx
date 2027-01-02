// The five-minute weekly review (offered on Today on Sunday and Monday): what the week held, what to do with what is still open,
// and next week's top three, which then sit on Today all week.
import { h } from 'preact';
import { S, register, go } from '../core.js';
import { today, addDays, fmtDay } from '../util.js';
import { toast } from '../ui.js';
import { openTasks, byRank } from '../logic.js';
import { mondayOf, attendKey } from '../study.js';
import { agendaOn } from '../agenda.js';
import { isClass } from '../colors.js';
import { Head, Section, Empty, Meta, Columns, Tick } from '../kit.jsx';

// The week being reviewed: on Monday, the one that just ended; otherwise the current one.
export const reviewWeek = () => mondayOf(new Date().getDay() === 1 ? addDays(today(), -1) : today());
export const nextMonday = () => addDays(reviewWeek(), 7);
export const reviewDue = () => { const d = new Date().getDay(); return (d === 0 || d === 1) && !(S.reviews[reviewWeek()] || {}).at; };
export const weekTop = () => ((S.reviews[mondayOf(today())] || {}).top || []).map(id => S.tasks.find(t => t.id === id)).filter(Boolean);

function render() {
  const wk = reviewWeek(), all = Array.from({ length: 7 }, (_, i) => addDays(wk, i)), days = all.filter(k => k <= today());
  const per = k => S.stats.tasksDone[k] || 0, done = days.reduce((a, k) => a + per(k), 0);
  const habits = days.reduce((a, k) => a + Object.values(S.habitLog[k] || {}).filter(Boolean).length, 0);
  let classes = 0, attended = 0;
  days.forEach(k => agendaOn(k).filter(e => isClass(e) && e.start < Date.now()).forEach(e => { classes++; if (S.attend[attendKey(e)] === 'y') attended++; }));
  const notes = S.pages.filter(p => !p.trashed && p.at >= new Date(wk + 'T00:00:00').getTime()).length;
  const nextMon = nextMonday(), carry = openTasks().filter(t => !t.derived && t.due && t.due < nextMon).sort(byRank);
  const top = (S.reviews[nextMon] || {}).top || [], pickable = openTasks().filter(t => !t.derived).sort(byRank).slice(0, 15);
  return (
    <div class="v-review stackv">
      <Head title="Weekly review" sub={<span>This week, from {fmtDay(wk)}</span>} />
      <section class="bigstat"><p class="huge">{done}</p><p class="muted">{done === 1 ? 'task' : 'tasks'} done</p>{done ? <Columns label="Tasks done each day" days={all.map(k => ({ k, n: per(k) }))} /> : null}
        <div class="statline"><span><b>{habits}</b> habit check-ins</span>{classes ? <span><b>{attended}/{classes}</b> classes attended</span> : null}<span><b>{notes}</b> {notes === 1 ? 'note' : 'notes'} added</span></div></section>
      <Section title="Still open" count={carry.length || null} action={carry.length > 1 ? <button class="ghost" data-act="revMoveAll">Move all to Monday</button> : null}>
        {carry.length ? <ul class="list">{carry.map(t => <li key={t.id}><div class="grow"><span class="title">{t.title}</span><Meta items={[(t.due < today() ? 'was due ' : 'due ') + fmtDay(t.due)]} /></div><button data-act="revMove" data-id={t.id}>Next week</button><button class="ghost danger" data-act="revDrop" data-id={t.id}>Drop</button></li>)}</ul> : <Empty>Nothing left hanging from this week.</Empty>}</Section>
      <Section title="Next week's top three" count={top.length ? `${top.length}/3` : null}>
        <p class="muted">They sit on Today all week.</p>
        {pickable.length ? <ul class="list">{pickable.map(t => <li key={t.id} class="picks"><Tick class={'tick pick' + (top.includes(t.id) ? ' on' : '')} act="revTop" id={t.id} on={top.includes(t.id)} label={t.title} /><span class="grow title">{t.title}</span></li>)}</ul> : <Empty>No open tasks to pick from.</Empty>}</Section>
      <button class="primary wide" data-act="reviewDone">Finish the review</button>
    </div>
  );
}

register({
  id: 'review', label: 'Weekly review', render,
  actions: {
    revMove: d => { const t = S.tasks.find(x => x.id === d.id); if (t) t.due = nextMonday(); },
    revMoveAll: () => { const nm = nextMonday(); openTasks().filter(t => !t.derived && t.due && t.due < nm).forEach(t => { t.due = nm; }); toast('Moved to Monday'); },
    revDrop: d => { const i = S.tasks.findIndex(x => x.id === d.id); if (i < 0) return; const [t] = S.tasks.splice(i, 1); toast(`Dropped "${t.title.slice(0, 40)}"`, () => { S.tasks.splice(i, 0, t); }); },
    revTop: d => { const r = (S.reviews[nextMonday()] ||= {}); r.top = r.top || []; if (r.top.includes(d.id)) r.top = r.top.filter(x => x !== d.id); else if (r.top.length < 3) r.top.push(d.id); else toast('Three is the limit. Untick one first.'); },
    reviewDone: () => { (S.reviews[reviewWeek()] ||= {}).at = Date.now(); go('home'); toast('Review done. Have a good week.'); },
  },
});
