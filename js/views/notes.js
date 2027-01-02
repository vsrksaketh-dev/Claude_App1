// Notes: notebooks (books) with pages. A page is a title plus lines that can be text, headings, bullets, numbers, checkboxes or quotes.
// The editor never re-renders while typing (data-bind); structural changes (Enter, a new line type, ticking) re-render and put the caret back.
// Deleting moves a page to Trash, where it stays for 30 days and can be restored.
import { S, ui, app, register, commit, render as rerender } from '../core.js';
import { esc, uid, fmtDay, dateKey } from '../util.js';
import { empty, head, linkBtns } from '../ui.js';
import { extractLinks } from '../links.js';
import { saveFile, fileURL, openFile, removeFile, isImage, sizeText } from '../files.js';
import { toast } from '../ui.js';
import { icon } from '../icons.js';
import { blk, page, book, bookName, addPage, quickNote, pageText, pageTitle, pagePreview, checkProgress, wordCount, checklistToTasks, ensureBook, COVERS, bookColor, PAPERS, TEMPLATES, fromTemplate, allTags, tagsOf, linkNames, findByTitle, backlinks, dailyNote } from '../notes.js';
import { agendaOn } from '../agenda.js';
import { today } from '../util.js';

const nb = ui.nb = { view: null, book: 'all', page: null, q: '', blk: null, confirm: '', focus: null, newBook: false, sort: 'recent', more: false, fmt: 'type', layout: 'grid', manage: false };
const STARTERS = ['Interview prep', 'Case notes', 'Class notes', 'Ideas', 'Reading list'];
const TRASH_DAYS = 30;
const when = ms => fmtDay(dateKey(new Date(ms)));
const ago = ms => { const m = Math.round((Date.now() - ms) / 6e4); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : when(ms); };
const cur = () => page(nb.page);
const live = () => S.pages.filter(p => !p.trashed);
const trash = () => S.pages.filter(p => p.trashed);
// Pages left in Trash longer than 30 days are removed for good.
const dropFiles = list => list.forEach(p => (p.files || []).forEach(removeFile));
const purge = () => { const lim = Date.now() - TRASH_DAYS * 864e5; const old = S.pages.filter(p => p.trashed && p.trashed < lim); if (old.length) { dropFiles(old); S.pages = S.pages.filter(p => !old.includes(p)); } };

// One line of quiet details under a page: its book (when all books show), when it changed, and checklist progress.
const metaLine = (p, pr) => [nb.book === 'all' ? esc(bookName(p.bookId)) : '', esc(ago(p.upd || p.at)), pr ? `${pr.done}/${pr.total} done` : '', p.tp ? 'Talking point' : ''].filter(Boolean).join(' · ');
const pageRow = p => { const pr = checkProgress(p);
  return `<li class="pg ${p.pinned ? 'pinned' : ''}" data-pg data-menu="page:${esc(p.id)}" data-q="${esc((pageText(p) + ' ' + bookName(p.bookId)).toLowerCase())}" data-flip="p:${esc(p.id)}">
    <button class="pg-main" data-act="pageOpen" data-id="${esc(p.id)}"><span class="title">${esc(pageTitle(p))}</span>${pagePreview(p) ? `<span class="pg-pre">${esc(pagePreview(p))}</span>` : ''}
      <span class="pg-meta ${pr && pr.done === pr.total ? 'alldone' : ''}">${metaLine(p, pr)}</span></button>
    ${p.pinned ? `<button class="ghost pin on" data-act="pagePin" data-id="${esc(p.id)}" aria-pressed="true" aria-label="Unpin page">${icon('bookmark', 19)}</button>` : ''}</li>`; };

const trashRow = p => `<li class="pg"><div class="grow"><span class="title">${esc(pageTitle(p))}</span><div class="muted">Deleted ${esc(ago(p.trashed))} · ${esc(bookName(p.bookId))}</div></div>
  <span class="row pg-acts"><button class="ghost" data-act="pageRestore" data-id="${esc(p.id)}">Restore</button><button class="ghost danger" data-act="pagePurge" data-id="${esc(p.id)}">${nb.confirm === 'x:' + p.id ? 'Sure?' : 'Delete'}</button></span></li>`;

const SORTS = { recent: (a, b) => (b.upd || b.at) - (a.upd || a.at), created: (a, b) => b.at - a.at, az: (a, b) => pageTitle(a).localeCompare(pageTitle(b)) };

function listView() {
  purge();
  if (nb.book === 'trash') {
    const t = trash().sort((a, b) => b.trashed - a.trashed);
    return `${head('Trash', t.length ? `${t.length} page${t.length === 1 ? '' : 's'}, kept for ${TRASH_DAYS} days` : 'Empty')}
      <div class="row"><button class="pill" data-act="noteBook" data-id="all">Back to notes</button>${t.length ? `<button class="ghost danger" data-act="trashEmpty">${nb.confirm === 'trash' ? 'Tap again to empty Trash' : 'Empty Trash'}</button>` : ''}</div>
      <section class="card">${t.length ? `<ul class="list pages">${t.map(trashRow).join('')}</ul>` : empty('Nothing in Trash.')}</section>`;
  }
  const pages = live();
  const inBook = p => nb.book === 'all' || (nb.book === 'inbox' ? !p.bookId || !book(p.bookId) : p.bookId === nb.book);
  const all = pages.filter(inBook).sort(SORTS[nb.sort] || SORTS.recent);
  const pinned = all.filter(p => p.pinned), rest = all.filter(p => !p.pinned);
  const inboxN = pages.filter(p => !p.bookId || !book(p.bookId)).length;
  const cnt = id => pages.filter(p => p.bookId === id).length;
  const b = book(nb.book), tn = trash().length;
  const search = pages.length > 1 ? `<label class="nsearch">${icon('search', 18)}<input type="search" data-bind="noteSearch" value="${esc(nb.q)}" placeholder="Search all notes" aria-label="Search notes"></label>` : '';
  const jot = `<form data-form="jot" data-keep class="jot"><input name="text" placeholder="Jot something down" aria-label="Quick note" required autocomplete="off"><button class="tonal">Save</button></form>`;
  // ---- the Library: notebooks as book covers on a shelf, then the newest pages as thumbnails ----
  if (nb.book === 'all') {
    const cover = (id, name, n, color) => `<button class="cover" style="--bk:${color}" data-act="noteBook" data-id="${esc(id)}"><span class="spine"></span><span class="cname">${esc(name)}</span><span class="cn">${n} page${n === 1 ? '' : 's'}</span></button>`;
    const shelf = `<div class="shelf">${S.books.map(x => cover(x.id, x.name, cnt(x.id), bookColor(x))).join('')}${inboxN ? cover('inbox', 'Inbox', inboxN, '#8A8F99') : ''}
      <button class="cover newbook" data-act="bookNew" aria-label="New notebook"><span class="plus">${icon('plus', 26)}</span><span class="cname">New notebook</span></button></div>`;
    return `${head('Notes', pages.length ? `${pages.length} page${pages.length === 1 ? '' : 's'} in ${S.books.length} notebook${S.books.length === 1 ? '' : 's'}` : 'Your notebooks', `<button class="iconbtn" data-act="pageNew" aria-label="New page">${icon('plus', 24)}</button>`)}
    ${search}${jot}
    <div class="switchrow"><button class="tonal" data-act="dailyNote">Today's note</button>${tagRow()}</div>
    <section class="lib-sec"><div class="sec-h"><h2>Notebooks</h2>${tn ? `<button class="ghost" data-act="noteBook" data-id="trash">Trash ${tn}</button>` : ''}</div>${nb.newBook ? newBookForm() : ''}${shelf}
      ${!S.books.length ? `<div class="starters"><span class="muted">Start with one:</span>${STARTERS.map(n => `<button class="tonal" data-act="bookStarter" data-id="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : ''}</section>
    ${pinned.length ? `<section class="lib-sec"><div class="sec-h"><h2>Pinned</h2></div><div class="pgrid">${pinned.map(pageCard).join('')}</div></section>` : ''}
    ${rest.length ? `<section class="lib-sec"><div class="sec-h"><h2>Recent pages</h2>${layoutToggle()}</div><div class="${nb.layout === 'list' ? 'plist' : 'pgrid'}">${rest.slice(0, 40).map(nb.layout === 'list' ? pageRow : pageCard).join('')}</div></section>` : ''}
    <p class="muted nores" hidden>No page matches that search.</p>`;
  }
  // ---- inside one notebook ----
  const title = b ? b.name : 'Inbox', color = b ? bookColor(b) : '#8A8F99';
  const manage = b && nb.manage ? `<section class="manage"><input class="book-name" data-bind="bookName" data-id="${esc(b.id)}" value="${esc(b.name)}" maxlength="40" aria-label="Notebook name">
    <div class="swatches" role="radiogroup" aria-label="Cover colour">${COVERS.map(c => `<button class="sw-c ${bookColor(b) === c ? 'on' : ''}" style="--bk:${c}" data-act="bookColor" data-id="${esc(b.id)}" data-c="${c}" aria-label="Cover ${c}"></button>`).join('')}</div>
    <button class="ghost danger" data-act="bookDel" data-id="${esc(b.id)}">${nb.confirm === 'b:' + b.id ? 'Tap again to delete the notebook' : 'Delete notebook'}</button>
    ${nb.confirm === 'b:' + b.id ? `<p class="muted">Its ${cnt(b.id)} page${cnt(b.id) === 1 ? '' : 's'} move to the Inbox. Nothing is lost.</p>` : ''}</section>` : '';
  const SORT_L = { recent: 'Recent', created: 'Newest', az: 'A to Z' };
  return `<header class="top nbhead" style="--bk:${color}"><div><button class="ghost back" data-act="noteBook" data-id="all">${icon('back', 20)}<span>Library</span></button><h1>${esc(title)}</h1><p class="sub">${all.length} page${all.length === 1 ? '' : 's'}</p></div><div class="top-r">${b ? `<button class="iconbtn" data-act="bookManage" aria-label="Notebook settings">${icon('more', 22)}</button>` : ''}</div></header>
  ${manage}
  <div class="notes-tools">${search}<button class="ghost nsort" data-act="noteSort" aria-label="Sort: ${SORT_L[nb.sort] || 'Recent'}. Tap to change">${icon('sort', 18)}<span>${SORT_L[nb.sort] || 'Recent'}</span></button>${layoutToggle()}</div>
  <div class="tplrow" aria-label="Start from a template"><span class="muted">Start from</span>${TEMPLATES.map(t => `<button class="tonal" data-act="pageFrom" data-id="${t[0]}">${esc(t[1])}</button>`).join('')}</div>
  <div class="${nb.layout === 'list' ? 'plist' : 'pgrid'} inbook"><button class="pcard newpg" data-act="pageNew" aria-label="New page"><span class="plus">${icon('plus', 28)}</span><span>New page</span></button>${[...pinned, ...rest].map(nb.layout === 'list' ? pageRow : pageCard).join('')}</div>
  <p class="muted nores" hidden>No page matches that search.</p>`;
}
const tagRow = () => { const t = allTags().slice(0, 12); return t.length ? `<div class="tagrow">${t.map(([k, n]) => `<button class="ghost ${nb.q === k ? 'on' : ''}" data-act="noteTag" data-id="${esc(k)}">${esc(k)} <i>${n}</i></button>`).join('')}</div>` : ''; };
const layoutToggle = () => `<button class="ghost layout" data-act="noteLayout" aria-label="${nb.layout === 'list' ? 'Show as grid' : 'Show as list'}">${icon(nb.layout === 'list' ? 'grid' : 'text', 20)}</button>`;
const newBookForm = () => `<form data-form="book" class="newbook-form"><input name="name" placeholder="Notebook name, like Interview prep" maxlength="40" required aria-label="Notebook name" autocomplete="off"><button class="primary">Create</button></form>`;
// A page as a thumbnail card: its title and the start of its text, drawn on the page's own paper, with where it lives.
const pageCard = p => { const pr = checkProgress(p), txt = p.blocks.map(b => b.x).join(' ').replace(/\s+/g, ' ').trim().slice(0, 150), bk = book(p.bookId);
  return `<article class="pcard paper-${esc(p.paper || 'blank')} ${p.pinned ? 'pinned' : ''}" data-pg data-menu="page:${esc(p.id)}" data-q="${esc((pageText(p) + ' ' + bookName(p.bookId)).toLowerCase())}" data-flip="p:${esc(p.id)}" style="--bk:${bk ? bookColor(bk) : '#8A8F99'}">
    <button class="pcard-main" data-act="pageOpen" data-id="${esc(p.id)}"><b class="title">${esc(pageTitle(p))}</b>${txt ? `<span class="pre">${esc(txt)}</span>` : ''}
      <span class="foot"><i class="bkdot"></i>${esc(nb.book === 'all' ? bookName(p.bookId) : ago(p.upd || p.at))}${pr ? ` ${pr.done}/${pr.total}` : ''}</span></button></article>`; };

let nIdx = 0;
const blockRow = (b, all, i) => {
  if (b.t !== 'n') nIdx = 0;
  const lvl = Math.min(2, b.l || 0);
  let mark = '';
  if (b.t === 'b') mark = `<span class="mk">${['•', '◦', '▪'][lvl]}</span>`;
  else if (b.t === 'n') { const prev = all[i - 1]; nIdx = prev && prev.t === 'n' && (prev.l || 0) === lvl ? nIdx + 1 : 1; mark = `<span class="mk num">${nIdx}.</span>`; }
  else if (b.t === 'c') mark = `<input type="checkbox" class="tick" data-act="blkCheck" data-id="${esc(b.id)}" ${b.d ? 'checked' : ''} aria-label="Done">`;
  const ph = all.length === 1 && !b.x && b.t === 'p' ? ' placeholder="Start typing. Try - for bullets, [] for a checklist, # for a heading, > for a quote"' : '';
  return `<div class="blk t-${b.t} ${b.d ? 'done' : ''} ${nb.blk === b.id ? 'cur' : ''}" style="--lv:${lvl}" data-flip="b:${esc(b.id)}">${mark}<textarea rows="1" data-grow data-controlled data-blk="${esc(b.id)}" data-bind="blkText" data-id="${esc(b.id)}" aria-label="Line"${ph}>${esc(b.x)}</textarea></div>`;
};

const linkSection = p => { const out = linkNames(p), back = backlinks(p); if (!out.length && !back.length) return '';
  return `<div class="pg-links linked">${out.length ? `<span class="muted">Links</span>${out.map(n => `<button class="tonal" data-act="openLink" data-name="${esc(n)}">${esc(n)}${findByTitle(n) ? '' : ' (new)'}</button>`).join('')}` : ''}${back.length ? `<span class="muted">Linked from</span>${back.map(q => `<button class="ghost" data-act="pageOpen" data-id="${esc(q.id)}">${esc(pageTitle(q))}</button>`).join('')}` : ''}</div>`; };
function pageView() {
  const p = cur();
  const sel = p.bookId && book(p.bookId) ? p.bookId : '';
  const pr = checkProgress(p);
  nIdx = 0;
  const t = (nb.blk && p.blocks.find(b => b.id === nb.blk))?.t;
  const fm = (id, ic, label) => `<button data-act="blkType" data-t="${id}" class="${t === id ? 'on' : ''}">${icon(ic, 19)}<span>${label}</span></button>`;
  const fb = (act, d, ic, label, cls = '') => `<button data-act="${act}" ${d ? `data-d="${d}"` : ''} class="${cls}">${icon(ic, 19)}<span>${label}</span></button>`;
  const links = extractLinks(pageText(p), 6);
  return `<div class="pg-top"><button class="ghost pg-back" data-act="pageClose">${icon('back', 19)}<span>Notes</span></button><span class="row pg-acts">
      <button class="ghost pin ${p.pinned ? 'on' : ''}" data-act="pagePin" data-id="${esc(p.id)}" aria-pressed="${!!p.pinned}" aria-label="${p.pinned ? 'Unpin' : 'Pin'} page">${icon('bookmark', 20)}</button>
      <button class="ghost" data-act="pageMore" aria-expanded="${nb.more}" aria-label="More for this page">${icon('more', 20)}</button></span></div>
  ${nb.more ? `<div class="more-row"><button class="ghost" data-act="pageCopy" data-id="${esc(p.id)}">${icon('copy', 17)}<span>Copy text</span></button><button class="ghost" data-act="pageToTask" data-id="${esc(p.id)}">${icon('tasks', 17)}<span>Make it a task</span></button><button class="ghost" data-act="pageDup" data-id="${esc(p.id)}">${icon('file', 17)}<span>Duplicate</span></button><button class="ghost danger" data-act="pageDel" data-id="${esc(p.id)}">${icon('trash', 17)}<span>Delete</span></button></div>` : ''}
  <section class="card editor paper-${esc(p.paper || 'blank')}"><textarea class="pg-title" rows="1" data-grow data-controlled data-bind="pageTitle" placeholder="Title" maxlength="160" aria-label="Page title">${esc(p.title)}</textarea>
    <div class="pg-info"><select data-bind="pageBook" aria-label="Book"><option value="" ${sel === '' ? 'selected' : ''}>Inbox</option>${S.books.map(b => `<option value="${esc(b.id)}" ${sel === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select>
      <select data-bind="pagePaper" aria-label="Paper">${PAPERS.map(([k, l]) => `<option value="${k}" ${(p.paper || 'blank') === k ? 'selected' : ''}>${l} paper</option>`).join('')}</select>
      <span class="muted" data-words>${wordCount(p)} words · saved ${esc(ago(p.upd || p.at))}</span>${pr ? `<span class="muted ${pr.done === pr.total ? 'alldone' : ''}">${pr.done}/${pr.total} done</span>` : ''}</div>
    <div class="blocks">${p.blocks.map((b, i) => blockRow(b, p.blocks, i)).join('')}</div>
    <div class="pg-files">${(p.files || []).filter(isImage).map(f => `<button class="thumb" data-act="fileView" data-id="${esc(f.id)}" aria-label="Open ${esc(f.name)}"><img data-file="${esc(f.id)}" alt="${esc(f.name)}"></button>`).join('')}</div>
    ${(p.files || []).filter(f => !isImage(f)).length ? `<ul class="list files">${p.files.filter(f => !isImage(f)).map(f => `<li><div class="grow"><span class="title">${esc(f.name)}</span><div class="muted">${esc(sizeText(f.size))}</div></div><button class="ghost" data-act="fileOpen" data-id="${esc(f.id)}">Open</button><button class="ghost danger x" data-act="fileDel" data-id="${esc(f.id)}" aria-label="Remove file">×</button></li>`).join('')}</ul>` : ''}
    <div class="pg-add"><button class="ghost addline" data-act="blkAdd">${icon('plus', 17)}<span>Add a line</span></button><label class="attach"><input type="file" data-bind="fileAdd" accept="image/*,application/pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv" multiple hidden><span>${icon('clip', 17)}Photo or file</span></label></div>
    ${linkSection(p)}
    ${links.length ? `<div class="pg-links"><span class="muted">Links on this page</span>${linkBtns(links)}</div>` : ''}
    ${pr && pr.done < pr.total ? `<div class="row"><button data-act="pageTasks" data-id="${esc(p.id)}">Turn open checklist items into tasks</button></div>` : ''}</section>
  <div class="fmtbar" role="toolbar" aria-label="Format the current line">${nb.fmt === 'line'
    ? `<button data-act="fmtMore" aria-label="Back to line styles">${icon('back', 19)}<span>Styles</span></button><span class="sep"></span>${fb('blkIndent', '1', 'indent', 'Indent')}${fb('blkIndent', '-1', 'outdent', 'Outdent')}${fb('blkMove', '-1', 'up', 'Up')}${fb('blkMove', '1', 'down', 'Down')}${fb('blkDel', '', 'trash', 'Remove', 'danger')}`
    : `${fm('p', 'text', 'Text')}${fm('h', 'heading', 'Heading')}${fm('b', 'bullet', 'Bullet')}${fm('n', 'number', 'Number')}${fm('c', 'tasks', 'Check')}${fm('q', 'quote', 'Quote')}<span class="sep"></span><button data-act="fmtMore" aria-label="Move, indent or remove the line">${icon('more', 19)}<span>Line</span></button>`}</div>`;
}

// Full-screen view of an attached photo, with Remove.
function viewer(p) {
  const f = (p.files || []).find(x => x.id === nb.view); if (!f) return '';
  return `<div class="viewer" role="dialog" aria-label="${esc(f.name)}"><img data-file="${esc(f.id)}" alt="${esc(f.name)}"><div class="row"><button class="pill" data-act="fileView" data-id="">Close</button><button class="pill" data-act="fileOpen" data-id="${esc(f.id)}">Share or open</button><button class="pill danger" data-act="fileDel" data-id="${esc(f.id)}">Remove</button></div></div>`;
}

function render() {
  if (nb.page && (!cur() || cur().trashed)) nb.page = null;
  document.body.classList.toggle('editing', !!nb.page);
  return nb.page ? pageView() + viewer(cur()) : listView();
}

const touch = p => { p.upd = Date.now(); };
const curBlk = p => p.blocks.find(b => b.id === nb.blk) || p.blocks[p.blocks.length - 1];
const open = id => { nb.page = id; nb.confirm = ''; nb.more = false; nb.fmt = 'type'; window.scrollTo(0, 0); };

// Typing shortcuts at the start of a text line: "- " bullet, "[] " checkbox, "# " heading, "1. " numbered, "> " quote.
const SHORT = [[/^(?:-|\*|•) /, 'b'], [/^\[ ?\] /, 'c'], [/^#{1,3} /, 'h'], [/^\d+[.)] /, 'n'], [/^> /, 'q']];
function shortcut(b) {
  if (b.t !== 'p') return false;
  for (const [re, t] of SHORT) { const m = b.x.match(re); if (m) { b.t = t; b.x = b.x.slice(m[0].length); return true; } }
  return false;
}

register({
  id: 'notes', label: 'Notes', render,
  actions: {
    noteBook: d => { nb.book = d.id; nb.confirm = ''; nb.newBook = false; nb.manage = false; nb.q = ''; },
    noteSort: d => { const o = ['recent', 'created', 'az']; nb.sort = d.id || o[(o.indexOf(nb.sort) + 1) % o.length]; },
    bookNew: () => { nb.newBook = !nb.newBook; },
    pageFrom: d => { const p = fromTemplate(d.id, nb.book !== 'all' && nb.book !== 'inbox' && nb.book !== 'trash' ? nb.book : ''); if (p) { open(p.id); nb.focus = { sel: '.pg-title' }; } },
    noteTag: d => { nb.q = nb.q === d.id ? '' : d.id; },
    dailyNote: () => { const t = today(); const p = dailyNote(agendaOn(t).filter(e => e.kind !== 'mail').map(e => e.title)); open(p.id); },
    openLink: d => { let p = findByTitle(d.name); if (!p) p = addPage({ title: d.name }); open(p.id); },
    bookManage: () => { nb.manage = !nb.manage; },
    bookColor: d => { const b = book(d.id); if (b) b.color = d.c; },
    noteLayout: () => { nb.layout = nb.layout === 'list' ? 'grid' : 'list'; },
    bookStarter: d => { nb.book = ensureBook(d.id).id; },
    bookDel: d => { if (nb.confirm !== 'b:' + d.id) { nb.confirm = 'b:' + d.id; return; } S.pages.forEach(p => { if (p.bookId === d.id) p.bookId = ''; }); S.books = S.books.filter(b => b.id !== d.id); nb.book = 'all'; nb.confirm = ''; },
    pageNew: () => { const p = addPage({ bookId: nb.book !== 'all' && nb.book !== 'inbox' && nb.book !== 'trash' ? nb.book : '' }); open(p.id); nb.focus = { sel: '.pg-title' }; },
    pageOpen: d => { open(d.id); },
    pageClose: () => { nb.page = null; nb.confirm = ''; nb.blk = null; nb.more = false; },
    pageMore: () => { nb.more = !nb.more; },
    fmtMore: () => { nb.fmt = nb.fmt === 'line' ? 'type' : 'line'; const p = cur(); if (p && nb.blk) nb.focus = { id: nb.blk }; },
    pagePin: d => { const p = page(d.id); if (p) p.pinned = !p.pinned; },
    // Deleting is one tap: the page goes to Trash (kept 30 days) and the toast offers Undo.
    pageDel: d => { const p = page(d.id); if (!p) return; p.trashed = Date.now(); if (nb.page === p.id) { nb.page = null; nb.blk = null; } nb.confirm = ''; nb.more = false; toast(`Moved "${pageTitle(p).slice(0, 40)}" to Trash`, () => { delete p.trashed; }); },
    pageRestore: d => { const p = page(d.id); if (p) delete p.trashed; if (!trash().length) nb.book = 'all'; },
    pagePurge: d => { if (nb.confirm !== 'x:' + d.id) { nb.confirm = 'x:' + d.id; return; } dropFiles(S.pages.filter(p => p.id === d.id)); S.pages = S.pages.filter(p => p.id !== d.id); nb.confirm = ''; if (!trash().length) nb.book = 'all'; },
    trashEmpty: () => { if (nb.confirm !== 'trash') { nb.confirm = 'trash'; return; } dropFiles(trash()); S.pages = S.pages.filter(p => !p.trashed); nb.confirm = ''; nb.book = 'all'; },
    pageCopy: d => { const p = page(d.id); if (p && navigator.clipboard) navigator.clipboard.writeText(pageText(p)).catch(() => {}); nb.more = false; },
    pageToTask: d => { const p = page(d.id); if (!p) return; const title = pageTitle(p).slice(0, 140); if (!S.tasks.some(t => !t.done && t.title === title)) S.tasks.push({ id: uid(), title, due: '', time: '', repeat: '', important: false, done: false, kind: 'Task', note: 'From the note "' + title + '"' }); nb.more = false; },
    pageDup: d => { const p = page(d.id); if (!p) return; const c = addPage({ title: (p.title || pageTitle(p)) + ' (copy)', bookId: p.bookId, blocks: p.blocks.map(b => ({ ...b, id: uid() })), files: [] }); open(c.id); },
    fileView: d => { nb.view = d.id || null; },
    fileOpen: d => { const f = (cur()?.files || []).find(x => x.id === d.id); if (f) openFile(f).catch(() => toast('That file could not be opened.')); },
    fileDel: d => { const p = cur(); const f = (p?.files || []).find(x => x.id === d.id); if (!f) return; p.files = p.files.filter(x => x.id !== f.id); nb.view = null; touch(p); toast(`Removed ${f.name}`, () => { p.files.push(f); }); setTimeout(() => { if (!p.files.some(x => x.id === f.id)) removeFile(f); }, 7000); },
    pageTasks: d => { const p = page(d.id); if (p) checklistToTasks(p); },
    blkAdd: () => { const p = cur(); if (!p) return; const last = p.blocks[p.blocks.length - 1]; const b = blk(last && ['b', 'n', 'c'].includes(last.t) ? last.t : 'p', '', last ? last.l || 0 : 0); p.blocks.push(b); nb.blk = b.id; nb.focus = { id: b.id, pos: 0 }; touch(p); },
    blkCheck: d => { const p = cur(), b = p?.blocks.find(x => x.id === d.id); if (b) { b.d = !b.d; touch(p); } },
    blkType: d => { const p = cur(); if (!p) return; const b = curBlk(p); b.t = d.t; if (d.t !== 'c') b.d = false; if (['p', 'h', 'q'].includes(d.t)) b.l = 0; nb.blk = b.id; nb.focus = { id: b.id }; touch(p); },
    blkIndent: d => { const p = cur(); if (!p) return; const b = curBlk(p); b.l = Math.max(0, Math.min(2, (b.l || 0) + Number(d.d))); nb.focus = { id: b.id }; touch(p); },
    blkMove: d => { const p = cur(); if (!p) return; const b = curBlk(p), i = p.blocks.indexOf(b), j = i + Number(d.d); if (j < 0 || j >= p.blocks.length) { nb.focus = { id: b.id }; return; } p.blocks.splice(i, 1); p.blocks.splice(j, 0, b); nb.focus = { id: b.id }; touch(p); },
    blkDel: () => { const p = cur(); if (!p) return; const b = curBlk(p), i = p.blocks.indexOf(b); p.blocks.splice(i, 1); if (!p.blocks.length) p.blocks.push(blk()); const nx = p.blocks[Math.max(0, i - 1)]; nb.blk = nx.id; nb.focus = { id: nx.id, pos: nx.x.length }; touch(p); },
  },
  forms: {
    jot: f => { quickNote(f.text); },
    book: f => { const n = (f.name || '').trim(); if (n) { nb.book = ensureBook(n).id; nb.newBook = false; } },
  },
  inputs: {
    noteSearch: el => { nb.q = el.value; applyFilter(); },
    noteSearchOld: el => {
      nb.q = el.value; const q = el.value.trim().toLowerCase(); let shown = 0;
      document.querySelectorAll('[data-pg]').forEach(li => { li.hidden = !!q && !li.dataset.q.includes(q); if (!li.hidden) shown++; });
      document.querySelectorAll('#view .lib-sec').forEach(sec => { if (sec.querySelector('[data-pg]')) sec.hidden = !!q && !sec.querySelector('[data-pg]:not([hidden])'); });
      const n = document.querySelector('.nores'); if (n) n.hidden = !q || shown > 0;
    },
    fileAdd: el => {
      const p = cur(); if (!p || !el.files.length) return;
      Promise.all([...el.files].map(f => saveFile(f).then(m => { (p.files ||= []).push(m); }).catch(e => toast(e.message || 'That file could not be saved.'))))
        .then(() => { touch(p); commit(); });
    },
    bookName: el => { const b = book(el.dataset.id); if (b) b.name = el.value.slice(0, 40) || b.name; },
    pageTitle: el => { const p = cur(); if (p) { p.title = el.value.replace(/\n/g, ' '); touch(p); grow(el); } },
    pagePaper: el => { const p = cur(); if (p) { p.paper = el.value; touch(p); const ed = document.querySelector('.editor'); if (ed) ed.className = 'card editor paper-' + el.value; } },
    pageBook: el => { const p = cur(); if (p) { p.bookId = el.value; touch(p); } },
    blkText: el => {
      const p = cur(), b = p?.blocks.find(x => x.id === el.dataset.id); if (!b) return;
      b.x = el.value; touch(p); nb.blk = b.id;
      if (shortcut(b)) { nb.focus = { id: b.id, pos: b.x.length }; rerender(); return; }
      grow(el); const w = document.querySelector('[data-words]'); if (w) w.textContent = `${wordCount(p)} words · saved just now`;
    },
  },
});

// Hide the page cards that do not match the search words or #tag (also used right after a redraw, so a chosen tag stays applied).
function applyFilter() {
  const q = (nb.q || '').trim().toLowerCase(); let shown = 0;
  document.querySelectorAll('[data-pg]').forEach(li => { li.hidden = !!q && !li.dataset.q.includes(q); if (!li.hidden) shown++; });
  document.querySelectorAll('#view .lib-sec').forEach(sec => { if (sec.querySelector('[data-pg]')) sec.hidden = !!q && !sec.querySelector('[data-pg]:not([hidden])'); });
  const n = document.querySelector('.nores'); if (n) n.hidden = !q || shown > 0;
}
app.after.push(() => { if (ui.view === 'notes' && !nb.page && nb.q) applyFilter(); });
// Press and hold a page in the list for its menu.
app.menus.page = id => { const p = page(id); if (!p || p.trashed) return [];
  return [{ label: 'Open', icon: icon('edit', 19), act: 'pageOpen', data: { id } }, { label: p.pinned ? 'Unpin' : 'Pin to the top', icon: icon('bookmark', 19), act: 'pagePin', data: { id } },
    { label: 'Duplicate', icon: icon('file', 19), act: 'pageDup', data: { id } }, { label: 'Move to Trash', icon: icon('trash', 19), act: 'pageDel', data: { id }, danger: true }]; };

function grow(el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }

// After every draw: size the text boxes to their text, and put the caret where an edit asked for it.
app.after.push(() => {
  if (ui.view !== 'notes') document.body.classList.remove('editing');
  document.querySelectorAll('img[data-file]').forEach(img => { const f = (cur()?.files || []).find(x => x.id === img.dataset.file); if (f) fileURL(f).then(u => { img.src = u; }).catch(() => { img.alt = 'Missing file'; }); });
  document.querySelectorAll('textarea[data-grow]').forEach(grow);
  const f = nb.focus; nb.focus = null;
  if (!f || ui.view !== 'notes') return;
  const el = f.id ? document.querySelector(`[data-blk="${CSS.escape(f.id)}"]`) : document.querySelector(f.sel);
  if (!el) return;
  el.focus({ preventScroll: false });
  const pos = f.pos === undefined ? el.value.length : f.pos;
  try { el.setSelectionRange(pos, pos); } catch { /* not a text box */ }
});

// ---- keys inside a line: Enter makes the next line (continuing a list), Backspace at the start steps back ----
function split(el) {
  const p = cur(), i = p.blocks.findIndex(x => x.id === el.dataset.blk), b = p.blocks[i]; if (!b) return;
  const pos = el.selectionStart, before = el.value.slice(0, pos), after = el.value.slice(el.selectionEnd);
  if (['b', 'n', 'c', 'q'].includes(b.t) && !el.value.trim()) { b.t = 'p'; b.l = 0; b.d = false; b.x = ''; nb.focus = { id: b.id, pos: 0 }; }
  else {
    b.x = before;
    const nxt = blk(['b', 'n', 'c'].includes(b.t) ? b.t : 'p', after, b.l || 0);
    p.blocks.splice(i + 1, 0, nxt); nb.blk = nxt.id; nb.focus = { id: nxt.id, pos: 0 };
  }
  touch(p); commit();
}
function back(el) {
  const p = cur(), i = p.blocks.findIndex(x => x.id === el.dataset.blk), b = p.blocks[i]; if (!b) return;
  if (b.t !== 'p') { b.t = 'p'; b.d = false; b.l = 0; nb.focus = { id: b.id, pos: 0 }; }
  else if (i > 0) { const prev = p.blocks[i - 1], at = prev.x.length; prev.x += b.x; p.blocks.splice(i, 1); nb.blk = prev.id; nb.focus = { id: prev.id, pos: at }; }
  else return false;
  touch(p); commit();
}
// Enter in the title jumps to the first line instead of adding a line break to the title.
function titleEnter() { const p = cur(); if (!p) return; nb.focus = { id: p.blocks[0].id, pos: 0 }; nb.blk = p.blocks[0].id; rerender(); }
const isLine = e => e.target && e.target.matches && e.target.matches('textarea[data-blk]');
const isTitle = e => e.target && e.target.matches && e.target.matches('textarea.pg-title');
document.addEventListener('keydown', e => {
  if (isTitle(e) && e.key === 'Enter') { e.preventDefault(); titleEnter(); return; }
  if (!isLine(e)) return;
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); split(e.target); }
  else if (e.key === 'Backspace' && e.target.selectionStart === 0 && e.target.selectionEnd === 0 && !e.isComposing) { if (back(e.target) !== false) e.preventDefault(); }
});
document.addEventListener('beforeinput', e => {   // soft keyboards that do not send key events
  if (isTitle(e) && (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak')) { e.preventDefault(); titleEnter(); return; }
  if (!isLine(e)) return;
  if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') { e.preventDefault(); split(e.target); }
  else if (e.inputType === 'deleteContentBackward' && e.target.selectionStart === 0 && e.target.selectionEnd === 0) { if (back(e.target) !== false) e.preventDefault(); }
});
document.addEventListener('focusin', e => { if (isLine(e)) { nb.blk = e.target.dataset.blk; document.querySelectorAll('.blk.cur').forEach(x => x.classList.remove('cur')); e.target.closest('.blk')?.classList.add('cur');
  const t = cur()?.blocks.find(b => b.id === nb.blk)?.t; document.querySelectorAll('.fmtbar [data-act=blkType]').forEach(b => b.classList.toggle('on', b.dataset.t === t)); } });
// Tapping the format bar must not take the keyboard away from the line being edited.
document.addEventListener('pointerdown', e => { if (e.target.closest && e.target.closest('.fmtbar')) e.preventDefault(); });
