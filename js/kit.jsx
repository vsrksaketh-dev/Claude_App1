// The component kit every screen is built from (docs/design/SPEC.md). Plain Preact components that render real elements with the
// app's data-act / data-nav / data-form / data-bind hooks, so taps go through js/main.js as before.
import { h, Fragment } from 'preact';
import { ui } from './core.js';
import { icon } from './icons.js';
import { LABEL } from './links.js';
import { today, addDays } from './util.js';

export const cx = (...a) => a.filter(Boolean).join(' ');
export const Ico = ({ name, size = 20 }) => <span class="ico" aria-hidden="true" dangerouslySetInnerHTML={{ __html: icon(name, size) }} />;
export const IconBtn = ({ name, size = 22, label, class: c, ...rest }) => <button type="button" class={cx('iconbtn', c)} aria-label={label} {...rest}><Ico name={name} size={size} /></button>;

// Screen header: the title, one line under it, and at the right any control of the screen's own, then Search and Settings.
export const Head = ({ title, sub, right, class: c, plain }) => (
  <header class={cx('top', c)}>
    <div><h1>{title}</h1>{sub ? <p class="sub">{sub}</p> : null}</div>
    <div class="top-r">{right}{plain ? null : <Fragment>
      <button class="srch" data-nav="search" aria-label="Search everything"><Ico name="search" size={22} /></button>
      <button class="me" data-nav="settings" aria-label="Settings and more"><Ico name="more" size={22} /></button></Fragment>}</div>
  </header>
);

// A section sits straight on the page: a title in display type, an optional count and one action, then its content.
export const Section = ({ title, count, action, class: c, children, late, ...rest }) => (
  <section class={cx('card', c)} {...rest}>
    {title || action ? <div class="sec-h"><h2 class={late ? 'late' : ''}>{title}{count !== undefined && count !== null && count !== '' ? <Fragment> <span class="cnt">{count}</span></Fragment> : null}</h2>{action}</div> : null}
    {children}
  </section>
);

export const subOf = (group, items) => (items.some(i => i[0] === ui.sub[group]) ? ui.sub[group] : items[0][0]);
// The switch at the top of a screen (which part of the screen), and the quieter filter row under it.
export const Tabs = ({ group, items, label }) => { const cur = subOf(group, items); return (
  <div class="tabs" role="tablist" aria-label={label}>{items.map(([id, l]) => <button key={id} role="tab" aria-selected={cur === id} class={cur === id ? 'on' : ''} data-act="sub" data-group={group} data-id={id}>{l}</button>)}</div>); };
export const Filters = ({ items, cur, act, group, label }) => (
  <div class="seg pills" role="tablist" aria-label={label}>{items.map(([id, l, n]) => <button key={id} role="tab" aria-selected={cur === id} class={cur === id ? 'on' : ''} data-act={act} data-group={group} data-id={id}>{l}{n !== undefined ? <Fragment> <i class="cnt">{n}</i></Fragment> : null}</button>)}</div>);
export const PlanSwitch = () => (
  <div class="seg plan-switch" role="tablist" aria-label="Plan">{[['tasks', 'Tasks'], ['calendar', 'Calendar']].map(([v, l]) => <button key={v} role="tab" aria-selected={ui.view === v} class={ui.view === v ? 'on' : ''} data-nav={v}>{l}</button>)}</div>);

export const Tick = ({ act, id, on, label, ...rest }) => <input type="checkbox" class="tick" data-act={act} data-id={id} checked={!!on} aria-label={label} {...rest} />;
export const Empty = ({ children }) => <p class="muted empty">{children}</p>;
// Quiet details under a title: separate pieces with space between them, never joined with dots.
export const Meta = ({ items }) => { const l = items.filter(Boolean); return l.length ? <div class="tmeta">{l.map((x, i) => <span key={i}>{x}</span>)}</div> : null; };

const LINK_ICON = { meet: 'video', doc: 'file', form: 'form', mail: 'mail', link: 'link' };
export const Links = ({ links }) => (links && links.length ? <span class="lks">{links.map(l => <a key={l.url} class={`lk lk-${l.kind}`} href={l.url} target="_blank" rel="noopener noreferrer"><Ico name={LINK_ICON[l.kind] || 'link'} size={17} />{LABEL[l.kind] || 'Open'}</a>)}</span> : null);

export const Field = ({ label, children, ...rest }) => <label>{label}{children || <input {...rest} />}</label>;

// ---- charts: shapes carry the numbers ----
// Columns, one per day, with the weekday letter under each. `best` marks the full height; the last column is today.
export const Columns = ({ days, max, unit = '', fmt = n => n + unit, label }) => { const top = max || Math.max(1, ...days.map(d => d.n)); return (
  <div class="columns" role="img" aria-label={`${label}: ${days.map(d => fmt(d.n)).join(', ')}`}>{days.map((d, i) => (
    <div key={d.k} class={i === days.length - 1 ? 'now' : ''} title={fmt(d.n)}><i style={{ height: d.n ? Math.max(6, Math.round(Math.min(1, d.n / top) * 100)) + '%' : '0' }} /><span>{new Date(d.k + 'T12:00').toLocaleDateString('en-IN', { weekday: 'narrow' })}</span></div>))}</div>); };
export const lastSeven = f => { const t = today(); return Array.from({ length: 7 }, (_, i) => { const k = addDays(t, i - 6); return { k, n: f(k) || 0 }; }); };
// One bar split by share, each part in its own colour.
export const Split = ({ parts, label }) => <div class="split" role="img" aria-label={label}>{parts.filter(p => p.n > 0).map(p => <i key={p.id} style={{ flexGrow: p.n, background: p.color }} />)}</div>;
