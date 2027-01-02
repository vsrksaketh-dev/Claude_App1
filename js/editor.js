// The notes editor, built on Tiptap (ProseMirror). It is loaded only when a page is opened.
// A page keeps two copies of its text: `doc` (the editor's own JSON, with bold, highlight, tables and callouts) and `blocks` (the plain lines that
// search, previews, checklist-to-tasks, widgets and backups already understand). The editor writes both on every change; a page that has no `doc`
// yet (every older page, templates, quick jots) is turned into one from its `blocks` when it is first opened, so nothing is lost.
import { blk } from './notes.js';

// ---- blocks <-> doc ----
const txt = x => (x ? [{ type: 'text', text: x }] : []);
const para = x => ({ type: 'paragraph', content: txt(x) });
export function blocksToDoc(blocks) {
  const content = [];
  const list = t => ({ type: t === 'b' ? 'bulletList' : t === 'n' ? 'orderedList' : 'taskList', content: [] });
  const item = (t, b) => (t === 'c' ? { type: 'taskItem', attrs: { checked: !!b.d }, content: [para(b.x)] } : { type: 'listItem', content: [para(b.x)] });
  for (let i = 0; i < blocks.length;) {
    const b = blocks[i];
    if (b.t === 'b' || b.t === 'n' || b.t === 'c') {
      const t = b.t, stack = [];
      for (; i < blocks.length && blocks[i].t === t; i++) {
        const lvl = Math.min(2, blocks[i].l || 0);
        while (stack.length && stack[stack.length - 1].lvl > lvl) stack.pop();
        if (!stack.length || stack[stack.length - 1].lvl < lvl) {
          const L = list(t);
          if (stack.length) stack[stack.length - 1].list.content[stack[stack.length - 1].list.content.length - 1].content.push(L); else content.push(L);
          stack.push({ list: L, lvl });
        }
        stack[stack.length - 1].list.content.push(item(t, blocks[i]));
      }
      continue;
    }
    if (b.t === 'h') content.push({ type: 'heading', attrs: { level: 2 }, content: txt(b.x) });
    else if (b.t === 'q') content.push({ type: 'blockquote', content: [para(b.x)] });
    else content.push(para(b.x));
    i++;
  }
  return { type: 'doc', content: content.length ? content : [para('')] };
}
const tx = n => (n.text !== undefined ? n.text : (n.content || []).map(tx).join(n.type === 'paragraph' || n.type === 'heading' ? '' : ' ')).trim();
export function docToBlocks(doc) {
  const out = [];
  const walk = (n, lvl) => {
    const c = n.content || [];
    if (n.type === 'paragraph' || n.type === 'codeBlock') out.push(blk('p', tx(n)));
    else if (n.type === 'heading') out.push(blk('h', tx(n)));
    else if (n.type === 'blockquote' || n.type === 'callout') out.push(blk('q', c.map(tx).join(' ')));
    else if (n.type === 'bulletList' || n.type === 'orderedList' || n.type === 'taskList') {
      const t = n.type === 'bulletList' ? 'b' : n.type === 'orderedList' ? 'n' : 'c';
      c.forEach(it => {
        const first = (it.content || []).find(x => x.type === 'paragraph');
        const b = blk(t, first ? tx(first) : '', Math.min(2, lvl)); if (t === 'c') b.d = !!(it.attrs && it.attrs.checked); out.push(b);
        (it.content || []).filter(x => /List$/.test(x.type)).forEach(sub => walk(sub, lvl + 1));
      });
    } else if (n.type === 'details') c.forEach(x => (x.type === 'detailsSummary' ? out.push(blk('p', tx(x))) : (x.content || []).forEach(y => walk(y, lvl))));
    else if (n.type === 'table') c.forEach(r => out.push(blk('p', (r.content || []).map(tx).join(' | '))));
    else c.forEach(x => walk(x, lvl));
  };
  (doc.content || []).forEach(n => walk(n, 0));
  return out.length ? out : [blk()];
}

// ---- the editor ----
let ed = null, edPage = null, T = null;
export const editorPage = () => edPage;
export const hasEditor = () => !!ed;

export async function mountEditor(host, page, { onChange, onSelect, onSlash }) {
  T = T || await import('tiptap');
  destroyEditor();
  host.innerHTML = '';
  const Callout = T.Node.create({
    name: 'callout', group: 'block', content: 'block+', defining: true,
    parseHTML() { return [{ tag: 'div[data-callout]' }]; },
    renderHTML({ HTMLAttributes }) { return ['div', T.mergeAttributes(HTMLAttributes, { 'data-callout': '', class: 'callout' }), 0]; },
    addCommands() { return { toggleCallout: () => ({ commands, state, chain }) => {
      // Inside a list the text cannot be wrapped, so the callout goes in as a new block after the list.
      if (state.selection.$from.depth > 1 && /List$/.test(state.selection.$from.node(1).type.name)) {
        const at = state.selection.$from.after(1);
        return chain().insertContentAt(at, { type: this.name, content: [{ type: 'paragraph' }] }).focus(at + 2).run();
      }
      return commands.toggleWrap(this.name);
    } }; },
  });
  // "[] " at the start of a line makes a checklist, like the old editor (Tiptap's own rule needs "[ ] ").
  const EmptyTask = T.Extension.create({
    name: 'emptyTask',
    addInputRules() { return [new T.InputRule({ find: /^\[\]\s$/, handler: ({ range, chain }) => { chain().deleteRange(range).toggleTaskList().run(); } })]; },
  });
  ed = new T.Editor({
    element: host,
    extensions: [T.StarterKit.configure({ heading: { levels: [1, 2, 3] } }), T.TaskList, T.TaskItem.configure({ nested: true }), T.Highlight, T.Table.configure({ resizable: false }), T.TableRow, T.TableHeader, T.TableCell, Callout, EmptyTask, T.Details.configure({ persist: true, HTMLAttributes: { class: 'toggle' } }), T.DetailsSummary, T.DetailsContent,
      T.Placeholder.configure({ includeChildren: true, placeholder: ({ node }) => (node.type.name === 'detailsSummary' ? 'Title of this fold' : 'Write, or type / for blocks') })],
    content: page.doc || blocksToDoc(page.blocks),
    editorProps: {
      attributes: { class: 'pm', 'aria-label': 'Page text', spellcheck: 'true' },
      handleKeyDown: (view, e) => {
        if (e.key === '/' && !e.ctrlKey && !e.metaKey) { const { $from } = view.state.selection; if ($from.parent.type.name === 'paragraph' && $from.parent.content.size === 0) setTimeout(onSlash, 0); }
        return false;
      },
    },
    onUpdate: ({ editor }) => onChange(editor),
    onSelectionUpdate: () => onSelect && onSelect(),
    onTransaction: () => onSelect && onSelect(),
  });
  edPage = page.id;
  return ed;
}
export function destroyEditor() { if (ed) { try { ed.destroy(); } catch { /* already gone */ } } ed = null; edPage = null; }
export const focusStart = () => ed && ed.chain().focus('start').run();
export const focusEnd = () => ed && ed.chain().focus('end').run();

const sink = e => e.chain().focus().sinkListItem('listItem').run() || e.chain().focus().sinkListItem('taskItem').run();
const lift = e => e.chain().focus().liftListItem('listItem').run() || e.chain().focus().liftListItem('taskItem').run();
const CMD = {
  paragraph: e => e.chain().focus().clearNodes().setParagraph().run(),
  h1: e => e.chain().focus().toggleHeading({ level: 1 }).run(), h2: e => e.chain().focus().toggleHeading({ level: 2 }).run(), h3: e => e.chain().focus().toggleHeading({ level: 3 }).run(),
  bold: e => e.chain().focus().toggleBold().run(), italic: e => e.chain().focus().toggleItalic().run(), highlight: e => e.chain().focus().toggleHighlight().run(),
  bulletList: e => e.chain().focus().toggleBulletList().run(), orderedList: e => e.chain().focus().toggleOrderedList().run(), taskList: e => e.chain().focus().toggleTaskList().run(),
  quote: e => e.chain().focus().toggleBlockquote().run(), callout: e => e.chain().focus().toggleCallout().run(), code: e => e.chain().focus().toggleCodeBlock().run(),
  table: e => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  details: e => (e.isActive('details') ? e.chain().focus().unsetDetails().run() : e.chain().focus().setDetails().updateAttributes('details', { open: true }).run()),
  indent: sink, outdent: lift, undo: e => e.chain().focus().undo().run(), redo: e => e.chain().focus().redo().run(),
};
export function runCmd(c) { if (ed && CMD[c]) CMD[c](ed); }
// Remove the "/" that opened the insert menu, then run the chosen command.
export function insertCmd(c) {
  if (!ed) return;
  ed.chain().focus().command(({ tr, state }) => { const f = state.selection.from; if (f > 1 && state.doc.textBetween(f - 1, f) === '/') tr.delete(f - 1, f); return true; }).run();
  runCmd(c);
}
const ACTIVE = { paragraph: e => e.isActive('paragraph') && !e.isActive('bulletList') && !e.isActive('orderedList') && !e.isActive('taskList') && !e.isActive('blockquote'), h2: e => e.isActive('heading'), bold: e => e.isActive('bold'), italic: e => e.isActive('italic'), highlight: e => e.isActive('highlight'),
  bulletList: e => e.isActive('bulletList'), orderedList: e => e.isActive('orderedList'), taskList: e => e.isActive('taskList'), quote: e => e.isActive('blockquote'), callout: e => e.isActive('callout'), table: e => e.isActive('table'), details: e => e.isActive('details') };
export const activeCmds = () => (ed ? Object.keys(ACTIVE).filter(k => { try { return ACTIVE[k](ed); } catch { return false; } }) : []);
export const canUndo = () => !!ed && ed.can().undo(), canRedo = () => !!ed && ed.can().redo();

// The word being typed that could be completed: [[page, #tag or @person. Returns { kind, q } or null.
export function typing() {
  if (!ed || !ed.isFocused) return null;
  const { $from, empty } = ed.state.selection; if (!empty) return null;
  const before = $from.parent.textBetween(0, $from.parentOffset, '\n', ' ').slice(-60);
  const m = before.match(/(\[\[)([^\[\]]*)$/) || before.match(/(?:^|\s)([#@])([\p{L}\d_-]*)$/u);
  return m ? { kind: m[1], q: m[2] } : null;
}
export function complete(text) {
  const t = typing(); if (!t) return;
  const to = ed.state.selection.from; ed.chain().focus().insertContentAt({ from: to - t.q.length - t.kind.length, to }, text + ' ').run();
}
export const insertText = text => ed && ed.chain().focus().insertContent(text).run();
// The line the caret is on, as plain text (for "make this line a task").
export const lineText = () => (ed ? ed.state.selection.$from.parent.textContent.trim() : '');
