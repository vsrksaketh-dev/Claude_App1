// Touch gestures: swipe a row right to finish it, left to reveal Snooze and Delete; press and hold anything with data-menu
// for its menu (a sheet of actions). Rows opt in with markup only:
//   <li class="sw" data-swipe-done="taskDone" data-id="..."><div class="sw-under">...</div><div class="sw-row">...</div></li>
//   <li data-menu="task:<id>">...</li>     menus come from app.menus.task(id) -> [{ label, icon, act, data, danger }]
//   <li data-drag="task" data-id="...">    press and hold lifts the row: let go for its menu, or carry it to a day. A dock with the
//                                          next seven days rises within thumb reach; anything with data-drop-day takes a drop too.
import { app, ui, commit, render } from './core.js';
import { buzz } from './ui.js';
import { today, addDays, esc } from './util.js';

let sx = 0, sy = 0, row = null, li = null, dx = 0, moved = false, swallow = false, holdTimer = 0;
const closeOpen = except => document.querySelectorAll('li.sw.open').forEach(x => { if (x !== except) x.classList.remove('open'); });

document.addEventListener('pointerdown', e => {
  if (e.button !== undefined && e.button !== 0) return;
  sx = e.clientX; sy = e.clientY; dx = 0; moved = false; swallow = false;   // a gesture only ever eats the click that ends it
  row = e.target.closest('.sw-row'); li = row ? row.closest('li.sw') : null;
  if (!e.target.closest('li.sw.open')) closeOpen();
  const m = e.target.closest('[data-menu]');
  clearTimeout(holdTimer);
  if (m && !e.target.closest('input, textarea, select, a')) holdTimer = setTimeout(() => {
    if (moved) return;
    swallow = true;
    const d = m.closest('[data-drag]');
    if (d) { lift(d, m.dataset.menu); return; }
    ui.sheet = { kind: 'menu', menu: m.dataset.menu };
    buzz('medium');
    render();
  }, 480);
}, { passive: true });

// ---- carrying a row to a day ----
let held = null;   // { id, menu, el, ghost, dock, over, went }
function lift(el, menu) {
  buzz('medium');
  const ghost = document.createElement('div'); ghost.id = 'carry'; ghost.textContent = el.querySelector('.title')?.textContent || '';
  const dock = document.createElement('div'); dock.id = 'daydock'; dock.setAttribute('aria-hidden', 'true');
  dock.innerHTML = Array.from({ length: 7 }, (_, i) => { const k = addDays(today(), i), d = new Date(k + 'T12:00'); return `<div data-drop-day="${k}"><span>${esc(i === 0 ? 'Today' : d.toLocaleDateString('en-IN', { weekday: 'short' }))}</span><b>${d.getDate()}</b></div>`; }).join('');
  el.classList.add('lifted'); document.body.append(dock, ghost); document.body.classList.add('carrying');
  held = { id: el.dataset.id, menu, el, ghost, dock, over: null, went: false };
  place(sx, sy);
}
function place(x, y) { held.ghost.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -140%)`; }
function carry(e) {
  if (Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8) held.went = true;
  place(e.clientX, e.clientY);
  const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-drop-day]') || null;
  if (over !== held.over) { held.over?.classList.remove('drop'); over?.classList.add('drop'); held.over = over; if (over) buzz(); }
}
function drop(cancel) {
  const g = held; held = null;
  g.ghost.remove(); g.dock.remove(); g.el.classList.remove('lifted'); g.over?.classList.remove('drop'); document.body.classList.remove('carrying');
  if (cancel) return;
  if (g.over) { app.actions.taskMove({ id: g.id, d: g.over.dataset.dropDay }); commit(); }
  else if (!g.went) { ui.sheet = { kind: 'menu', menu: g.menu }; render(); }
}
// While a row is carried the page must not scroll under it (this listener can say no; the passive ones cannot).
document.addEventListener('touchmove', e => { if (held) e.preventDefault(); }, { passive: false });

document.addEventListener('pointermove', e => {
  if (held) { carry(e); return; }
  const mx = e.clientX - sx, my = e.clientY - sy;
  if (Math.abs(mx) > 8 || Math.abs(my) > 8) { moved = true; clearTimeout(holdTimer); }
  if (!row || !li) return;
  if (!li.classList.contains('swiping') && (Math.abs(mx) < 12 || Math.abs(mx) < Math.abs(my) * 1.3)) return;
  li.classList.add('swiping');
  dx = Math.max(-160, Math.min(150, mx + (li.classList.contains('open') ? -136 : 0)));
  row.style.transform = `translateX(${dx}px)`;
  li.querySelector('.sw-done')?.style.setProperty('opacity', dx > 0 ? Math.min(1, dx / 90) : 0);
}, { passive: true });

const end = () => {
  clearTimeout(holdTimer);
  if (!row || !li || !li.classList.contains('swiping')) { row = li = null; return; }
  swallow = true;
  const theLi = li, theRow = row;
  theLi.classList.remove('swiping'); theRow.style.transform = '';
  if (dx > 90 && theLi.dataset.swipeDone && app.actions[theLi.dataset.swipeDone]) {
    buzz();
    app.actions[theLi.dataset.swipeDone]({ id: theLi.dataset.id }, theLi);
    commit();
  } else if (dx < -60) { closeOpen(theLi); theLi.classList.add('open'); }
  else theLi.classList.remove('open');
  row = li = null;
};
document.addEventListener('pointerup', () => { if (held) { clearTimeout(holdTimer); row = li = null; drop(false); } else end(); });
document.addEventListener('pointercancel', () => { if (held) { row = li = null; drop(true); } else end(); });
// A swipe or a long press should not also count as a tap on what is under the finger.
document.addEventListener('click', e => { if (swallow) { swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);
document.addEventListener('contextmenu', e => { if (e.target.closest('[data-menu]')) e.preventDefault(); });

// The menu sheet built from app.menus.
app.sheets.menu = s => {
  const [kind, id] = String(s.menu || '').split(':');
  const items = (app.menus[kind] && app.menus[kind](id)) || [];
  if (!items.length) return '';
  const head = items.title ? `<h2>${items.title}</h2>` : '';
  return `${head}<div class="menu">${items.map(it => `<button data-act="${it.act}" data-close="1" ${Object.entries(it.data || {}).map(([k, v]) => `data-${k}="${String(v).replace(/"/g, '&quot;')}"`).join(' ')} class="${it.danger ? 'danger' : ''}">${it.icon || ''}<span>${it.label}</span></button>`).join('')}</div>`;
};
