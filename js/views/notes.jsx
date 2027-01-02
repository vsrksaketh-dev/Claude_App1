// Notes: a library of notebooks (js/notes.js holds the model). The Library is the shelf of covers, then pages as small drawings of
// themselves; inside a notebook are its pages and templates; a page is a title and the Tiptap editor (js/editor.js) on its own paper.
// Typing [[, # or @ offers pages, tags and people above the keyboard. Deleting goes to Trash for 30 days; archiving keeps a page out of
// the library but findable. Up to 20 earlier versions of each page are kept.
import { h, Fragment } from 'preact';
import { S, ui, app, register, commit, render as rerender } from '../core.js';
import { uid, fmtDay, dateKey } from '../util.js';
import { toast } from '../ui.js';
import { extractLinks } from '../links.js';
import { saveFile, fileURL, openFile, removeFile, isImage, sizeText } from '../files.js';
import { icon } from '../icons.js';
import { page, book, bookName, addPage, quickNote, pageText, pageTitle, pagePreview, checkProgress, wordCount, checklistToTasks, ensureBook, COVERS, bookColor, PAPERS, TEMPLATES, SPACES, spaceOf, fromTemplate, allTags, allPeople, live, onThisDay, eventNote, linkNames, findByTitle, backlinks, dailyNote } from '../notes.js';
import { agendaOn } from '../agenda.js';
import { parseQuick } from '../nlp.js';
import { hear } from '../voice.js';
import { pageMd, fileName } from '../markdown.js';
import { saveBackup, isNative } from '../native.js';
import { mountEditor, destroyEditor, editorPage, hasEditor, docToBlocks, runCmd, insertCmd, focusStart, activeCmds, canUndo, canRedo, typing, complete, insertText, lineText } from '../editor.js';
import { save } from '../store.js';
import { today } from '../util.js';
import { Head, Section, Filters, Empty, Ico, IconBtn, Meta, Links, cx } from '../kit.jsx';

const nb = ui.nb = { book: 'all', page: null, q: '', confirm: '', focus: null, newBook: false, sort: 'recent', layout: 'grid', manage: false, space: 'all', age: 'any', sug: null };
const STARTERS = ['Interview prep', 'Case notes', 'Class notes', 'Ideas', 'Reading list'];
const TRASH_DAYS = 30;
const ago = ms => { const m = Math.round((Date.now() - ms) / 6e4); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : fmtDay(dateKey(new Date(ms))); };
const pagesN = n => `${n} page${n === 1 ? '' : 's'}`;
const cur = () => page(nb.page);
const trash = () => S.pages.filter(p => p.trashed);
const dropFiles = list => list.forEach(p => (p.files || []).forEach(removeFile));
const purge = () => { const lim = Date.now() - TRASH_DAYS * 864e5, old = S.pages.filter(p => p.trashed && p.trashed < lim); if (old.length) { dropFiles(old); S.pages = S.pages.filter(p => !old.includes(p)); } };
const SORTS = { recent: (a, b) => (b.upd || b.at) - (a.upd || a.at), created: (a, b) => b.at - a.at, az: (a, b) => pageTitle(a).localeCompare(pageTitle(b)) };
const AGES = [['any', 'Any time'], ['week', 'This week'], ['month', 'This month'], ['older', 'Older']];
const inAge = p => { const d = (Date.now() - (p.upd || p.at)) / 864e5; return nb.age === 'any' || (nb.age === 'week' ? d < 7 : nb.age === 'month' ? d < 31 : d >= 31); };
const match = p => { const q = (nb.q || '').trim().toLowerCase(); return (!q || (pageText(p) + ' ' + bookName(p.bookId)).toLowerCase().includes(q)) && (!q || inAge(p)); };

// ---- a page as a small drawing of itself ----
const MARK = { b: 'dot', c: 'box', n: 'dot', q: 'qt' };
function Card({ p }) {
  const bk = book(p.bookId), pr = checkProgress(p), named = (p.title || '').trim(), lines = p.blocks.filter(b => b.x.trim()).slice(named ? 0 : 1, 7), img = (p.files || []).find(isImage);
  return (
    <article class={cx('pcard', 'paper-' + (p.paper || 'blank'), p.pinned && 'pinned')} data-pg data-menu={'page:' + p.id} data-flip={'p:' + p.id} style={{ '--bk': bk ? bookColor(bk) : '#5F6675' }}>
      <button class="pcard-main" data-act="pageOpen" data-id={p.id}><b class="title">{pageTitle(p)}</b>
        {img ? <img data-file={img.id} alt="" /> : <span class="mini" aria-hidden="true">{lines.map(b => <span key={b.id} class={cx('ml', 't-' + b.t, b.d && 'd')}>{MARK[b.t] ? <i class={MARK[b.t]} /> : null}<span>{b.x}</span></span>)}</span>}
        <span class="foot">{nb.book === 'all' ? <span>{bookName(p.bookId)}</span> : <span>{ago(p.upd || p.at)}</span>}{pr ? <span class={pr.done === pr.total ? 'alldone' : ''}>{pr.done}/{pr.total}</span> : null}</span></button>
    </article>
  );
}
const Row = ({ p }) => { const pr = checkProgress(p); return <li class={cx('pg', p.pinned && 'pinned')} data-pg data-menu={'page:' + p.id} data-flip={'p:' + p.id}><button class="pg-main" data-act="pageOpen" data-id={p.id}><span class="title">{pageTitle(p)}</span>{pagePreview(p) ? <span class="pg-pre">{pagePreview(p)}</span> : null}<Meta items={[nb.book === 'all' && bookName(p.bookId), ago(p.upd || p.at), pr && `${pr.done}/${pr.total} done`]} /></button></li>; };
const Pages = ({ list, lead }) => (nb.layout === 'list' ? <ul class="list plist">{lead}{list.map(p => <Row key={p.id} p={p} />)}</ul> : <div class="pgrid">{lead}{list.map(p => <Card key={p.id} p={p} />)}</div>);
const Layout = () => <IconBtn name={nb.layout === 'list' ? 'grid' : 'text'} data-act="noteLayout" label={nb.layout === 'list' ? 'Show as cards' : 'Show as a list'} />;
const Cover = ({ id, name, n, color }) => <button class="cover" style={{ '--bk': color, '--t': Math.min(14, 2 + n) + 'px' }} data-act="noteBook" data-id={id}><span class="spine" /><span class="cname">{name}</span><span class="cn">{pagesN(n)}</span></button>;
const Search = () => <label class="nsearch"><span class="vh">Search notes</span><Ico name="search" size={20} /><input type="search" data-bind="noteSearch" value={nb.q} placeholder="Search notes" /></label>;

function Found() {
  const list = S.pages.filter(p => !p.trashed && match(p)).sort(SORTS.recent), kept = (S.noteSearches || []).includes(nb.q.trim());
  return <Fragment>
    <div class="row between"><Filters items={AGES} cur={nb.age} act="noteAge" label="When" /></div>
    <Section title={pagesN(list.length)} action={<button class="ghost" data-act="searchKeep" aria-pressed={kept}>{kept ? 'Forget this search' : 'Keep this search'}</button>}>{list.length ? <Pages list={list} /> : <p class="muted nores">No page matches that.</p>}</Section></Fragment>;
}

function Library() {
  const pages = live(), cnt = id => pages.filter(p => p.bookId === id).length, inbox = pages.filter(p => !p.bookId || !book(p.bookId)).length;
  const used = SPACES.filter(([k]) => S.books.some(b => spaceOf(b) === k)), space = used.some(u => u[0] === nb.space) ? nb.space : 'all';
  const books = S.books.filter(b => space === 'all' || spaceOf(b) === space), okp = p => space === 'all' || (book(p.bookId) && spaceOf(book(p.bookId)) === space);
  const all = pages.filter(okp).sort(SORTS.recent), pinned = all.filter(p => p.pinned), rest = all.filter(p => !p.pinned), tags = allTags().slice(0, 12), ppl = allPeople().slice(0, 8), kept = S.noteSearches || [];
  const arch = S.pages.filter(p => p.archived && !p.trashed).length, tn = trash().length, past = onThisDay();
  return (
    <div class="v-notes stackv">
      <Head title="Notes" sub={pages.length ? <span>{pagesN(pages.length)} in {S.books.length} notebook{S.books.length === 1 ? '' : 's'}</span> : <span>Your notebooks</span>} right={<IconBtn name="plus" size={26} data-act="pageNew" label="New page" />} />
      <div class="stackf2">{pages.length ? <Search /> : null}
        {tags.length || ppl.length || kept.length ? <div class="tagrow">{kept.map(k => <button key={'k' + k} class={cx('ghost', nb.q === k && 'on')} data-act="noteTag" data-id={k}><Ico name="search" size={16} />{k}</button>)}{tags.map(([k, n]) => <button key={k} class={cx('ghost', nb.q === k && 'on')} data-act="noteTag" data-id={k}>{k}<span class="cnt">{n}</span></button>)}{ppl.map(k => <button key={k} class={cx('ghost', nb.q === k && 'on')} data-act="noteTag" data-id={k}>{k}</button>)}</div> : null}</div>
      {nb.q.trim() ? <Found /> : <Fragment>
        {used.length > 1 ? <Filters items={[['all', 'All'], ...used]} cur={space} act="noteSpace" label="Space" /> : null}
        <div><div class="shelf">{books.map(x => <Cover key={x.id} id={x.id} name={x.name} n={cnt(x.id)} color={bookColor(x)} />)}{inbox && space === 'all' ? <Cover id="inbox" name="Inbox" n={inbox} color="#5F6675" /> : null}
          <button class="cover newbook" data-act="bookNew" aria-label="New notebook"><Ico name="plus" size={28} /><span class="cname">New notebook</span></button></div>
          {nb.newBook ? <form data-form="book" class="capture"><input name="name" placeholder="Name it, like Interview prep" maxlength="40" required aria-label="Notebook name" autocomplete="off" autofocus /><button class="primary">Create</button></form> : null}
          {!S.books.length ? <div class="starters">{STARTERS.map(n => <button key={n} data-act="bookStarter" data-id={n}>{n}</button>)}</div> : null}</div>
        <form data-form="jot" data-keep class="capture jot"><input name="text" placeholder="Jot something down" aria-label="Quick note" required autocomplete="off" /><button class="tonal">Save</button></form>
        <button class="row-btn" data-act="dailyNote"><span>Today's note</span><span class="cnt">{new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' })}</span></button>
        {pinned.length ? <Section title="Pinned" class="lib-sec"><Pages list={pinned} /></Section> : null}
        {rest.length ? <Section title="Recent" class="lib-sec" action={<Layout />}><Pages list={rest.slice(0, 40)} /></Section> : null}
        {past.length ? <Section title="On this day" class="lib-sec"><ul class="list">{past.slice(0, 5).map(p => <li key={p.id}><button class="pg-main" data-act="pageOpen" data-id={p.id}><span class="title">{pageTitle(p)}</span><Meta items={[new Date(p.at).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })]} /></button></li>)}</ul></Section> : null}
        {arch || tn ? <nav class="linklist" aria-label="Put away">{arch ? <button class="row-btn" data-act="noteBook" data-id="archive"><span>Archive</span><span class="cnt">{arch}</span></button> : null}{tn ? <button class="row-btn" data-act="noteBook" data-id="trash"><span>Trash</span><span class="cnt">{tn}</span></button> : null}</nav> : null}
      </Fragment>}
    </div>
  );
}

function Notebook() {
  const b = book(nb.book), arch = nb.book === 'archive', title = b ? b.name : arch ? 'Archive' : 'Inbox';
  const list = (arch ? S.pages.filter(p => p.archived && !p.trashed) : live().filter(p => (b ? p.bookId === b.id : !p.bookId || !book(p.bookId)))).filter(match).sort((x, y) => (y.pinned || 0) - (x.pinned || 0) || (SORTS[nb.sort] || SORTS.recent)(x, y));
  const SORT_L = { recent: 'Recent', created: 'Newest', az: 'A to Z' };
  return (
    <div class="v-notes stackv">
      <header class="top nbhead" style={{ '--bk': b ? bookColor(b) : '#5F6675' }}><div><button class="ghost back" data-act="noteBook" data-id="all"><Ico name="back" size={20} /><span>Library</span></button><h1>{title}</h1><p class="sub"><span>{pagesN(list.length)}</span>{b ? <span>{(SPACES.find(s => s[0] === spaceOf(b)) || [])[1]}</span> : null}</p></div><div class="top-r">{b ? <IconBtn name="edit" data-act="bookManage" aria-expanded={nb.manage} label="Notebook settings" /> : null}</div></header>
      {b && nb.manage ? <section class="manage"><label>Name<input class="book-name" data-bind="bookName" data-id={b.id} defaultValue={b.name} maxlength="40" /></label>
        <div class="swatches" role="group" aria-label="Cover colour">{COVERS.map((c, i) => <button key={c} class={cx('sw-c', bookColor(b) === c && 'on')} style={{ '--bk': c }} data-act="bookColor" data-id={b.id} data-c={c} aria-label={'Cover colour ' + (i + 1)} aria-pressed={bookColor(b) === c} />)}</div>
        <div class="seg" role="group" aria-label="Space">{SPACES.map(([k, l]) => <button key={k} class={spaceOf(b) === k ? 'on' : ''} data-act="bookSpace" data-id={b.id} data-s={k} aria-pressed={spaceOf(b) === k}>{l}</button>)}</div>
        <button class="ghost danger" data-act="bookDel" data-id={b.id}>{nb.confirm === 'b:' + b.id ? 'Tap again. Its pages move to the Inbox' : 'Delete notebook'}</button></section> : null}
      <div class="notes-tools"><Search /><button class="ghost nsort" data-act="noteSort" aria-label={`Sort: ${SORT_L[nb.sort]}. Tap to change`}>{SORT_L[nb.sort] || 'Recent'}</button><Layout /></div>
      {arch ? null : <div class="tplrow" aria-label="Start from a template">{TEMPLATES.map(t => <button key={t[0]} data-act="pageFrom" data-id={t[0]}>{t[1]}</button>)}</div>}
      <Pages list={list} lead={arch ? null : nb.layout === 'list' ? <li key="new"><button class="row-btn newpg" data-act="pageNew"><span>New page</span><Ico name="plus" size={22} /></button></li> : <button key="new" class="pcard newpg" data-act="pageNew"><Ico name="plus" size={30} /><span>New page</span></button>} />
      {!list.length && nb.q ? <p class="muted nores">No page matches that.</p> : null}
    </div>
  );
}
function Trash() {
  const t = trash().sort((a, b) => b.trashed - a.trashed);
  return <div class="v-notes stackv"><header class="top nbhead"><div><button class="ghost back" data-act="noteBook" data-id="all"><Ico name="back" size={20} /><span>Library</span></button><h1>Trash</h1><p class="sub"><span>{t.length ? `${pagesN(t.length)}, kept for ${TRASH_DAYS} days` : 'Empty'}</span></p></div><div class="top-r" /></header>
    {t.length ? <Fragment><ul class="list">{t.map(p => <li key={p.id}><div class="grow"><span class="title">{pageTitle(p)}</span><Meta items={['deleted ' + ago(p.trashed), bookName(p.bookId)]} /></div><button class="tonal" data-act="pageRestore" data-id={p.id}>Restore</button><button class="ghost danger" data-act="pagePurge" data-id={p.id}>{nb.confirm === 'x:' + p.id ? 'Sure?' : 'Delete'}</button></li>)}</ul><button class="ghost danger" data-act="trashEmpty">{nb.confirm === 'trash' ? 'Tap again to empty Trash' : 'Empty Trash'}</button></Fragment> : <Empty>Nothing in Trash.</Empty>}</div>;
}

// ---- a page ----
const BAR = [['taskList', 'tasks', 'Checklist'], ['bulletList', 'bullet', 'Bullets'], ['h2', 'heading', 'Heading'], ['bold', 'bold', 'Bold'], ['highlight', 'highlight', 'Highlight'], ['italic', 'italic', 'Italic'], ['orderedList', 'number', 'Numbers'], ['indent', 'indent', 'Indent'], ['outdent', 'outdent', 'Outdent'], ['quote', 'quote', 'Quote'], ['callout', 'spark', 'Callout'], ['details', 'chevron', 'Fold'], ['table', 'table', 'Table'], ['paragraph', 'text', 'Plain text'], ['undo', 'undo', 'Undo'], ['redo', 'redo', 'Redo']];
function Page() {
  const p = cur(), pr = checkProgress(p), links = extractLinks(pageText(p), 6), out = linkNames(p), back = backlinks(p), docs = (p.files || []).filter(f => !isImage(f)), pics = (p.files || []).filter(isImage);
  return (
    <div class="v-page" key={p.id}>
      <div class="pg-top"><button class="ghost back" data-act="pageClose"><Ico name="back" size={20} /><span>{p.bookId && nb.book !== 'all' ? bookName(p.bookId) : 'Notes'}</span></button>
        <span class="pg-acts"><IconBtn name="sound" class="vh-btn" data-act="listen" data-say={pageText(p).slice(0, 4000)} label="Listen to this page" /><IconBtn name="bookmark" class={cx('pin', p.pinned && 'on')} data-act="pagePin" data-id={p.id} aria-pressed={!!p.pinned} label={p.pinned ? 'Unpin page' : 'Pin page'} /><IconBtn name="more" data-act="pageMore" label="More for this page" /></span></div>
      <section class={'editor paper-' + (p.paper || 'blank')}>
        <textarea class="pg-title" rows="1" data-grow data-bind="pageTitle" placeholder="Title" maxlength="160" aria-label="Page title" value={p.title} />
        <div class="pg-info"><select data-bind="pageBook" aria-label="Notebook"><option value="" selected={!book(p.bookId)}>Inbox</option>{S.books.map(b => <option key={b.id} value={b.id} selected={p.bookId === b.id}>{b.name}</option>)}</select>
          <select data-bind="pagePaper" aria-label="Paper">{PAPERS.map(([k, l]) => <option key={k} value={k} selected={(p.paper || 'blank') === k}>{l} paper</option>)}</select>
          <span data-prog class={pr && pr.done === pr.total ? 'alldone' : ''}>{pr ? `${pr.done}/${pr.total} done` : ''}</span></div>
        <div id="ed-host" class="ed-host" data-own />
      </section>
      {pics.length ? <div class="pg-files">{pics.map(f => <button key={f.id} class="thumb" data-act="fileView" data-id={f.id} aria-label={'Open ' + f.name}><img data-file={f.id} alt={f.name} /></button>)}</div> : null}
      {docs.length ? <ul class="list files">{docs.map(f => <li key={f.id}><Ico name="file" /><div class="grow"><span class="title">{f.name}</span><Meta items={[sizeText(f.size)]} /></div><button class="ghost" data-act="fileOpen" data-id={f.id}>Open</button><IconBtn name="close" size={18} data-act="fileDel" data-id={f.id} label={'Remove ' + f.name} /></li>)}</ul> : null}
      <div class="row"><label class="attach"><input type="file" data-bind="fileAdd" accept="image/*,application/pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv" multiple hidden /><span><Ico name="clip" />Photo or file</span></label>
        {pr && pr.done < pr.total ? <button class="ghost" data-act="pageTasks" data-id={p.id}><Ico name="tasks" />Open items to tasks</button> : null}</div>
      {links.length ? <Links links={links} /> : null}
      {out.length || back.length ? <div class="linked">{out.length ? <Section title="Links to"><div class="row">{out.map(n => <button key={n} class="tonal" data-act="openLink" data-name={n}>{n}{findByTitle(n) ? '' : ' (new)'}</button>)}</div></Section> : null}{back.length ? <Section title="Linked from"><div class="row">{back.map(q => <button key={q.id} data-act="pageOpen" data-id={q.id}>{pageTitle(q)}</button>)}</div></Section> : null}</div> : null}
      <p class="hint" data-words>{wordCount(p)} words, saved {ago(p.upd || p.at)}</p>
      <div class="fmtbar" role="toolbar" aria-label="Format">
        {nb.sug ? <div class="sugs">{nb.sug.map(v => <button key={v} data-act="edFill" data-v={v}>{v.replace(/^\[\[|\]\]$/g, '')}</button>)}</div> : <Fragment>
          <button data-act="edSpeak" aria-label="Speak"><Ico name="mic" size={22} /></button><button class="txt" data-act="lineTask" aria-label="Make this line a task">To task</button>
          {BAR.map(([c, ic, l]) => <button key={c} data-act="edCmd" data-c={c} aria-label={l}><Ico name={ic} size={22} /></button>)}</Fragment>}
      </div>
      {nb.view ? <Viewer p={p} /> : null}
    </div>
  );
}
const Viewer = ({ p }) => { const f = (p.files || []).find(x => x.id === nb.view); return f ? <div class="viewer" role="dialog" aria-label={f.name}><img data-file={f.id} alt={f.name} /><div class="row"><button data-act="fileView" data-id="">Close</button><button data-act="fileOpen" data-id={f.id}>Share</button><button class="ghost danger" data-act="fileDel" data-id={f.id}>Remove</button></div></div> : null; };

app.sheets.page = () => {
  const p = cur(); if (!p) return '';
  const it = (act, ic, label, danger) => <button key={act} class={danger ? 'danger' : ''} data-act={act} data-id={p.id}><Ico name={ic} size={22} /><span>{label}</span></button>;
  return <div><h2>{pageTitle(p)}</h2><div class="menu">{it('pageHistory', 'undo', 'Earlier versions')}{it('askClaude', 'send', 'Ask Claude about this')}{it('pageExport', 'file', 'Export as Markdown')}{it('pageCopy', 'copy', 'Copy the text')}{it('pageToTask', 'tasks', 'Make it a task')}{it('pageDup', 'copy', 'Duplicate')}{it('pageArchive', 'book', p.archived ? 'Bring back from the archive' : 'Archive')}{it('pageDel', 'trash', 'Move to Trash', true)}</div></div>;
};
app.sheets.history = () => {
  const p = cur(); if (!p) return '';
  const v = (p.hist || []).slice().reverse(), words = b => (b || []).map(x => x.x || '').join(' ').trim();
  return <div><h2>Earlier versions</h2>{v.length ? <Fragment><div class="menu">{v.map(x => <button key={x.t} data-act="histRestore" data-t={x.t}><span class="two"><b>{ago(x.t)}</b><span class="muted">{words(x.blocks).slice(0, 110) || 'Empty'}</span></span></button>)}</div><p class="hint">What is on the page now is kept as a version too.</p></Fragment> : <Empty>None yet. One is kept every ten minutes while you write.</Empty>}</div>;
};
app.sheets.insert = () => <div><h2>Add a block</h2><div class="blockgrid">{[['h1', 'heading', 'Big heading'], ['h2', 'heading', 'Heading'], ['paragraph', 'text', 'Text'], ['taskList', 'check', 'Checklist'], ['bulletList', 'bullet', 'Bullets'], ['orderedList', 'number', 'Numbers'], ['quote', 'quote', 'Quote'], ['callout', 'spark', 'Callout'], ['details', 'chevron', 'Fold'], ['table', 'table', 'Table'], ['code', 'text', 'Code']].map(([c, ic, l]) => <button key={c} data-act="edInsert" data-c={c}><Ico name={ic} size={24} /><span>{l}</span></button>)}</div></div>;

function render() {
  if (nb.page && (!cur() || cur().trashed)) nb.page = null;
  document.body.classList.toggle('editing', !!nb.page);
  if (nb.page) return <Page />;
  purge();
  return nb.book === 'trash' ? <Trash /> : nb.book === 'all' ? <Library /> : <Notebook />;
}

const touch = p => { p.upd = Date.now(); };
const open = id => { nb.page = id; nb.confirm = ''; nb.sug = null; nb.view = null; window.scrollTo(0, 0); };

// ---- keeping the page and the editor in step ----
// The editor lives in #ed-host: Preact leaves the inside of that box alone, so it stays put through redraws and goes when the page closes.
function syncBar() {
  const on = activeCmds();
  document.querySelectorAll('.fmtbar [data-c]').forEach(b => { const c = b.dataset.c; b.classList.toggle('on', on.includes(c)); if (c === 'undo') b.disabled = !canUndo(); if (c === 'redo') b.disabled = !canRedo(); });
  const t = typing(); let s = null;
  if (t) { const q = t.q.toLowerCase(), has = x => x.toLowerCase().includes(q); s = (t.kind === '[[' ? live().filter(p => p.id !== nb.page).map(pageTitle).filter(has).map(x => `[[${x}]]`) : t.kind === '#' ? allTags().map(x => x[0]).filter(x => has(x) && x !== '#' + q) : allPeople().filter(x => has(x) && x.toLowerCase() !== '@' + q)).slice(0, 8); if (!s.length) s = null; }
  if (JSON.stringify(s) !== JSON.stringify(nb.sug)) { nb.sug = s; rerender(); }
}
// Before an edit changes a page, its text is kept if the last kept version is over ten minutes old (the newest 20 stay).
const HIST_GAP = 10 * 60 * 1000, HIST_MAX = 20;
function snapshot(p, force) {
  if (!p.doc || !p.blocks || !p.blocks.some(b => (b.x || '').trim())) return;
  const l = (p.hist ||= []), last = l[l.length - 1];
  if (!force && last && Date.now() - last.t < HIST_GAP) return;
  l.push({ t: Date.now(), doc: p.doc, blocks: p.blocks }); while (l.length > HIST_MAX) l.shift();
}
function onEdit(ed) {
  const p = cur(); if (!p) return;
  snapshot(p);
  p.doc = ed.getJSON(); p.blocks = docToBlocks(p.doc); touch(p); save();
  const w = document.querySelector('[data-words]'); if (w) w.textContent = `${wordCount(p)} words, saved just now`;
  const pr = checkProgress(p), g = document.querySelector('[data-prog]'); if (g) { g.textContent = pr ? `${pr.done}/${pr.total} done` : ''; g.classList.toggle('alldone', !!pr && pr.done === pr.total); }
}
let edToken = 0;
function ensureEditor() {
  const host = document.getElementById('ed-host'), p = ui.view === 'notes' && nb.page ? cur() : null;
  if (!host || !p) { if (hasEditor()) destroyEditor(); return; }
  if (editorPage() === p.id && host.querySelector('.ProseMirror')) return;
  const token = ++edToken;
  mountEditor(host, p, { onChange: onEdit, onSelect: syncBar, onSlash: () => { ui.sheet = { kind: 'insert' }; rerender(); } }).then(() => { if (token === edToken) syncBar(); });
}
app.after.push(ensureEditor);

register({
  id: 'notes', label: 'Notes', render,
  actions: {
    noteBook: d => { nb.book = d.id; nb.confirm = ''; nb.newBook = false; nb.manage = false; nb.q = ''; },
    noteSort: d => { const o = ['recent', 'created', 'az']; nb.sort = d.id || o[(o.indexOf(nb.sort) + 1) % o.length]; },
    bookNew: () => { nb.newBook = !nb.newBook; },
    pageFrom: d => { const p = fromTemplate(d.id, nb.book !== 'all' && nb.book !== 'inbox' && nb.book !== 'trash' ? nb.book : ''); if (p) { open(p.id); nb.focus = { sel: '.pg-title' }; } },
    noteTag: d => { nb.q = nb.q === d.id ? '' : d.id; },
    noteSpace: d => { nb.space = d.id; },
    noteAge: d => { nb.age = d.id; },
    searchKeep: () => { const q = (nb.q || '').trim(); if (!q) return; const l = S.noteSearches ||= []; const i = l.indexOf(q); if (i >= 0) l.splice(i, 1); else l.unshift(q); },
    bookSpace: d => { const b = book(d.id); if (b) b.space = d.s; },
    pageArchive: d => { const p = page(d.id); if (!p) return; p.archived = !p.archived; ui.sheet = null; if (nb.page === p.id && p.archived) nb.page = null; toast(p.archived ? 'Moved to the archive' : 'Back in the library', () => { p.archived = !p.archived; }); },
    noteForEvent: d => { const p = eventNote(d.title, d.d); ui.view = 'notes'; open(p.id); },
    lineTask: () => { const q = parseQuick(lineText().replace(/^\[.?\]\s*/, '')); if (!q.title) { toast('Put the caret on a line with some words first'); return; } const k = { id: uid(), title: q.title.slice(0, 140), due: q.due, time: q.time, repeat: q.repeat, important: q.important, done: false, kind: 'Task', note: 'From the note "' + pageTitle(cur()) + '"' }; S.tasks.push(k); toast(q.due ? `Task added for ${fmtDay(q.due)}` : 'Task added', () => { S.tasks = S.tasks.filter(x => x !== k); }); },
    edFill: d => { complete(d.v); },
    edSpeak: async () => { try { const t = await hear(); if (t) insertText(t + ' '); } catch (e) { toast(e.message || 'Voice is not available here.'); } },
    askClaude: d => { const p = page(d.id); if (!p) return; ui.sheet = null; const text = `About this note of mine:\n\n${pageMd(p, pageTitle(p))}`, sh = window.Capacitor?.Plugins?.Share; if (isNative() && sh) sh.share({ title: pageTitle(p), text, dialogTitle: 'Send to Claude' }).catch(() => {}); else if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast('Copied. Paste it into Claude.')).catch(() => {}); },
    dailyNote: () => { const t = today(); const p = dailyNote(agendaOn(t).filter(e => e.kind !== 'mail').map(e => e.title)); open(p.id); },
    openLink: d => { let p = findByTitle(d.name); if (!p) p = addPage({ title: d.name }); open(p.id); },
    bookManage: () => { nb.manage = !nb.manage; },
    bookColor: d => { const b = book(d.id); if (b) b.color = d.c; },
    noteLayout: () => { nb.layout = nb.layout === 'list' ? 'grid' : 'list'; },
    bookStarter: d => { nb.book = ensureBook(d.id).id; },
    bookDel: d => { if (nb.confirm !== 'b:' + d.id) { nb.confirm = 'b:' + d.id; return; } S.pages.forEach(p => { if (p.bookId === d.id) p.bookId = ''; }); S.books = S.books.filter(b => b.id !== d.id); nb.book = 'all'; nb.confirm = ''; },
    pageNew: () => { const p = addPage({ bookId: nb.book !== 'all' && nb.book !== 'inbox' && nb.book !== 'trash' ? nb.book : '' }); open(p.id); nb.focus = { sel: '.pg-title' }; },
    pageOpen: d => { open(d.id); },
    pageClose: () => { nb.page = null; nb.confirm = ''; },
    pageMore: () => { ui.sheet = { kind: 'page' }; },
    pagePin: d => { const p = page(d.id); if (p) p.pinned = !p.pinned; },
    // Deleting is one tap: the page goes to Trash (kept 30 days) and the toast offers Undo.
    pageDel: d => { const p = page(d.id); if (!p) return; p.trashed = Date.now(); if (nb.page === p.id) nb.page = null; nb.confirm = ''; ui.sheet = null; toast(`Moved "${pageTitle(p).slice(0, 40)}" to Trash`, () => { delete p.trashed; }); },
    pageRestore: d => { const p = page(d.id); if (p) delete p.trashed; if (!trash().length) nb.book = 'all'; },
    pagePurge: d => { if (nb.confirm !== 'x:' + d.id) { nb.confirm = 'x:' + d.id; return; } dropFiles(S.pages.filter(p => p.id === d.id)); S.pages = S.pages.filter(p => p.id !== d.id); nb.confirm = ''; if (!trash().length) nb.book = 'all'; },
    trashEmpty: () => { if (nb.confirm !== 'trash') { nb.confirm = 'trash'; return; } dropFiles(trash()); S.pages = S.pages.filter(p => !p.trashed); nb.confirm = ''; nb.book = 'all'; },
    pageCopy: d => { const p = page(d.id); if (p && navigator.clipboard) navigator.clipboard.writeText(pageText(p)).then(() => toast('Copied')).catch(() => {}); ui.sheet = null; },
    pageToTask: d => { const p = page(d.id); if (!p) return; const title = pageTitle(p).slice(0, 140); if (!S.tasks.some(t => !t.done && t.title === title)) S.tasks.push({ id: uid(), title, due: '', time: '', repeat: '', important: false, done: false, kind: 'Task', note: 'From the note "' + title + '"' }); ui.sheet = null; toast('Task added'); },
    pageDup: d => { const p = page(d.id); if (!p) return; const c = addPage({ title: (p.title || pageTitle(p)) + ' (copy)', bookId: p.bookId, blocks: p.blocks.map(b => ({ ...b, id: uid() })), files: [] }); if (p.doc) c.doc = JSON.parse(JSON.stringify(p.doc)); c.paper = p.paper; ui.sheet = null; open(c.id); },
    fileView: d => { nb.view = d.id || null; },
    fileOpen: d => { const f = (cur()?.files || []).find(x => x.id === d.id); if (f) openFile(f).catch(() => toast('That file could not be opened.')); },
    fileDel: d => { const p = cur(); const f = (p?.files || []).find(x => x.id === d.id); if (!f) return; p.files = p.files.filter(x => x.id !== f.id); nb.view = null; touch(p); toast(`Removed ${f.name}`, () => { p.files.push(f); }); setTimeout(() => { if (!p.files.some(x => x.id === f.id)) removeFile(f); }, 7000); },
    pageTasks: d => { const p = page(d.id); if (p) { const n = checklistToTasks(p); toast(n ? `${n} task${n === 1 ? '' : 's'} added` : 'Those are already tasks'); } },
    pageExport: d => { const p = page(d.id); if (!p) return; ui.sheet = null; const t = pageTitle(p); saveBackup(fileName(t), pageMd(p, t, bookName(p.bookId)), 'text/markdown').catch(() => toast('Could not export the page.')); },
    pageHistory: () => { ui.sheet = { kind: 'history' }; },
    histRestore: d => {
      const p = cur(), v = p && (p.hist || []).find(x => String(x.t) === d.t); if (!v) return;
      snapshot(p, true); p.doc = JSON.parse(JSON.stringify(v.doc)); p.blocks = JSON.parse(JSON.stringify(v.blocks)); touch(p);
      ui.sheet = null; destroyEditor(); toast('Earlier version restored');
    },
    edCmd: d => { runCmd(d.c); },
    edInsert: d => { ui.sheet = null; insertCmd(d.c); },
  },
  forms: {
    jot: f => { quickNote(f.text); },
    book: f => { const n = (f.name || '').trim(); if (n) { nb.book = ensureBook(n, nb.space !== 'all' ? nb.space : undefined).id; nb.newBook = false; } },
  },
  inputs: {
    noteSearch: el => { nb.q = el.value; rerender(); },
    fileAdd: el => {
      const p = cur(); if (!p || !el.files.length) return;
      Promise.all([...el.files].map(f => saveFile(f).then(m => { (p.files ||= []).push(m); }).catch(e => toast(e.message || 'That file could not be saved.'))))
        .then(() => { touch(p); commit(); });
    },
    bookName: el => { const b = book(el.dataset.id); if (b) b.name = el.value.slice(0, 40) || b.name; },
    pageTitle: el => { const p = cur(); if (p) { p.title = el.value.replace(/\n/g, ' '); touch(p); grow(el); } },
    pagePaper: el => { const p = cur(); if (p) { p.paper = el.value; touch(p); commit(); } },
    pageBook: el => { const p = cur(); if (p) { p.bookId = el.value; touch(p); } },
  },
});

// Press and hold a page in the list for its menu.
app.menus.page = id => { const p = page(id); if (!p || p.trashed) return [];
  return [{ label: 'Open', icon: icon('edit', 19), act: 'pageOpen', data: { id } }, { label: p.pinned ? 'Unpin' : 'Pin to the top', icon: icon('bookmark', 19), act: 'pagePin', data: { id } },
    { label: 'Duplicate', icon: icon('file', 19), act: 'pageDup', data: { id } }, { label: p.archived ? 'Bring back from the archive' : 'Archive', icon: icon('book', 19), act: 'pageArchive', data: { id } }, { label: 'Move to Trash', icon: icon('trash', 19), act: 'pageDel', data: { id }, danger: true }]; };

function grow(el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }

// After every draw: size the text boxes to their text, and put the caret where an edit asked for it.
app.after.push(() => {
  if (ui.view !== 'notes') document.body.classList.remove('editing');
  document.querySelectorAll('img[data-file]').forEach(img => { const f = (cur()?.files || []).find(x => x.id === img.dataset.file); if (f) fileURL(f).then(u => { img.src = u; }).catch(() => { img.alt = 'Missing file'; }); });
  document.querySelectorAll('textarea[data-grow]').forEach(grow);
  const f = nb.focus; nb.focus = null;
  if (!f || ui.view !== 'notes') return;
  const el = document.querySelector(f.sel);
  if (!el) return;
  el.focus({ preventScroll: false });
  const pos = f.pos === undefined ? el.value.length : f.pos;
  try { el.setSelectionRange(pos, pos); } catch { /* not a text box */ }
});

// Enter in the title moves to the text instead of adding a line break to the title.
const isTitle = e => e.target && e.target.matches && e.target.matches('textarea.pg-title');
document.addEventListener('keydown', e => { if (isTitle(e) && e.key === 'Enter') { e.preventDefault(); focusStart(); } });
document.addEventListener('beforeinput', e => { if (isTitle(e) && (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak')) { e.preventDefault(); focusStart(); } });
// Tapping the format bar must not take the keyboard away from the text being edited.
document.addEventListener('pointerdown', e => { if (e.target.closest && e.target.closest('.fmtbar')) e.preventDefault(); });
