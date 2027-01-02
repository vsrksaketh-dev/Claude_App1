// Plan > Calendar: everything dated, over the same list the widgets use (js/agenda.js): synced Google Calendar events, events typed in
// by hand, deadlines, things to do, email key facts and tasks that fall due. Month is a grid whose squares deepen with what they hold;
// Week is seven bands of time, one under the other; Day is a time grid; Agenda is a plain list. A task in the day list can be carried
// onto another day.
import { h, Fragment } from 'preact';
import { S, ui, app, register, render as rerender } from '../core.js';
import { today, addDays, parse, dateKey, weekStart, EV_REPEATS, clock12 as clock } from '../util.js';
import { toast } from '../ui.js';
import { colorFor } from '../colors.js';
import { getSources, hasCalendars, lastSync, syncAll } from '../calendar.js';
import { agendaOn, monthSummary, dayWord, range, KIND_LABEL } from '../agenda.js';
import { Head, PlanSwitch, Section, Filters, Empty, IconBtn, Ico, Meta, Links, Tick, cx } from '../kit.jsx';

const MODES = [['month', 'Month'], ['week', 'Week'], ['day', 'Day'], ['agenda', 'Agenda']];
const HOUR = 56;                                   // pixels per hour in the day grid
const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const mode = () => (MODES.some(m => m[0] === ui.sub.calMode) ? ui.sub.calMode : 'month');
const sel = () => ui.sub.calSel || today();
const anchor = () => ui.sub.calAnchor || sel();
const longDay = k => parse(k).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = k => parse(k).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const monthName = k => parse(k).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const addMonths = (k, n) => { const d = parse(k); d.setDate(1); d.setMonth(d.getMonth() + n); return dateKey(d); };
const firstOf = k => k.slice(0, 8) + '01';

// ---- one row, with the right control for what it is ----
function Item({ it }) {
  const task = it.kind === 'task', time = it.allDay ? 'All day' : clock(it.start) + (it.end > it.start ? ' to ' + clock(it.end) : '');
  const lead = task && it.derived ? null : task ? <Tick act={it.done ? 'taskUndo' : 'taskDone'} id={it.id} on={it.done} label={it.title} /> : it.key ? <Tick act="actToggle" id={it.key} on={it.done} label={it.title} /> : <span class="bar" />;
  const what = it.kind === 'event' ? (it.interview ? 'Interview' : '') : KIND_LABEL[it.kind];
  const own = it.kind === 'event' && !it.gcal && S.events.some(x => x.id === it.id);
  return (
    <li class={cx('cal-item', 'k-' + it.kind, it.done && 'done')} style={{ '--c': colorFor(it) }} data-flip={`c:${it.id || it.key || it.title}:${it.start}`} {...(task && !it.derived && !it.done ? { 'data-drag': 'task', 'data-id': it.id, 'data-menu': 'task:' + it.id } : {})}>
      {lead}<div class="grow" {...(task && !it.derived ? { 'data-act': 'taskEditOpen', 'data-id': it.id } : {})}><span class="title">{it.title}</span>
        <Meta items={[what && <span class={'kd k-' + it.kind}>{what}</span>, !(it.allDay && what) && time, it.repeat && 'repeats', it.where, it.src, it.desc]} /></div>
      <Links links={it.links} />
      {it.gcal ? <a class="iconbtn lk-gcal" href={it.gcal} target="_blank" rel="noopener noreferrer" aria-label="Edit in Google Calendar"><Ico name="edit" size={18} /></a> : null}
      {own ? <button class="iconbtn" data-act="calEditEv" data-id={it.id} data-start={it.start} aria-label={'Edit ' + it.title}><Ico name="edit" size={18} /></button> : null}
      {task && it.derived ? <button class="ghost" data-act="openSource" data-view={it.view} data-section={it.section}>Open</button> : null}
    </li>
  );
}
const Items = ({ items, none = 'Nothing planned.' }) => (items.length ? <ul class="list">{[...items.filter(i => !i.done), ...items.filter(i => i.done)].map(it => <Item key={`${it.id || it.key || it.title}:${it.start}`} it={it} />)}</ul> : <Empty>{none}</Empty>);

// ---- adding and editing an event ----
const LENGTHS = [[30, '30 min'], [60, '1 hour'], [90, '1.5 hours'], [120, '2 hours'], [180, '3 hours']];
const EvFields = ({ e = {}, k }) => <Fragment>
  <label class="wide">Title<input name="title" required defaultValue={e.title || ''} /></label><label>Date<input name="date" type="date" required defaultValue={e.date || k} /></label><label>Time<input name="time" type="time" defaultValue={e.time || ''} /></label>
  <label>Length<select name="mins">{LENGTHS.map(([v, l]) => <option key={v} value={v} selected={Number(e.mins || 60) === v}>{l}</option>)}</select></label>
  <label>Repeat<select name="repeat">{EV_REPEATS.map(([v, l]) => <option key={v} value={v} selected={(e.repeat || '') === v}>{l}</option>)}</select></label>
  <label>Place<input name="where" defaultValue={e.where || ''} placeholder="Room or Online" /></label><label>Link<input name="link" type="url" defaultValue={e.link || ''} placeholder="Meeting or document" /></label></Fragment>;
app.sheets.event = s => {
  const e = S.events.find(x => x.id === s.id); if (!e) return '';
  const day = dateKey(new Date(s.start || Date.now()));
  return <div key={e.id}><h2>{e.title}</h2><form data-form="eventSave" data-id={e.id} class="inline ev-edit"><EvFields e={e} k={day} /><div class="row wide"><button class="primary">Save</button>
    {e.repeat ? <button type="button" class="ghost danger" data-act="evSkip" data-id={e.id} data-d={day}>Skip this one</button> : null}<button type="button" class="ghost danger" data-act="evDel" data-id={e.id}>Delete{e.repeat ? ' all' : ''}</button></div></form></div>;
};
const AddForm = ({ k }) => <details class="fold" key={'add' + k + !!ui.sub.calAdd} open={!!ui.sub.calAdd}><summary>Add an event on this day</summary><form data-form="event" data-clear class="inline"><EvFields k={k} /><button class="primary wide">Add</button></form></details>;
const DayCard = ({ k }) => <Section id="cal-day" title={longDay(k)} count={dayWord(k) || null}><Items items={agendaOn(k)} /><AddForm k={k} /></Section>;

// ---- month: a square per day, deeper the fuller it is, with a mark for each kind of thing in it ----
function Month() {
  const first = firstOf(anchor()), start = weekStart(first), lastDay = addDays(addMonths(first, 1), -1);
  const keys = range(start, Math.ceil(((parse(lastDay) - parse(start)) / 864e5 + 1) / 7) * 7), sum = monthSummary(keys);
  return (
    <section class="cal-month"><div class="cal-dow" aria-hidden="true">{DOW.map((d, i) => <span key={i}>{d}</span>)}</div>
      <div class="cal-grid">{keys.map(k => { const s = sum[k]; return (
        <button key={k} class={cx('cal-cell', k.slice(0, 7) !== first.slice(0, 7) && 'out', k === today() && 'today', k === sel() && 'sel', s.n && 'l' + Math.min(4, s.n))} data-act="calPick" data-d={k} data-drop-day={k} aria-label={longDay(k) + (s.n ? `, ${s.n} item${s.n === 1 ? '' : 's'}` : '')} aria-pressed={k === sel()}>
          <b>{Number(k.slice(8))}</b><span class="cal-dots">{s.kinds.slice(0, 4).map(x => <i key={x} class={'d-' + x} />)}</span></button>); })}</div>
      <div class="cal-key" aria-hidden="true">{[['event', 'Event'], ['due', 'Due'], ['action', 'To do'], ['mail', 'Email'], ['task', 'Task']].map(([k, l]) => <span key={k}><i class={'d-' + k} />{l}</span>)}</div></section>
  );
}

// ---- week and day ----
function mins(ms) { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); }
function layout(items) {
  const list = items.filter(i => !i.allDay).map(i => ({ ...i, s: mins(i.start), e: Math.max(mins(i.start) + 25, new Date(i.end).toDateString() === new Date(i.start).toDateString() ? mins(i.end) : 1440) })).sort((a, b) => a.s - b.s || a.e - b.e);
  let cluster = [], end = -1;
  const flush = () => {
    const lanes = [];
    cluster.forEach(it => { let l = lanes.findIndex(x => x <= it.s); if (l < 0) { l = lanes.length; lanes.push(0); } lanes[l] = it.e; it.lane = l; });
    cluster.forEach(it => { it.n = lanes.length; });
  };
  list.forEach(it => { if (it.s >= end && cluster.length) { flush(); cluster = []; } cluster.push(it); end = cluster.length === 1 ? it.e : Math.max(end, it.e); });
  if (cluster.length) flush();
  return list;
}

const span = lists => { const timed = lists.flat(); return [Math.max(0, Math.min(8, ...timed.map(t => Math.floor(t.s / 60)))), Math.min(24, Math.max(20, ...timed.map(t => Math.ceil(t.e / 60))))]; };
// Seven bands on one scale, so a busy afternoon or a free morning shows at a glance. A tap opens the day.
function Week() {
  const keys = range(weekStart(anchor()), 7), days = keys.map(k => ({ k, all: agendaOn(k).filter(i => i.allDay && !i.done), timed: layout(agendaOn(k)) })), [h0, h1] = span(days.map(d => d.timed)), tot = (h1 - h0) * 60, now = mins(Date.now());
  const marks = []; for (let x = Math.ceil(h0 / 4) * 4; x < h1; x += 4) marks.push(x);
  return (
    <section class="cal-week">
      <div class="wk-hours" aria-hidden="true"><span>{marks.map(x => <em key={x} style={{ left: (x - h0) * 60 / tot * 100 + '%' }}>{x}</em>)}</span></div>
      {days.map(d => <button key={d.k} class={cx('cal-col', d.k === today() && 'today')} data-act="calOpenDay" data-d={d.k} data-drop-day={d.k} aria-label={`${longDay(d.k)}, ${d.timed.length + d.all.length} items`}>
        <span class="wkd"><span>{parse(d.k).toLocaleDateString('en-IN', { weekday: 'short' })}</span><b>{Number(d.k.slice(8))}</b></span>
        <span class="lane">{d.timed.map(it => <i key={it.title + it.s} class="cal-block" style={{ left: (it.s - h0 * 60) / tot * 100 + '%', width: Math.max(2, (it.e - it.s) / tot * 100) + '%', top: it.lane / it.n * 100 + '%', height: 100 / it.n + '%', background: colorFor(it) }} />)}
          {d.k === today() && now > h0 * 60 && now < h1 * 60 ? <i class="nowm" style={{ left: (now - h0 * 60) / tot * 100 + '%' }} /> : null}</span>
        <span class="wktxt">{[...d.all, ...d.timed].slice(0, 2).map(i => i.title).join(', ') || 'Free'}{d.all.length + d.timed.length > 2 ? ` and ${d.all.length + d.timed.length - 2} more` : ''}</span>
      </button>)}
    </section>
  );
}
function DayGrid({ k }) {
  const items = agendaOn(k), timed = layout(items), [h0, h1] = span([timed]), now = mins(Date.now()), y = m => (m - h0 * 60) * HOUR / 60;
  const go = it => (it.kind === 'task' && !it.derived ? { 'data-act': 'taskEditOpen', 'data-id': it.id } : S.events.some(e => e.id === it.id) ? { 'data-act': 'calEditEv', 'data-id': it.id, 'data-start': it.start } : null);
  return (
    <section class="cal-tg one" style={{ height: (h1 - h0) * HOUR + 'px' }}>
      <div class="cal-hours" aria-hidden="true">{Array.from({ length: h1 - h0 }, (_, i) => <span key={i} style={{ height: HOUR + 'px' }}>{h0 + i}</span>)}</div>
      <div class="cal-lanes">{timed.map(it => { const a = go(it), Tag = a ? 'button' : 'div'; return <Tag key={it.title + it.s} class={cx('cal-block', it.done && 'done')} style={{ '--c': colorFor(it), top: y(it.s) + 'px', height: Math.max(48, y(it.e) - y(it.s) - 3) + 'px', left: it.lane / it.n * 100 + '%', width: `calc(${100 / it.n}% - 4px)` }} {...a}><b>{it.title}</b><span>{clock(it.start)}{it.where ? ' ' + it.where : ''}</span></Tag>; })}
        {k === today() && now >= h0 * 60 && now <= h1 * 60 ? <i class="cal-now" style={{ top: y(now) + 'px' }} /> : null}</div>
    </section>
  );
}
function Agenda() {
  const blocks = range(anchor(), 28).map(k => [k, agendaOn(k)]).filter(([, a]) => a.length);
  return blocks.length ? <Fragment>{blocks.map(([k, a]) => <Section key={k} title={shortDay(k)} count={dayWord(k) || null}><Items items={a} /></Section>)}</Fragment> : <Section><Empty>Nothing planned in the next four weeks.</Empty></Section>;
}

function title() {
  const m = mode(), a = anchor();
  if (m === 'month') return monthName(a);
  if (m === 'week') { const s = weekStart(a); return `${shortDay(s)} to ${shortDay(addDays(s, 6))}`; }
  return m === 'day' ? longDay(a) : `From ${shortDay(a)}`;
}

function render() {
  const m = mode(), at = lastSync(), errs = getSources().filter(s => s.error);
  return (
    <div class="v-cal stackv">
      <Head title="Calendar" sub={hasCalendars() ? <button class="ghost inl" data-act="calSync">Synced {at ? Math.max(1, Math.round((Date.now() - at) / 6e4)) + ' min ago' : 'never'}</button> : <span>Google Calendar is not connected</span>} />
      <div class="switchrow"><PlanSwitch /><button class="ghost" data-act="calToday">Today</button></div>
      <div class="cal-nav"><IconBtn name="back" data-act="calPrev" label="Previous" /><h2>{title()}</h2><IconBtn name="chevron" data-act="calNext" label="Next" /></div>
      <Filters label="View" act="calMode" cur={m} items={MODES} />
      {m === 'month' ? <Month /> : m === 'week' ? <Week /> : m === 'day' ? <DayGrid k={anchor()} /> : <Agenda />}
      {m === 'month' ? <DayCard k={sel()} /> : m === 'day' ? <DayCard k={anchor()} /> : null}
      <button class="row-btn" data-nav="academics"><span>Classes and exams</span><Ico name="chevron" size={20} /></button>
      {errs.map(s => <p key={s.name} class="notice bad">{s.name}: {s.error}</p>)}
    </div>
  );
}

const step = (m, dir) => {
  const a = anchor();
  if (m === 'month') { ui.sub.calAnchor = addMonths(a, dir); ui.sub.calSel = firstOf(ui.sub.calAnchor).slice(0, 7) === today().slice(0, 7) ? today() : firstOf(ui.sub.calAnchor); }
  else if (m === 'week') { ui.sub.calAnchor = addDays(a, 7 * dir); ui.sub.calSel = addDays(sel(), 7 * dir); }
  else if (m === 'day') { ui.sub.calAnchor = addDays(a, dir); ui.sub.calSel = ui.sub.calAnchor; }
  else ui.sub.calAnchor = addDays(a, 14 * dir);
};

register({
  id: 'calendar', label: 'Calendar', render,
  actions: {
    calMode: d => { ui.sub.calMode = d.id; if (d.id === 'day' || d.id === 'week') ui.sub.calAnchor = sel(); if (d.id === 'month') ui.sub.calAnchor = sel(); if (d.id === 'agenda') ui.sub.calAnchor = today(); },
    calPrev: () => step(mode(), -1),
    calNext: () => step(mode(), 1),
    calToday: () => { ui.sub.calSel = today(); ui.sub.calAnchor = today(); },
    calPick: d => { ui.sub.calAdd = false; ui.sub.calSel = d.d; if (mode() === 'month' && d.d.slice(0, 7) !== firstOf(anchor()).slice(0, 7)) ui.sub.calAnchor = d.d; setTimeout(() => document.getElementById('cal-day')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 40); },
    calEditEv: d => { ui.sheet = { kind: 'event', id: d.id, start: Number(d.start) }; },
    evSkip: d => { const e = S.events.find(x => x.id === d.id); if (e) { (e.skip ||= []).push(d.d); ui.sheet = null; toast('Skipped this one', () => { e.skip = e.skip.filter(x => x !== d.d); }); } },
    evDel: d => { const i = S.events.findIndex(x => x.id === d.id); if (i < 0) return; const [e] = S.events.splice(i, 1); ui.sheet = null; toast(`Deleted "${e.title.slice(0, 40)}"`, () => { S.events.splice(i, 0, e); }); },
    calOpenDay: d => { ui.sub.calMode = 'day'; ui.sub.calSel = d.d; ui.sub.calAnchor = d.d; },
    calSync: () => { syncAll(true).then(() => rerender()); },
  },
  forms: {
    eventSave: (f, form) => {
      const e = S.events.find(x => x.id === form.dataset.id); if (!e) return;
      Object.assign(e, { title: (f.title || e.title).trim() || e.title, date: f.date || e.date, time: f.time || '', mins: Number(f.mins) || 60, repeat: f.repeat || '', where: (f.where || '').trim(), link: (f.link || '').trim() });
      ui.sheet = null;
    },
  },
});
