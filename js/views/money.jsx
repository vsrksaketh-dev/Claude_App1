// Life > Money and Health. Money is what you spend (by category, this month) and who owes whom; it syncs to the Sheet when sync is on
// (js/sync.js). Health is a small daily log of sleep, water and mood that stays on this phone: it is never synced or sent anywhere.
import { h, Fragment } from 'preact';
import { S, register } from '../core.js';
import { today, addDays, uid, fmtDay } from '../util.js';
import { toast } from '../ui.js';
import { Section, Empty, Ico, Meta, Tick, Columns, Split, lastSeven, cx } from '../kit.jsx';

export const CATS = [['food', 'Food', '#2E9E6B'], ['travel', 'Travel', '#3B78D8'], ['bills', 'Bills', '#7E57C2'], ['shop', 'Shopping', '#C2456F'], ['fun', 'Fun', '#C05BB8'], ['health', 'Health', '#1F8FA3'], ['study', 'Study', '#5E6AD2'], ['other', 'Other', '#7C828E']];
const catOf = id => CATS.find(c => c[0] === id) || CATS[CATS.length - 1];
export const rupees = n => '₹' + Math.round(n).toLocaleString('en-IN');
const monthOf = k => String(k).slice(0, 7);
const sumBy = (list, f) => list.reduce((a, x) => a + (f(x) ? Number(x.amt) || 0 : 0), 0);
const amount = v => { const n = Number(String(v || '').replace(/[^\d.]/g, '')); return n > 0 ? Math.round(n * 100) / 100 : 0; };

export function Money() {
  const t = today(), m = monthOf(t), prev = monthOf(addDays(t.slice(0, 8) + '01', -1)), day = Number(t.slice(8));
  const mine = S.spends.filter(x => monthOf(x.date) === m), total = sumBy(mine, () => true);
  // Compared with the same number of days last month, so the first week of a month is not "down 90%".
  const last = sumBy(S.spends, x => monthOf(x.date) === prev && Number(String(x.date).slice(8)) <= day), diff = total - last;
  const byCat = CATS.map(c => [c, sumBy(mine, x => catOf(x.cat)[0] === c[0])]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
  const recent = [...S.spends].sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id.localeCompare(a.id)).slice(0, 12);
  const open = S.owes.filter(o => !o.done), owed = sumBy(open, o => o.dir === 'owed'), owe = sumBy(open, o => o.dir === 'owe');
  const unsure = S.spends.filter(x => x.src === 'pennywise' && (x.cat || 'other') === 'other' && !x.seen).slice(0, 6);
  return <Fragment>
    <section class="bigstat money-total"><p class="huge">{rupees(total)}</p><p class="muted">{new Date().toLocaleDateString('en-IN', { month: 'long' })} so far{last ? `, ${rupees(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than last month by now` : ''}</p>
      {byCat.length ? <Split label={'By category: ' + byCat.map(([c, n]) => `${c[1]} ${rupees(n)}`).join(', ')} parts={byCat.map(([c, n]) => ({ id: c[0], n, color: c[2] }))} /> : null}
      {byCat.length ? <ul class="catlist">{byCat.map(([c, n]) => <li key={c[0]}><i style={{ background: c[2] }} /><span>{c[1]}</span><b>{rupees(n)}</b></li>)}</ul> : null}</section>
    {unsure.length ? <Section title="What was this?" count={unsure.length}><ul class="list">{unsure.map(x => <li key={x.id} class="ask" data-flip={'q:' + x.id}><div class="hc-h"><div class="grow"><span class="title">{x.note || 'Bank spend'}</span><Meta items={[fmtDay(x.date)]} /></div><b class="amtn">{rupees(x.amt)}</b></div>
      <div class="cats small">{CATS.map(c => <button key={c[0]} data-act="spendCat" data-id={x.id} data-cat={c[0]} style={{ '--c': c[2] }}><i />{c[1]}</button>)}</div></li>)}</ul></Section> : null}
    <form data-form="spendAdd" data-keep class="card spend-form"><div class="sec-h"><h2>Add a spend</h2></div>
      <div class="amtrow"><input class="amt" name="amt" inputmode="decimal" placeholder="₹ 0" aria-label="Amount" required autocomplete="off" /><input name="note" placeholder="What was it?" maxlength="80" aria-label="What was it" autocomplete="off" /></div>
      <div class="cats" role="radiogroup" aria-label="Category">{CATS.map((c, i) => <label key={c[0]} style={{ '--c': c[2] }}><input type="radio" name="cat" value={c[0]} defaultChecked={i === 0} /><span><i />{c[1]}</span></label>)}</div><button class="primary wide">Save spend</button></form>
    <Section title="Last seven days"><Columns label="Spent each day" fmt={rupees} days={lastSeven(k => sumBy(S.spends, x => x.date === k))} /></Section>
    {recent.length ? <Section title="Recent"><ul class="list">{recent.map(x => <li key={x.id} data-flip={'s:' + x.id} style={{ '--c': catOf(x.cat)[2] }}><span class="bar" /><div class="grow"><span class="title">{x.note || catOf(x.cat)[1]}</span><Meta items={[catOf(x.cat)[1], fmtDay(x.date), x.src === 'pennywise' && <span class="chip">Bank</span>]} /></div><b class="amtn">{rupees(x.amt)}</b><button class="iconbtn x" data-act="spendDel" data-id={x.id} aria-label={'Remove ' + (x.note || 'spend')}><Ico name="close" size={18} /></button></li>)}</ul></Section> : null}
    <Section title="Owed" count={open.length || null}>
      {open.length ? <p class="muted">{[owed && `You are owed ${rupees(owed)}.`, owe && `You owe ${rupees(owe)}.`].filter(Boolean).join(' ')}</p> : null}
      {S.owes.length ? <ul class="list">{[...S.owes].sort((a, b) => a.done - b.done || (b.date || '').localeCompare(a.date || '')).slice(0, 20).map(o => <li key={o.id} class={o.done ? 'done' : ''} data-flip={'o:' + o.id}><Tick act="oweDone" id={o.id} on={o.done} label={'Settled with ' + o.who} /><div class="grow"><span class="title">{o.who}</span><Meta items={[o.dir === 'owe' ? 'you owe' : 'owes you', o.note, fmtDay(o.date)]} /></div><b class="amtn">{rupees(o.amt)}</b><button class="iconbtn x" data-act="oweDel" data-id={o.id} aria-label={'Remove ' + o.who}><Ico name="close" size={18} /></button></li>)}</ul> : <Empty>Nobody owes anybody.</Empty>}
      <form data-form="oweAdd" data-keep class="stackf"><div class="seg choose" role="radiogroup" aria-label="Direction"><label><input type="radio" name="dir" value="owed" defaultChecked /><span>They owe me</span></label><label><input type="radio" name="dir" value="owe" /><span>I owe them</span></label></div>
        <div class="inline"><input name="who" placeholder="Who" maxlength="40" required aria-label="Who" autocomplete="off" /><input name="amt" inputmode="decimal" placeholder="₹ Amount" required aria-label="Amount" autocomplete="off" /><input class="wide" name="note" placeholder="What for" maxlength="80" aria-label="What for" autocomplete="off" /></div><button class="tonal wide">Add</button></form></Section>
  </Fragment>;
}

const HEALTH = [['sleep', 'Sleep', 0.5, 'hours', 10], ['water', 'Water', 1, 'glasses', 10]];
export function Health() {
  const d = S.health[today()] || {};
  return <Fragment>
    {HEALTH.map(([k, label, step, unit, cap]) => <section key={k} class="hmetric"><h2>{label}</h2>
      <div class="hstep"><button data-act="healthStep" data-k={k} data-d={-step} aria-label={'Less ' + label.toLowerCase()}><span class="minus" aria-hidden="true" /></button><p><b>{d[k] || 0}</b><span>{unit}</span></p><button data-act="healthStep" data-k={k} data-d={step} aria-label={'More ' + label.toLowerCase()}><Ico name="plus" size={24} /></button></div>
      <Columns label={label + ' each day'} days={lastSeven(x => (S.health[x] || {})[k])} max={cap} unit={' ' + unit} /></section>)}
    <section class="hmetric"><h2>Mood</h2>
      <div class="moods" role="radiogroup" aria-label="Mood, from 1 low to 5 great">{[1, 2, 3, 4, 5].map(n => <button key={n} class={cx('m' + n, d.mood === n && 'on')} role="radio" aria-checked={d.mood === n} data-act="healthMood" data-n={n} aria-label={['Low', 'Flat', 'Fine', 'Good', 'Great'][n - 1]}><i style={{ height: n * 20 + '%' }} /><span>{['Low', 'Flat', 'Fine', 'Good', 'Great'][n - 1]}</span></button>)}</div>
      <Columns label="Mood each day" days={lastSeven(x => (S.health[x] || {}).mood)} max={5} /></section>
  </Fragment>;
}

register({
  id: 'money', section: true,
  actions: {
    spendDel: d => { const x = S.spends.find(s => s.id === d.id); if (!x) return; S.spends = S.spends.filter(s => s !== x); toast('Spend removed', () => { S.spends.push(x); }); },
    spendCat: d => { const x = S.spends.find(y => y.id === d.id); if (x) { x.cat = d.cat; x.seen = true; } },
    oweDone: d => { const o = S.owes.find(x => x.id === d.id); if (o) o.done = !o.done; },
    oweDel: d => { const o = S.owes.find(x => x.id === d.id); if (!o) return; S.owes = S.owes.filter(x => x !== o); toast('Removed', () => { S.owes.push(o); }); },
    healthStep: d => { const h = (S.health[today()] ||= {}); h[d.k] = Math.max(0, Math.round(((h[d.k] || 0) + Number(d.d)) * 10) / 10); },
    healthMood: d => { const h = (S.health[today()] ||= {}); h.mood = h.mood === Number(d.n) ? 0 : Number(d.n); },
  },
  forms: {
    spendAdd: f => { const a = amount(f.amt); if (!a) return; S.spends.push({ id: uid(), date: today(), amt: a, cat: f.cat || 'other', note: String(f.note || '').trim().slice(0, 80), src: 'app' }); },
    oweAdd: f => { const a = amount(f.amt), who = String(f.who || '').trim(); if (!a || !who) return; S.owes.push({ id: uid(), who: who.slice(0, 40), amt: a, dir: f.dir === 'owe' ? 'owe' : 'owed', note: String(f.note || '').trim().slice(0, 80), date: today(), done: false }); },
  },
});
