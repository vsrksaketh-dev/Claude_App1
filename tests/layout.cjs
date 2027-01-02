// Phone layout checks from docs/design/SPEC.md. Usage: node tests/layout.cjs <path-to-playwright> [port] [--report]
// Serves nothing itself: build, then `python3 -m http.server <port> -d www`. With --report it prints a count per screen and never fails (a progress report
// while screens are rebuilt); otherwise any finding fails the run.
const { chromium } = require(process.argv[2]);
const port = process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : 8123;
const STRICT = !process.argv.includes('--report');
const REBUILT = (process.env.REBUILT || '').split(',').filter(Boolean);
const NOW_MS = new Date().setHours(12, 0, 0, 0);
const SCREENS = [['home'], ['tasks'], ['calendar'], ['notes'], ['learn'], ['routine'], ['money'], ['health'], ['settings'], ['search'], ['academics']];
const SIZES = [[390, 844], [360, 780]];

// Runs in the page: returns findings for the current screen.
function audit(kbPx) {
  const out = [], vis = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.pointerEvents !== 'none' && !el.closest('[hidden],[inert],#sheet:empty') && !(el.closest('details:not([open])') && !el.closest('summary')); };
  const label = el => (el.getAttribute('data-act') || el.name || el.id || el.className || el.tagName).toString().slice(0, 40) + ' "' + (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 20) + '"';
  const sel = 'button, a[href], select, textarea, input:not([type=hidden]), [data-act], [role=button], summary';
  const taps = [...document.querySelectorAll(sel)].filter(vis);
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
  const rgb = c => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; };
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
    // A little content so rows, cards and charts have something to measure.
    await p.evaluate(async () => { const c = await import('/js/core.js'); const { addPage, blk } = await import('/js/notes.js');
      c.S.tasks.push({ id: 't1', title: 'Send the case write-up', due: new Date().toISOString().slice(0, 10), time: '', repeat: '', important: true, done: false, kind: 'T', subs: [] }, { id: 't2', title: 'Read the Kroll note', due: '', time: '', repeat: '', important: false, done: false, kind: 'T', subs: [] });
      addPage({ title: 'Case approach', blocks: [blk('b', 'Ask for the goal'), blk('c', 'Practise sizing')] }); c.commit(); });
    for (const [view] of SCREENS) {
      const sub = view === 'money' || view === 'health' ? view : null, real = sub ? 'routine' : view;
      await p.evaluate(async ([v, s]) => { const c = await import('/js/core.js'); c.go(v, s ? { life: s } : undefined); if (v === 'search') { c.ui.view = 'search'; c.render(); } }, [real, sub]).catch(() => {});
      await p.waitForTimeout(600);
      const found = await p.evaluate(audit, 320);
      const key = `${view}`; const tag = `${w}x${h} ${scheme} ${motion === 'reduce' ? 'reduced' : 'motion'}`;
      table.push([key, tag, found.map(x => process.env.TAG ? tag + ' ' + x : x)]);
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
