// Notes domain logic: books (notebooks), pages and blocks. No HTML here.
// A page is a title plus blocks; a block is { id, t, x, d, l }: t = p (text), h (heading), b (bullet), n (numbered), c (checkbox); d = ticked; l = indent 0-2.
import { S } from './core.js';
import { uid } from './util.js';

export const TYPES = { p: 'Text', h: 'Heading', b: 'Bullet', n: 'Number', c: 'Checklist', q: 'Quote' };
export const blk = (t = 'p', x = '', l = 0) => ({ id: uid(), t, x, d: false, l });
export const page = id => S.pages.find(p => p.id === id);
export const book = id => S.books.find(b => b.id === id);
export const bookName = id => (id && book(id)?.name) || 'Inbox';

// Notebook covers and page paper. Both are optional fields (book.color, page.paper), so older data needs no migration.
export const COVERS = ['#2F5D8A', '#1F7A6B', '#4F63B6', '#7B5AA6', '#6F7D2F', '#B83E5A', '#4B7A45', '#4C5563'];
const OLD = { '#C05A34': '#4F63B6', '#B08419': '#6F7D2F' };   // covers from before the palette dropped orange
export const bookColor = b => (b && (OLD[b.color] || b.color || COVERS[Math.max(0, S.books.indexOf(b)) % COVERS.length])) || '#5F6675';
export const PAPERS = [['blank', 'Blank'], ['lined', 'Lined'], ['grid', 'Grid'], ['dots', 'Dots']];
// Spaces group notebooks (book.space, optional). Archived pages (page.archived) leave the library but stay searchable.
export const SPACES = [['class', 'Class'], ['work', 'Work'], ['projects', 'Projects'], ['personal', 'Personal']];
const guessSpace = n => (/class|course|lecture|study|revision/i.test(n) ? 'class' : /interview|case|work|deloitte|client/i.test(n) ? 'work' : /project|idea|plan/i.test(n) ? 'projects' : 'personal');
export const spaceOf = b => b.space || guessSpace(b.name || '');
export function ensureBook(name, space) {
  let b = S.books.find(x => x.name === name);
  if (!b) { b = { id: uid(), name, at: Date.now(), color: COVERS[S.books.length % COVERS.length], ...(space ? { space } : {}) }; S.books.push(b); }
  return b;
}
export function addPage({ title = '', bookId = '', blocks, ...rest } = {}) {
  const now = Date.now();
  const p = { id: uid(), title, bookId, blocks: blocks && blocks.length ? blocks : [blk()], pinned: false, at: now, upd: now, ...rest };
  S.pages.push(p);
  return p;
}
// Plain text in, a page out: "- item" becomes a bullet, "[ ] item" a checkbox, "# text" a heading. The first line is the title.
export function blocksFromText(text) {
  return String(text || '').split('\n').map(line => {
    let m;
    if ((m = line.match(/^\s*\[( |x|X)?\]\s+(.*)$/))) { const b = blk('c', m[2]); b.d = /x/i.test(m[1] || ''); return b; }
    if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) return blk('b', m[1]);
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) return blk('n', m[1]);
    if ((m = line.match(/^#+\s+(.*)$/))) return blk('h', m[1]);
    return blk('p', line);
  });
}
// A quick jot: a short first line becomes the title; a long one stays whole in the page (the list shows its start), so nothing is cut off.
export function quickNote(text, extra = {}) {
  const lines = String(text || '').split('\n').filter(l => l.trim());
  if (!lines.length) return null;
  const first = lines[0].replace(/^Talking point:\s*/, '');
  if (first.length <= 80) return addPage({ title: first, blocks: lines.length > 1 ? blocksFromText(lines.slice(1).join('\n')) : [blk()], ...extra });
  return addPage({ title: '', blocks: blocksFromText(lines.join('\n')), ...extra });
}
export const pageText = p => [p.title, ...p.blocks.map(b => ({ b: '- ', c: b.d ? '[x] ' : '[ ] ', h: '# ', q: '> ' }[b.t] || '') + b.x)].filter(x => x !== '').join('\n');
export const pageTitle = p => (p.title || '').trim() || (p.blocks.find(b => b.x.trim())?.x.trim()) || 'Untitled';
export const pagePreview = p => p.blocks.filter(b => b.x.trim()).slice(p.title.trim() ? 0 : 1, p.title.trim() ? 2 : 3).map(b => b.x.trim()).join(', ');
export const checkProgress = p => { const c = p.blocks.filter(b => b.t === 'c'); return c.length ? { done: c.filter(b => b.d).length, total: c.length } : null; };
export const wordCount = p => (pageText(p).match(/\S+/g) || []).length;
// Turn each unticked checklist line into a task, once.
export function checklistToTasks(p) {
  let n = 0;
  p.blocks.filter(b => b.t === 'c' && !b.d && b.x.trim()).forEach(b => {
    if (!S.tasks.some(t => !t.done && t.title === b.x.trim())) { S.tasks.push({ id: uid(), title: b.x.trim().slice(0, 140), due: '', important: false, done: false, kind: 'Task' }); n++; }
  });
  return n;
}

// Templates: each starts a page with headings and empty lines to fill in.
export const TEMPLATES = [
  ['class', 'Class', 'Class: ', [['h', 'Key ideas'], ['b', ''], ['h', 'Questions'], ['b', ''], ['h', 'To do'], ['c', '']]],
  ['meeting', 'Meeting', 'Meeting: ', [['h', 'Who and why'], ['p', ''], ['h', 'Notes'], ['b', ''], ['h', 'Next steps'], ['c', '']]],
  ['reading', 'Reading', 'Reading: ', [['h', 'What it says'], ['p', ''], ['h', 'What I think'], ['p', ''], ['h', 'Quotes'], ['q', '']]],
  ['interview', 'Interview prep', 'Interview prep: ', [['h', 'The firm'], ['b', ''], ['h', 'My stories'], ['b', ''], ['h', 'Questions to ask'], ['b', ''], ['h', 'Practice'], ['c', '']]],
  ['weekly', 'Weekly review', 'Week of ', [['h', 'What went well'], ['b', ''], ['h', 'What to improve'], ['b', ''], ['h', 'Next week, top three'], ['n', ''], ['n', ''], ['n', '']]],
  ['moving', 'Moving house', 'Moving: ', [['h', 'The place'], ['p', 'Address, rent, deposit, notice'], ['h', 'Before the move'], ['c', 'Read the agreement and keep a copy'], ['c', 'Photos of every room and meter'], ['c', 'Movers booked'], ['c', 'Gas, power and internet moved'], ['h', 'After'], ['c', 'Address changed with bank, phone and ID'], ['c', 'Old deposit back'], ['h', 'People'], ['b', '']]],
  ['joining', 'Starting a job', 'Joining: ', [['h', 'Before day one'], ['c', 'Documents and certificates in one folder'], ['c', 'Bank account and tax details'], ['c', 'Laptop and access'], ['h', 'People to meet'], ['b', '@'], ['h', 'First 30 days'], ['n', ''], ['n', ''], ['n', ''], ['h', 'Questions'], ['b', '']]],
  ['journal', 'Journal', 'Journal: ', [['h', 'Today'], ['p', ''], ['h', 'Grateful for'], ['b', ''], ['h', 'Tomorrow'], ['c', '']]],
];
export function fromTemplate(id, bookId = '') {
  const t = TEMPLATES.find(x => x[0] === id); if (!t) return null;
  const d = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return addPage({ title: t[2] + (id === 'weekly' || id === 'journal' || id === 'class' || id === 'meeting' ? d : ''), bookId, blocks: t[3].map(([k, x]) => blk(k, x)) });
}
// Tags are words after a hash in a page ("#placement"); links are names in double brackets ("[[Kotter in 8 steps]]").
export const tagsOf = p => { const out = new Set(); (pageText(p).match(/(?:^|\s)#[\p{L}\d_-]+/gu) || []).forEach(t => out.add(t.trim().toLowerCase())); return [...out]; };
export const allTags = () => { const m = new Map(); S.pages.filter(p => !p.trashed).forEach(p => tagsOf(p).forEach(t => m.set(t, (m.get(t) || 0) + 1))); return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])); };
// People are @names in the text, so the list keeps itself.
export const peopleOf = p => [...new Set((pageText(p).match(/(?:^|\s)@[\p{L}][\p{L}\d_-]*/gu) || []).map(x => x.trim()))];
export const allPeople = () => [...new Set(S.pages.filter(p => !p.trashed).flatMap(peopleOf))].sort();
export const live = () => S.pages.filter(p => !p.trashed && !p.archived);
// Pages begun on this date in an earlier month or year.
export const onThisDay = (now = new Date()) => live().filter(p => { const d = new Date(p.at); return d.getDate() === now.getDate() && (d.getMonth() !== now.getMonth() || d.getFullYear() !== now.getFullYear()); });
// The page that belongs to a class or meeting on a day: opened if it exists, started if not.
export function eventNote(title, day) {
  const d = new Date(day + 'T12:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), name = `${title} ${d}`;
  return S.pages.find(p => !p.trashed && p.title === name) || addPage({ title: name, bookId: ensureBook('Class notes', 'class').id, blocks: TEMPLATES[0][3].map(([k, x]) => blk(k, x)) });
}
export const linkNames = p => [...new Set((pageText(p).match(/\[\[([^\]]+)\]\]/g) || []).map(x => x.slice(2, -2).trim()).filter(Boolean))];
export const findByTitle = name => S.pages.find(p => !p.trashed && pageTitle(p).toLowerCase() === String(name).toLowerCase());
export const backlinks = p => { const me = pageTitle(p).toLowerCase(); return S.pages.filter(q => q !== p && !q.trashed && linkNames(q).some(n => n.toLowerCase() === me)); };
// Today's note: one page a day with the agenda as a starting point.
export function dailyNote(agenda) {
  const title = 'Daily note ' + new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const have = S.pages.find(p => !p.trashed && p.title === title); if (have) return have;
  return addPage({ title, blocks: [blk('h', 'Today'), ...agenda.map(x => blk('c', x)), blk('h', 'The one thing that would make today good'), blk('p', ''), blk('h', 'Notes'), blk('p', ''), blk('h', 'Worth remembering'), blk('b', '')] });
}
