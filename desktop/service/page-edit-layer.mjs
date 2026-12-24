import { tokenize } from './page-edit.mjs';

// The editing layer inside desktop reports. The desktop prelude carries it into
// every HTML report; it does nothing until the app switches it on, and then only
// on elements a page builder marked with data-edit (page-edit.mjs). A click turns
// such an element into an editable copy of its own markup, as the page file has it,
// so each piece maps to the tokens the service checks. On Enter the layer sends the
// new content as parts: untouched pieces by number, changed text and new formatting
// as markup. A name (data-edit-as="text") is edited as plain text, and after a save
// every copy of it on the page (the same data-name) shows the new text. A mark inside
// a link or a button, such as a menu entry, opens on a double click. It talks only to
// the app's own origin; the service checks every save.

function layer(trusted, tokenize) {
  if (window.top === window || !trusted) return;
  const INLINE = new Set(['a', 'b', 'strong', 'i', 'em', 'code', 's', 'del', 'strike', 'u', 'small', 'sub', 'sup', 'mark', 'kbd', 'abbr', 'cite', 'q', 'var', 'samp', 'time', 'br', 'wbr']);
  const NEW = { b: 'strong', strong: 'strong', i: 'em', em: 'em', code: 'code', s: 's', strike: 's', del: 's' };
  const INTERACTIVE = 'a,button,summary,label,[role=link],[role=button]';
  const nbsp = String.fromCharCode(160);
  let on = false, annotating = false, editing = null, serial = 0, host = null, bar = null;
  const replies = new Map();
  const post = message => parent.postMessage(message, trusted);
  const ask = (type, data) => new Promise(resolve => { const id = ++serial; replies.set(id, resolve); post({ type, id, ...data }); });
  const active = () => on && !annotating;
  const sync = () => {
    if (active()) document.documentElement.setAttribute('data-mrmak-edit', '');
    else document.documentElement.removeAttribute('data-mrmak-edit');
    if (!active() && editing) finish(true);
  };

  const style = document.createElement('style');
  style.setAttribute('data-mrmak-edit-style', '');
  style.textContent = [
    'html[data-mrmak-edit] [data-edit]{cursor:text;border-radius:4px;-webkit-box-decoration-break:clone;box-decoration-break:clone;transition:background-color .12s,box-shadow .12s}',
    'html[data-mrmak-edit] [data-edit]:not(.mrmak-editing):hover{background:#f0a0b00b;box-shadow:0 0 0 4px #f0a0b00b}',
    '.mrmak-editing{outline:1px solid #f0a0b075!important;outline-offset:5px;background:#f0a0b00e;box-shadow:0 0 0 5px #f0a0b00e;caret-color:#f4b5c2}',
    ':is(td,th).mrmak-editing{outline-offset:-2px;box-shadow:none}.mrmak-editing[aria-busy=true]{opacity:.7}',
    'html[data-mrmak-theme=light][data-mrmak-edit] [data-edit]:not(.mrmak-editing):hover{background:#d4769014;box-shadow:0 0 0 4px #d4769014}',
    'html[data-mrmak-theme=light] .mrmak-editing{outline-color:#98445e80!important;background:#d4769014;box-shadow:0 0 0 5px #d4769014;caret-color:#98445e}',
    // A menu entry or a link keeps its own pointer: one click still opens it.
    `html[data-mrmak-edit] :is(${INTERACTIVE}) [data-edit]:not(.mrmak-editing){cursor:inherit}`,
    `:is(${INTERACTIVE}) .mrmak-editing{cursor:text;user-select:text;-webkit-user-select:text}`,
  ].join('');
  (document.head || document.documentElement).append(style);

  // ------------------------------------------------------------------ the page's markup, node by node
  const decoder = document.createElement('template');
  const decode = raw => { decoder.innerHTML = raw; return decoder.content.textContent; };
  // [<]: the prelude escapes every "</" in this script.
  const escapeText = text => text.split(nbsp).join(' ').replace(/&/g, '&amp;').replace(/[<]/g, '&lt;').replace(/>/g, '&gt;');
  const escapeAttr = text => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/[<]/g, '&lt;').replace(/>/g, '&gt;');

  /** Each node of the parsed content with its token: a number for text, [open, close] for an element. */
  function mapNodes(root, html, tokens) {
    const map = new Map();
    let k = 0;
    const walk = parent => {
      for (const node of parent.childNodes) {
        const token = tokens[k];
        if (!token) return false;
        if (node.nodeType === 3) {
          if (token.kind !== 'text' || decode(html.slice(token.start, token.end)) !== node.data) return false;
          map.set(node, k++);
        } else if (node.nodeType === 8) {
          if (token.kind !== 'comment') return false;
          map.set(node, k++);
        } else if (node.nodeType === 1) {
          if ((token.kind !== 'open' && token.kind !== 'void') || token.name !== node.localName.toLowerCase()) return false;
          const open = k++;
          if (token.kind === 'void') { if (node.childNodes.length) return false; map.set(node, [open, open]); continue; }
          if (!walk(node) || tokens[k]?.kind !== 'close' || tokens[k].name !== token.name) return false;
          map.set(node, [open, k++]);
        } else return false;
      }
      return true;
    };
    return walk(root) && k === tokens.length ? map : null;
  }

  /** The written text as units that each decode on their own: a character, or an entity. */
  function unitsOf(raw) {
    const list = [];
    for (let i = 0; i < raw.length;) {
      let end = i + 1, value = raw[i];
      const entity = raw[i] === '&' && /^&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);?/i.exec(raw.slice(i, i + 40));
      if (entity && decode(entity[0]) !== entity[0]) { end = i + entity[0].length; value = decode(entity[0]); }
      list.push({ start: i, end, value });
      i = end;
    }
    return list;
  }

  /** Text the browser split off a written text (a line break, bold) keeps that text's markup. */
  function reuse(state, text) {
    for (const k of state.texts) {
      const raw = state.html.slice(state.tokens[k].start, state.tokens[k].end), list = unitsOf(raw);
      for (let from = 0; from < list.length; from++) {
        let to = from, value = '';
        while (to < list.length && value.length < text.length) value += list[to++].value;
        if (value === text) return raw.slice(list[from].start, list[to - 1].end);
      }
    }
    return null;
  }

  /** Changed text written into its old markup: the unchanged start and end stay as written (entities included). */
  function patch(raw, text) {
    const units = unitsOf(raw);
    let p = 0, at = 0;
    while (p < units.length && text.startsWith(units[p].value, at)) at += units[p++].value.length;
    let s = units.length, back = text.length;
    while (s > p && back - units[s - 1].value.length >= at && text.endsWith(units[s - 1].value, back)) back -= units[--s].value.length;
    if (p && units[p - 1].value === '&' && units[p - 1].end - units[p - 1].start === 1) at -= units[--p].value.length;
    return raw.slice(0, p ? units[p - 1].end : 0) + escapeText(text.slice(at, back)) + raw.slice(s < units.length ? units[s].start : raw.length);
  }

  /** The edited element as parts: token numbers where nothing changed, markup where it did. */
  function serialize(state) {
    const { map, html, tokens, hrefs } = state, parts = [];
    const keep = (from, to) => { for (let k = from; k <= to; k++) parts.push(k); };
    const walk = parent => {
      for (const node of parent.childNodes) {
        if (node.nodeType === 3) {
          if (!node.data) continue;
          const k = map.get(node);
          if (k === undefined) parts.push(reuse(state, node.data) ?? escapeText(node.data));
          else {
            const raw = html.slice(tokens[k].start, tokens[k].end);
            // A field's changed text goes as itself, so the service keeps its line breaks in the Markdown.
            parts.push(decode(raw) === node.data ? k : state.md ? { k, text: node.data.split(nbsp).join(' ') } : patch(raw, node.data));
          }
        } else if (node.nodeType === 8) {
          if (map.has(node)) parts.push(map.get(node));
        } else if (node.nodeType === 1) {
          const known = map.get(node), name = node.localName.toLowerCase();
          if (known && node.getAttribute('contenteditable') === 'false') keep(known[0], known[1]);
          else if (known && (name !== 'a' || node.getAttribute('href') === hrefs.get(node))) {
            parts.push(known[0]);
            if (known[1] !== known[0]) { walk(node); parts.push(known[1]); }
          } else if (name === 'br') parts.push('<br>');
          else if (name === 'a' && node.getAttribute('href')) {
            // A link the browser split keeps the address as the file writes it.
            const original = [...hrefs].find(([, href]) => href === node.getAttribute('href'))?.[0];
            parts.push(original ? map.get(original)[0] : `<a href="${escapeAttr(node.getAttribute('href').trim())}">`);
            walk(node); parts.push(original ? map.get(original)[1] : '</a>');
          } else if (NEW[name]) { parts.push(`<${NEW[name]}>`); walk(node); parts.push(`</${NEW[name]}>`); }
          else walk(node);
        }
      }
    };
    walk(state.el);
    return parts;
  }

  // ------------------------------------------------------------------ editing
  const visibleText = node => (node.textContent || '').replace(/\s+/g, ' ').trim();
  function caretAt(x, y) {
    if (document.caretPositionFromPoint) {
      const position = document.caretPositionFromPoint(x, y);
      if (!position) return null;
      const range = document.createRange(); range.setStart(position.offsetNode, position.offset); return range;
    }
    return document.caretRangeFromPoint?.(x, y) || null;
  }

  // A mark names its own file, or its page section does.
  const sourceOf = el => el.hasAttribute('data-source') ? el.getAttribute('data-source')
    : el.parentElement?.closest('[data-source]:not([data-edit])')?.getAttribute('data-source') ?? null;

  async function begin(el, x, y) {
    const source = sourceOf(el);
    if (!source) return;
    const text = el.getAttribute('data-edit-as') === 'text', md = el.getAttribute('data-edit-as') === 'md';
    const state = { el, source, range: el.getAttribute('data-edit'), text, md, closing: false };
    editing = state;
    el.classList.add('mrmak-editing'); el.setAttribute('aria-busy', 'true');
    if (text) return beginName(state, x, y);
    const reply = await ask('mrmak:edit-open', { source: state.source, range: state.range, as: md ? 'md' : undefined });
    el.removeAttribute('aria-busy');
    if (editing !== state) return;
    const fail = message => { el.classList.remove('mrmak-editing'); editing = null; if (message) post({ type: 'mrmak:edit-problem', message }); };
    if (reply.error || !active()) return fail('');
    const fresh = document.createElement('template');
    fresh.innerHTML = reply.built;
    if (visibleText(fresh.content) !== visibleText(el)) return fail('This page changed since it was opened. Reload it to edit.');
    const tokens = tokenize(reply.built), map = mapNodes(fresh.content, reply.built, tokens);
    if (!map) return fail('This text has markup the editor cannot follow. Edit its source file instead.');
    Object.assign(state, { html: reply.built, tokens, map, revision: reply.revision, before: [...el.childNodes], hrefs: new Map(),
      texts: tokens.flatMap((token, k) => token.kind === 'text' ? [k] : []) });
    // In a field, an element the builder makes from one piece of Markdown (a link to an entry) stays whole.
    const locked = new Set(md ? reply.locked || [] : []);
    for (const [node, at] of map) if (Array.isArray(at) && locked.has(at[0])) node.setAttribute('contenteditable', 'false');
    el.replaceChildren(...fresh.content.childNodes);
    for (const node of el.querySelectorAll('*')) {
      if (!INLINE.has(node.localName.toLowerCase()) && !node.parentElement.closest('[contenteditable=false]')) node.setAttribute('contenteditable', 'false');
      else if (node.localName === 'a') state.hrefs.set(node, node.getAttribute('href'));
    }
    state.multiline = !md && !/^h[1-6]$/.test(el.localName);
    state.places = reply.places;
    el.setAttribute('contenteditable', 'true'); el.setAttribute('role', 'textbox'); el.setAttribute('spellcheck', 'false');
    for (const [type, handler] of state.handlers = [['keydown', keyDown], ['keypress', stop], ['keyup', stop], ['blur', blur], ['paste', paste], ['drop', prevent], ['click', linkClick]]) el.addEventListener(type, handler);
    el.focus({ preventScroll: true });
    placeCaret(el, x, y);
    showBar(state);
  }

  // A name is plain text as shown, so it can be typed into at once; the service's answer, a moment
  // later, confirms it is the text in its file (or ends the edit, putting the name back).
  async function beginName(state, x, y) {
    const { el } = state, shown = el.textContent;
    state.before = [document.createTextNode(shown)];
    // Clicks inside a menu entry or a link place the caret; they do not open it.
    if (el.parentElement?.closest(INTERACTIVE)) window.addEventListener('click', state.guard = event => {
      if (event.target instanceof Node && (el.contains(event.target) || event.target.contains(el))) { event.preventDefault(); event.stopImmediatePropagation(); }
    }, true);
    el.setAttribute('contenteditable', 'plaintext-only'); el.setAttribute('role', 'textbox'); el.setAttribute('spellcheck', 'false');
    for (const [type, handler] of state.handlers = [['keydown', keyDown], ['keypress', stop], ['keyup', stop], ['blur', blur], ['paste', paste], ['drop', prevent]]) el.addEventListener(type, handler);
    el.focus({ preventScroll: true });
    placeCaret(el, x, y);
    const reply = await ask('mrmak:edit-open', { source: state.source, range: state.range, as: 'text' });
    if (editing !== state) return;
    el.removeAttribute('aria-busy');
    if (reply.error || !active() || reply.text !== shown) {
      end(state, state.before);
      if (!reply.error && reply.text !== shown) post({ type: 'mrmak:edit-problem', message: 'This page changed since it was opened. Reload it to edit.' });
      return;
    }
    Object.assign(state, { original: reply.text, places: reply.places, revision: reply.revision });
    if (state.saveWhenOpen !== undefined) return finish(state.saveWhenOpen);
    if (document.activeElement !== el) { el.focus({ preventScroll: true }); if (!el.contains(getSelection()?.anchorNode)) placeCaret(el, x, y); }
    showBar(state);
  }

  function placeCaret(el, x, y) {
    const selection = getSelection(), caret = caretAt(x, y);
    if (!selection) return;
    const range = caret && el.contains(caret.startContainer) ? caret : document.createRange();
    if (range !== caret) { range.selectNodeContents(el); range.collapse(false); }
    selection.removeAllRanges(); selection.addRange(range);
  }

  function end(state, children) {
    for (const [type, handler] of state.handlers || []) state.el.removeEventListener(type, handler);
    if (state.guard) window.removeEventListener('click', state.guard, true);
    state.el.removeAttribute('contenteditable'); state.el.removeAttribute('role'); state.el.removeAttribute('spellcheck'); state.el.removeAttribute('aria-busy');
    state.el.classList.remove('mrmak-editing');
    if (children) state.el.replaceChildren(...children);
    if (editing === state) editing = null;
    hideBar();
  }

  /**
   * New content for an element (a save, or an undo from the app): a name on every copy of it. The
   * marks after it in the same file move by the change in length.
   */
  function apply({ as, source, from, range, built, text, key, shift }) {
    const marked = [...document.querySelectorAll('[data-edit]')].filter(node => sourceOf(node) === source);
    const homes = marked.filter(node => node.getAttribute('data-edit') === from);
    if (!homes.length) return;
    const [a, b] = from.split('-').map(Number);
    if (shift?.by) for (const node of marked) {
      const [start, stop] = node.getAttribute('data-edit').split('-').map(Number);
      if (homes.includes(node)) continue;
      if (start >= b) node.setAttribute('data-edit', `${start + shift.by}-${stop + shift.by}`);
      else if (start <= a && stop >= b) node.setAttribute('data-edit', `${start}-${stop + shift.by}`);
    }
    for (const node of homes) node.setAttribute('data-edit', range);
    if (as === 'text') {
      const places = key ? [...document.querySelectorAll('[data-name]')].filter(node => node.getAttribute('data-name') === key) : homes;
      for (const node of places) if (editing?.el !== node) node.textContent = text;
      if (key) for (const node of document.querySelectorAll('[data-title-name]')) if (node.getAttribute('data-title-name') === key) node.setAttribute('title', text);
    } else {
      // A field shows in every place that carries its key; a fragment's text in its one element.
      const places = as === 'md' && key ? [...document.querySelectorAll('[data-name]')].filter(node => node.getAttribute('data-name') === key) : homes.slice(0, 1);
      for (const node of places) {
        if (editing?.el === node) continue;
        const fresh = document.createElement('template'); fresh.innerHTML = built; node.replaceChildren(...fresh.content.childNodes);
      }
    }
  }

  async function finish(save) {
    const state = editing;
    if (!state || state.closing) return;
    if (state.text) {
      // Before the service has answered: Esc ends at once, a save waits for the answer.
      if (state.original === undefined) { if (save) state.saveWhenOpen = true; else end(state, state.before); return; }
      return finishName(state, save);
    }
    if (!state.map) return;
    state.closing = true;
    hideBar();
    const parts = save ? serialize(state) : null;
    if (!parts || (parts.length === state.tokens.length && parts.every((part, k) => part === k))) { end(state, state.before); return; }
    state.el.setAttribute('aria-busy', 'true');
    const reply = await ask('mrmak:edit-save', { source: state.source, range: state.range, as: state.md ? 'md' : undefined, parts, revision: state.revision });
    state.el.removeAttribute('aria-busy');
    // Not saved: the text stays in the editor, to copy or to cancel with Esc.
    if (reply.error) { state.closing = false; if (document.activeElement === state.el) showBar(state); return; }
    end(state);
    apply({ ...reply, source: state.source, from: state.range });
  }

  // A name: one line of plain text; left empty or unchanged, it stays as it was.
  async function finishName(state, save) {
    const value = (state.el.textContent || '').split(nbsp).join(' ').replace(/\s+/g, ' ').trim();
    if (!save || !value || value === state.original) { end(state, state.before); return; }
    state.closing = true;
    hideBar();
    state.el.setAttribute('aria-busy', 'true');
    const reply = await ask('mrmak:edit-save', { source: state.source, range: state.range, as: 'text', text: value, revision: state.revision });
    state.el.removeAttribute('aria-busy');
    if (reply.error) { state.closing = false; if (document.activeElement === state.el) showBar(state); return; }
    end(state);
    apply({ ...reply, as: 'text', source: state.source, from: state.range });
  }

  function format(name) {
    const state = editing, selection = getSelection();
    if (!state?.map || !selection?.rangeCount) return;
    if (name === 'bold' || name === 'italic') { document.execCommand(name); return; }
    if (name === 'link' && state.md) return; // a field's links keep their address; new ones are made in its file
    const range = selection.getRangeAt(0), inside = node => { const el = node?.nodeType === 1 ? node : node?.parentElement; const found = el?.closest(name === 'code' ? 'code' : 'a'); return found && state.el.contains(found) ? found : null; };
    if (name === 'code') {
      const code = inside(range.startContainer);
      if (code) { code.replaceWith(document.createTextNode(code.textContent || '')); return; }
      if (range.collapsed || !state.el.contains(range.commonAncestorContainer)) return;
      const node = document.createElement('code');
      node.textContent = range.toString();
      range.deleteContents(); range.insertNode(node);
      const after = document.createRange(); after.setStartAfter(node); selection.removeAllRanges(); selection.addRange(after);
      return;
    }
    const link = inside(selection.anchorNode);
    state.kept = range.cloneRange();
    state.link = link;
    showBar(state, link ? link.getAttribute('href') || '' : '');
  }

  function applyLink(state, href) {
    href = href.trim();
    state.el.focus({ preventScroll: true });
    const selection = getSelection();
    if (state.kept) { selection.removeAllRanges(); selection.addRange(state.kept); }
    const link = state.link;
    state.link = state.kept = null;
    showBar(state);
    if (link && href === (link.getAttribute('href') || '')) return;
    if (!href) { if (link) link.replaceWith(...link.childNodes); else document.execCommand('unlink'); }
    else if (link) link.setAttribute('href', href);
    else if (!selection.isCollapsed) document.execCommand('createLink', false, href);
  }

  // Keys stay with the editor: the page's own shortcuts (a search on /, Esc) do not see them.
  function stop(event) { event.stopPropagation(); }
  function prevent(event) { event.preventDefault(); }
  function linkClick(event) { if (event.target.closest?.('a')) { event.preventDefault(); event.stopPropagation(); } }
  function keyDown(event) {
    event.stopPropagation();
    if (event.isComposing) return;
    const key = event.key.toLowerCase(), shortcut = event.ctrlKey || event.metaKey;
    if (key === 'escape') { event.preventDefault(); finish(false); }
    else if (key === 'enter') { event.preventDefault(); if (!event.shiftKey) finish(true); else if (editing?.multiline) document.execCommand('insertLineBreak'); }
    else if (shortcut && (key === 's' || key === 'u')) { event.preventDefault(); if (key === 's') finish(true); }
    else if (shortcut && ['b', 'i', 'e', 'k'].includes(key)) { event.preventDefault(); format({ b: 'bold', i: 'italic', e: 'code', k: 'link' }[key]); }
  }
  // While a name opens, the page may still be answering the click that came before (a menu entry
  // switches its page and focuses it): the name takes the focus back when it has opened.
  function blur(event) { if (event.relatedTarget !== host && !(editing?.text && editing.original === undefined)) finish(true); }
  function paste(event) {
    event.preventDefault();
    document.execCommand('insertText', false, (event.clipboardData?.getData('text/plain') || '').replace(/\s*\r?\n\s*/g, ' '));
  }

  // ------------------------------------------------------------------ the toolbar, above the block
  function showBar(state, href) {
    if (!host) {
      host = document.createElement('mrmak-edit');
      host.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483646;';
      const shadow = host.attachShadow({ mode: 'open' }), css = document.createElement('style');
      css.textContent = [
        '.bar{display:flex;align-items:center;gap:2px;padding:4px;border:1px solid #ffffff1c;border-radius:9px;background:#1c1d23;box-shadow:0 10px 28px #0007;color:#c4c2ca;font:500 12px Inter,Segoe UI,system-ui,sans-serif}',
        'button{min-width:30px;height:28px;padding:0 8px;border:0;border-radius:6px;background:none;color:inherit;font:inherit;cursor:pointer}button:hover,button:focus-visible{background:#ffffff12;color:#f4f1f5;outline:none}',
        '.bold{font-weight:700}.italic{font-style:italic;font-family:Georgia,serif}.code{font-family:Consolas,ui-monospace,monospace;font-size:11px}',
        'small{padding:0 8px 0 10px;border-left:1px solid #ffffff14;color:#8f8a99;font-size:11px;white-space:nowrap}small.only{border:0;padding:4px 8px}',
        'form{display:flex;gap:4px}input{width:min(360px,60vw);border:1px solid #ffffff1c;border-radius:6px;background:#101115;color:#dedce4;padding:5px 8px;font:12px Consolas,ui-monospace,monospace;outline:none}input:focus{border-color:#f0a0b070}',
        '.light .bar{background:#fff;border-color:#d8dbe3;color:#4a4f5c;box-shadow:0 10px 28px #1a203026}.light button:hover,.light button:focus-visible{background:#f1f3f7;color:#1a1d24}',
        '.light small{color:#7a7f8c;border-color:#d8dbe3}.light input{background:#fff;color:#1a1d24;border-color:#d8dbe3}',
      ].join('');
      bar = document.createElement('div');
      shadow.append(css, bar);
      bar.addEventListener('mousedown', event => { if (!event.composedPath().some(node => node.localName === 'input')) event.preventDefault(); });
      // Leaving the toolbar for anything but the block saves the block.
      bar.addEventListener('focusout', event => { if (editing && event.relatedTarget !== editing.el && !bar.contains(event.relatedTarget)) finish(true); });
      document.documentElement.append(host);
      const place = () => {
        if (!editing || !host.isConnected) return;
        const box = editing.el.getBoundingClientRect(), panel = bar.firstElementChild || bar;
        host.style.left = `${Math.max(8, Math.min(box.left, innerWidth - panel.offsetWidth - 8))}px`;
        host.style.top = `${box.top > panel.offsetHeight + 24 ? box.top - panel.offsetHeight - 10 : box.bottom + 10}px`;
      };
      window.addEventListener('scroll', place, true); window.addEventListener('resize', place);
      host.place = place;
    }
    bar.className = document.documentElement.dataset.mrmakTheme === 'light' ? 'light' : '';
    bar.textContent = '';
    const panel = document.createElement('div');
    panel.className = 'bar'; panel.setAttribute('role', 'toolbar'); panel.setAttribute('aria-label', 'Formatting');
    if (href !== undefined) {
      const form = document.createElement('form'), input = document.createElement('input'), apply = document.createElement('button');
      input.name = 'href'; input.value = href; input.placeholder = 'https://… or a path'; input.setAttribute('aria-label', 'Link address');
      apply.type = 'submit'; apply.textContent = 'Apply';
      form.append(input, apply);
      form.addEventListener('submit', event => { event.preventDefault(); applyLink(state, input.value); });
      input.addEventListener('keydown', event => { event.stopPropagation(); if (event.key === 'Escape') { event.preventDefault(); applyLink(state, href); } });
      panel.append(form);
      bar.append(panel);
      host.place();
      input.focus();
      return;
    }
    if (!state.text) for (const [name, label, title] of [['bold', 'B', 'Bold (Ctrl+B)'], ['italic', 'I', 'Italic (Ctrl+I)'], ['code', '</>', 'Code (Ctrl+E)'], ...state.md ? [] : [['link', 'Link', 'Link (Ctrl+K)']]]) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = name; button.textContent = label; button.title = title; button.setAttribute('aria-label', title);
      button.addEventListener('click', () => format(name));
      panel.append(button);
    }
    const hint = document.createElement('small');
    const places = state.places > 1 ? ` · changes all ${state.places} places it shows on this page` : '';
    hint.textContent = state.text || state.md ? `Enter saves · Esc cancels${places}`
      : state.multiline ? 'Enter saves · Shift+Enter new line · Esc cancels' : 'Enter saves · Esc cancels';
    if (state.text) hint.classList.add('only');
    panel.append(hint);
    bar.append(panel);
    if (!host.isConnected) document.documentElement.append(host);
    host.style.display = '';
    requestAnimationFrame(host.place); host.place();
  }
  function hideBar() { if (host) host.style.display = 'none'; }

  // ------------------------------------------------------------------ input from the person and the app
  document.addEventListener('click', event => {
    if (!active() || editing || !event.isTrusted || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target || target.closest('a, img, button, input, textarea, select, summary, label, video, audio, canvas, svg, [contenteditable]')) return;
    const el = target.closest('[data-edit]');
    // A drag that selected text is for copying, not editing.
    if (!el || getSelection()?.isCollapsed === false) return;
    event.preventDefault();
    begin(el, event.clientX, event.clientY);
  });
  // A mark inside a link or a button (a menu entry): one click opens it, a double click edits it.
  document.addEventListener('dblclick', event => {
    if (!active() || editing || !event.isTrusted || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const el = event.target instanceof Element ? event.target.closest('[data-edit]') : null;
    if (!el || !el.parentElement?.closest(INTERACTIVE)) return;
    event.preventDefault(); event.stopPropagation();
    begin(el, event.clientX, event.clientY);
  }, true);
  window.addEventListener('message', event => {
    if (event.source !== parent || event.origin !== trusted) return;
    const data = event.data || {};
    if (data.type === 'mrmak:edit') { on = !!data.on; sync(); }
    else if (data.type === 'mrmak:annotate') { annotating = !!data.on; sync(); }
    else if (data.type === 'mrmak:edit-reply' && replies.has(data.id)) { const resolve = replies.get(data.id); replies.delete(data.id); resolve(data); }
    else if (data.type === 'mrmak:edit-apply') apply(data);
  });
  const ready = () => { if (document.querySelector('[data-edit]')) post({ type: 'mrmak:edit-ready' }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true });
  else ready();
}

/** The layer as an inline script for the desktop prelude. */
export function pageEditLayerScript(trustedOrigin) {
  return `(${layer.toString()})(${JSON.stringify(trustedOrigin)}, ${tokenize.toString()});`.replace(/<\//g, '<\\/').replace(/<!--/g, '<\\!--');
}
