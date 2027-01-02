// Updates a container to match a new HTML string by changing only what differs, so the rest of the screen keeps its place:
// scroll position, the focused field and its caret, open menus, running animations. Rows with a data-flip, data-key or id keep
// their identity when a list re-sorts (they move, they are not rebuilt), which is what lets the list glide.
// Pure DOM, no dependencies; the quick-add box, the notes editor and any field being typed in are left alone.

const keyOf = n => (n.nodeType === 1 ? n.getAttribute('data-flip') || n.getAttribute('data-key') || n.id || '' : '');
const isEditable = el => el.isContentEditable || el.hasAttribute?.('contenteditable');

export function morphHTML(container, html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  morphChildren(container, tpl.content);
}

function morphChildren(parent, source) {
  const oldKids = [...parent.childNodes], newKids = [...source.childNodes];
  const byKey = new Map();
  oldKids.forEach(n => { const k = keyOf(n); if (k) byKey.set(k, n); });
  const claimed = new Set();
  let ref = parent.firstChild;
  for (const nn of newKids) {
    const k = keyOf(nn);
    let match = null;
    if (k) { const o = byKey.get(k); if (o && !claimed.has(o) && o.nodeName === nn.nodeName) match = o; }
    else {
      for (let o = ref; o; o = o.nextSibling) {
        if (claimed.has(o) || keyOf(o) || o.nodeName !== nn.nodeName) continue;
        match = o; break;
      }
    }
    if (match) {
      claimed.add(match);
      if (match !== ref) parent.insertBefore(match, ref); else ref = ref.nextSibling;
      morphNode(match, nn);
    } else {
      parent.insertBefore(nn, ref);
      claimed.add(nn);
    }
  }
  for (const o of oldKids) if (!claimed.has(o)) o.remove();
}

function morphNode(o, n) {
  if (o.nodeType !== 1) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; return; }
  syncAttrs(o, n);
  if (n.hasAttribute('data-own')) return;   // a box another library owns (the notes editor): never touch what is inside
  const tag = o.nodeName;
  if (tag === 'INPUT') {
    if (o.type === 'checkbox' || o.type === 'radio') o.checked = n.hasAttribute('checked');
    else if ((o !== document.activeElement || n.hasAttribute('data-controlled')) && o.value !== (n.getAttribute('value') ?? '')) o.value = n.getAttribute('value') ?? '';
    return;
  }
  // A field being typed in keeps what the person typed, unless the screen says it owns the text (data-controlled: the notes lines,
  // whose text the editor itself rewrites when "- " becomes a bullet) and the text really differs.
  if (tag === 'TEXTAREA') { if ((o !== document.activeElement || n.hasAttribute('data-controlled')) && o.value !== n.value) o.value = n.value; return; }
  if (tag === 'SELECT') {
    morphChildren(o, n);
    if (o !== document.activeElement) { const sel = [...n.options].findIndex(x => x.hasAttribute('selected')); if (sel >= 0) o.selectedIndex = sel; }
    return;
  }
  // Something being typed in (the notes editor, a text box inside this node): never rewrite its content.
  if (isEditable(o) && (o === document.activeElement || o.contains(document.activeElement))) return;
  morphChildren(o, n);
}

function syncAttrs(o, n) {
  for (const a of [...o.attributes]) if (!n.hasAttribute(a.name) && !(o.nodeName === 'DETAILS' && a.name === 'open')) o.removeAttribute(a.name);
  for (const a of [...n.attributes]) if (o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value);
}
