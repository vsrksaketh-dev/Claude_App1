// A task as a row, shared by Today and Plan. Swipe right finishes it, swipe left shows Tomorrow and Delete, a tap opens its sheet,
// press and hold lifts it: let go for the menu, or carry it to a day to move it there (js/gestures.js).
import { h } from 'preact';
import { daysFromToday } from './util.js';
import { extractLinks } from './links.js';
import { Ico, Links, Meta, Tick, cx } from './kit.jsx';
import { clock, dueText } from './taskui.jsx';

export function TaskRow({ t, when = true }) {
  if (t.derived) return <li data-flip={'t:' + t.id}><div class="grow"><span class="title">{t.title}</span>{t.left ? <div class="muted">{t.left}</div> : null}</div></li>;
  const subs = t.subs || [], sd = subs.filter(s => s.d).length, n = t.due ? daysFromToday(t.due) : null, showDay = t.due && when;
  return (
    <li class={cx('sw', t.important && 'pri')} data-swipe-done="taskDone" data-drag="task" data-id={t.id} data-menu={'task:' + t.id} data-flip={'t:' + t.id}>
      <div class="sw-under"><span class="sw-done"><Ico name="check" size={20} /> Done</span>
        <span class="sw-right"><button class="sn" data-act="taskSnooze" data-id={t.id} data-s="tom"><Ico name="snooze" size={20} />Tomorrow</button><button class="dl" data-act="delTask" data-id={t.id}><Ico name="trash" size={20} />Delete</button></span></div>
      <div class="sw-row"><Tick act="taskDone" id={t.id} label={'Finish ' + t.title} />
        <div class="grow" data-act="taskEditOpen" data-id={t.id}><span class="title">{t.title}</span>
          <Meta items={[
            (showDay || t.time) && <span class={n !== null && n < 0 ? 'late' : ''}>{showDay ? dueText(t) : ''}{t.time ? (showDay ? ' ' : '') + clock(t.time) : ''}</span>,
            t.repeat && <span><Ico name="repeat" size={14} /> {t.repeat}</span>,
            subs.length > 0 && `${sd} of ${subs.length} steps`,
            t.kind && t.kind !== 'Task' && t.kind,
            t.note && <span class="tnote">{t.note}</span>,
          ]} /></div>
        <Links links={extractLinks(t.link || '')} />{t.important ? <span class="pflag" title="Priority"><Ico name="flag" size={18} /></span> : null}</div>
    </li>
  );
}
export const DoneRow = ({ t }) => <li class="done" data-flip={'t:' + t.id}><div class="sw-row"><Tick act="taskUndo" id={t.id} on label={'Reopen ' + t.title} /><div class="grow"><span class="title">{t.title}</span></div><button class="ghost danger x" data-act="delTask" data-id={t.id} aria-label="Delete task"><Ico name="close" size={18} /></button></div></li>;
