// Phone layout checks from docs/design/SPEC.md. Usage: node tests/layout.cjs <path-to-playwright> [port] [--report]
// Serves nothing itself: build, then `python3 -m http.server <port> -d www`. With --report it prints a count per screen and never fails (a progress report
// while screens are rebuilt); otherwise any finding fails the run.
const { chromium } = require(process.argv[2]);
const port = process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : 8123;
const STRICT = !process.argv.includes('--report');
const REBUILT = (process.env.REBUILT || '').split(',').filter(Boolean);
const NOW_MS = new Date().setHours(12, 0, 0, 0);
// Every screen, every tab inside it, and every sheet. Each entry sets the app up in the page; `c` is js/core.js.
const SCREENS = [
  ['home', c => c.go('home')],
  ['tasks', c => c.go('tasks')],
  ['calendar month', c => { c.ui.sub.calMode = 'month'; c.go('calendar'); }],
  ['calendar week', c => { c.ui.sub.calMode = 'week'; c.go('calendar'); }],
  ['calendar day', c => { c.ui.sub.calMode = 'day'; c.go('calendar'); }],
  ['calendar agenda', c => { c.ui.sub.calMode = 'agenda'; c.go('calendar'); }],
  ['notes library', c => { c.ui.nb.page = null; c.ui.nb.book = 'all'; c.go('notes'); }],
  ['notes notebook', c => { c.ui.nb.page = null; c.ui.nb.book = c.S.books[0].id; c.go('notes'); }],
  ['notes page', c => { c.ui.nb.page = c.S.pages[0].id; c.go('notes'); }],
  ['learn news', c => { c.ui.nb.page = null; c.go('learn', { learn: 'news' }); }],
  ['learn lessons', c => c.go('learn', { learn: 'lessons' })],
  ['learn practice', c => c.go('learn', { learn: 'cases', casepage: 'practice' })],
  ['learn cases', c => c.go('learn', { learn: 'cases', casepage: 'cases' })],
  ['learn toolkit', c => c.go('learn', { learn: 'cases', casepage: 'toolkit' })],
  ['learn tech', c => c.go('learn', { learn: 'cases', casepage: 'tech' })],
  ['life habits', c => c.go('routine', { life: 'habits' })],
  ['life money', c => c.go('routine', { life: 'money' })],
  ['life health', c => c.go('routine', { life: 'health' })],
  ['settings', c => c.go('settings')],
  ['search', c => { c.go('search'); }],
  ['academics', c => c.go('academics')],
  ['review', c => c.go('review')],
  ['sheet capture', c => { c.go('home'); c.ui.sheet = { kind: 'capture' }; c.render(); }],
  ['sheet task', c => { c.go('tasks'); c.ui.sheet = { kind: 'task', id: 't1' }; c.render(); }],
  ['sheet menu', c => { c.go('tasks'); c.ui.sheet = { kind: 'menu', menu: 'task:t1' }; c.render(); }],
  ['sheet event', c => { c.go('calendar'); c.ui.sheet = { kind: 'event', id: 'e1', start: Date.now() }; c.render(); }],
];
const SIZES = [[390, 844], [360, 780]];

// Runs in the page: returns findings for the current screen.
function audit(kbPx) {
  const out = [], vis = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.pointerEvents !== 'none' && !el.closest('[hidden],[inert],#sheet:empty') && !(el.closest('details:not([open])') && !el.closest('summary')); };
  const label = el => (el.getAttribute('data-act') || el.name || el.id || el.className || el.tagName).toString().slice(0, 40) + ' "' + (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 20) + '"';
  const sel = 'button, a[href], select, textarea, input:not([type=hidden]), [data-act], [role=button], summary';
  // With a sheet open, only the sheet can be tapped (the scrim around it covers the rest and is itself one big way out).
  const root = document.querySelector('#sheet .sheet') || document;
  const taps = [...root.querySelectorAll(sel)].filter(vis);
  // A check box or file input that is visually hidden is reached through its label, so measure the label.
  const hit = taps.map(el => (el.matches('input[type=checkbox],input[type=radio],input[type=file]') && el.closest('label')) || el).filter((el, i, a) => a.indexOf(el) === i && vis(el));
  hit.forEach(el => { const r = el.getBoundingClientRect(); if (r.width < 47.5 || r.height < 47.5) out.push(`small ${Math.round(r.width)}x${Math.round(r.height)} ${label(el)}`); });
  for (let i = 0; i < hit.length; i++) for (let j = i + 1; j < hit.length; j++) {
    const a = hit[i], b = hit[j]; if (a.contains(b) || b.contains(a)) continue;
    // Floating chrome (bottom bar, add button, toast) sits over content that scrolls beneath it; that is not two hit areas competing.
    const fixed = e => { for (let x = e; x; x = x.parentElement) if (getComputedStyle(x).position === 'fixed') return true; return false; };
    if (fixed(a) !== fixed(b)) continue;
    const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
    const w = Math.min(x.right, y.right) - Math.max(x.left, y.left), h = Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top);
    if (w > 2 && h > 2) out.push(`overlap ${label(a)} / ${label(b)}`);
  }
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`sideways scroll ${document.documentElement.scrollWidth} > ${innerWidth}`);
  // Contrast of every visible text node against the nearest solid background.
  const rgb = c => { const k = /^color\(/.test(c) ? 255 : 1, m = c.replace(/^color\(srgb/, '').match(/[\d.]+/g).map((v, i) => Number(v) * (i < 3 ? k : 1)); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; };
  const lum = ({ r, g, b }) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const bgOf = el => { let c = { r: 255, g: 255, b: 255 }; const chain = []; for (let e = el; e; e = e.parentElement) chain.push(e);
    for (const e of chain.reverse()) { const k = rgb(getComputedStyle(e).backgroundColor); if (k.a > 0) c = { r: c.r * (1 - k.a) + k.r * k.a, g: c.g * (1 - k.a) + k.g * k.a, b: c.b * (1 - k.a) + k.b * k.a }; } return c; };
  const seen = new Set(), walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode());) {
    const el = n.parentElement; if (!n.nodeValue.trim() || !el || seen.has(el) || !vis(el) || /SCRIPT|STYLE|OPTION/.test(el.tagName)) continue; seen.add(el);
    const s = getComputedStyle(el), fg = rgb(s.color), bg = bgOf(el), op = Number(s.opacity) || 1; if (fg.a === 0) continue;
    const mix = { r: fg.r * fg.a * op + bg.r * (1 - fg.a * op), g: fg.g * fg.a * op + bg.g * (1 - fg.a * op), b: fg.b * fg.a * op + bg.b * (1 - fg.a * op) };
    const L1 = lum(mix), L2 = lum(bg), ratio = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05);
    if (ratio < 4.5) out.push(`contrast ${ratio.toFixed(1)} "${n.nodeValue.trim().slice(0, 24)}" ${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} in ${el.closest("[class]") ? String(el.parentElement.className).split(" ")[0] : ""} ${getComputedStyle(el).color} on ${bg.r | 0},${bg.g | 0},${bg.b | 0}`);
  }
  // Motion: no transition or animation over 300 ms, and the view transition rules too.
  const long = new Set(); document.querySelectorAll('*').forEach(el => { const s = getComputedStyle(el); [s.transitionDuration, s.animationDuration].forEach(d => d.split(',').forEach(v => { const t = parseFloat(v) * (/ms/.test(v) ? 1 : 1000); if (t > 300) long.add(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(t)}ms`); })); });
  long.forEach(x => out.push('slow motion ' + x));
  for (const ss of document.styleSheets) { let rules; try { rules = ss.cssRules; } catch { continue; } for (const r of rules) if (/view-transition/.test(r.cssText)) { const m = r.cssText.match(/(?:animation-)?duration:\s*([\d.]+)(m?s)/); if (m && parseFloat(m[1]) * (m[2] === 'ms' ? 1 : 1000) > 300) out.push('slow view transition ' + m[0]); } }
  // Keyboard: pretend it is up, focus the first text field, and it must sit above the keyboard.
  const f = [...document.querySelectorAll('input[type=text],input:not([type]),input[type=search],textarea')].filter(vis)[0];
  if (f && kbPx) {
    document.documentElement.style.setProperty('--kb', kbPx + 'px'); document.body.classList.add('kb-open'); f.focus({ preventScroll: true }); f.scrollIntoView({ block: 'center' });
    const r = f.getBoundingClientRect(); if (r.bottom > innerHeight - kbPx + 1 || r.top < 0) out.push(`keyboard covers ${label(f)}`);
    document.body.classList.remove('kb-open'); document.documentElement.style.removeProperty('--kb'); f.blur();
  }
  return [...new Set(out)];
}

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium' });
  let bad = 0; const table = [];
  for (const [w, h] of SIZES) for (const scheme of ['light', 'dark']) for (const motion of ['reduce', 'no-preference']) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: motion });
    await ctx.clock.setFixedTime(NOW_MS); await ctx.route(u => /open-meteo|frankfurter/.test(u.href), r => r.abort());
    const p = await ctx.newPage(); await p.goto(`http://localhost:${port}/`); await p.waitForSelector('h1');
    // A full, made-up day, so every kind of row, card and chart is on screen: a ticked and an unticked habit, a late task, a long title.
    await p.evaluate(async () => { const c = await import('/js/core.js'); const { addPage, blk, ensureBook } = await import('/js/notes.js'); const { addDays, today } = await import('/js/util.js');
      const S = c.S, t = today(), T = (id, title, o) => S.tasks.push({ id, title, due: '', time: '', repeat: '', important: false, done: false, kind: 'Task', ...o });
      T('t1', 'Send the case write-up', { due: t, important: true, subs: [{ id: 's1', x: 'Draft', d: true }, { id: 's2', x: 'Check numbers', d: false }], note: 'Two pages at most', link: 'https://docs.google.com/document/d/1' });
      T('t2', 'Read the change management chapter before the group meets on Thursday evening', { due: addDays(t, -2) }); T('t3', 'Book the cab', { due: addDays(t, 3), time: '17:00', repeat: 'weekly' }); T('t4', 'Learn pivot tables'); T('t5', 'Pay the phone bill', { done: true, doneAt: t });
      S.events.push({ id: 'e1', title: 'Group meeting', date: t, time: '15:00', mins: 60, repeat: 'weekly', where: 'Library', link: 'https://meet.google.com/abc' }, { id: 'e2', title: 'Morning class', date: t, time: '09:00', mins: 90, repeat: '', where: 'Room 4', link: '' }, { id: 'e3', title: 'Dinner', date: addDays(t, 1), time: '20:00', mins: 60, repeat: '', where: '', link: '' });
      S.habits.forEach(h => { h.created = addDays(t, -40); }); S.habits.push({ id: 'hg', name: 'Gym', days: [], goal: 5, when: 'anytime', options: ['Push', 'Pull', 'Legs'], created: addDays(t, -40) }, { id: 'hw', name: 'Water', days: [0, 1, 2, 3, 4, 5, 6], target: 8, when: 'anytime', created: addDays(t, -40) });
      for (let i = 0; i < 12; i++) { const d = S.habitLog[addDays(t, -i)] ||= {}; d[S.habits[0].id] = true; if (i % 2) d.hg = true; }
      [['food', 320, 'Lunch'], ['travel', 540, 'Cab'], ['bills', 999, 'Phone'], ['shop', 1200, 'Shoes'], ['fun', 450, 'Film'], ['health', 150, 'Medicine'], ['study', 600, 'Book'], ['other', 75, 'UPI 1234']].forEach(([cat, amt, note], i) => S.spends.push({ id: 's' + i, date: i < 6 ? t : addDays(t, -i), amt, cat, note, src: cat === 'other' ? 'pennywise' : 'app' }));
      S.owes.push({ id: 'o1', who: 'Flatmate', amt: 400, dir: 'owed', note: 'Groceries', date: t, done: false }, { id: 'o2', who: 'Cousin', amt: 250, dir: 'owe', note: '', date: t, done: true });
      for (let i = 0; i < 7; i++) S.health[addDays(t, -i)] = { sleep: 6 + i % 3, water: 4 + i, mood: 1 + i % 5 };
      S.exams.push({ id: 'x1', subject: 'Statistics', date: addDays(t, 6), time: '10:00', topics: [{ id: 'tp1', x: 'Regression', d: false }, { id: 'tp2', x: 'Sampling', d: true }] });
      const b1 = ensureBook('Interview prep').id, b2 = ensureBook('Class notes').id;
      addPage({ title: 'Case approach', bookId: b1, pinned: true, blocks: [blk('h', 'Structure'), blk('b', 'Ask for the goal'), { ...blk('c', 'Practise sizing'), d: true }, blk('c', 'Read [[Kotter in 8 steps]]'), blk('q', 'Answer first')] });
      addPage({ title: 'Kotter in 8 steps', bookId: b2, paper: 'lined', blocks: [blk('p', 'Create urgency #change')] }); addPage({ title: '', blocks: [blk('p', 'A quick thought without a title')] });
      c.ui.sub.srQ = 'case'; c.commit(); });
    for (const [key, setup] of SCREENS) {
      await p.evaluate(async s => { const c = await import('/js/core.js'); c.ui.sheet = null; (0, eval)('(' + s + ')')(c); }, setup.toString());
      await p.waitForTimeout(key === 'notes page' ? 900 : 450);
      const found = await p.evaluate(audit, key.startsWith('sheet') ? 0 : 320);
      table.push([key, `${w}x${h} ${scheme} ${motion === 'reduce' ? 'reduced' : 'motion'}`, found.map(x => (process.env.TAG ? `${w} ${scheme} ` + x : x))]);
    }
    await ctx.close();
  }
  await b.close();
  const by = {}; table.forEach(([k, tag, f]) => { (by[k] ||= { n: 0, kinds: {}, ex: new Set() }); by[k].n += f.length; f.forEach(x => { const kind = x.split(' ')[0]; by[k].kinds[kind] = (by[k].kinds[kind] || 0) + 1; if (by[k].ex.size < (+process.env.EX || 4)) by[k].ex.add(x); }); });
  for (const [k, v] of Object.entries(by)) {
    const strict = STRICT || REBUILT.includes(k); if (v.n && strict) bad++;
    console.log(`${v.n ? (strict ? 'FAIL' : 'todo') : 'PASS'} ${k}: ${v.n} findings ${JSON.stringify(v.kinds)}${v.n ? '\n      e.g. ' + [...v.ex].join('\n           ') : ''}`);
  }
  process.exitCode = bad ? 1 : 0;
})();
