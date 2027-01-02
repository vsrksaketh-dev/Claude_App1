// Today: what the day looks like without scrolling. The next item in the largest type on the screen, the whole day as one band of
// time, the habits as tiles that fill, then what needs doing and the day in detail. Banners appear only when they matter.
import { h, Fragment } from 'preact';
import { S, ui, app, register, remove, render as rerender } from '../core.js';
import { today, addDays, daysFromToday, esc, fmtDay, uid, countdownText } from '../util.js';
import { toast } from '../ui.js';
import { icon } from '../icons.js';
import { hasCalendars, getSources, syncAll, lastSync } from '../calendar.js';
import { agendaOn } from '../agenda.js';
import { pendingActions } from '../schedule.js';
import { habitsOn, habitDone, tapHabit, habitLabel, habitTarget, habitGoal, setHabit, openTasks, byRank, doneToday, uncompleteTask } from '../logic.js';
import { parseQuick } from '../nlp.js';
import { clock } from '../taskui.jsx';
import { TaskRow, DoneRow } from '../rows.jsx';
import { Head, Section, Ico, Tick, Meta, Links, Empty, IconBtn, cx } from '../kit.jsx';
import { colorFor, isClass } from '../colors.js';
import { upcomingExams, examDays, dailyTarget, attendKey, attendOf } from '../study.js';
import { reviewDue, weekTop } from './review.jsx';
import { Glance } from '../glanceline.jsx';

const hm = ms => { const d = new Date(ms); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
const hhmm = ms => hm(ms).padStart(5, '0');
const dur = m => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 >= 5 ? ' ' + (m % 60) + ' min' : ''}` : `${m} min`);
const at = (k, hr) => new Date(k + 'T' + String(hr).padStart(2, '0') + ':00').getTime();
const ago = ms => { const m = Math.round((Date.now() - ms) / 6e4); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; };
const n1 = (n, w, p = w + 's') => `${n} ${n === 1 ? w : p}`;

function nudges() {
  const out = [];
  const lastSafe = S.meta.lastBackup || S.meta.since || today();
  if (daysFromToday(lastSafe) <= (S.meta.lastBackup ? -30 : -14)) out.push('Back up your data in Settings');
  app.nudgeSources.forEach(f => out.push(...f()));
  return out;
}

// ---- what is next: the largest thing on the screen ----
function Next({ items }) {
  const now = Date.now(), list = items.filter(e => !e.allDay && e.kind !== 'mail' && !e.done).sort((a, b) => a.start - b.start);
  const cur = list.find(e => e.kind === 'event' && e.start <= now && e.end > now), e = cur || list.find(x => x.start > now);
  if (!e) return <section class="upnext calm"><p class="up-big">{list.length ? 'Done' : 'Clear'}</p><h2 class="up-title">{list.length ? 'Nothing else is timed today' : 'Nothing is timed today'}</h2></section>;
  return (
    <section class="upnext">
      {cur ? <p class="up-big">Now</p> : <p class="up-big" data-countdown={e.start}>{countdownText(e.start)}</p>}
      <h2 class="up-title">{e.title}</h2>
      <p class="up-meta"><span>{cur ? `until ${hm(e.end)}` : hm(e.start) + (e.end > e.start ? ` to ${hm(e.end)}` : '')}</span>{e.where ? <span>{e.where}</span> : null}</p>
      <Links links={e.links} />
    </section>
  );
}

// ---- the day as a band of time: blocks where something is on, gaps where you are free, a marker for now ----
function DayBand({ k, items }) {
  const timed = items.filter(e => !e.allDay && e.kind !== 'mail');
  if (!timed.length) return null;
  const h0 = Math.max(0, Math.min(8, ...timed.map(e => new Date(e.start).getHours()))), h1 = Math.min(24, Math.max(20, ...timed.map(e => new Date(Math.max(e.end, e.start + 1)).getHours() + 1)));
  const a = at(k, h0), span = (h1 - h0) * 36e5, pct = ms => Math.max(0, Math.min(100, (ms - a) / span * 100)), now = Date.now();
  const marks = []; for (let x = Math.ceil(h0 / 4) * 4; x < h1; x += 4) marks.push(x);
  return (
    <button class="dayband" data-go={'calendar:day:' + k} aria-label={`The day from ${h0} to ${h1}: ${n1(timed.length, 'item')}. Open it in the calendar`}>
      <span class="band">{timed.map(e => <i key={(e.id || e.title) + e.start} class={cx(e.kind, e.done && 'done', e.end <= now && 'past')} style={{ left: pct(e.start) + '%', width: Math.max(1.6, pct(Math.max(e.end, e.start + 12e5)) - pct(e.start)) + '%', background: colorFor(e) }} />)}
        {now > a && now < a + span ? <b style={{ left: pct(now) + '%' }} /> : null}</span>
      <span class="hrs">{marks.map(x => <em key={x} style={{ left: (x - h0) / (h1 - h0) * 100 + '%' }}>{x}</em>)}</span>
    </button>
  );
}

// ---- habits: a tile fills as the habit does ----
function Habits({ hs, t }) {
  const ask = ui.tagAsk && S.habits.find(x => x.id === ui.tagAsk);
  const done = hs.filter(x => habitDone(x, t)).length;
  return (
    <Section title="Habits" count={hs.length ? `${done}/${hs.length}` : null} class="habits" action={<button class="ghost" data-nav="routine">Open</button>}>
      {hs.length ? <div class="habit-row">{hs.map(x => {
        const dn = habitDone(x, t), lab = habitLabel(x, t), [a, b] = lab ? lab.split('/').map(Number) : [dn ? 1 : 0, 1], full = dn && !habitGoal(x) ? 100 : Math.min(100, a / (b || 1) * 100);
        return <button key={x.id} class={cx('habit-chip', dn ? 'done' : a > 0 && 'part')} style={{ '--f': (dn ? 100 : full) + '%' }} data-act="habit" data-id={x.id} aria-pressed={dn} data-flip={'h:' + x.id}><span class="hn">{x.name}</span>{lab ? <em>{lab}</em> : dn ? <Ico name="check" size={18} /> : null}</button>;
      })}</div> : <Empty>All caught up for today.</Empty>}
      {ask && (ask.options || []).length && habitDone(ask, t) ? <div class="tag-ask"><span class="muted">{ask.name}: what was it?</span>{ask.options.map(o => <button key={o} class="tonal" data-act="habitTag" data-id={ask.id} data-tag={o}>{o}</button>)}<button class="ghost" data-act="habitTag" data-id={ask.id} data-tag="">Skip</button></div> : null}
    </Section>
  );
}

// ---- the day in detail ----
export const Attend = ({ e }) => { const a = attendOf(e), k = attendKey(e); return <span class="attend" role="group" aria-label="Attendance"><button class={a === 'y' ? 'on y' : ''} data-act="attendMark" data-k={k} data-v="y" aria-pressed={a === 'y'}>Attended</button><button class={a === 'n' ? 'on n' : ''} data-act="attendMark" data-k={k} data-v="n" aria-pressed={a === 'n'}>Missed</button></span>; };
function DayRow({ e }) {
  const past = !e.allDay && e.end <= Date.now(), task = e.kind === 'task', tickable = task || e.key;
  const kind = e.kind === 'due' ? (e.exam ? 'Exam' : 'Deadline') : e.kind === 'action' ? 'To do' : task ? 'Task' : '';
  const open = task ? { 'data-act': 'taskEditOpen', 'data-id': e.id } : { 'data-go': `calendar:day:${today()}` };
  return (
    <div class={cx('tl-row', tickable && 'has-tick', past && 'past', e.done && 'done')} style={{ '--c': colorFor(e) }} data-menu={task ? 'task:' + e.id : 'ev:' + e.start} data-flip={`tl:${e.id || e.key || e.title}:${e.start}`}>
      <time>{e.allDay ? 'All day' : hm(e.start)}{!e.allDay && e.kind === 'event' && e.end > e.start ? <small>{hm(e.end)}</small> : null}</time>
      <span class="bar" />
      {tickable ? <Tick act={task ? (e.done ? 'taskUndo' : 'taskDone') : 'actToggle'} id={task ? e.id : e.key} on={e.done} label={e.title} /> : null}
      <div class="body" {...open}><b>{e.title}</b><Meta items={[kind, e.where, !isClass(e) && e.src, e.desc && e.desc.length < 90 && e.desc]} /></div>
      {(e.links || []).length ? <div class="side"><Links links={e.links} /></div> : null}
      {isClass(e) && past ? <Attend e={e} /> : null}
    </div>
  );
}
function Day({ k, items }) {
  const shown = items.filter(e => e.kind !== 'mail' && !(e.kind === 'task' && e.allDay));
  const timed = shown.filter(e => !e.allDay).sort((a, b) => a.start - b.start), out = shown.filter(e => e.allDay).map(e => <DayRow key={'a' + (e.id || e.key || e.title)} e={e} />);
  const now = Date.now(), d0 = at(k, 8), d1 = at(k, 22);
  let cursor = Math.max(now, d0), nowShown = false;
  const mark = () => { nowShown = true; out.push(<div key="now" class="tl-now" aria-label="Now"><span>{hm(now)}</span><i /></div>); };
  const gap = (a, b) => out.push(<button key={'g' + a} class="tl-gap" data-act="gapPlan" data-t={hhmm(a)}><span><b>Free {dur(Math.round((b - a) / 6e4))}</b></span><span class="muted">{hm(a)} to {hm(b)}</span><span class="go"><Ico name="plus" size={18} /> Plan</span></button>);
  timed.forEach(e => {
    if (!nowShown && e.start > now && now >= d0 - 36e5 && now < d1) mark();
    if (e.start - cursor >= 36e5 && cursor < d1) gap(cursor, Math.min(e.start, d1));
    out.push(<DayRow key={(e.id || e.key || e.title) + e.start} e={e} />);
    if (e.end > cursor) cursor = e.end;
  });
  if (!nowShown && now < d1 && now > d0 - 36e5) mark();
  if (d1 - cursor >= 36e5) gap(cursor, d1);
  return <div class="tl">{out}</div>;
}

const Banner = ({ name, title, text, to, bad }) => <button class={cx('banner', bad && 'bad')} data-nav={to}><Ico name={name} size={24} /><span class="grow"><b>{title}</b><span class="muted">{text}</span></span><Ico name="chevron" size={20} /></button>;

function render() {
  const t = today(), d = new Date(), items = agendaOn(t);
  const classes = items.filter(isClass).length, deadlines = items.filter(e => e.kind === 'due' && !e.done).length;
  const open = openTasks().sort(byRank), finished = doneToday();
  const dueNow = open.filter(x => x.due && x.due <= t).length, late = open.filter(x => x.due && x.due < t).length;
  const anytime = open.filter(x => !x.time && (!x.due || x.due <= t));
  const hs = habitsOn(t), top = weekTop().filter(x => !x.done);
  const acts = pendingActions(7).filter(e => e.mail || !e.dueToday), nd = nudges();
  const exSoon = upcomingExams().filter(x => examDays(x) <= 21), tgt = dailyTarget();
  const tomorrow = agendaOn(addDays(t, 1)).filter(e => e.kind !== 'mail' && !(e.kind === 'task' && e.allDay)).sort((a, b) => a.allDay - b.allDay || a.start - b.start), first = tomorrow.find(e => !e.allDay);
  const errs = getSources().filter(s => s.error);
  const j = S.profile.joining, jn = j && /^\d{4}-\d{2}-\d{2}$/.test(j) ? daysFromToday(j) : -1;
  const facts = [d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long' }), classes && n1(classes, 'class', 'classes'), dueNow && `${n1(dueNow, 'task')} due`, deadlines && n1(deadlines, 'deadline')].filter(Boolean);
  const ex = exSoon[0], exN = ex ? examDays(ex) : 0;
  return (
    <div class="v-home stackv">
      <Head class="today-head" title={d.toLocaleDateString('en-IN', { weekday: 'long' })} sub={<Fragment>{facts.map(x => <span key={x}>{x}</span>)}{late ? <span class="late">{late} overdue</span> : null}{jn > 0 ? <span>{jn} days to {S.profile.company || 'day one'}</span> : jn === 0 ? <span>{S.profile.company || 'Day one'} starts today</span> : null}</Fragment>} />
      <Next items={items} />
      <DayBand k={t} items={items} />
      <Glance />
      {reviewDue() ? <Banner name="spark" title="Your weekly review" text="Five minutes to tidy what is open and pick next week's three" to="review" /> : null}
      {ex ? <Banner name="school" bad={exN <= 3} title={`${ex.subject} ${exN === 0 ? 'is today' : 'in ' + n1(exN, 'day')}`} text={tgt.left ? `Revise ${n1(tgt.perDay, 'topic')} today` : `${n1(exSoon.length, 'paper')} ahead`} to="academics" /> : null}
      {errs.map(s => <p key={s.name} class="notice bad">{s.name}: {s.error}</p>)}
      {S.habits.some(x => !x.archived) ? <Habits hs={hs} t={t} /> : null}
      {top.length ? <Section title="This week's three"><ul class="list">{top.map(x => <TaskRow key={x.id} t={x} />)}</ul></Section> : null}
      <Section title="Anytime" count={anytime.length || null} action={<button class="ghost" data-nav="tasks">All tasks</button>}>
        {anytime.length || finished.length ? <ul class="list">{anytime.slice(0, 7).map(x => <TaskRow key={x.id} t={x} when={!!x.due && x.due < t} />)}{finished.map(x => <DoneRow key={x.id} t={x} />)}</ul> : null}
        {anytime.length > 7 ? <button class="ghost" data-nav="tasks">{anytime.length - 7} more in Tasks</button> : null}
        <form data-form="quick" data-keep class="capture"><input name="text" placeholder="Add a task in plain words" aria-label="Add a task" maxlength="160" required data-bind="nlp" autocomplete="off" /><em class="parsed" hidden></em><IconBtn name="mic" class="mic" data-act="voiceAdd" label="Add by voice" /><button class="primary">Add</button></form>
      </Section>
      <Section title="Today" action={hasCalendars() ? <button class="ghost" data-act="calSync">Synced {lastSync() ? ago(lastSync()) : 'never'}</button> : <button class="ghost" data-nav="settings">Connect calendar</button>}>
        <Day k={t} items={items} />
        <p class="muted tomorrow">{tomorrow.length ? `Tomorrow: ${n1(tomorrow.length, 'item')}${first ? `, first ${first.title} at ${hm(first.start)}` : ''}` : 'Tomorrow is clear.'}</p>
      </Section>
      {acts.length || nd.length ? <Section title="Coming up and from your inbox"><ul class="list">
        {acts.map(e => <li key={e.key} class={e.done ? 'done' : ''} data-flip={'a:' + e.key}><Tick act="actToggle" id={e.key} on={e.done} label={e.label} /><div class="grow"><span class="title">{e.label}</span><Meta items={e.mail ? [e.note || 'Important email'] : [fmtDay(new Date(e.start).toLocaleDateString('en-CA')), !e.allDay && hm(e.start), e.where]} /></div><Links links={e.links} /></li>)}
        {nd.map(n => <li key={n}><span class="grow muted" dangerouslySetInnerHTML={{ __html: n }} /></li>)}</ul></Section> : null}
    </div>
  );
}

// Fill a free slot: pick a task, it gets that time today.
app.sheets.plan = s => {
  const list = openTasks().filter(x => !x.derived && !x.time && (!x.due || daysFromToday(x.due) <= 7)).sort(byRank).slice(0, 12);
  return <div><h2>Plan {clock(s.t)}</h2><p class="muted">Pick what to do then. It gets a reminder at that time.</p>
    {list.length ? <div class="menu">{list.map(x => <button key={x.id} data-act="taskPlace" data-id={x.id} data-time={s.t}><Ico name="tasks" size={20} /><span>{x.title}</span></button>)}</div> : <Empty>No untimed tasks to place. Add one in Tasks.</Empty>}</div>;
};
// Hold an event on the timeline: open the day, edit it in Google Calendar, or follow its links.
app.menus.ev = start => {
  const e = agendaOn(today()).find(x => String(x.start) === String(start) && x.kind !== 'task'); if (!e) return [];
  const m = [{ label: 'Open in Calendar', icon: icon('calendar', 19), act: 'goCal', data: { d: today() } }];
  if (e.kind === 'event') m.push({ label: 'Write notes for this', icon: icon('notes', 19), act: 'noteForEvent', data: { title: e.title, d: today() } });
  if (e.gcal) m.push({ label: 'Edit in Google Calendar', icon: icon('edit', 19), act: 'openUrl', data: { url: e.gcal } });
  (e.links || []).forEach(l => m.push({ label: l.kind === 'meet' ? 'Join' : 'Open link', icon: icon(l.kind === 'meet' ? 'video' : 'link', 19), act: 'openUrl', data: { url: l.url } }));
  m.title = esc(e.title);
  return m;
};

register({
  id: 'home', label: 'Home', render,
  actions: {
    habit: d => { const h = S.habits.find(x => x.id === d.id); if (!h) return; const done = tapHabit(h, today()); ui.tagAsk = done && (h.options || []).length ? h.id : null; },
    habitTag: d => { const h = S.habits.find(x => x.id === d.id); if (h && d.tag) setHabit(h, today(), habitTarget(h), d.tag); ui.tagAsk = null; },
    inbox: d => { S.inboxDone[d.id] = !S.inboxDone[d.id]; },
    actToggle: d => { S.inboxDone[d.id] = !S.inboxDone[d.id]; },
    taskUndo: d => uncompleteTask(d.id),
    delEvent: d => remove('events', d.id),
    calSync: () => { syncAll(true).then(() => rerender()); },
    gapPlan: d => { ui.sheet = { kind: 'plan', t: d.t }; },
    goCal: d => { ui.view = 'calendar'; ui.sub.calSel = ui.sub.calAnchor = d.d; },
    openUrl: d => { if (/^https?:/.test(d.url || '')) window.open(d.url, '_blank', 'noopener'); },
    inboxTask: d => {
      const m = (app.brief.inbox || []).find(i => i.id === d.id); if (!m) return;
      const title = `${m.from}: ${m.subject}`;
      if (!S.tasks.some(x => x.title === title)) S.tasks.push({ id: uid(), title, due: m.due.slice(0, 10), important: true, done: false, kind: m.tag === 'Placement' ? 'Placement' : 'Task' });
    },
  },
  forms: {
    quick: f => { const p = parseQuick(f.text || ''); if (p.title) { S.tasks.push({ id: uid(), title: p.title, due: p.due, time: p.time, repeat: p.repeat, important: p.important, done: false, kind: 'Task' }); if (p.due || p.time) toast(`Added for ${p.due ? fmtDay(p.due) : 'today'}${p.time ? ' at ' + clock(p.time) : ''}`); } },
    event: f => { S.events.push({ id: uid(), title: (f.title || '').trim(), date: f.date, time: f.time, mins: Number(f.mins) || 60, repeat: f.repeat || '', where: (f.where || '').trim(), link: (f.link || '').trim() }); ui.sub.calAdd = false; },
  },
});
