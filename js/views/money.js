// Life > Money and Health. Money is what you spend (by category, this month) and who owes whom; it syncs to the Sheet when sync is on
// (js/sync.js). Health is a tiny daily log of sleep, water and mood that stays on this phone: it is never synced or sent anywhere.
import { S, register } from '../core.js';
import { today, addDays, esc, uid, fmtDay } from '../util.js';
import { icon } from '../icons.js';
import { toast } from '../ui.js';

export const CATS = [['food', 'Food', '#D9733A'], ['travel', 'Travel', '#3B78D8'], ['bills', 'Bills', '#7E57C2'], ['shop', 'Shopping', '#C2456F'], ['fun', 'Fun', '#C9A227'], ['health', 'Health', '#2FA37C'], ['study', 'Study', '#3C96B8'], ['other', 'Other', '#7C828E']];
const catOf = id => CATS.find(c => c[0] === id) || CATS[CATS.length - 1];
export const rupees = n => '₹' + Math.round(n).toLocaleString('en-IN');
const monthOf = k => String(k).slice(0, 7);
const sumBy = (list, f) => list.reduce((a, x) => a + (f(x) ? Number(x.amt) || 0 : 0), 0);
const amount = v => { const n = Number(String(v || '').replace(/[^\d.]/g, '')); return n > 0 ? Math.round(n * 100) / 100 : 0; };

export function moneyTab() {
  const t = today(), m = monthOf(t), prev = monthOf(addDays(t.slice(0, 8) + '01', -1));
  const mine = S.spends.filter(x => monthOf(x.date) === m), total = sumBy(mine, () => true), last = sumBy(S.spends, x => monthOf(x.date) === prev);
  const byCat = CATS.map(c => [c, sumBy(mine, x => (x.cat || 'other') === c[0])]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
  const recent = [...S.spends].sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id.localeCompare(a.id)).slice(0, 12);
  const open = S.owes.filter(o => !o.done), owedToMe = sumBy(open, o => o.dir === 'owed'), iOwe = sumBy(open, o => o.dir === 'owe');
  const oweRow = o => `<li class="${o.done ? 'done' : ''}" data-flip="o:${esc(o.id)}"><input type="checkbox" class="tick" data-act="oweDone" data-id="${esc(o.id)}" ${o.done ? 'checked' : ''} aria-label="Settled"><div class="grow"><span class="title">${esc(o.who)}</span><div class="tmeta">${esc(o.note || (o.dir === 'owed' ? 'owes you' : 'you owe'))} · ${esc(fmtDay(o.date || t))}</div></div><span class="amt-text ${o.dir === 'owed' ? 'in' : 'out'}">${o.dir === 'owed' ? '+' : '-'}${rupees(o.amt)}</span><button class="ghost x" data-act="oweDel" data-id="${esc(o.id)}" aria-label="Remove">${icon('close', 16)}</button></li>`;
  const unsure = S.spends.filter(x => x.src === 'pennywise' && (x.cat || 'other') === 'other' && !x.seen).slice(0, 6);
  const review = unsure.length ? `<section class="card"><h2>What was this? <span class="cnt">${unsure.length}</span></h2><ul class="list">${unsure.map(x => `<li class="ask" data-flip="q:${esc(x.id)}"><div class="grow"><span class="title">${esc(x.note || 'Bank spend')}</span><div class="tmeta"><span>${esc(fmtDay(x.date))}</span><span class="amt-text out">${rupees(x.amt)}</span></div><div class="cats small">${CATS.filter(c => c[0] !== 'other').map(c => `<button class="tonal" data-act="spendCat" data-id="${esc(x.id)}" data-cat="${c[0]}">${esc(c[1])}</button>`).join('')}<button class="ghost" data-act="spendCat" data-id="${esc(x.id)}" data-cat="other">Other</button></div></div></li>`).join('')}</ul></section>` : '';
  return `${review}<section class="card"><h2>This month</h2><div class="money-total"><b>${rupees(total)}</b><span>${last ? `Last month ${rupees(last)}` : 'Spent so far'}</span></div>
    ${byCat.length ? `<div class="catbars">${byCat.map(([c, n]) => `<div class="catbar" style="--cc:${c[2]}"><span>${esc(c[1])}</span><em>${rupees(n)}</em><div class="meter"><i style="width:${Math.max(4, Math.round(n / total * 100))}%"></i></div></div>`).join('')}</div>` : '<p class="muted" style="padding:0 14px 12px">Nothing spent yet this month.</p>'}</section>
  <form data-form="spendAdd" data-keep class="card spend-form"><h2>Add a spend</h2>
    <input class="amt" name="amt" inputmode="decimal" placeholder="₹ 0" aria-label="Amount" required autocomplete="off"><input name="note" placeholder="What was it?" maxlength="80" aria-label="What was it" autocomplete="off">
    <div class="cats" role="radiogroup" aria-label="Category">${CATS.map((c, i) => `<label><input type="radio" name="cat" value="${c[0]}" ${i === 0 ? 'checked' : ''}><span>${esc(c[1])}</span></label>`).join('')}</div><button class="primary wide">Save spend</button></form>
  ${recent.length ? `<section class="card"><h2>Recent</h2><ul class="list">${recent.map(x => `<li data-flip="s:${esc(x.id)}"><div class="grow"><span class="title">${esc(x.note || catOf(x.cat)[1])}</span><div class="tmeta"><span>${esc(catOf(x.cat)[1])}</span><span>${esc(fmtDay(x.date))}</span>${x.src === 'pennywise' ? '<span class="chip">Bank</span>' : ''}</div></div><span class="amt-text out">${rupees(x.amt)}</span><button class="ghost x" data-act="spendDel" data-id="${esc(x.id)}" aria-label="Remove">${icon('close', 16)}</button></li>`).join('')}</ul></section>` : ''}
  <section class="card"><h2>Owed ${open.length ? `<span class="cnt">${open.length}</span>` : ''}</h2>
    ${open.length ? `<p class="muted" style="padding:0 12px 8px">${owedToMe ? `You are owed ${rupees(owedToMe)}.` : ''} ${iOwe ? `You owe ${rupees(iOwe)}.` : ''}</p>` : ''}
    <ul class="list">${S.owes.length ? [...S.owes].sort((a, b) => a.done - b.done || (b.date || '').localeCompare(a.date || '')).slice(0, 20).map(oweRow).join('') : '<li><span class="muted">Nobody owes anybody. Add one below.</span></li>'}</ul>
    <form data-form="oweAdd" data-keep class="spend-form"><div class="seg choose" role="radiogroup" aria-label="Direction"><label><input type="radio" name="dir" value="owed" checked><span>They owe me</span></label><label><input type="radio" name="dir" value="owe"><span>I owe them</span></label></div>
      <input name="who" placeholder="Who" maxlength="40" required aria-label="Who" autocomplete="off"><input name="amt" inputmode="decimal" placeholder="₹ Amount" required aria-label="Amount" autocomplete="off"><input name="note" placeholder="What for (optional)" maxlength="80" aria-label="What for" autocomplete="off"><button class="tonal wide">Add</button></form></section>
  <p class="hint">Spends, and who owes whom, also go to your Sheet when sync is on (Settings).</p>`;
}

const HEALTH = [['sleep', 'Sleep', 0.5, 'h', 24], ['water', 'Water', 1, 'glasses', 30]];
export function healthTab() {
  const t = today(), h = S.health[t] || {};
  const days = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6));
  const cap = { sleep: 10, water: 10, mood: 5 };
  const bars = key => `<div class="hchart">${days.map(d => { const v = (S.health[d] || {})[key] || 0; return `<div class="hcol" title="${esc(fmtDay(d))}: ${v}"><div class="track"><i style="height:${Math.min(100, v / cap[key] * 100)}%"></i></div><span>${new Date(d + 'T12:00').toLocaleDateString('en-IN', { weekday: 'narrow' })}</span></div>`; }).join('')}</div>`;
  return `<section class="card"><h2>Today</h2><div class="steppers">${HEALTH.map(([k, label, step, unit]) => `<div class="stepper"><span class="grow">${label}<div class="tmeta"><span>${unit}</span></div></span><button data-act="healthStep" data-k="${k}" data-d="-${step}" aria-label="Less ${label}">-</button><b>${h[k] || 0}</b><button data-act="healthStep" data-k="${k}" data-d="${step}" aria-label="More ${label}">+</button></div>`).join('')}</div>
    <h2 style="margin-top:8px">Mood</h2><div class="moods" role="radiogroup" aria-label="Mood">${[1, 2, 3, 4, 5].map(n => `<button class="${h.mood === n ? 'on' : ''}" data-act="healthMood" data-n="${n}" aria-pressed="${h.mood === n}">${n}</button>`).join('')}</div></section>
  <section class="card"><h2>Last 7 days</h2><div style="padding:0 14px 14px;display:grid;gap:16px"><div><span class="muted">Sleep</span>${bars('sleep')}</div><div><span class="muted">Water</span>${bars('water')}</div><div><span class="muted">Mood</span>${bars('mood')}</div></div></section>
  <p class="hint">Health entries stay on this phone. They are never synced or shared.</p>`;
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
