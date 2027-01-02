// Learn: News as shelves you push sideways, one per subject; Lessons, one short idea a day in large type; and Cases, a casebook for
// thinking like a consultant (aimed at HR transformation work).
import { h, Fragment } from 'preact';
import { S, ui, app, register } from '../core.js';
import { today, addDays, fmtDay } from '../util.js';
import { FRAMEWORKS, MENTAL_MODELS } from '../data.js';
import { practiceStreak } from '../logic.js';
import { addPage, blk, ensureBook } from '../notes.js';
import { LESSONS, lessonOn } from '../lessons.js';
import { PLAYBOOK, MINDSET, TOOLKIT, CASES, PRACTICE, HR_TECH } from '../casebook.js';
import { Head, Tabs, Filters, Section, Empty, Ico, cx, subOf } from '../kit.jsx';

const TABS = [['news', 'News'], ['lessons', 'Lessons'], ['cases', 'Cases']];
const CATS = [['All', 'All'], ['International', 'World'], ['Indian', 'India'], ['Business', 'Business'], ['Tech', 'Tech'], ['Work', 'Work'], ['Saved', 'Saved']];
const isSaved = n => S.saved.some(x => x.title === n.title);
const noted = n => S.pages.some(x => !x.trashed && x.src === n.title);

// ---- news ----
function Story({ n, lead, tile }) {
  const link = /^https?:\/\//.test(n.url || ''), T = <span class="title">{n.title}</span>, also = (n.also || []).length;
  return (
    <article class={cx('story', lead && 'lead', tile && 'tile')}>
      {n.img ? <img src={n.img} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onError={e => { e.currentTarget.hidden = true; }} /> : null}
      <div class="row src"><span>{n.src}</span>{also ? <span>and {also} more {also === 1 ? 'outlet' : 'outlets'}</span> : null}{tile ? null : <span class="chip">{(CATS.find(c => c[0] === n.cat) || [n.cat, n.cat])[1]}</span>}{n.kind === 'fact' ? <span>Fact</span> : null}</div>
      {link ? <a class="storylink" href={n.url} target="_blank" rel="noopener noreferrer">{T}{n.summary ? <span class="sum">{n.summary}</span> : null}</a> : <div class="storylink">{T}{n.summary ? <span class="sum">{n.summary}</span> : null}</div>}
      {n.why ? <p class="why"><b>Why it matters.</b> {n.why}</p> : null}
      <div class="acts"><button class="iconbtn" data-act="listen" data-say={n.title + '. ' + (n.summary || '')} aria-label="Listen to this story"><Ico name="sound" size={22} /></button>
        <button class={cx('iconbtn', isSaved(n) && 'on')} data-act="storySave" data-t={n.title} aria-pressed={isSaved(n)} aria-label={isSaved(n) ? 'Saved' : 'Save for later'}><Ico name="bookmark" size={22} /></button>
        {noted(n) ? <span class="chip ok">In Notes</span> : n.i !== undefined ? <button class="ghost" data-act="talkPoint" data-i={n.i}>Talking point</button> : null}</div>
    </article>
  );
}
function News() {
  const cat = CATS.some(c => c[0] === ui.sub.newsCat) ? ui.sub.newsCat : 'All', items = (app.news.items || []).map((n, i) => ({ ...n, i }));
  const stale = app.news.date && app.news.date !== today();
  const list = cat === 'Saved' ? [...S.saved].sort((a, b) => b.at - a.at) : items.filter(n => cat === 'All' || n.cat === cat);
  const nav = <div class="tabs plain">{CATS.filter(c => c[0] !== 'Work' || items.some(n => n.cat === 'Work') || cat === 'Work').map(([id, l]) => <button key={id} class={cat === id ? 'on' : ''} aria-pressed={cat === id} data-act="newsCat" data-id={id}>{l}</button>)}</div>;
  if (!items.length && cat !== 'Saved') return <Fragment>{nav}<Empty>News is unavailable right now. It refreshes at 6 am and 2 pm.</Empty></Fragment>;
  if (cat !== 'All') return <Fragment>{nav}{list.length ? <div class="news-list">{list.map(n => <Story key={n.title} n={n} />)}</div> : <Empty>{cat === 'Saved' ? 'Stories you save stay here after the news changes.' : 'Nothing on this today.'}</Empty>}</Fragment>;
  const lead = list.find(n => n.kind !== 'fact' && n.img) || list[0];
  return <Fragment>{nav}
    <Story n={lead} lead />
    {CATS.filter(c => !['All', 'Saved'].includes(c[0])).map(([id, l]) => { const s = list.filter(n => n.cat === id && n !== lead && n.kind !== 'fact'); return s.length ? <Section key={id} title={l} class="shelfsec" action={<button class="ghost" data-act="newsCat" data-id={id}>All {s.length + (lead.cat === id ? 1 : 0)}</button>}><div class="newsshelf">{s.map(n => <Story key={n.title} n={n} tile />)}</div></Section> : null; })}
    {list.some(n => n.kind === 'fact') ? <Section title="Facts"><div class="news-list">{list.filter(n => n.kind === 'fact').map(n => <Story key={n.title} n={n} />)}</div></Section> : null}
    {stale ? <p class="hint">Updated {fmtDay(app.news.date)}.</p> : null}
  </Fragment>;
}

// ---- lessons ----
const doneMap = () => (S.lessons ||= { done: {} }).done;
function Lessons() {
  const t = today(), done = doneMap(), l = lessonOn(t), past = [1, 2, 3, 4, 5, 6].map(n => addDays(t, -n));
  let streak = 0; for (let k = done[t] ? t : addDays(t, -1); done[k]; k = addDays(k, -1)) streak++;
  return <Fragment>
    <section class="lesson big"><h2>{l.title}</h2><p class="body">{l.body}</p><p class="ask">{l.ask}</p>
      <button class={cx('wide', done[t] ? 'tonal' : 'primary')} data-act="lessonDone" data-day={t} aria-pressed={!!done[t]}>{done[t] ? 'Done' : 'Got it'}</button>
      <div class="row"><button class="ghost" data-act="listen" data-say={`${l.title}. ${l.body} ${l.ask}`}><Ico name="sound" size={20} /> Listen</button><button class="ghost" data-act="lessonSave" data-id={l.id}><Ico name="file" size={20} /> Save to notes</button></div></section>
    <div class="lstreak"><span class="sqs" aria-hidden="true">{[...past].reverse().concat(t).map(k => <i key={k} class={done[k] ? 'on' : ''} />)}</span><span>{streak ? `${streak} day${streak > 1 ? 's' : ''} in a row` : 'Start a streak today'}</span></div>
    <Section title="Earlier this week"><ul class="list">{past.map(k => { const x = lessonOn(k); return <li key={k}><details class="fold grow"><summary><span class={cx('title', done[k] && 'seen')}>{x.title}</span></summary><p>{x.body}</p><p class="muted">{x.ask}</p><button class="ghost" data-act="lessonDone" data-day={k} aria-pressed={!!done[k]}>{done[k] ? 'Done' : 'Mark done'}</button></details></li>; })}</ul></Section>
  </Fragment>;
}

// ---- cases ----
const PAGES = [['practice', 'Practice'], ['cases', 'Cases'], ['toolkit', 'Toolkit'], ['tech', 'HR tech']];
const Pair = ({ a, b }) => <li><div><b>{a}</b><p class="muted">{b}</p></div></li>;
const Bits = ({ list }) => <ul class="bits">{list.map(x => <li key={x}>{x}</li>)}</ul>;
const KV = ({ rows }) => <dl class="kv">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
function Practice() {
  const idx = ((new Date().getDate() + (ui.sub.pOff || 0)) % PRACTICE.length + PRACTICE.length) % PRACTICE.length, q = PRACTICE[idx];
  const key = today() + ':' + idx, gs = S.guess[key] || { text: '', revealed: false }, st = practiceStreak();
  return <Fragment>
    <Section title="Problem of the day" count={st > 1 ? `${st} days in a row` : null} action={<button class="ghost" data-act="nextProblem">Another</button>}>
      <p class="bigq">{q.q}</p>
      <textarea key={key} data-bind="guess" data-key={key} rows="5" aria-label="Your approach" placeholder="Two minutes: clarify, structure, hypothesis, data, recommendation" defaultValue={gs.text} />
      {gs.revealed ? <Fragment><KV rows={[['Questions to clarify', <Bits list={q.clarify} />], ['A structure', <Bits list={q.tree} />], ['Starting hypothesis', q.hypo], ['Data to ask for', q.data], ['Recommendation', q.rec]]} /><p class="hint">One reasonable answer, not the only one. Note what yours missed.</p></Fragment> : <button class="primary wide" data-act="reveal" data-key={key}>Show a suggested approach</button>}</Section>
    <Section title="The playbook"><ol class="list steps">{PLAYBOOK.map(([a, b]) => <Pair key={a} a={a} b={b} />)}</ol>
      <details class="fold"><summary>Habits of thought</summary><ul class="list">{MINDSET.map(([a, b]) => <Pair key={a} a={a} b={b} />)}</ul></details></Section>
  </Fragment>;
}
function Cases() {
  const c0 = CASES[Math.floor(Date.now() / 6048e5) % CASES.length];
  return <Section title="Case library" count={CASES.length}><p class="muted">Widely reported public cases. Check figures before you quote them.</p>
    {CASES.map(c => <details key={c.title} class="ref" open={c === c0}><summary><span class="grow"><b>{c.title}</b><span class="muted">{c.theme}</span></span></summary><p>{c.situation}</p>
      <KV rows={[['The question', c.question], ['What happened', <Bits list={c.moves} />], ['Outcome', c.result], ['Lesson', c.lesson], ['Reach for', c.lens], ['Where', c.org]]} /></details>)}</Section>;
}
const Tool = ({ f }) => <details class="ref"><summary><span class="grow"><b>{f.name}</b><span class="muted">{f.area}</span></span></summary><p>{f.summary}</p><ul class="list">{f.parts.map(([a, b]) => <Pair key={a} a={a} b={b} />)}</ul><KV rows={[['Use it for', f.use], ['Example', f.example]]} /></details>;
const Toolkit = () => <Fragment>
  <Section title="Change and organisation">{TOOLKIT.map(f => <Tool key={f.name} f={f} />)}</Section>
  <Section title="HR and strategy">{FRAMEWORKS.filter(f => f.area === 'HR' || f.area === 'Strategy').map(f => <Tool key={f.name} f={f} />)}</Section>
  <Section title="Thinking models">{MENTAL_MODELS.map(m => <details key={m.name} class="ref"><summary><b>{m.name}</b></summary><p>{m.summary}</p><KV rows={[['Use it when', m.use], ['Example', m.example]]} /></details>)}</Section></Fragment>;
const Tech = () => <Section title="The HR technology map"><p class="muted">Most transformation work is delivered through these.</p><KV rows={HR_TECH} /></Section>;
function CasesTab() { const page = subOf('casepage', PAGES), P = { practice: Practice, cases: Cases, toolkit: Toolkit, tech: Tech }[page]; return <Fragment><Filters group="casepage" act="sub" cur={page} items={PAGES} label="Casebook" /><P /></Fragment>; }

function render() {
  const sub = subOf('learn', TABS);
  return <div class="v-learn stackv"><Head title="Learn" /><Tabs group="learn" items={TABS} label="Learn" />{sub === 'news' ? <News /> : sub === 'lessons' ? <Lessons /> : <CasesTab />}</div>;
}

register({
  id: 'learn', label: 'Learn', render,
  actions: {
    newsCat: d => { ui.sub.newsCat = d.id; },
    storySave: d => {
      const i = S.saved.findIndex(x => x.title === d.t);
      if (i >= 0) { S.saved.splice(i, 1); return; }
      const n = (app.news.items || []).find(x => x.title === d.t); if (n) S.saved.push({ cat: n.cat, title: n.title, summary: n.summary, why: n.why, src: n.src, url: n.url || '', kind: n.kind || '', at: Date.now() });
    },
    lessonDone: d => { const x = doneMap(); if (x[d.day]) delete x[d.day]; else x[d.day] = lessonOn(d.day).id; },
    lessonSave: d => { const l = LESSONS.find(x => x.id === d.id); if (!l || S.pages.some(p => !p.trashed && p.src === 'lesson:' + l.id)) return; addPage({ title: l.title, bookId: ensureBook('Lessons').id, src: 'lesson:' + l.id, blocks: [blk('h', l.topic), blk('p', l.body), blk('h', 'My view'), blk('p', l.ask), blk('p', '')] }); },
    reveal: d => { (S.guess[d.key] ||= { text: '' }).revealed = true; },
    nextProblem: () => { ui.sub.pOff = (ui.sub.pOff || 0) + 1; },
    // Turns a story into a note with the shape of an interview answer: what happened, why it matters, and a blank for your own view.
    talkPoint: d => {
      const n = (app.news.items || [])[Number(d.i)];
      if (!n || S.pages.some(x => !x.trashed && x.src === n.title)) return;
      const first = (n.summary || '').split(/(?<=[.!?])\s/)[0];
      addPage({ title: n.title.slice(0, 80), bookId: ensureBook('Talking points').id, tp: true, src: n.title, blocks: [blk('h', 'What happened'), blk('p', first), blk('h', 'Why it matters'), blk('p', n.why || ''), blk('h', 'My view'), blk('p', '')] });
    },
  },
  inputs: {
    guess: el => { (S.guess[el.dataset.key] ||= { revealed: false }).text = el.value; },
  },
});
