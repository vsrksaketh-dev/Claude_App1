// Two small things any module may use: a tick under the finger, and a message above the bottom bar. Components are in js/kit.jsx.
import { commit } from './core.js';
import { esc } from './util.js';

// A short tick under the finger (the phone's haptics in the Android app, the vibrator elsewhere). Quiet when unavailable.
export function buzz(kind = 'light') {
  try {
    const hp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics;
    if (hp && hp.impact) hp.impact({ style: kind === 'medium' ? 'MEDIUM' : 'LIGHT' }); else if (navigator.vibrate) navigator.vibrate(kind === 'medium' ? 14 : 8);
  } catch { /* no haptics here */ }
}
// A short message above the bottom bar, with an optional Undo. It is plain DOM, so it survives the screen being redrawn.
let toastTimer;
export function toast(text, undo) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.innerHTML = `<span>${esc(text)}</span>${undo ? '<button class="ghost" type="button">Undo</button>' : ''}`;
  const b = el.querySelector('button');
  if (b) b.onclick = () => { undo(); el.classList.remove('on'); commit(); };
  el.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 6000);
}
