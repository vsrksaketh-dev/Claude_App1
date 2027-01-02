// What a single task can do, shared by Today and Plan: its edit sheet, the press-and-hold menu and every action on it.
// The row itself is js/rows.jsx.
import { h, Fragment } from 'preact';
import { S, ui, app, register } from './core.js';
import { today, daysFromToday, esc, uid, fmtDay, addDays } from './util.js';
import { toast } from './ui.js';
import { icon } from './icons.js';
import { completeTask, REPEATS } from './logic.js';
import { Ico, Tick } from './kit.jsx';

export const clock = hm => { const [h, m] = hm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`; };
const pad = n => String(n).padStart(2, '0');
const subsOf = t => t.subs || [];
export const dueText = t => { const n = daysFromToday(t.due); return n < 0 ? (n === -1 ? 'Yesterday' : `${-n} days late`) : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : fmtDay(t.due); };

// ---- the edit sheet: the title in large type, the day as one tap, then the rest ----
app.sheets.task = s => {
  const t = S.tasks.find(x => x.id === s.id); if (!t) return '';
  const quick = [[0, 'Today', 'now'], [1, 'Tomorrow', 'tom'], [7, 'Next week', 'week']];   // one tap moves it and closes the sheet
  return (
    <div class="tsheet" key={'task-' + t.id}>
      <form data-form="taskSave" data-id={t.id} class="hedit">
        <label class="ttl"><span class="vh">Task</span><input name="title" defaultValue={t.title} maxlength="160" required /></label>
        <div class="dayrow" role="group" aria-label="Due day">{quick.map(([n, l, s]) => { const k = addDays(today(), n); return <button key={n} type="button" class={t.due === k ? 'on' : ''} data-act="taskSnooze" data-id={t.id} data-s={s} aria-pressed={t.due === k}>{l}</button>; })}<button type="button" class={!t.due ? 'on' : ''} data-act="taskDay" data-id={t.id} data-d="" aria-pressed={!t.due}>No date</button></div>
        <div class="inline"><label>Due date<input key={'d' + t.due} name="due" type="date" defaultValue={t.due || ''} /></label><label>Reminder<input key={'t' + t.time} name="time" type="time" defaultValue={t.time || ''} /></label></div>
        <div class="inline"><label>Repeat<select name="repeat">{REPEATS.map(([k, l]) => <option key={k} value={k} selected={(t.repeat || '') === k}>{l}</option>)}</select></label>
          <label class="check pri-box"><input type="checkbox" name="important" defaultChecked={!!t.important} /> Priority</label></div>
        <label>Link<input name="link" type="url" defaultValue={t.link || ''} placeholder="Document or meeting address" /></label>
        <label>Note<textarea name="note" rows="2" placeholder="What done looks like">{t.note || ''}</textarea></label>
        <div class="row"><button class="primary">Save</button><button type="button" class="ghost" data-act="sheetClose">Cancel</button></div>
      </form>
      <div class="subs"><h3>Steps</h3>{subsOf(t).length ? <ul class="list">{subsOf(t).map(x => <li key={x.id} class={x.d ? 'done' : ''}><Tick act="subTick" id={x.id} on={x.d} data-task={t.id} label={x.x} /><span class="grow title">{x.x}</span><button class="ghost danger x" data-act="subDel" data-task={t.id} data-id={x.id} aria-label="Remove step"><Ico name="close" size={16} /></button></li>)}</ul> : null}
        <form data-form="subAdd" data-id={t.id} data-keep class="capture"><input name="x" placeholder="Add a step" aria-label="Add a step" maxlength="120" required /><button class="primary">Add</button></form></div>
      <div class="row sheet-foot"><button class="ghost danger" data-act="delTask" data-id={t.id}><Ico name="trash" size={18} /> Delete</button><button class="ghost" data-act="taskSnooze" data-id={t.id} data-s="1h"><Ico name="snooze" size={18} /> 1 hour</button><button class="primary" data-act="taskDone" data-id={t.id} data-close-sheet="1"><Ico name="check" size={18} /> Done</button></div>
    </div>
  );
};

// ---- the long-press menu ----
app.menus.task = id => {
  const t = S.tasks.find(x => x.id === id); if (!t) return [];
  const items = [
    { label: 'Edit', icon: icon('edit', 19), act: 'taskEditOpen', data: { id } },
    { label: t.important ? 'Remove priority' : 'Mark as priority', icon: icon('flag', 19), act: 'taskStar', data: { id } },
    { label: 'Do it today', icon: icon('calendar', 19), act: 'taskToday', data: { id } },
    { label: 'Snooze to tomorrow', icon: icon('snooze', 19), act: 'taskSnooze', data: { id, s: 'tom' } },
    { label: 'Move to next week', icon: icon('snooze', 19), act: 'taskSnooze', data: { id, s: 'week' } },
    { label: 'Delete', icon: icon('trash', 19), act: 'delTask', data: { id }, danger: true },
  ];
  items.title = esc(t.title);
  return items;
};

register({
  id: 'taskui', section: true,
  actions: {
    taskEditOpen: d => { ui.sheet = { kind: 'task', id: d.id }; },
    taskDone: d => { completeTask(d.id); if (ui.sheet && ui.sheet.kind === 'task' && ui.sheet.id === d.id) ui.sheet = null; },
    taskStar: d => { const t = S.tasks.find(x => x.id === d.id); if (t) t.important = !t.important; },
    taskToday: d => { const t = S.tasks.find(x => x.id === d.id); if (t) { t.due = today(); toast('Moved to today'); } },
    delTask: d => {
      const i = S.tasks.findIndex(x => x.id === d.id); if (i < 0) return;
      const [t] = S.tasks.splice(i, 1);
      if (ui.sheet && ui.sheet.id === d.id) ui.sheet = null;
      toast(`Deleted "${t.title.slice(0, 40)}"`, () => { S.tasks.splice(Math.min(i, S.tasks.length), 0, t); });
    },
    taskSnooze: d => {
      const t = S.tasks.find(x => x.id === d.id); if (!t) return;
      if (d.s === '1h') { const n = new Date(Date.now() + 36e5); t.due = n.getDate() !== new Date().getDate() ? addDays(today(), 1) : today(); t.time = `${pad(n.getHours())}:${pad(n.getMinutes())}`; }
      else t.due = addDays(today(), d.s === 'now' ? 0 : d.s === 'week' ? 7 : 1);
      if (ui.sheet && ui.sheet.id === d.id) ui.sheet = null;
      toast(d.s === '1h' ? `Snoozed to ${clock(t.time)}` : `Moved to ${d.s === 'now' ? 'today' : d.s === 'tom' ? 'tomorrow' : fmtDay(t.due)}`);
    },
    // "No date" in the sheet, and the day a carried row was dropped on.
    taskDay: d => { const t = S.tasks.find(x => x.id === d.id); if (t) t.due = d.d; ui.sheet = null; },
    taskMove: d => {
      const t = S.tasks.find(x => x.id === d.id); if (!t || t.due === d.d) return;
      const was = t.due; t.due = d.d;
      toast(`Moved to ${daysFromToday(d.d) === 0 ? 'today' : daysFromToday(d.d) === 1 ? 'tomorrow' : fmtDay(d.d)}`, () => { t.due = was; });
    },
    subTick: d => { const t = S.tasks.find(x => x.id === d.task), s = t && subsOf(t).find(x => x.id === d.id); if (s) s.d = !s.d; },
    subDel: d => { const t = S.tasks.find(x => x.id === d.task); if (t) t.subs = subsOf(t).filter(x => x.id !== d.id); },
    // From a free slot on the Today timeline: give the task that slot's time today.
    taskPlace: d => { const t = S.tasks.find(x => x.id === d.id); if (!t) return; t.due = today(); t.time = d.time; ui.sheet = null; toast(`${t.title.slice(0, 30)} at ${clock(d.time)}`); },
  },
  forms: {
    taskSave: (f, form) => {
      const t = S.tasks.find(x => x.id === form.dataset.id); if (!t) return;
      t.title = (f.title || t.title).trim() || t.title; t.due = f.due || ''; t.time = f.time || ''; t.repeat = f.repeat || ''; t.link = (f.link || '').trim(); t.note = (f.note || '').trim(); t.important = !!f.important;
      if ((t.time || t.repeat) && !t.due) t.due = today();
      ui.sheet = null;
    },
    subAdd: (f, form) => { const t = S.tasks.find(x => x.id === form.dataset.id), x = (f.x || '').trim(); if (t && x) (t.subs ||= []).push({ id: uid(), x, d: false }); },
  },
});
