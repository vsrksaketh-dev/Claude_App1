// App shell: shared state, the view/section registry and render loop.
// Feature modules call register() with { id, label, nav, enabled, render, actions, forms, inputs }.
// A view with a numeric `nav` appears in the bottom bar (five of them); one without (Settings) is opened from a link.
// Extension points other modules can push into: app.nudgeSources, app.taskSources, app.todayCards.
import { get, save } from './store.js';
import { logProblem } from './log.js';

export const S = get();
export const ui = { view: 'home', sub: {}, sheet: null, plan: 'tasks' };   // sheet: { kind, ... } when a bottom sheet is open
export const app = {
  brief: { events: [], inbox: [] },
  news: { date: '', items: [] },   // public daily news, refreshed by the brief routine (data/news.json)
  views: {},        // screens; those with a `nav` order are in the bottom bar
  sections: {},     // feature modules that only contribute actions and forms
  actions: {},      // data-act handlers:   (dataset, element) => void
  forms: {},        // data-form handlers:  (fields, formElement) => void
  inputs: {},       // data-bind handlers:  (element) => void   (no re-render)
  nudgeSources: [], // () => string[]            lines for "Needs attention"
  taskSources: [],  // () => task[]              derived tasks shown in the matrix
  todayCards: [],   // () => html string         extra cards on Home
  after: [],        // () => void               run after every screen is drawn (notes editor: sizing and caret)
  afterCommit: null, // () => void               called after every saved change (used to refresh widgets)
  paint: null,      // (state) => void   set by shell.jsx: draws the screen, bottom bar and sheet into the page
  vtSource: null,   // the row that was tapped to open a sheet, so the sheet can grow out of it
  pop: '',          // data-flip key of the checkbox just ticked, so it can bounce after the re-render
  sheets: {},       // kind -> (ui.sheet) => html       bottom sheets (task editor, event editor, menus)
  menus: {},        // kind -> (id) => [{ label, icon, act, data, danger }]   long-press menus
};
export const $ = s => document.querySelector(s);

export function register(m) {
  (m.section ? app.sections : app.views)[m.id] = m;
  Object.assign(app.actions, m.actions || {});
  Object.assign(app.forms, m.forms || {});
  Object.assign(app.inputs, m.inputs || {});
}

export function applyTheme() {
  const r = document.documentElement;
  if (!S.theme || S.theme === 'system') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', S.theme);
  const h = new Date().getHours();
  r.setAttribute('data-part', h >= 5 && h < 11 ? 'morning' : h < 17 && h >= 11 ? 'day' : h >= 17 && h < 20 ? 'evening' : 'night');   // the colour wash follows the time of day
  if (S.glass === false) r.setAttribute('data-glass', 'off'); else r.removeAttribute('data-glass');   // glass is on unless switched off in Settings
}
let lastView = null, lastSheet = false;
const calm = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
// Rows marked data-flip glide to their new place when a list re-sorts (a ticked task sinking to the bottom, an unticked one rising).
function glide(before) {
  if (!before.size || calm()) return;
  $('#view').querySelectorAll('[data-flip]').forEach(el => {
    const old = before.get(el.dataset.flip);
    if (old === undefined || !el.animate) return;
    const dy = old - el.getBoundingClientRect().top;
    if (Math.abs(dy) > 2) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.3, 1.35, .5, 1)' });
  });
}
const FAIL = view => '<section class="card"><h2>Something went wrong on this screen</h2><p class="muted">Your data is safe. Tap below to reopen it.</p><div class="row" style="margin-top:10px"><button class="primary" data-nav="' + view + '">Reopen</button></div></section>';
// The bottom sheet's content. A sheet whose builder returns nothing closes itself.
function sheetHtml() {
  const b = ui.sheet && app.sheets[ui.sheet.kind];
  let html = '';
  try { html = b ? b(ui.sheet) : ''; } catch (e) { logProblem('sheet', e, ui.sheet && ui.sheet.kind); }
  if (!html) ui.sheet = null;
  return html;
}
// Draws the screen. The new HTML is merged into the page (see morph.js and shell.jsx), so rows that did not change are not touched:
// scroll, focus and the caret stay where they were. Moving between tabs and opening a sheet use the View Transitions API
// (a task row grows into its sheet); it is off with "reduce motion" and where the browser lacks it.
export function render() {
  applyTheme();
  let v = app.views[ui.view];
  if (!v || (v.enabled && !v.enabled())) { ui.view = 'home'; v = app.views.home; }
  if (ui.view === 'tasks' || ui.view === 'calendar') ui.plan = ui.view;
  const changedView = lastView !== null && lastView !== ui.view, opening = !!ui.sheet !== lastSheet;
  const before = new Map();
  if (lastView === ui.view) $('#view').querySelectorAll('[data-flip]').forEach(el => before.set(el.dataset.flip, el.getBoundingClientRect().top));
  const first = lastView === null;
  lastView = ui.view; lastSheet = !!ui.sheet;
  const src = app.vtSource; app.vtSource = null;
  const apply = () => {
    let html;
    const cur = app.views[ui.view] || v;
    try { html = cur.render(); } catch (e) {
      // A broken screen must never leave the app stuck: forget the tab choices and offer a way back.
      console.error(e); logProblem('screen', e, ui.view); ui.sub = {};
      html = FAIL(ui.view);
    }
    const sheet = sheetHtml();
    if (app.paint) app.paint({ view: ui.view, html, sheet, enter: changedView && !document.startViewTransition && !calm() });
    document.body.classList.toggle('sheet-open', !!sheet);
    glide(before);
    if (app.pop) { const k = app.pop; app.pop = ''; [...$('#view').querySelectorAll('[data-flip]')].find(e => e.dataset.flip === k)?.classList.add('popped'); }
    app.after.forEach(f => f());
    if (src && sheet) { src.style.viewTransitionName = ''; const sh = document.querySelector('#sheet .sheet'); if (sh) sh.style.viewTransitionName = 'vt-card'; }
  };
  if (!first && (changedView || opening) && document.startViewTransition && !calm() && !document.hidden) {
    if (src && opening && ui.sheet) src.style.viewTransitionName = 'vt-card';
    try { document.startViewTransition(apply); } catch { apply(); }
  } else apply();
}
export const commit = () => { save(); render(); if (app.afterCommit) app.afterCommit(); };
export const go = (view, sub) => { ui.sheet = null; ui.view = view === 'plan' ? ui.plan || 'tasks' : view === 'life' ? 'routine' : view; if (sub) Object.assign(ui.sub, sub); render(); window.scrollTo(0, 0); };
export const byId = (arr, id) => arr.find(x => x.id === id);
export const remove = (key, id) => { S[key] = S[key].filter(x => x.id !== id); };
