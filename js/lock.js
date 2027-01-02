// App lock: a PIN asked for when the app opens and when it comes back after a while in the background.
// The PIN is kept only as a salted SHA-256 in its own storage key (never in S, backups or the repo). This hides the screen; it does not encrypt the data,
// and the home screen widgets still show what they always show.
const KEY = 'daily-driver-lock';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const hash = async (pin, salt) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + pin)));
export const lockInfo = () => { const l = read(); return l ? { on: true, after: l.after } : { on: false, after: 60 }; };
export const validPin = p => /^\d{4,8}$/.test(p);
export async function setPin(pin, after) {
  if (!validPin(pin)) throw new Error('Use 4 to 8 digits.');
  const salt = hex(crypto.getRandomValues(new Uint8Array(12)));
  localStorage.setItem(KEY, JSON.stringify({ salt, hash: await hash(pin, salt), after: Number(after) >= 0 ? Number(after) : 60 }));
}
export const setAfter = after => { const l = read(); if (l) { l.after = Number(after); localStorage.setItem(KEY, JSON.stringify(l)); } };
export const clearPin = () => localStorage.removeItem(KEY);
export async function checkPin(pin) { const l = read(); return !l || (await hash(pin, l.salt)) === l.hash; }

let shown = false, fails = 0, waitUntil = 0, hiddenAt = 0;
export const isLocked = () => shown;
export function lockNow() {
  if (shown || !read()) return; shown = true;
  const el = document.createElement('div'); el.id = 'lock'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Daily Driver is locked');
  el.innerHTML = `<form class="lock-box" autocomplete="off"><h1>Daily Driver</h1><p class="muted">Enter your PIN</p>
    <input name="pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="off" aria-label="PIN" required>
    <p class="lock-msg" role="alert"></p><button class="primary">Open</button></form>`;
  document.body.append(el); document.body.classList.add('locked');
  const f = el.querySelector('form'), inp = f.pin, msg = f.querySelector('.lock-msg');
  setTimeout(() => inp.focus(), 50);
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const left = Math.ceil((waitUntil - Date.now()) / 1000);
    if (left > 0) { msg.textContent = `Too many tries. Wait ${left} seconds.`; return; }
    if (await checkPin(inp.value)) { el.remove(); document.body.classList.remove('locked'); shown = false; fails = 0; return; }
    fails++; inp.value = ''; msg.textContent = 'That is not the PIN.';
    if (fails >= 5) { waitUntil = Date.now() + 30000; fails = 0; msg.textContent = 'Too many tries. Wait 30 seconds.'; }
    inp.focus();
  });
}
export function initLock() {
  lockNow();
  document.addEventListener('visibilitychange', () => {
    const l = read(); if (!l) return;
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt >= l.after * 1000) lockNow();
  });
}
