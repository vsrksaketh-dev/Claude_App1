// Bringing notes in: Markdown or text files, a Google Keep export (Takeout, .zip or its .json files) and a Notion export (.zip of
// Markdown). Everything is read on the phone. A zip is opened with the browser's own inflate, so this needs no library.
import { blk, addPage, ensureBook } from './notes.js';
import { mdToPage } from './markdown.js';

// Reads a zip's central directory and returns [{ name, text() }] for its files.
export async function unzip(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf), out = [], dec = new TextDecoder();
  let e = buf.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('That zip could not be read.');
  let p = v.getUint32(e + 16, true); const n = v.getUint16(e + 10, true);
  for (let i = 0; i < n && v.getUint32(p, true) === 0x02014b50; i++) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true), name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (name.endsWith('/')) continue;
    const bytes = async () => { const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = u8.slice(s, s + size); return method === 0 ? raw.buffer : new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer(); };
    out.push({ name, bytes, text: async () => dec.decode(await bytes()) });
  }
  return out;
}

// One Keep note (its .json) as a page; empty and binned notes are left out.
export function keepPage(j) {
  if (!j || j.isTrashed || (j.textContent === undefined && !j.listContent)) return null;
  const blocks = j.listContent ? j.listContent.map(x => ({ ...blk('c', String(x.text || '')), d: !!x.isChecked })) : mdToPage(j.textContent).blocks;
  const tags = (j.labels || []).map(l => '#' + String(l.name).trim().replace(/\s+/g, '-')); if (tags.length) blocks.push(blk('p', tags.join(' ')));
  if (!(j.title || '').trim() && !blocks.some(b => b.x.trim())) return null;
  const at = Math.round((j.createdTimestampUsec || j.userEditedTimestampUsec || Date.now() * 1000) / 1000), upd = Math.round((j.userEditedTimestampUsec || at * 1000) / 1000);
  return { title: (j.title || '').slice(0, 160), blocks, pinned: !!j.isPinned, archived: !!j.isArchived || undefined, at, upd };
}
const clean = s => s.replace(/\.\w+$/, '').replace(/\s+[0-9a-f]{32}$/i, '').trim();   // Notion ends every name with a 32-letter id

async function fromZip(buf, depth = 0) {
  let n = 0;
  for (const f of await unzip(buf)) {
    if (/\.zip$/i.test(f.name) && depth < 2) n += await fromZip(await f.bytes(), depth + 1);
    else if (/\.json$/i.test(f.name) && /keep/i.test(f.name)) { let j = null; try { j = JSON.parse(await f.text()); } catch { /* not a note */ } const p = keepPage(j); if (p) { addPage({ ...p, bookId: ensureBook('Google Keep', 'personal').id }); n++; } }
    else if (/\.(md|markdown|txt)$/i.test(f.name)) { const parts = f.name.split('/'), x = mdToPage(await f.text(), clean(parts[parts.length - 1])), dir = parts.length > 1 ? clean(parts.find(d => !/^(export|part)[-_ ]?/i.test(d) && d !== parts[parts.length - 1]) || '') : ''; addPage({ ...x, bookId: dir ? ensureBook(dir.slice(0, 40)).id : '' }); n++; }
  }
  return n;
}
// Any file the person picked. Returns how many pages came in.
export async function importNotes(file) {
  if (/\.zip$/i.test(file.name)) return fromZip(await file.arrayBuffer());
  const text = await file.text();
  if (/\.json$/i.test(file.name)) { const p = keepPage(JSON.parse(text)); if (!p) return 0; addPage({ ...p, bookId: ensureBook('Google Keep', 'personal').id }); return 1; }
  addPage(mdToPage(text, clean(file.name))); return 1;
}
