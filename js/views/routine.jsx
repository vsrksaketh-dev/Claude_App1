// Life: Habits, Money and Health under one switch. Habits are of three kinds: fixed days ("Skin care, every morning"), a weekly goal
// ("Gym, 5 times a week", with a type per session) and a counter ("Water, 8 a day"). Each shows its streak as a number, this week as
// seven squares you can tap (also for a day you forgot), and the last six weeks as columns. Editing opens in a sheet.
import { h as el, h, Fragment } from 'preact';
import { S, ui, app, register, remove } from '../core.js';
import { today, addDays, uid } from '../util.js';
import { toast } from '../ui.js';
import { habitGoal, habitTarget, habitWeek, weekDone, habitStreak, habitLabel, weekTags, weekHistory, habitDone, toggleHabit, habitsOn } from '../logic.js';
import { Head, Tabs, Section, Empty, Ico, Meta, Columns, lastSeven, subOf, cx } from '../kit.jsx';
import { Money, Health } from './money.jsx';

const LIFE_TABS = [['habits', 'Habits'], ['money', 'Money'], ['health', 'Health']];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const WHEN = [['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening'], ['anytime', 'Anytime']];
const PRESETS = [
  { name: 'Gym', goal: 5, options: ['Push', 'Pull', 'Legs', 'Cardio', 'Other'], when: 'evening' },
  { name: 'Walk or run', goal: 4, options: ['Walk', 'Run', 'Cycle'], when: 'morning' },
  { name: 'Water', target: 8, when: 'anytime' },
  { name: 'Read 10 pages', when: 'evening' },
  { name: 'Meditate', when: 'morning' },
  { name: 'Practice a case', goal: 3, when: 'anytime' },
];
const rd = ui.rd = { edit: null, confirm: '' };
const live = () => S.habits.filter(x => !x.archived);
const kindText = x => habitGoal(x) ? `${habitGoal(x)} times a week` : habitTarget(x) > 1 ? `${habitTarget(x)} a day` : (x.days.length === 7 ? 'Every day' : x.days.length ? ORDER.filter(d => x.days.includes(d)).map(d => DAYS[d]).join(', ') : 'No days');

app.sheets.habit = s => {
  const x = S.habits.find(y => y.id === s.id); if (!x) return '';
  const kind = habitGoal(x) > 0 ? 'goal' : habitTarget(x) > 1 ? 'count' : 'days';
  return <form data-form="habitEdit" data-id={x.id} class="hedit" key={x.id + kind}>
    <h2>{x.name}</h2>
    <label>Name<input name="name" defaultValue={x.name} maxlength="60" required /></label>
    <div class="seg" role="group" aria-label="How often">{[['days', 'Set days'], ['goal', 'Times a week'], ['count', 'Counter']].map(([k, l]) => <button key={k} type="button" class={kind === k ? 'on' : ''} aria-pressed={kind === k} data-act="habitKind" data-id={x.id} data-kind={k}>{l}</button>)}</div>
    {kind === 'goal' ? <label>Times a week<input name="goal" type="number" min="1" max="7" defaultValue={habitGoal(x) || 3} /></label> : null}
    {kind === 'count' ? <label>Times a day<input name="target" type="number" min="2" max="50" defaultValue={habitTarget(x)} /></label> : null}
    {kind === 'days' ? <div class="daypick" role="group" aria-label="Days">{ORDER.map(d => <label key={d}><input type="checkbox" name={'d' + d} defaultChecked={x.days.includes(d)} aria-label={LONG[d]} /><span>{DAYS[d][0]}</span></label>)}</div> : null}
    <div class="inline"><label>Part of day<select name="when">{WHEN.map(([k, l]) => <option key={k} value={k} selected={x.when === k}>{l}</option>)}</select></label>
      <label>Nudge at<input name="time" type="time" defaultValue={x.time || ''} /></label></div>
    <label>Types to pick from, with commas<input name="options" defaultValue={(x.options || []).join(', ')} placeholder="Push, Pull, Legs, Run" /></label>
    <div class="row between"><button type="button" class="ghost danger" data-act="habitArchive" data-id={x.id}>Remove</button><button class="primary">Save</button></div></form>;
};

function Habit({ x }) {
  const goal = habitGoal(x), n = habitStreak(x), tags = weekTags(x), lab = habitLabel(x), wd = weekDone(x), hist = weekHistory(x), max = Math.max(1, ...hist.map(w => Math.max(w.n, w.goal)));
  return (
    <section class="habit-card" data-flip={'hc:' + x.id}>
      <div class="hc-h"><div class="grow"><h2>{x.name}</h2><Meta items={[goal ? `${wd}/${goal} this week` : lab && `${lab} today`, kindText(x), x.when !== 'anytime' && (WHEN.find(w => w[0] === x.when) || [])[1]?.toLowerCase(), x.time && 'nudge at ' + x.time, tags]} /></div>
        {n > 0 ? <p class="streak"><b>{n}</b><span>{goal ? (n === 1 ? 'week' : 'weeks') : n === 1 ? 'day' : 'days'}</span></p> : null}
        <button class="iconbtn" data-act="habitEditOpen" data-id={x.id} aria-label={'Edit ' + x.name}><Ico name="edit" size={20} /></button></div>
      <div class="wk-dots" role="group" aria-label={x.name + ' this week'}>{habitWeek(x).map(d => <button key={d.k} class={cx('wk', d.done && 'on', d.today && 'now', d.off && 'off')} disabled={d.future} data-act="habitDay" data-id={x.id} data-date={d.k} aria-pressed={d.done} aria-label={LONG[new Date(d.k + 'T12:00').getDay()] + (d.done ? ', done' : '')}>{DAYS[new Date(d.k + 'T12:00').getDay()][0]}</button>)}</div>
      {hist.filter(w => w.n > 0).length > 1 ? <div class="wk-hist" role="img" aria-label={'Last six weeks: ' + hist.map(w => `${w.n} of ${w.goal}`).join(', ')}>{hist.map(w => <i key={w.k} class={w.n >= w.goal ? 'met' : ''} style={{ height: Math.max(8, Math.round(w.n / max * 100)) + '%' }} />)}</div> : null}
    </section>
  );
}

function HabitsPage() {
  const hs = live(), week = lastSeven(k => hs.filter(x => habitDone(x, k)).length), total = week.reduce((a, d) => a + d.n, 0), best = hs.reduce((a, x) => Math.max(a, habitGoal(x) ? 0 : habitStreak(x)), 0);
  return <Fragment>
    {hs.length ? <section class="bigstat"><p class="huge">{total}</p><p class="muted">check-ins in seven days{best > 1 ? `, best streak ${best} days` : ''}</p><Columns label="Habits done each day" days={week} max={Math.max(hs.length, 1)} /></section> : null}
    {hs.length ? hs.map(x => <Habit key={x.id} x={x} />) : <Empty>No habits yet. Pick one below or name your own.</Empty>}
    <Section title="Add a habit">
      <div class="starters">{PRESETS.filter(q => !hs.some(x => x.name === q.name)).map(q => <button key={q.name} data-act="habitPreset" data-id={q.name}>{q.name}</button>)}</div>
      <form data-form="habit" data-clear class="capture"><input name="name" placeholder="Or name your own" aria-label="New habit" maxlength="60" required autocomplete="off" /><button class="primary">Add</button></form>
      <p class="hint">Set the days, a number of times a week or a daily count with the pencil.</p></Section>
    <nav class="linklist" aria-label="More">{[['academics', 'Classes and exams'], ['review', 'Weekly review'], ['settings', 'Settings and backup']].map(([v, l]) => <button key={v} class="row-btn" data-nav={v}><span>{l}</span><Ico name="chevron" size={20} /></button>)}</nav>
  </Fragment>;
}

function render() {
  const sub = subOf('life', LIFE_TABS), due = habitsOn(today()), done = due.filter(x => habitDone(x, today())).length;
  return (
    <div class="v-life stackv">
      <Head title="Life" sub={sub === 'habits' ? <span>{due.length ? `${done} of ${due.length} habits done today` : 'Nothing due today'}</span> : sub === 'health' ? <span>These stay on this phone</span> : null} />
      <Tabs group="life" items={LIFE_TABS} label="Life" />
      {sub === 'money' ? <Money /> : sub === 'health' ? <Health /> : <HabitsPage />}
    </div>
  );
}

register({
  id: 'routine', label: 'Life', render,
  actions: {
    habitDay: d => { const h = S.habits.find(x => x.id === d.id); if (h) toggleHabit(h, d.date); },
    habitEditOpen: d => { ui.sheet = { kind: 'habit', id: d.id }; rd.confirm = ''; },
    habitEditClose: () => { ui.sheet = null; },
    habitKind: d => {
      const h = S.habits.find(x => x.id === d.id); if (!h) return;
      if (d.kind === 'goal') { h.goal = h.goal || 3; h.target = 1; h.days = [0, 1, 2, 3, 4, 5, 6]; }
      else if (d.kind === 'count') { h.goal = 0; h.target = Math.max(2, h.target || 8); h.days = [0, 1, 2, 3, 4, 5, 6]; }
      else { h.goal = 0; h.target = 1; }
    },
    habitArchive: d => { const h = S.habits.find(x => x.id === d.id), i = S.habits.indexOf(h); remove('habits', d.id); ui.sheet = null; rd.confirm = ''; toast(`Removed ${h ? h.name : 'the habit'}`, () => { if (h) S.habits.splice(i, 0, h); }); },
    habitPreset: d => { const p = PRESETS.find(x => x.name === d.id); if (p) S.habits.push({ id: uid(), name: p.name, when: p.when || 'anytime', days: [0, 1, 2, 3, 4, 5, 6], created: today(), goal: p.goal || 0, target: p.target || 1, options: p.options || [], time: '' }); },
  },
  forms: {
    habit: f => { const n = (f.name || '').trim(); if (n) S.habits.push({ id: uid(), name: n, when: 'anytime', days: [0, 1, 2, 3, 4, 5, 6], created: today(), goal: 0, target: 1, options: [], time: '' }); },
    habitEdit: (f, form) => {
      const h = S.habits.find(x => x.id === form.dataset.id); if (!h) return;
      h.name = (f.name || h.name).trim() || h.name; h.when = f.when || 'anytime'; h.time = f.time || '';
      h.options = String(f.options || '').split(',').map(x => x.trim()).filter(Boolean).slice(0, 8);
      if (f.goal !== undefined) h.goal = Math.max(1, Math.min(7, Number(f.goal) || 3));
      if (f.target !== undefined) h.target = Math.max(2, Math.min(50, Number(f.target) || 8));
      if (f.goal === undefined && f.target === undefined) { const days = [0, 1, 2, 3, 4, 5, 6].filter(d => f['d' + d] !== undefined); h.days = days; }
      ui.sheet = null;
    },
  },
});
