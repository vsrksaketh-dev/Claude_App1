// Tasks: everything to do, grouped by when it is due. Type a task in plain words ("Submit DHRM fri 5pm !"); open one for its sheet
// (time and reminder, repeat, link, note, steps, snooze). Rows swipe: right to finish, left to snooze or delete. See js/taskui.js.
import { Html } from '../leaf.jsx';
import { h } from 'preact';
import { S, ui, register } from '../core.js';
import { today, daysFromToday, esc, uid, fmtDay, addDays } from '../util.js';
import { empty, chip, head, planSwitch } from '../ui.js';
import { icon } from '../icons.js';
import { openTasks, byRank, uncompleteTask, doneToday } from '../logic.js';
import { parseQuick } from '../nlp.js';
import { taskRow, doneRow } from '../taskui.js';
import { agendaOn } from '../agenda.js';

const te = ui.te = { id: null, filter: 'all' };
const GROUPS = [
  ['over', 'Overdue', t => t.due && daysFromToday(t.due) < 0],
  ['today', 'Today', t => t.due && daysFromToday(t.due) === 0],
  ['week', 'Next 7 days', t => t.due && daysFromToday(t.due) > 0 && daysFromToday(t.due) <= 7],
  ['later', 'Later', t => t.due && daysFromToday(t.due) > 7],
  ['none', 'No date', t => !t.due],
];
const FILTERS = [['all', 'All'], ['today', 'Today'], ['upcoming', 'Upcoming'], ['priority', 'Priority'], ['someday', 'No date']];
const test = (id, t) => ({ all: true, today: t.due && daysFromToday(t.due) <= 0, upcoming: t.due && daysFromToday(t.due) > 0, priority: t.important, someday: !t.due }[id]);

function render() {
  const all = openTasks().sort(byRank), open = all.filter(t => test(te.filter, t)), finished = doneToday();
  const late = all.filter(t => t.due && daysFromToday(t.due) < 0).length;
  const earlier = S.tasks.filter(t => t.done && t.doneAt !== today()).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  const groups = GROUPS.map(([id, name, f]) => [id, name, open.filter(f)]).filter(g => g[2].length);
  const leaf = `${groups.length ? groups.map(([id, name, list]) => `<section class="card"><h2 class="${id === 'over' ? 'late' : ''}">${name} <span class="cnt">${list.length}</span></h2><ul class="list">${list.map(t => taskRow(t)).join('')}</ul></section>`).join('') : `<section class="card">${empty(all.length ? 'Nothing in this view.' : 'Nothing to do. Add something above, or enjoy the quiet.')}</section>`}
${finished.length ? `<section class="card"><h2>Done today <span class="cnt">${finished.length}</span></h2><ul class="list">${finished.map(doneRow).join('')}</ul></section>` : ''}
  ${earlier.length ? `<details class="card"><summary>Earlier (${earlier.length})</summary><ul class="list" style="margin-top:6px">${earlier.slice(0, 20).map(t => `<li class="done"><span class="grow title">${esc(t.title)}</span>${t.doneAt ? chip(fmtDay(t.doneAt), 'plain') : ''}<button class="ghost" data-act="taskUndo" data-id="${esc(t.id)}">Reopen</button></li>`).join('')}</ul><div class="row"><button class="ghost" data-act="clearDone">Clear these</button></div></details>` : ''}
  <p class="muted hint">Swipe a task right to finish it, left to snooze or delete. Hold for more.</p>`;
  const t0 = today(), days = Array.from({ length: 7 }, (_, i) => addDays(t0, i));
  const load = days.map(k => agendaOn(k).filter(e => e.kind !== 'mail').length);
  const peak = Math.max(4, ...load);
  return (
    <div class="v-plan">
      <Html html={head('Tasks', all.length ? `${all.length} open${late ? ` · ${late} overdue` : ''}` : 'Nothing open') + planSwitch()} />
      <nav class="weekstrip" aria-label="The next seven days">{days.map((k, i) => (
        <button class={'wd' + (i === 0 ? ' today' : '')} data-act="goCal" data-d={k} aria-label={fmtDay(k) + ', ' + load[i] + ' items'}>
          <span class="wl">{new Date(k + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'short' }).slice(0, 2)}</span>
          <b>{Number(k.slice(8))}</b>
          <i class="load" style={{ '--h': Math.round((load[i] / peak) * 100) + '%' }} />
        </button>))}</nav>
      <form data-form="task" data-keep class="capture"><input name="title" placeholder="Add a task in plain words" aria-label="New task" maxlength="160" required data-bind="nlp" autocomplete="off" /><button type="button" class="iconbtn mic" data-act="voiceAdd" aria-label="Add by voice"><Html tag="span" html={icon('mic', 22)} /></button><button class="primary">Add</button>
        <select name="when" aria-label="Due"><option value="">Auto date</option><option value="0">Today</option><option value="1">Tomorrow</option><option value="7">In a week</option></select><input name="time" type="time" aria-label="Reminder time" title="Optional: remind me at this time" /><em class="parsed" hidden></em></form>
      <div class="seg pills" role="tablist" aria-label="Show">{FILTERS.map(([k, l]) => (
        <button role="tab" aria-selected={te.filter === k} class={te.filter === k ? 'on' : ''} data-act="taskFilter" data-id={k}>{l} <i class="cnt">{all.filter(x => test(k, x)).length}</i></button>))}</div>
      <Html html={leaf} />
    </div>
  );
}

register({
  id: 'tasks', label: 'Tasks', render,
  actions: {
    taskUndo: d => uncompleteTask(d.id),
    taskFilter: d => { te.filter = d.id; },
    clearDone: () => { S.tasks = S.tasks.filter(t => !t.done || t.doneAt === today()); },
  },
  forms: {
    // Typed words set the date, time, repeat and priority; the date picker and time box win when they are used.
    task: f => {
      const p = parseQuick(f.title || ''); if (!p.title) return;
      const due = f.when !== '' && f.when !== undefined ? addDays(today(), Number(f.when)) : p.due || (f.time ? today() : '');
      S.tasks.push({ id: uid(), title: p.title, due, time: f.time || p.time, repeat: p.repeat, important: p.important, done: false, kind: 'Task' });
    },
  },
});
