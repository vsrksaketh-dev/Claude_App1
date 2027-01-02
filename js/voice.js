// Voice add. In the Android app the phone's own speech dialog is used (VoicePlugin.java); in a browser the Web Speech API, where there is one.
// What is heard goes through the same plain-words parser as typing (js/nlp.js), so "submit the report friday 5pm important" sets date, time and priority.
import { S, app, ui } from './core.js';
import { uid } from './util.js';
import { parseQuick, describe } from './nlp.js';
import { quickNote } from './notes.js';
import { toast } from './ui.js';

export async function hear() {
  const P = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Voice;
  if (P && P.listen) { const r = await P.listen({ prompt: 'Say your task' }); return String((r && r.text) || '').trim(); }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SR) return new Promise(res => { const r = new SR(); r.lang = 'en-IN'; r.onresult = e => res(String(e.results[0][0].transcript || '').trim()); r.onerror = () => res(''); r.onend = () => res(''); try { r.start(); } catch { res(''); } });
  throw new Error('Voice needs the Android app.');
}
// One tap, speak, done: the words become a task (or a note when they start with "note") and a message shows what was understood, with Undo.
export async function voiceAdd(commit) {
  let text = '';
  try { text = await hear(); } catch (e) { toast(e.message || 'Voice is not available here.'); return; }
  if (!text) { toast('I did not catch that. Try again.'); return; }
  const m = text.match(/^note[,:]?\s+(.*)$/i);
  if (m && m[1]) { const pg = quickNote(m[1]); toast('Note saved', () => { S.pages = S.pages.filter(x => x !== pg); }); commit(); return; }
  // Spoken priority words stand in for the "!" that typing uses.
  const p = parseQuick(text.replace(/\b(high priority|top priority|important|urgent)\b[.,]?/gi, ' ! ').replace(/\s+/g, ' ').trim());
  if (!p.title) { toast('I did not catch that. Try again.'); return; }
  const t = { id: uid(), title: p.title, due: p.due, time: p.time, repeat: p.repeat, important: p.important, done: false, kind: 'Task' };
  S.tasks.push(t);
  const d = describe(p);
  toast(`Added: ${p.title}${d ? ' (' + d + ')' : ''}`, () => { S.tasks = S.tasks.filter(x => x !== t); });
  commit();
}
