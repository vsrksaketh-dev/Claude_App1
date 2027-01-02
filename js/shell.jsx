// The app shell, drawn with Preact: the screen, the bottom bar, the round add button and the sheet.
// Screens return Preact trees (js/views). The few HTML strings left (menus, the add sheet) are merged in place (morph.js), so a tap or the
// minute timer changes only what differs and never resets scroll, focus or the caret. Everything that floats sits on one layer
// scale (css/ui.css, --z-*) and keeps clear of the keyboard and the phone's safe areas (--kb, env(safe-area-inset-*)).
import { h, render, Component, Fragment } from 'preact';
import { app, ui } from './core.js';
import { icon } from './icons.js';
import { morphHTML } from './morph.js';

export const TABS = [
  { id: 'home', label: 'Today', icon: 'home', views: ['home'] },
  { id: 'plan', label: 'Plan', icon: 'tasks', views: ['tasks', 'calendar'] },
  { id: 'notes', label: 'Notes', icon: 'notes', views: ['notes'] },
  { id: 'learn', label: 'Learn', icon: 'learn', views: ['learn'] },
  { id: 'life', label: 'Life', icon: 'life', views: ['routine'] },
];
export const tabOf = view => (TABS.find(t => t.views.includes(view)) || {}).id || '';

// A box whose inside is HTML from a screen file. Preact owns the box; morph.js keeps the inside current.
class Host extends Component {
  componentDidMount() { morphHTML(this.base, this.props.html); }
  componentDidUpdate() { morphHTML(this.base, this.props.html); }
  shouldComponentUpdate() { return true; }
  render({ tag, html, ...rest }) { return h(tag, rest); }
}

const Svg = ({ name, size }) => h('span', { class: 'ico', 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: icon(name, size) } });

function App({ s }) {
  const tab = tabOf(s.view);
  return (
    <Fragment>
      {typeof s.html === 'string'
        ? <Host key="html" tag="main" id="view" class={s.enter ? 'enter' : ''} aria-live="polite" html={s.html} />
        : <main key={'v-' + s.view} id="view" class={s.enter ? 'enter' : ''} aria-live="polite">{s.html}</main>}
      <nav id="nav" aria-label="Sections">
        {TABS.map(t => (
          <button key={t.id} data-nav={t.id} class={t.id === tab ? 'on' : ''} aria-label={t.label} aria-current={t.id === tab ? 'page' : undefined}>
            <Svg name={t.icon} size={22} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      <button class="fab" data-act="capture" aria-label="Add a task or note" hidden={!!s.sheet || s.view === 'settings' || s.view === 'search'}><Svg name="plus" size={26} /></button>
      <div id="sheet">
        {s.sheet ? (
          <Fragment>
            <div class="scrim" data-act="sheetClose" aria-hidden="true" />
            <div class="sheet" role="dialog" aria-modal="true">
              <div class="grab" />
              {typeof s.sheet === 'string' ? <Host key="html" tag="div" class="sheet-body" html={s.sheet} /> : <div key="tree" class="sheet-body">{s.sheet}</div>}
            </div>
          </Fragment>
        ) : null}
      </div>
    </Fragment>
  );
}

// Keyboard: --kb is how much of the bottom the keyboard covers (0 when the web view already resizes itself). While it is up
// the bottom bar and the add button get out of the way, so nothing sits on top of what is being typed.
function watchKeyboard() {
  const root = document.documentElement, vv = window.visualViewport;
  const set = kb => { root.style.setProperty('--kb', kb + 'px'); document.body.classList.toggle('kb-open', kb > 80 || app.kbOpen); };
  const measure = () => set(vv ? Math.max(0, Math.round(root.clientHeight - vv.height - vv.offsetTop)) : 0);
  if (vv) { vv.addEventListener('resize', measure); vv.addEventListener('scroll', measure); }
  const base = window.innerHeight;
  window.addEventListener('resize', () => { app.kbOpen = window.innerHeight < base - 120; measure(); });
  const kb = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Keyboard;
  if (kb && kb.addListener) {
    kb.addListener('keyboardWillShow', () => { app.kbOpen = true; measure(); });
    kb.addListener('keyboardWillHide', () => { app.kbOpen = false; measure(); });
  }
  // Only when the keyboard is really up: bring the field being typed in into view, above the keyboard.
  document.addEventListener('focusin', e => { if (e.target.matches('input, textarea, [contenteditable]')) setTimeout(() => { if (document.body.classList.contains('kb-open') && e.target.scrollIntoView) e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 300); });
}

export function mount(root) {
  app.paint = s => render(h(App, { s }), root);
  watchKeyboard();
}
