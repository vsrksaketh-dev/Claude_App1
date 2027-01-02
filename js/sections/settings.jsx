// Settings: appearance, backup, calendar, reminders, app lock and the rest, as groups that are all open, with jump links at the top.
import { h, Fragment } from 'preact';
import { S, ui, register, commit } from '../core.js';
import { today } from '../util.js';
import { exportJSON, importJSON, reset, SCHEMA } from '../store.js';
import { saveBackup, isNative, notifyPermission, notifyTest, listAutoBackups, readAutoBackup } from '../native.js';
import { refreshReminders } from '../reminders-run.js';
import { readLog, clearLog, logText, VERSION } from '../log.js';
import { pushNow } from '../widgets.js';
import { pageMd } from '../markdown.js';
import { pageTitle } from '../notes.js';
import { toast } from '../ui.js';
import { lockInfo, setPin, setAfter, clearPin, validPin, lockNow } from '../lock.js';
import { ZONES, CURRENCIES, DEFAULT_PLACE, findPlace, addClock, refreshGlance } from '../glance.js';
import { importNotes } from '../importers.js';
import { getLink, setLink, syncNow, syncStatus } from '../sync.js';
import { getSources, addSource, removeSource, syncAll, getHidden, setHidden } from '../calendar.js';

import { Head, Section, Field, IconBtn, Meta } from '../kit.jsx';

const THEMES = [['light', 'Light'], ['dark', 'Dark'], ['system', 'Match phone']];
const AFTER = [[0, 'Every time'], [60, '1 minute'], [300, '5 minutes'], [1800, '30 minutes']];
const NUDGES = [['briefing', 'Morning briefing with your classes and tasks', true], ['wrap', 'Evening wrap-up with what is next', true], ['comeback', 'A gentle hello after two or five days away', true], ['taskTimes', 'Task reminders at the time set on a task', true], ['habits', 'Habit nudges at the times set in Routine', true], ['weekly', 'Weekly review on Sunday evening', true], ['backup', 'Remind me to back up when it has been a while', true], ['deadlines', 'Deadlines: the day before, the day of, and 3 hours before an application closes', false], ['events', 'Calendar events, 15 minutes before', false]];

const short = k => new Date(k.slice(0, 10) + 'T12:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const ago = at => Math.max(0, Math.round((Date.now() - at) / 6e4));
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const calm = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

const Group = ({ id, title, state, children }) => <Section id={'set-' + id} title={title} action={state ? <span class="set-state muted">{state}</span> : null}>{children}</Section>;
const Help = ({ title, children }) => <details class="fold"><summary>{title}</summary><div class="set-help muted">{children}</div></details>;
const Check = ({ name, on, children }) => <label class="check"><input type="checkbox" name={name} defaultChecked={on} /><span>{children}</span></label>;
const PinField = ({ label, name }) => <Field label={label} name={name} type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" required autocomplete="off" />;

function render() {
  const native = isNative(), lock = lockInfo(), link = getLink(), sources = getSources(), log = readLog(), R = S.reminders;
  const place = (S.place || DEFAULT_PLACE).name, clocks = S.clocks || [], pages = S.pages.filter(p => !p.trashed).length;
  const after = (AFTER.find(a => a[0] === lock.after) || [])[1];
  const jumps = [['data', 'Your data'], ['calendar', 'Calendar'], ['nudges', 'Nudges'], ['lock', 'App lock'], ['notes', 'Notes files'], ['weather', 'Weather'], ['sync', 'Sheet sync'], ['profile', 'Profile'], ['habits', 'Habits'], ['widgets', 'Widgets'], ...(native ? [['auto', 'Auto backups']] : []), ['log', 'Problem log']];
  return (
    <div class="v-settings stackv">
      <Head title="Settings" plain right={<button class="ghost" data-nav="home">Done</button>} />
      <div class="seg pills" role="group" aria-label="Jump to">{jumps.map(([id, l]) => <button type="button" key={id} data-act="setJump" data-id={id}>{l}</button>)}</div>

      <Group id="theme" title="Theme">
        <div class="seg" role="group" aria-label="Theme">{THEMES.map(([k, l]) => <button key={k} class={(S.theme || 'system') === k ? 'on' : ''} data-act="theme" data-id={k}>{l}</button>)}</div>
      </Group>

      <Group id="data" title="Your data" state={S.meta.lastBackup ? 'Last backup ' + short(S.meta.lastBackup) : 'Never backed up'}>
        <p class="muted">Everything stays on this device.</p>
        <div class="row"><button class="primary" data-act="export">Export backup</button><button data-act="import">Import backup</button><button class="ghost danger" data-act="wipe">Erase everything</button></div>
      </Group>

      <Group id="calendar" title="Google Calendar" state={sources.length ? count(sources.length, 'calendar') : 'Not connected'}>
        {sources.length ? <Fragment>
          <ul class="list">{sources.map(s => <li key={s.id}><div class="grow"><span class="title">{s.name}</span><div class="muted">{s.error ? s.error : s.at ? `${s.count} events synced ${ago(s.at)} min ago` : 'Not synced yet'}</div></div><button class="ghost danger" data-act="calRemove" data-id={s.id}>Remove</button></li>)}</ul>
          <div class="row"><button class="tonal" data-act="calSync">Sync now</button></div></Fragment> : null}
        <form data-form="calAdd" class="inline"><Field label="Name" name="name" placeholder="Personal, College" /><Field label="Secret iCal address" name="url" type="url" required placeholder="https://calendar.google.com/calendar/ical/..." /><button class="primary">Connect</button></form>
        <form data-form="calHide" class="inline"><label class="wide">Hide events containing<input name="words" defaultValue={getHidden()} placeholder="Optional, comma separated" /></label><button>Save</button></form>
        <Help title="How to find the address">
          <ol><li>Open calendar.google.com in a browser.</li><li>Open Settings, then pick the calendar under "Settings for my calendars".</li><li>Choose "Integrate calendar" and copy "Secret address in iCal format".</li></ol>
          <p>Repeat for each calendar. Anyone with the address can read that calendar, so keep it private. It stays on this phone, is left out of backups, and can be reset on the same Google screen.</p>
          <p>An event titled "Action: ..." or "Due: ..." shows on Today as needing attention. Hidden words match the title, description or location.</p>
        </Help>
      </Group>

      <Group id="nudges" title="Nudges" state={R.on ? `On, ${R.morning} and ${R.evening}` : 'Off'}>
        {native ? null : <p class="muted">Nudges work only in the Android app.</p>}
        <form data-form="reminders" class="stackf">
          <Check name="on" on={!!R.on}><b>Turn nudges on</b></Check>
          <div class="inline"><Field label="Morning briefing" name="morning" type="time" defaultValue={R.morning} /><Field label="Evening wrap-up" name="evening" type="time" defaultValue={R.evening} /></div>
          <div>{NUDGES.map(([k, l, byDefault]) => <Check key={k} name={k} on={byDefault ? R[k] !== false : !!R[k]}>{l}</Check>)}</div>
          <div class="row"><button class="primary">Save nudges</button>{native ? <button type="button" data-act="nudgeTest">Send a test nudge</button> : null}</div>
        </form>
        {native ? <Help title="A test nudge does not arrive"><p>Allow notifications for Daily Driver in Android settings, and set its battery to Unrestricted.</p></Help> : null}
      </Group>

      <Group id="lock" title="App lock" state={lock.on ? (lock.after ? `On, asks after ${after}` : 'On, asks every time') : 'Off'}>
        {lock.on ? <Fragment>
          <label>Ask again after<select data-bind="lockAfter" aria-label="Ask for the PIN again after">{AFTER.map(([s, l]) => <option key={s} value={s} selected={lock.after === s}>{l}</option>)}</select></label>
          <div class="row"><button class="tonal" data-act="lockTest">Lock now</button><button class="ghost danger" data-act="lockOff">Turn off</button></div></Fragment>
          : <p class="muted">A PIN hides the screen. It does not encrypt your notes, and widgets still show their contents.</p>}
        <form data-form="lockSet" class="syncbox"><PinField label={lock.on ? 'New PIN (4 to 8 digits)' : 'PIN (4 to 8 digits)'} name="pin" /><PinField label="Again" name="again" /><div class="row"><button class="primary">{lock.on ? 'Change PIN' : 'Turn on'}</button></div></form>
      </Group>

      <Group id="notes" title="Notes files" state={count(pages, 'page')}>
        <p class="muted">Markdown opens in Obsidian, Notion and most editors. Imports land in the Inbox.</p>
        <div class="row"><button class="tonal" data-act="notesExport">Export all notes</button><label class="attach tonal-label"><input type="file" data-bind="mdImport" accept=".md,.markdown,.txt,.json,.zip,text/markdown,text/plain,application/zip,application/json" multiple hidden /><span>Import notes</span></label></div>
      </Group>

      <Group id="weather" title="Weather and clocks" state={S.showGlance === false ? 'Off' : place}>
        <label class="check"><input type="checkbox" data-act="glanceToggle" checked={S.showGlance !== false} /><span>Show weather and clocks on Today</span></label>
        <form data-form="placeSave" class="syncbox"><label>City for the weather<input key={place} name="city" defaultValue={place} placeholder="Goa" /></label><div class="row"><button class="primary">Find</button></div></form>
        {clocks.length ? <ul class="list">{clocks.map(k => <li key={k.id}><div class="grow"><span class="title">{k.name}</span><div class="muted">{k.tz}</div></div><IconBtn name="close" data-act="clockDel" data-id={k.id} label={`Remove ${k.name}`} /></li>)}</ul> : <p class="muted">Add up to four places to see their time on Today.</p>}
        <form data-form="clockAdd" class="syncbox"><div class="inline"><Field label="Name" name="name" placeholder="Sister, Brazil" maxlength="30" required /><label>Place<select name="tz">{ZONES.map(([z, l]) => <option key={z} value={z}>{l}</option>)}</select></label></div><button class="tonal">Add a clock</button></form>
        <form data-form="currencySave" class="syncbox"><label>Show the rupee rate for<select name="cur">{CURRENCIES.map(([c, l]) => <option key={c} value={c} selected={(S.watchCurrency || 'BRL') === c}>{l}</option>)}</select></label><button class="tonal">Save</button></form>
      </Group>

      <Group id="sync" title="Sheet sync" state={link ? (syncStatus.error ? 'Failed' : 'On') : 'Off'}>
        <p class="muted">Share tasks, spends and who owes whom with your own Google Sheet. Health stays on this phone.</p>
        <form key={link ? link.url : 'off'} data-form="syncSave" class="syncbox">
          <Field label="Link (web app URL)" name="url" type="url" defaultValue={(link || {}).url || ''} placeholder="https://script.google.com/macros/s/..." />
          <Field label="Key" name="key" type="password" defaultValue={(link || {}).key || ''} placeholder="The SYNC_KEY you set" />
          <label class="check"><input type="checkbox" name="notes" defaultChecked={!!(link && link.notes)} /><span>Also keep a Markdown copy of each page in my Drive</span></label>
          <div class="row"><button class="primary">{link ? 'Save' : 'Turn on'}</button>{link ? <Fragment><button type="button" class="tonal" data-act="syncNow">Sync now</button><button type="button" class="ghost danger" data-act="syncOff">Turn off</button></Fragment> : null}</div>
          {syncStatus.error || link ? <p class="muted">{syncStatus.error ? syncStatus.error : syncStatus.at ? `Synced ${Math.max(1, ago(syncStatus.at))} min ago.` : 'Not synced yet.'}</p> : null}
        </form>
        <Help title="How to set it up"><p>Set up the link once with docs/sync/Code.gs. It stays on this phone and is never in backups.</p></Help>
      </Group>

      <Group id="profile" title="Profile" state={S.profile.name}>
        <form data-form="profile" class="inline">
          <Field label="Your name" name="name" defaultValue={S.profile.name} /><Field label="Roll number" name="roll" defaultValue={S.profile.roll} />
          <Field label="Starting at (optional)" name="company" defaultValue={S.profile.company} placeholder="Deloitte" /><Field label="Start date (optional)" name="joining" type="date" defaultValue={S.profile.joining} />
          <button>Save</button>
        </form>
        <p class="muted">A start date adds a countdown to Today.</p>
      </Group>

      <Group id="habits" title="Habits">
        <button class="row-btn" data-nav="routine">Open Routine</button>
        <p class="muted">Weekly goals, counters, workout types and nudges.</p>
      </Group>

      <Group id="widgets" title="Home screen widgets" state={native ? '' : 'Android app only'}>
        <p class="muted">Touch and hold an empty spot on the home screen, tap Widgets, then find Daily Driver.</p>
        <div class="row"><button class="tonal" data-act="widgetsNow">Update widgets now</button></div>
        <Help title="About the widgets">
          <p>There are eleven: Overview, Schedule, Tasks, News, Calendar, Habits, Next up, Quick add, Problem of the day, Deadlines and Notes.</p>
          <p>News and calendar widgets refresh by themselves about every half hour. For that, your calendar addresses are also kept in this app's private storage on the phone. Tasks and habits show what the app last sent.</p>
          <p>If widgets stop refreshing: Android settings, Apps, Daily Driver, Battery, then Unrestricted. On OnePlus also allow Auto-launch.</p>
        </Help>
      </Group>

      {native ? <Group id="auto" title="Automatic backups" state={S.meta.autoAt ? 'Last one ' + short(S.meta.autoAt) : 'None yet'}>
        <p class="muted">One a day, kept on this phone. The last seven are kept.</p>
        {ui.sub.autoList ? (ui.sub.autoList.length ? <Fragment><ul class="list">{ui.sub.autoList.map(n => <li key={n}><span class="grow title">{n.slice(3, 13)}</span><button class="ghost" data-act="autoRestore" data-id={n}>{ui.sub.autoConfirm === n ? 'Tap again to restore' : 'Restore'}</button></li>)}</ul><p class="muted">Restoring replaces what is on the phone with that day's copy.</p></Fragment> : <p class="muted">No automatic backups yet.</p>) : <div class="row"><button data-act="autoShow">Show backups</button></div>}
      </Group> : null}

      <Group id="log" title="Problem log" state={log.length ? count(log.length, 'problem') : 'No problems'}>
        {log.length ? <Fragment>
          <p class="muted">Share it with Claude to get these fixed.</p>
          <pre class="log">{log.slice(-5).reverse().map(x => `${x.at.slice(5, 16).replace('T', ' ')} ${x.where ? x.where + ': ' : ''}${x.msg}`).join('\n')}</pre>
          <div class="row"><button class="primary" data-act="logShare">Share the log</button><button class="ghost" data-act="logClear">Clear</button></div></Fragment>
          : <p class="muted">Anything that goes wrong is noted here.</p>}
      </Group>

      <Meta items={['Daily Driver ' + VERSION, 'data format v' + SCHEMA]} />
    </div>
  );
}

register({
  id: 'settings', label: 'Settings', render,
  actions: {
    setJump: d => { document.getElementById('set-' + d.id)?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' }); },
    notesExport: () => {
      const pages = S.pages.filter(p => !p.trashed); if (!pages.length) { alert('There are no notes to export yet.'); return; }
      const bn = id => (S.books.find(b => b.id === id) || {}).name || 'Inbox';
      saveBackup(`daily-driver-notes-${today()}.md`, pages.map(p => pageMd(p, pageTitle(p), bn(p.bookId))).join('\n---\n\n'), 'text/markdown').catch(() => alert('Could not export the notes.'));
    },
    lockOff: () => { if (confirm('Turn the app lock off?')) clearPin(); },
    lockTest: () => { lockNow(); },
    glanceToggle: () => { S.showGlance = S.showGlance === false; },
    clockDel: d => { S.clocks = (S.clocks || []).filter(k => k.id !== d.id); },
    syncNow: () => { syncNow().then(() => commit()); },
    syncOff: () => { setLink('', ''); },
    theme: d => { S.theme = d.id; },
    widgetsNow: () => { pushNow(); },
    nudgeTest: () => { notifyTest().then(ok => alert(ok ? 'A test nudge will arrive in a few seconds.' : 'Notifications are blocked. Allow them for Daily Driver in Android settings.')); },
    calSync: () => { syncAll(true).then(() => commit()); },
    calRemove: d => { removeSource(d.id); refreshReminders(); },
    export: () => {
      saveBackup(`daily-driver-${today()}.json`, exportJSON())
        .then(() => { S.meta.lastBackup = today(); commit(); })
        .catch(() => alert('Could not export the backup.'));
    },
    logShare: () => { const t = `Daily Driver ${VERSION} problem log\n\n${logText()}`; saveBackup(`daily-driver-log-${today()}.txt`, t).catch(() => { navigator.clipboard?.writeText(t); }); },
    logClear: () => { clearLog(); },
    autoShow: () => { listAutoBackups().then(l => { ui.sub.autoList = l; commit(); }); },
    autoRestore: d => { if (ui.sub.autoConfirm !== d.id) { ui.sub.autoConfirm = d.id; return; } readAutoBackup(d.id).then(t => { importJSON(t); location.reload(); }).catch(() => alert('That backup could not be read.')); },
    import: () => {
      const i = document.createElement('input'); i.type = 'file'; i.accept = 'application/json';
      i.onchange = async () => { try { importJSON(await i.files[0].text()); location.reload(); } catch { alert('That file is not a valid backup.'); } };
      i.click();
    },
    wipe: () => { if (confirm('Erase all data on this device? Export a backup first.')) { reset(); location.reload(); } },
  },
  inputs: {
    lockAfter: el => setAfter(el.value),
    mdImport: el => {
      const files = [...el.files]; if (!files.length) return;
      Promise.allSettled(files.map(importNotes)).then(r => {
        const n = r.reduce((a, x) => a + (x.value || 0), 0), bad = r.filter(x => x.status === 'rejected').length;
        el.value = ''; toast(n ? `${n} note${n === 1 ? '' : 's'} brought in${bad ? `, ${bad} file${bad === 1 ? '' : 's'} could not be read` : ''}` : bad ? 'That file could not be read' : 'No notes in there'); commit();
      });
    },
  },
  forms: {
    lockSet: (f, form) => { form?.reset(); if (f.pin !== f.again) { alert('The two PINs are different.'); return; } if (!validPin(f.pin)) { alert('Use 4 to 8 digits.'); return; } setPin(f.pin, lockInfo().after).then(() => commit()); },
    placeSave: f => { const n = String(f.city || '').trim(); if (!n) return; findPlace(n).then(p => { if (p) { S.place = p; refreshGlance(true).then(() => commit()); } else alert('I could not find that place.'); commit(); }).catch(() => alert('Could not look that up. Check your connection.')); },
    clockAdd: (f, form) => { addClock(String(f.name || '').trim(), f.tz); form?.reset(); },
    currencySave: f => { S.watchCurrency = f.cur || 'BRL'; refreshGlance(true).then(() => commit()); },
    syncSave: f => { setLink(f.url, f.key, !!f.notes); if (getLink()) syncNow().then(() => commit()); },
    calHide: f => { setHidden(f.words); },
    calAdd: (f, form) => {
      try { addSource(f.name, f.url); } catch (e) { alert(e.message); return; }
      form?.reset();
      syncAll(true).then(() => commit());
    },
    profile: f => { S.profile.name = f.name.trim(); S.profile.roll = f.roll.trim(); S.profile.company = (f.company || '').trim(); S.profile.joining = f.joining || ''; },
    reminders: f => {
      S.reminders = { on: !!f.on, morning: f.morning || '07:30', evening: f.evening || '21:00', briefing: !!f.briefing, wrap: !!f.wrap, comeback: !!f.comeback, weekly: !!f.weekly, habits: !!f.habits, taskTimes: !!f.taskTimes, backup: !!f.backup, deadlines: !!f.deadlines, cards: false, events: !!f.events };
      if (S.reminders.on && isNative()) notifyPermission().then(ok => { if (!ok) alert('Notifications are blocked. Allow them for Daily Driver in Android settings.'); });
      refreshReminders();
    },
  },
});
