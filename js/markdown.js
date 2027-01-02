// Notes as Markdown: export a page or everything, and read .md or .txt files back in as pages.
import { blk } from './notes.js';

const mark = n => {
  let s = n.text || '';
  (n.marks || []).forEach(m => { if (m.type === 'bold') s = `**${s}**`; else if (m.type === 'italic') s = `*${s}*`; else if (m.type === 'highlight') s = `==${s}==`; else if (m.type === 'code') s = '`' + s + '`'; });
  return s;
};
const inline = n => (n.content || []).map(c => (c.type === 'text' ? mark(c) : c.type === 'hardBreak' ? '  \n' : inline(c))).join('');

function block(n, ind = '') {
  const c = n.content || [];
  switch (n.type) {
    case 'paragraph': return [ind + inline(n)];
    case 'heading': return ['#'.repeat(n.attrs?.level || 2) + ' ' + inline(n)];
    case 'blockquote': return c.flatMap(x => block(x)).map(l => '> ' + l);
    case 'callout': return c.flatMap(x => block(x)).map((l, i) => '> ' + (i === 0 ? '**Note:** ' : '') + l);
    case 'details': return [`**${inline(c.find(x => x.type === 'detailsSummary') || {})}**`, ...(c.find(x => x.type === 'detailsContent')?.content || []).flatMap(x => block(x))];
    case 'codeBlock': return ['```', c.map(x => x.text || '').join(''), '```'];
    case 'bulletList': case 'orderedList': case 'taskList':
      return c.flatMap((li, i) => {
        const mk = n.type === 'bulletList' ? '- ' : n.type === 'orderedList' ? `${i + 1}. ` : li.attrs?.checked ? '- [x] ' : '- [ ] ';
        const kids = li.content || [], first = kids.find(x => x.type === 'paragraph');
        return [ind + mk + (first ? inline(first) : ''), ...kids.filter(x => x !== first).flatMap(x => block(x, ind + '  '))];
      });
    case 'table': {
      const rows = c.map(r => '| ' + (r.content || []).map(cell => (cell.content || []).map(inline).join(' ').replace(/\|/g, '\\|')).join(' | ') + ' |');
      if (rows.length) rows.splice(1, 0, '|' + ' --- |'.repeat((c[0].content || []).length));
      return rows;
    }
    default: return c.flatMap(x => block(x, ind));
  }
}
function fromBlocks(bl) {
  let num = 0;
  return bl.map(b => {
    const ind = '  '.repeat(b.l || 0); num = b.t === 'n' ? num + 1 : 0;
    return b.t === 'h' ? '## ' + b.x : b.t === 'b' ? ind + '- ' + b.x : b.t === 'n' ? `${ind}${num}. ${b.x}` : b.t === 'c' ? `${ind}- [${b.d ? 'x' : ' '}] ${b.x}` : b.t === 'q' ? '> ' + b.x : b.x;
  });
}
export function pageMd(p, title, book) {
  const lines = p.doc && p.doc.content ? p.doc.content.flatMap(n => [...block(n), '']) : fromBlocks(p.blocks || []).flatMap(l => [l, '']);
  return `# ${title}\n${book ? `\nNotebook: ${book}\n` : ''}\n${lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}
export const fileName = title => (title.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'note') + '.md';

// Reading Markdown back: headings, bullets, numbers, checkboxes, quotes, and plain lines; two spaces of indent make a deeper level.
export function mdToPage(text, fallback = 'Imported note') {
  const lines = String(text).replace(/\r/g, '').split('\n');
  let title = '', blocks = [];
  lines.forEach(raw => {
    if (!raw.trim()) return;
    const ind = Math.min(2, Math.floor((raw.match(/^ */)[0].length) / 2)), s = raw.trim();
    let m;
    if ((m = s.match(/^(#{1,6})\s+(.*)$/))) { if (!title && m[1] === '#') title = m[2]; else blocks.push(blk('h', m[2])); }
    else if ((m = s.match(/^[-*+]\s+\[([ xX])\]\s+(.*)$/))) { const b = blk('c', m[2], ind); b.d = m[1] !== ' '; blocks.push(b); }
    else if ((m = s.match(/^[-*+]\s+(.*)$/))) blocks.push(blk('b', m[1], ind));
    else if ((m = s.match(/^\d+[.)]\s+(.*)$/))) blocks.push(blk('n', m[1], ind));
    else if ((m = s.match(/^>\s?(.*)$/))) blocks.push(blk('q', m[1]));
    else blocks.push(blk('p', s));
  });
  return { title: (title || fallback).slice(0, 160), blocks: blocks.length ? blocks : [blk()] };
}
