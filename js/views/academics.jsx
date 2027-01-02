// Classes & exams: end-term countdowns with a revision checklist per paper and a daily target, and attendance per course from the
// classes on your calendar (mark each past class attended or missed; a course below the minimum is flagged). Not a tab: opened from
// Home and from the Calendar.
import { h, Fragment } from 'preact';
import { S, ui, app, register } from '../core.js';
import { today, addDays, esc, uid, fmtDay } from '../util.js';
import { toast } from '../ui.js';
import { icon } from '../icons.js';
import { agendaOn } from '../agenda.js';
import { colorFor, isClass } from '../colors.js';
import { upcomingExams, examDays, dailyTarget, courseStats, attendKey, attendOf, minAttend } from '../study.js';
import { Head, Section, Empty, Meta, Field, Ico, IconBtn, Tick, cx } from '../kit.jsx';

const clock = ms => new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(' ', '').toLowerCase();
// The same buttons as on Today (home.jsx has its own, so the two screens do not import each other).
const Attend = ({ e }) => { const a = attendOf(e), k = attendKey(e); return <span class="attend" role="group" aria-label="Attendance"><button class={a === 'y' ? 'on y' : ''} data-act="attendMark" data-k={k} data-v="y" aria-pressed={a === 'y'}>Attended</button><button class={a === 'n' ? 'on n' : ''} data-act="attendMark" data-k={k} data-v="n" aria-pressed={a === 'n'}>Missed</button></span>; };

const ExamRow = ({ x }) => {
  const n = examDays(x), tl = x.topics || [], done = tl.filter(t => t.d).length;
  return (
    <div class={cx('exam', n <= 3 && 'soon')} data-menu={'exam:' + x.id}>
      <div class={cx('cd', n === 0 && 'now')}><b>{n === 0 ? 'Today' : n}</b>{n ? <small>{n === 1 ? 'day' : 'days'}</small> : null}</div>
      <div class="exam-body">
        <button class="sr-item" data-act="examOpen" data-id={x.id}><span class="title">{x.subject}</span><Meta items={[fmtDay(x.date), x.time, x.where]} /></button>
        {tl.length ? <Fragment><div class="muted">{done} of {tl.length} topics revised</div><div class="meter"><i style={{ width: Math.round(100 * done / tl.length) + '%' }} /></div></Fragment>
          : <button class="ghost" data-act="examOpen" data-id={x.id}><Ico name="plus" size={18} /> Add revision topics</button>}
      </div>
    </div>
  );
};

const Course = ({ c, min }) => { const low = c.pct !== null && c.pct < min; return (
  <div class="course" style={{ '--c': c.color }}>
    <div class="course-top"><span class="title">{c.name}</span><span class={cx('pct', low && 'low')}>{c.pct === null ? '?' : c.pct + '%'}</span></div>
    <div class={cx('meter', low && 'low')}><i style={{ width: (c.pct || 0) + '%' }} /></div>
    <Meta items={[c.y + ' attended', c.n + ' missed', c.unmarked ? c.unmarked + ' not marked' : '']} />
  </div>); };

function render() {
  const ex = upcomingExams(), tgt = dailyTarget(), cs = courseStats(), min = minAttend();
  const recent = [];
  for (let i = 0; i >= -6; i--) agendaOn(addDays(today(), i)).filter(e => isClass(e) && e.start < Date.now() && !attendOf(e)).forEach(e => recent.push(e));
  return (
    <div class="v-academics stackv">
      <Head title="Classes & exams" sub={ex.length ? `${ex.length} exam${ex.length === 1 ? '' : 's'} ahead` : null} right={<button class="ghost" data-nav="home">Home</button>} />
      {tgt.left ? <div class="banner"><Ico name="school" /><div class="grow"><b>Revise {tgt.perDay} topic{tgt.perDay === 1 ? '' : 's'} today</b><div class="muted">{tgt.left} left across your papers</div></div></div> : null}
      <Section title="Exams">
        {ex.length ? ex.map(x => <ExamRow key={x.id} x={x} />) : <Empty>No exams yet. Add a paper below.</Empty>}
        <form data-form="examAdd" class="inline">
          <Field label="Paper" name="subject" required placeholder="DHRM end-term" /><Field label="Date" name="date" type="date" required defaultValue={addDays(today(), 7)} />
          <Field label="Time" name="time" type="time" /><Field label="Room" name="where" placeholder="CR 1" />
          <button class="primary">Add exam</button>
        </form>
      </Section>
      {recent.length ? <Section title="Mark attendance">
        <ul class="list">{recent.slice(0, 12).map(e => <li key={attendKey(e)} class="mark" style={{ '--c': colorFor(e) }}><span class="bar" /><div><span class="title">{e.title}</span><Meta items={[fmtDay(new Date(e.start).toLocaleDateString('en-CA')), clock(e.start)]} /></div><Attend e={e} /></li>)}</ul>
      </Section> : null}
      <Section title="Attendance by course">
        {cs.length ? cs.map(c => <Course key={c.code} c={c} min={min} />) : <Empty>Classes from your calendar appear here once they have happened.</Empty>}
        <form data-form="minAttend" class="row minform"><span class="muted">Flag a course below</span><input name="min" type="number" min="50" max="100" defaultValue={min} aria-label="Minimum attendance percent" /><span class="muted">%</span><button>Save</button></form>
      </Section>
    </div>
  );
}

app.sheets.exam = s => {
  const x = S.exams.find(e => e.id === s.id); if (!x) return '';
  return (
    <div key={x.id} class="v-exam">
      <h2>{x.subject}</h2>
      <form data-form="examSave" data-id={x.id} class="inline">
        <Field label="Paper" name="subject" defaultValue={x.subject} required /><Field label="Date" name="date" type="date" defaultValue={x.date} required />
        <Field label="Time" name="time" type="time" defaultValue={x.time || ''} /><Field label="Room" name="where" defaultValue={x.where || ''} />
        <button class="primary">Save</button>
      </form>
      <div class="subs"><h3>Revision topics</h3>
        {(x.topics || []).length ? <ul class="list">{x.topics.map(t => <li key={t.id} class={t.d ? 'done' : ''}><Tick act="topicTick" id={t.id} on={t.d} label={t.x} data-exam={x.id} /><span class="grow title">{t.x}</span><IconBtn name="close" class="ghost danger" data-act="topicDel" data-exam={x.id} data-id={t.id} label={`Remove ${t.x}`} /></li>)}</ul> : null}
        <form data-form="topicAdd" data-id={x.id} data-keep class="capture"><input name="x" placeholder="Add a topic, like Unit 3: rewards" aria-label="New topic" required maxlength="120" /><button class="primary">Add</button></form>
      </div>
      <div class="row sheet-foot"><button class="ghost danger" data-act="examDel" data-id={x.id}><Ico name="trash" size={18} /> Delete exam</button></div>
    </div>
  );
};
app.menus.exam = id => { const x = S.exams.find(e => e.id === id); if (!x) return []; const m = [{ label: 'Open', icon: icon('edit', 19), act: 'examOpen', data: { id } }, { label: 'Delete', icon: icon('trash', 19), act: 'examDel', data: { id }, danger: true }]; m.title = esc(x.subject); return m; };

register({
  id: 'academics', label: 'Classes & exams', render,
  actions: {
    attendMark: d => { if (S.attend[d.k] === d.v) delete S.attend[d.k]; else S.attend[d.k] = d.v; },
    examOpen: d => { ui.sheet = { kind: 'exam', id: d.id }; },
    examDel: d => { const i = S.exams.findIndex(x => x.id === d.id); if (i < 0) return; const [x] = S.exams.splice(i, 1); ui.sheet = null; toast(`Deleted ${x.subject}`, () => { S.exams.splice(i, 0, x); }); },
    topicTick: d => { const x = S.exams.find(e => e.id === d.exam), t = x && x.topics.find(y => y.id === d.id); if (t) t.d = !t.d; },
    topicDel: d => { const x = S.exams.find(e => e.id === d.exam); if (x) x.topics = x.topics.filter(y => y.id !== d.id); },
  },
  forms: {
    examAdd: (f, form) => { const sub = (f.subject || '').trim(); if (sub && f.date) { S.exams.push({ id: uid(), subject: sub, date: f.date, time: f.time || '', where: (f.where || '').trim(), topics: [] }); form?.reset(); } },
    examSave: (f, form) => { const x = S.exams.find(e => e.id === form.dataset.id); if (x) Object.assign(x, { subject: (f.subject || x.subject).trim(), date: f.date || x.date, time: f.time || '', where: (f.where || '').trim() }); ui.sheet = null; },
    topicAdd: (f, form) => { const x = S.exams.find(e => e.id === form.dataset.id), t = (f.x || '').trim(); if (x && t) { (x.topics ||= []).push({ id: uid(), x: t, d: false }); form.reset(); } },
    minAttend: f => { S.study.minAttend = Math.max(50, Math.min(100, Number(f.min) || 75)); },
  },
});
