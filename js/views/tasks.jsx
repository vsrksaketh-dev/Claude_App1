// Plan > Tasks: the next seven days as a strip that shows how full each day is, then everything to do. Tap a day to see that day alone
// (its events too); carry a task onto a day to move it there. Type a task in plain words ("Submit DHRM fri 5pm !").
// The row is js/rows.jsx, its sheet and actions js/taskui.jsx, the swipes and the carrying js/gestures.js.
import { h, Fragment } from 'preact';
import { S, ui, register } from '../core.js';
import { today, daysFromToday, uid, fmtDay, addDays } from '../util.js';
import { openTasks, byRank, uncompleteTask, doneToday } from '../logic.js';
import { parseQuick } from '../nlp.js';
import { TaskRow, DoneRow } from '../rows.jsx';
import { Head, PlanSwitch, Section, Filters, Empty, IconBtn, Meta, Links, Tick, cx } from '../kit.jsx';
import { agendaOn } from '../agenda.js';
import { colorFor } from '../colors.js';
import { clock12 } from '../util.js';

const te = ui.te = { id: null, filter: 'all', day: null };
const GROUPS = [
  ['over', 'Overdue', t => t.due && daysFromToday(t.due) < 0],
  ['today', 'Today', t => t.due && daysFromToday(t.due) === 0],
  ['week', 'Next 7 days', t => t.due && daysFromToday(t.due) > 0 && daysFromToday(t.due) <= 7],
  ['later', 'Later', t => t.due && daysFromToday(t.due) > 7],
  ['none', 'No date', t => !t.due],
];
const FILTERS = [['all', 'All'], ['today', 'Today'], ['upcoming', 'Upcoming'], ['priority', 'Priority'], ['someday', 'No date']];
const test = (id, t) => ({ all: true, today: t.due && daysFromToday(t.due) <= 0, upcoming: t.due && daysFromToday(t.due) > 0, priority: t.important, someday: !t.due }[id]);

// Seven squares that fill from the bottom with what the day already holds.
function WeekStrip() {
  const days = Array.from({ length: 7 }, (_, i) => addDays(today(), i)), load = days.map(k => agendaOn(k).filter(e => e.kind !== 'mail' && !e.done).length), peak = Math.max(4, ...load);
  return <nav class="weekstrip" aria-label="The next seven days">{days.map((k, i) => (
    <button key={k} class={cx('wd', i === 0 && 'today', te.day === k && 'on')} data-act="taskDayView" data-d={k} data-drop-day={k} aria-pressed={te.day === k} aria-label={`${fmtDay(k)}, ${load[i]} item${load[i] === 1 ? '' : 's'}`}>
      <span class="wl">{new Date(k + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'short' })}</span>
      <span class="sq" style={{ '--h': Math.round(load[i] / peak * 100) + '%' }}><b>{Number(k.slice(8))}</b></span>
    </button>))}</nav>;
}

// One picked day: its events by time, then its tasks.
function DayOnly({ k }) {
  const items = agendaOn(k).filter(e => e.kind !== 'mail'), ev = items.filter(e => e.kind !== 'task'), tasks = S.tasks.filter(t => !t.done && t.due === k).sort(byRank);
  return (
    <Section title={fmtDay(k)} count={ev.length + tasks.length || null} action={<button class="ghost" data-act="taskDayView" data-d={k}>Show all</button>}>
      {ev.length + tasks.length ? <ul class="list">
        {ev.map(e => <li key={(e.id || e.key || e.title) + e.start} class={cx('evrow', e.done && 'done')} style={{ '--c': colorFor(e) }}>{e.key ? <Tick act="actToggle" id={e.key} on={e.done} label={e.title} /> : <span class="bar" />}<div class="grow"><span class="title">{e.title}</span><Meta items={[e.allDay ? 'All day' : clock12(e.start) + (e.end > e.start ? ' to ' + clock12(e.end) : ''), e.where]} /></div><Links links={e.links} /></li>)}
        {tasks.map(t => <TaskRow key={t.id} t={t} when={false} />)}</ul> : <Empty>Nothing on this day yet. Hold a task and carry it here.</Empty>}
    </Section>
  );
}

function render() {
  const all = openTasks().sort(byRank), open = all.filter(t => test(te.filter, t)), finished = doneToday();
  const late = all.filter(t => t.due && daysFromToday(t.due) < 0).length;
  const earlier = S.tasks.filter(t => t.done && t.doneAt !== today()).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  const groups = GROUPS.map(([id, name, f]) => [id, name, open.filter(f)]).filter(g => g[2].length);
  if (te.day && te.day < today()) te.day = null;
  return (
    <div class="v-plan stackv">
      <Head title="Tasks" sub={all.length ? <Fragment><span>{all.length} open</span>{late ? <span class="late">{late} overdue</span> : null}</Fragment> : 'Nothing open'} />
      <PlanSwitch />
      <WeekStrip />
      <form data-form="task" data-keep class="capture composer"><input name="title" placeholder="Add a task in plain words" aria-label="New task" maxlength="160" required data-bind="nlp" autocomplete="off" /><IconBtn name="mic" class="mic" data-act="voiceAdd" label="Add by voice" /><button class="primary">Add</button>
        <div class="extra"><select name="when" aria-label="Due"><option value="">Auto date</option><option value="0">Today</option><option value="1">Tomorrow</option><option value="7">In a week</option></select><input name="time" type="time" aria-label="Reminder time" title="Optional: remind me at this time" /><em class="parsed" hidden></em></div></form>
      {te.day ? <DayOnly k={te.day} /> : <Fragment>
        <Filters label="Show" act="taskFilter" cur={te.filter} items={FILTERS.map(([k, l]) => [k, l, all.filter(t => test(k, t)).length])} />
        {groups.length ? groups.map(([id, name, list]) => <Section key={id} title={name} count={list.length} late={id === 'over'}><ul class="list">{list.map(t => <TaskRow key={t.id} t={t} />)}</ul></Section>) : <Section><Empty>{all.length ? 'Nothing in this view.' : 'Nothing to do. Add something above, by typing or by voice.'}</Empty></Section>}
        {finished.length ? <Section title="Done today" count={finished.length}><ul class="list">{finished.map(t => <DoneRow key={t.id} t={t} />)}</ul></Section> : null}
        {earlier.length ? <details class="card fold"><summary>Earlier <span class="cnt">{earlier.length}</span></summary><ul class="list">{earlier.slice(0, 20).map(t => <li key={t.id} class="done"><div class="grow"><span class="title">{t.title}</span><Meta items={[t.doneAt && fmtDay(t.doneAt)]} /></div><button class="ghost" data-act="taskUndo" data-id={t.id}>Reopen</button></li>)}</ul>{earlier.length > 20 ? <p class="muted">Showing the newest 20.</p> : null}<button class="ghost danger" data-act="clearDone">Clear these</button></details> : null}
        {all.length ? <p class="hint">Swipe right to finish, left for tomorrow. Hold a task to carry it to another day.</p> : null}
      </Fragment>}
    </div>
  );
}

register({
  id: 'tasks', label: 'Tasks', render,
  actions: {
    taskUndo: d => uncompleteTask(d.id),
    taskFilter: d => { te.filter = d.id; },
    taskDayView: d => { te.day = te.day === d.d ? null : d.d; },
    clearDone: () => { S.tasks = S.tasks.filter(t => !t.done || t.doneAt === today()); },
  },
  forms: {
    // Typed words set the date, time, repeat and priority; the date picker and time box win when they are used; a picked day is the fallback.
    task: f => {
      const p = parseQuick(f.title || ''); if (!p.title) return;
      const due = f.when !== '' && f.when !== undefined ? addDays(today(), Number(f.when)) : p.due || (ui.view === 'tasks' && te.day) || (f.time ? today() : '');
      S.tasks.push({ id: uid(), title: p.title, due, time: f.time || p.time, repeat: p.repeat, important: p.important, done: false, kind: 'Task' });
    },
  },
});
