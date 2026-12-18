// The annotation layer inside desktop reports. The desktop prelude carries it
// into every HTML report; it does nothing until the app switches it on, and it
// talks only to the app's own origin. It marks what the owner points at (an element,
// a box, selected text or a point, including a point on a 3D model of the
// shared viewer), describes it as an anchor, draws the numbered pins of the
// tab's notes, and leaves screenshots and everything else to the app.

function layer(trusted) {
  if (window.top === window || !trusted) return;
  const MEANINGFUL = 'p,li,h1,h2,h3,h4,h5,h6,figure,img,video,canvas,table,tr,td,th,pre,blockquote,button,a,dt,dd,summary,label,svg,[data-model-shelf],.v3d-thumb,article,section';
  const ROLES = { p: 'paragraph', li: 'list item', h1: 'heading', h2: 'heading', h3: 'heading', h4: 'heading', h5: 'heading', h6: 'heading',
    figure: 'figure', img: 'image', video: 'video', canvas: 'canvas', table: 'table', tr: 'table row', td: 'table cell', th: 'table header',
    pre: 'code block', blockquote: 'quote', button: 'button', a: 'link', dt: 'term', dd: 'definition', summary: 'summary', label: 'label', svg: 'graphic',
    article: 'card', section: 'section' };
  let on = false, mode = 'element', pins = [], focus = null, hover = null, drag = null;
  let root = null, parts = null, refresh = 0, markTimer = 0;
  const post = message => parent.postMessage(message, trusted);

  // Report content is served at /view/<grant>/<path from the repository>.
  const repoPath = url => {
    try { const u = new URL(url, location.href); return decodeURIComponent(u.pathname.replace(/^\/view\/[\w-]+\//, '')); } catch { return ''; }
  };
  const clean = (value, max) => (value || '').replace(/\s+/g, ' ').trim().slice(0, max);
  const docRect = r => ({ x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height });
  const visible = el => !!el && el.isConnected && el.getClientRects().length > 0 && !el.closest('[hidden]');

  function ensureRoot() {
    if (root) return;
    root = document.createElement('mrmak-annotate');
    root.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
    const shadow = root.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = [
      '.hover,.mark,.box,.dot{position:absolute;box-sizing:border-box;pointer-events:none;display:none}',
      '.hover{outline:2px solid #f0a0b0;outline-offset:1px;background:#f0a0b014;border-radius:3px}',
      '.mark{outline:2px dashed #f0a0b0;outline-offset:2px;border-radius:3px}',
      '.box{border:2px dashed #f0a0b0;background:#f0a0b01a}',
      '.dot{width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;background:#f0a0b0;box-shadow:0 0 0 3px #16131acc}',
      '.pin{position:absolute;pointer-events:auto;cursor:pointer;min-width:22px;height:22px;margin:-11px 0 0 -11px;padding:0 6px;box-sizing:border-box;border-radius:11px;',
      'font:700 12px/22px Inter,Segoe UI,system-ui,sans-serif;text-align:center;color:#16131a;background:#f0a0b0;box-shadow:0 1px 4px #000a,0 0 0 2px #16131a}',
      '.pin.sent{background:#9cc5ff}.pin.done{background:#8ff0d8}.pin.focus{transform:scale(1.25);box-shadow:0 0 0 3px #fff,0 1px 6px #000c}',
      '.area{position:absolute;pointer-events:none;outline:2px solid #f0a0b0aa;outline-offset:2px;border-radius:3px}',
    ].join('');
    parts = {};
    shadow.append(style);
    for (const name of ['hover', 'mark', 'box', 'dot', 'pins']) {
      const el = document.createElement('div');
      el.className = name;
      shadow.append(el);
      parts[name] = el;
    }
    document.documentElement.append(root);
  }

  const place = (el, r) => { el.style.left = `${r.x}px`; el.style.top = `${r.y}px`; el.style.width = `${r.width}px`; el.style.height = `${r.height}px`; el.style.display = 'block'; };
  const hide = el => { if (el) el.style.display = 'none'; };

  function pick(target) {
    if (!(target instanceof Element) || target === root) return null;
    return target.closest(MEANINGFUL) || target;
  }

  function selectorFor(el) {
    const path = [];
    for (let node = el; node && node.nodeType === 1 && path.length < 14; node = node.parentElement) {
      if (node.id) { path.unshift(`#${CSS.escape(node.id)}`); break; }
      if (node === document.body || node === document.documentElement) { path.unshift(node.tagName.toLowerCase()); break; }
      let index = 1;
      for (let sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling) if (sibling.tagName === node.tagName) index++;
      path.unshift(`${node.tagName.toLowerCase()}:nth-of-type(${index})`);
    }
    return path.join(' > ');
  }

  function headingFor(el, scope) {
    if (/^H[1-6]$/.test(el.tagName)) return clean(el.textContent, 300);
    let found = '';
    for (const h of (scope || document).querySelectorAll('h1,h2,h3,h4')) {
      if (!visible(h)) continue;
      if (h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) found = clean(h.textContent, 300);
      else break;
    }
    return found;
  }

  // A one-file wiki labels each page by its menu entry (aria-labelledby); otherwise its first heading.
  function pageTitle(page) {
    const label = page.getAttribute('aria-labelledby') && document.getElementById(page.getAttribute('aria-labelledby'));
    return clean(label?.getAttribute('title') || label?.textContent || page.querySelector('h1')?.innerText, 200);
  }

  function anchorFor(el, rect, extra = {}) {
    const page = el.closest('.wiki-page,[data-page-id]');
    const source = el.closest('[data-source]');
    const role = el.matches('[data-model-shelf]') ? '3D model shelf' : el.matches('.v3d-thumb') ? 'model thumbnail' : ROLES[el.tagName.toLowerCase()] || el.tagName.toLowerCase();
    const quote = el.tagName === 'IMG' ? clean(el.alt || repoPath(el.currentSrc || el.src), 600) : clean(el.innerText || el.textContent, 600);
    return {
      page: page ? page.id || page.getAttribute('data-page-id') || '' : '',
      pageTitle: page ? pageTitle(page) : clean(document.title, 200),
      source: source ? source.getAttribute('data-source') : '',
      heading: headingFor(el, page),
      selector: selectorFor(el),
      role, quote, url: repoPath(location.href), rect,
      ...extra,
    };
  }

  /** Show the mark, let it paint, then hand it to the app (which takes the screenshot). */
  function mark(kind, el, rect, extra = {}, point = null) {
    hide(parts.hover);
    if (point) { place(parts.dot, { x: point.x, y: point.y, width: 14, height: 14 }); hide(parts.mark); }
    else { place(parts.mark, rect); hide(parts.dot); }
    clearTimeout(markTimer);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const view = point ? { x: point.x - scrollX, y: point.y - scrollY, width: 0, height: 0 } : { x: rect.x - scrollX, y: rect.y - scrollY, width: rect.width, height: rect.height };
      post({ type: 'mrmak:annotate-mark', kind, anchor: anchorFor(el, rect, extra), view, viewport: { width: innerWidth, height: innerHeight } });
      markTimer = setTimeout(() => { hide(parts.mark); hide(parts.dot); getSelection()?.removeAllRanges(); }, 2500);
    }));
  }

  function pointerMove(event) {
    if (!on) return;
    if (drag) {
      drag.x2 = event.pageX; drag.y2 = event.pageY;
      place(parts.box, { x: Math.min(drag.x1, drag.x2), y: Math.min(drag.y1, drag.y2), width: Math.abs(drag.x2 - drag.x1), height: Math.abs(drag.y2 - drag.y1) });
      return;
    }
    if (mode !== 'element') { hide(parts.hover); return; }
    const el = pick(event.target);
    if (el !== hover) { hover = el; if (el) place(parts.hover, docRect(el.getBoundingClientRect())); else hide(parts.hover); }
  }

  // Only a person's own input marks: a page's scripts cannot fake marks with synthetic events.
  function pointerDown(event) {
    if (!on || !event.isTrusted || event.button !== 0 || event.target === root) return;
    if (mode === 'box') {
      event.preventDefault(); event.stopPropagation();
      drag = { x1: event.pageX, y1: event.pageY, x2: event.pageX, y2: event.pageY };
    } else if (mode === 'point' || mode === 'element') {
      // Keep the page still: no 3D view turning, no focus or drag starting.
      event.preventDefault(); event.stopPropagation();
    }
  }

  function pointerUp(event) {
    if (!on || !event.isTrusted) return;
    if (mode === 'box' && drag) {
      const rect = { x: Math.min(drag.x1, drag.x2), y: Math.min(drag.y1, drag.y2), width: Math.abs(drag.x2 - drag.x1), height: Math.abs(drag.y2 - drag.y1) };
      drag = null; hide(parts.box);
      if (rect.width < 8 || rect.height < 8) return;
      const el = pick(document.elementFromPoint(rect.x + rect.width / 2 - scrollX, rect.y + rect.height / 2 - scrollY)) || document.body;
      mark('box', el, rect);
    } else if (mode === 'text') {
      const selection = getSelection();
      const quote = clean(selection?.toString(), 1200);
      if (!selection || selection.isCollapsed || !quote) return;
      const range = selection.getRangeAt(0);
      const host = range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
      mark('text', pick(host) || document.body, docRect(range.getBoundingClientRect()), { quote });
    }
  }

  function click(event) {
    if (!on || !event.isTrusted) return;
    if (event.target === root) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (mode === 'element') {
      const el = pick(event.target);
      if (el) mark('element', el, docRect(el.getBoundingClientRect()));
    } else if (mode === 'point') {
      const target = event.target instanceof Element ? event.target : document.body;
      const point = { x: event.pageX, y: event.pageY };
      const rect = { x: point.x - 1, y: point.y - 1, width: 2, height: 2 };
      if (target.tagName === 'IMG') {
        const r = target.getBoundingClientRect();
        mark('image', target, rect, { image: { src: repoPath(target.currentSrc || target.src), x: (event.clientX - r.left) / r.width, y: (event.clientY - r.top) / r.height } }, point);
      } else if (target.tagName === 'CANVAS' && target.closest('[data-model-shelf]') && window.viewer3d?.pick) {
        const hit = window.viewer3d.pick(target, event.clientX, event.clientY);
        if (hit) mark('model', target.closest('[data-model-shelf]'), rect, { model: { ...hit, url: repoPath(hit.url) } }, point);
        else mark('point', target.closest('[data-model-shelf]'), rect, {}, point);
      } else mark('point', pick(target) || document.body, rect, {}, point);
    }
  }

  function keyDown(event) { if (on && event.isTrusted && event.key === 'Escape') { event.preventDefault(); post({ type: 'mrmak:annotate-exit' }); } }

  // ------------------------------------------------------------------ pins
  function pinPosition(pin) {
    const a = pin.anchor || {};
    if (a.page) { const page = document.getElementById(a.page); if (page && !visible(page)) return null; }
    let el = null;
    try { el = a.selector ? document.querySelector(a.selector) : null; } catch { el = null; }
    if (el && !visible(el)) return null;
    if (pin.kind === 'element' && el) return docRect(el.getBoundingClientRect());
    if (a.rect) return a.rect;
    return el ? docRect(el.getBoundingClientRect()) : null;
  }

  function drawPins() {
    if (!root) return;
    const box = parts.pins;
    box.textContent = '';
    if (!on) return;
    for (const pin of pins) {
      const r = pinPosition(pin);
      if (!r) continue;
      const point = ['point', 'image', 'model'].includes(pin.kind);
      if (pin.id === focus && !point) {
        const area = document.createElement('div');
        area.className = 'area';
        place(area, r);
        box.append(area);
      }
      const el = document.createElement('div');
      el.className = `pin ${pin.status}${pin.id === focus ? ' focus' : ''}`;
      el.textContent = pin.status === 'done' ? `✓${pin.n}` : String(pin.n);
      el.title = clean(pin.text, 200) || `Note ${pin.n}`;
      el.style.left = `${point ? r.x + 1 : r.x}px`;
      el.style.top = `${point ? r.y + 1 : r.y}px`;
      el.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); post({ type: 'mrmak:annotate-pin', id: pin.id }); });
      box.append(el);
    }
  }
  const schedule = () => { cancelAnimationFrame(refresh); refresh = requestAnimationFrame(drawPins); };

  function setOn(value) {
    on = value;
    ensureRoot();
    document.documentElement.style.cursor = on && (mode === 'box' || mode === 'point') ? 'crosshair' : '';
    if (!on) { hide(parts.hover); hide(parts.box); hide(parts.mark); hide(parts.dot); drag = null; }
    schedule();
  }

  window.addEventListener('message', event => {
    if (event.source !== parent || event.origin !== trusted) return;
    const data = event.data || {};
    if (data.type === 'mrmak:annotate') { mode = ['element', 'box', 'text', 'point'].includes(data.mode) ? data.mode : 'element'; setOn(!!data.on); }
    if (data.type === 'mrmak:annotate-pins') { pins = Array.isArray(data.pins) ? data.pins : []; schedule(); }
    if (data.type === 'mrmak:annotate-focus') focusPin(data.id || null, true);
  });
  function focusPin(id, mayTurn) {
    focus = id;
    const pin = pins.find(p => p.id === focus);
    const r = pin && pinPosition(pin);
    if (r) window.scrollTo({ top: Math.max(0, r.y - innerHeight / 3), behavior: 'smooth' });
    else if (mayTurn && pin?.anchor?.page && document.getElementById(pin.anchor.page)) {
      // The note is on another page of a one-file wiki: turn to it (a hash change), then show the pin.
      location.replace('#' + encodeURIComponent(pin.anchor.page));
      setTimeout(() => focusPin(id, false), 350);
    }
    schedule();
  }
  for (const [type, handler] of [['pointermove', pointerMove], ['pointerdown', pointerDown], ['pointerup', pointerUp], ['click', click], ['keydown', keyDown]]) {
    window.addEventListener(type, handler, true);
  }
  window.addEventListener('scroll', schedule, true);
  window.addEventListener('resize', schedule);
  window.addEventListener('hashchange', () => { if (parts) { hide(parts.mark); hide(parts.dot); } setTimeout(schedule, 60); });
  setInterval(() => { if (on && pins.length) schedule(); }, 1000);

  const pages = () => [...document.querySelectorAll('.wiki-nav [data-page]')].slice(0, 400)
    .map(b => ({ id: b.getAttribute('data-page'), title: clean(b.getAttribute('title') || b.textContent, 120) }));
  const ready = () => post({ type: 'mrmak:annotate-ready', pages: pages(), url: repoPath(location.href) });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true });
  else ready();
}

/** The layer as an inline script for the desktop prelude. */
export function annotateLayerScript(trustedOrigin) {
  return `(${layer.toString()})(${JSON.stringify(trustedOrigin)});`.replace(/<\//g, '<\\/');
}
