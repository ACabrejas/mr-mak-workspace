import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { realFile, sleep } from './util.mjs';

// In-place editing of HTML pages built from fragments, such as a project wiki. The
// builder marks each element written by hand with data-edit="START-END": the byte
// range of its content in the fragment that the enclosing data-source names (a path
// from the repository). An edit replaces that range in the fragment and the element's
// content in the built page, so the page shows it at once and the next build makes the
// same text. Nothing is run. The page layer (page-edit-layer.mjs) sends the new content
// as parts: token numbers of the old content, copied as written, and new text with
// only bold, italic, code, strikethrough, line breaks and links.
//
// A name (data-edit-as="text") is plain text read from a Markdown file or from a
// fragment's comment, and the mark may name its own data-source. The page can show it
// in many places: every element with the same data-name changes with it. A field
// (data-edit-as="md") is inline Markdown the page shows rendered, such as a line of a
// study file; its tokens are matched with the page's, and edits go back as Markdown.

/** The tags, text runs and comments of an element's content, with their positions. Self-contained: the page layer runs it too. */
export function tokenize(html) {
  const tokens = [], voids = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;
  let i = 0, text = 0;
  const flush = end => { if (end > text) tokens.push({ kind: 'text', start: text, end }); };
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) break;
    if (html.startsWith('<!--', lt)) {
      const close = html.indexOf('-->', lt + 4), end = close < 0 ? html.length : close + 3;
      flush(lt); tokens.push({ kind: 'comment', start: lt, end }); i = text = end;
      continue;
    }
    const tag = /^<(\/?)([a-zA-Z][\w:-]*)/.exec(html.slice(lt, lt + 80));
    if (!tag) { i = lt + 1; continue; }
    let j = lt + tag[0].length, quote = '';
    for (; j < html.length; j++) {
      const c = html[j];
      if (quote) { if (c === quote) quote = ''; } else if (c === '"' || c === "'") quote = c; else if (c === '>') break;
    }
    const end = Math.min(j + 1, html.length), name = tag[2].toLowerCase();
    flush(lt);
    tokens.push({ kind: tag[1] ? 'close' : voids.test(name) || html[end - 2] === '/' ? 'void' : 'open', name, start: lt, end });
    i = text = end;
  }
  flush(html.length);
  return tokens;
}

const lf = text => text.replace(/\r\n?/g, '\n');
const slice = (html, token) => html.slice(token.start, token.end);
const hash = data => createHash('sha256').update(data).digest('hex');
const fail = (message, status = 409) => Object.assign(new Error(message), { status });

/** The fragment's content and the page's copy of it, token by token: tags may differ (a filled-in path), text may not. */
export function align(source, built) {
  const a = tokenize(source), b = tokenize(built);
  if (a.length !== b.length) return null;
  for (let k = 0; k < a.length; k++) {
    if (a[k].kind !== b[k].kind || a[k].name !== b[k].name) return null;
    if (a[k].kind !== 'open' && a[k].kind !== 'void' && a[k].kind !== 'close' && lf(slice(source, a[k])) !== slice(built, b[k])) return null;
  }
  return { source: a, built: b };
}

const NEW_TAG = /^<(?:(?:strong|em|code|s)|\/(?:strong|em|code|s|a)|br|a href="[^"<>]*")>$/;
// A new link's address carries only the escapes the layer writes, and no script address.
const unsafeLink = href => /&(?!amp;|quot;|lt;|gt;)/.test(href)
  || /^(?:javascript|vbscript|data):/i.test(href.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/[\s\x00-\x1f]/g, ''));

/** Checks the parts and puts them together: one string for the fragment, one for the page. */
export function assemble(parts, tokens, { source, built }, eol = '\n') {
  if (!Array.isArray(parts) || parts.length > 20000) throw fail('The edit could not be read.', 400);
  const out = { source: [], built: [] };
  for (const part of parts) {
    if (typeof part === 'number') {
      if (!Number.isInteger(part) || part < 0 || part >= tokens.source.length) throw fail('The edit could not be read.', 400);
      out.source.push(slice(source, tokens.source[part])); out.built.push(slice(built, tokens.built[part]));
    } else if (typeof part === 'string' && part.length <= 200000) {
      for (const token of tokenize(part)) {
        const raw = slice(part, token);
        if (token.kind === 'comment' || (token.kind === 'text' ? /<[!?/a-zA-Z]/.test(raw) : !NEW_TAG.test(raw) || (raw.startsWith('<a ') && unsafeLink(raw.slice(9, -2))))) {
          throw fail('Only text, bold, italic, code, strikethrough, line breaks and links can be added here.', 400);
        }
      }
      out.source.push(eol === '\r\n' ? part.replace(/\r?\n/g, '\r\n') : part); out.built.push(part);
    } else throw fail('The edit could not be read.', 400);
  }
  const result = { source: out.source.join(''), built: out.built.join('') };
  const open = [];
  for (const token of tokenize(result.built)) {
    if (token.kind === 'open') open.push(token.name);
    else if (token.kind === 'close' && open.pop() !== token.name) throw fail('The edit could not be read.', 400);
  }
  if (open.length) throw fail('The edit could not be read.', 400);
  return result;
}

// ------------------------------------------------------------------ the page's marks
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", '#x27': "'" };
/** Escaped text as it reads; null for an entity this decoder does not know. */
export function decodeText(raw) {
  let unknown = false;
  const text = raw.replace(/&(#\d+|#x[\da-f]+|[a-z][a-z\d]*);/gi, (entity, name) => {
    if (ENTITIES[name.toLowerCase()]) return ENTITIES[name.toLowerCase()];
    if (/^#x/i.test(name)) return String.fromCodePoint(parseInt(name.slice(2), 16));
    if (name.startsWith('#')) return String.fromCodePoint(Number(name.slice(1)));
    unknown = true; return entity;
  });
  return unknown ? null : text;
}
const escapeText = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttribute = text => escapeText(text).replace(/"/g, '&quot;');
const NEEDLES = [' data-edit="', ' data-source="', ' data-name="', ' data-title-name="'];

/**
 * The page's marked start tags in order. A data-source on an element without data-edit (a page's
 * section) names the file of the marks after it; a mark may name its own. data-title-name says an
 * element's title attribute is a copy of that name (a menu entry's tooltip).
 */
export function marks(page) {
  const starts = new Set();
  for (const needle of NEEDLES) for (let i = page.indexOf(needle); i >= 0; i = page.indexOf(needle, i + needle.length)) starts.add(page.lastIndexOf('<', i));
  const list = [];
  let fallback = null;
  for (const start of [...starts].filter(at => at >= 0).sort((x, y) => x - y)) {
    const head = /^<([a-zA-Z][\w:-]*)/.exec(page.slice(start, start + 80));
    if (!head) continue;
    let j = start + head[0].length, quote = '';
    for (; j < page.length; j++) {
      const c = page[j];
      if (quote) { if (c === quote) quote = ''; } else if (c === '"' || c === "'") quote = c; else if (c === '>') break;
    }
    const attrs = {}, at = {};
    for (const m of page.slice(start, j).matchAll(/\s([\w:-]+)="([^"]*)"/g)) { attrs[m[1]] = decodeText(m[2]) ?? m[2]; at[m[1]] = [start + m.index + m[0].length - 1 - m[2].length, start + m.index + m[0].length - 1]; }
    if (!['data-edit', 'data-source', 'data-name', 'data-title-name'].some(name => name in attrs)) continue;
    if ('data-source' in attrs && !('data-edit' in attrs)) fallback = attrs['data-source'];
    list.push({ start, end: j + 1, name: head[1].toLowerCase(), range: attrs['data-edit'], as: attrs['data-edit-as'] || '', key: attrs['data-name'] || '',
      source: 'data-edit' in attrs ? attrs['data-source'] ?? fallback : null, rangeAt: at['data-edit'],
      titleKey: attrs['data-title-name'] || '', title: attrs.title, titleAt: at.title });
  }
  return list;
}

// The text of a text mark or a copy: escaped text up to its end tag, nothing else.
function textOf(page, mark) {
  const close = page.indexOf('<', mark.end);
  return close >= 0 && page.startsWith(`</${mark.name}>`, close) ? { start: mark.end, end: close } : null;
}

const CHANGED = 'This page changed since it was opened. Reload it to edit.';
const REBUILD = 'This text no longer matches its source file. The page needs rebuilding before it can be edited here.';
// Names hold plain text: nothing the page builder would read as markup or as its own syntax.
function checkName(text, extension) {
  if (typeof text !== 'string' || !text.trim() || text.length > 200) throw fail('A name needs 1 to 200 characters.', 400);
  if (text !== text.trim() || /[\x00-\x1f\x7f<>]/.test(text)) throw fail('A name is one line of text, without < or >.', 400);
  if (extension === '.md' && /[`*[\]{}|\\~]/.test(text)) throw fail('A name cannot hold ` * [ ] { } | \\ or ~ here: in its Markdown file they change how it shows.', 400);
  if (extension !== '.md' && /;|--/.test(text)) throw fail('A page name cannot hold ; or -- (they end it in its file).', 400);
}
// Instruction files are never written from a page.
const INSTRUCTIONS = /^(?:agents|claude|gemini|skill|memory)\.md$/i;

// ------------------------------------------------------------------ a field of inline Markdown
// A field (data-edit-as="md") is inline Markdown that the page shows rendered: `code`,
// **strong**, *em*, [text](target) as a link, and [[…]] as one element the builder makes
// (a link to an entry, say), which stays as it is. Everything else is text, escaped in the
// page; a line break and the spaces around it read as one space, as wrapped lines do. A
// builder may also show plain words as a link of its own (a name it links wherever it is
// written): such a link stays as it is too, and is written back as the words.
const spaces = /[ \t]*(?:\r?\n[ \t]*)+/g;
const asRead = text => text.replace(spaces, ' ');
/** A text as it reads (asRead), and where each of its characters is in the text, with one past the end. */
function reading(raw) {
  const at = [], read = [];
  let i = 0;
  for (const m of raw.matchAll(spaces)) {
    for (; i < m.index; i++) { at.push(i); read.push(raw[i]); }
    at.push(i); read.push(' '); i = m.index + m[0].length;
  }
  for (; i < raw.length; i++) { at.push(i); read.push(raw[i]); }
  at.push(raw.length);
  return { text: read.join(''), at };
}

/** The tokens of a field's Markdown, with their positions: text, open and close (code, strong, em, a) and atoms. Self-contained: the page layer does not need it. */
export function tokenizeMarkdown(md) {
  const tokens = [];
  let i = 0, text = 0, strong = false, em = false, linkEnd = -1, linkTarget = 0;
  const flush = end => { if (end > text) tokens.push({ kind: 'text', start: text, end }); };
  const push = (kind, name, start, end) => { flush(start); tokens.push({ kind, name, start, end }); i = text = end; };
  while (i < md.length) {
    if (i === linkEnd) { push('close', 'a', i, linkTarget); linkEnd = -1; continue; }
    const rest = md.slice(i, i + 400);
    if (md[i] === '`') {
      const close = md.indexOf('`', i + 1);
      if (close > i + 1) { push('open', 'code', i, i + 1); flush(close); text = close; push('close', 'code', close, close + 1); continue; }
    } else if (rest.startsWith('[[')) {
      const close = md.indexOf(']]', i + 2);
      if (close > i + 2) { push('atom', '', i, close + 2); continue; }
    } else if (md[i] === '[' && linkEnd < 0) {
      const link = /^\[([^\][]+)\]\(([^)]+)\)/.exec(rest);
      if (link) { linkEnd = i + 1 + link[1].length; linkTarget = i + link[0].length; push('open', 'a', i, i + 1); continue; }
    } else if (rest.startsWith('**')) { push(strong ? 'close' : 'open', 'strong', i, i + 2); strong = !strong; continue; }
    else if (md[i] === '*') { push(em ? 'close' : 'open', 'em', i, i + 1); em = !em; continue; }
    i++;
  }
  flush(md.length);
  return tokens;
}

/**
 * A field's Markdown against the page's rendering of it, token for token: what each token of the
 * page was written as, and which of them are an atom's element (kept whole).
 */
export function alignMarkdown(source, built) {
  const a = tokenizeMarkdown(source), b = tokenize(built), written = [], atoms = [];
  let j = 0;
  for (const token of a) {
    const raw = source.slice(token.start, token.end), at = b[j];
    if (!at) return null;
    if (token.kind === 'text') {
      if (at.kind === 'text' && escapeText(asRead(raw)) === slice(built, at)) { written[j++] = raw; continue; }
      // Words the builder shows as a link of its own: an <a> holding only text, kept whole.
      const { text, at: where } = reading(raw);
      for (let p = 0; p < text.length;) {
        const auto = b[j]?.kind === 'open' && b[j].name === 'a' && b[j + 1]?.kind === 'text' && b[j + 2]?.kind === 'close' && b[j + 2].name === 'a';
        const shown = auto ? b[j + 1] : b[j];
        if (shown?.kind !== 'text') return null;
        const words = decodeText(slice(built, shown));
        if (!words || escapeText(words) !== slice(built, shown) || text.slice(p, p + words.length) !== words) return null;
        written[j] = raw.slice(where[p], where[p + words.length]);
        if (auto) { atoms.push([j, j + 2]); written[j + 1] = written[j + 2] = ''; j += 3; } else j++;
        p += words.length;
      }
    } else if (token.kind === 'atom') {
      if (at.kind === 'void') { atoms.push([j, j]); written[j++] = raw; continue; }
      if (at.kind !== 'open') return null;
      let k = j, depth = 0;
      for (; k < b.length; k++) {
        if (b[k].kind === 'open') depth++;
        else if (b[k].kind === 'close' && --depth === 0) break;
      }
      if (k >= b.length || b[k].name !== at.name) return null;
      atoms.push([j, k]);
      written[j] = raw;
      for (let n = j + 1; n <= k; n++) written[n] = '';
      j = k + 1;
    } else {
      if (at.kind !== token.kind || at.name !== token.name) return null;
      written[j++] = raw;
    }
  }
  return j === b.length ? { built: b, written, atoms } : null;
}

const MARKDOWN = { strong: '**', em: '*', code: '`' };
// Typed text is written as it is, so it holds nothing the field's Markdown would read as syntax.
function checkFieldText(text) {
  if (/[\x00-\x1f\x7f]/.test(text)) throw fail('This text stays on one line.', 400);
  if (/[`*[\]|~]/.test(text)) throw fail('Text here cannot hold ` * [ ] | or ~: in its Markdown file they change how it shows. Bold, italic and code come from the toolbar.', 400);
}

/** Changed text written into its Markdown: the unchanged start and end keep their line breaks as written. */
function patchMarkdown(raw, text) {
  const { text: old, at } = reading(raw);
  let p = 0, s = 0;
  while (p < old.length && p < text.length && old[p] === text[p]) p++;
  while (s < old.length - p && s < text.length - p && old[old.length - 1 - s] === text[text.length - 1 - s]) s++;
  return raw.slice(0, at[p]) + text.slice(p, text.length - s) + raw.slice(at[old.length - s]);
}

/** A field's new content from parts: kept tokens by number, {k, text} for a changed text token, new text and bold, italic or code. */
export function assembleMarkdown(parts, aligned, content) {
  if (!Array.isArray(parts) || parts.length > 20000) throw fail('The edit could not be read.', 400);
  const { built: tokens, written, atoms } = aligned, inner = new Set(atoms.flatMap(([j, k]) => Array.from({ length: k - j }, (_, n) => j + n + 1)));
  const out = { source: [], built: [] };
  for (const part of parts) {
    // A kept token: as written (an atom's first token carries all of it, the others nothing) and as shown.
    if (typeof part === 'number' && Number.isInteger(part) && part >= 0 && part < tokens.length) {
      out.source.push(written[part]); out.built.push(slice(content.built, tokens[part]));
    } else if (part && typeof part === 'object' && Number.isInteger(part.k) && tokens[part.k]?.kind === 'text' && !inner.has(part.k) && typeof part.text === 'string' && part.text.length <= 200000) {
      checkFieldText(part.text);
      out.source.push(patchMarkdown(written[part.k], part.text)); out.built.push(escapeText(part.text));
    } else if (typeof part === 'string' && part.length <= 200000) {
      for (const token of tokenize(part)) {
        const raw = slice(part, token);
        if (token.kind === 'text') {
          const text = decodeText(raw);
          if (text === null || /[<>]/.test(raw)) throw fail('The edit could not be read.', 400);
          checkFieldText(text);
          out.source.push(text); out.built.push(escapeText(text));
        } else {
          const tag = /^<(\/?)(strong|em|code)>$/.exec(raw);
          if (!tag) throw fail('Only text, bold, italic and code can be added here.', 400);
          out.source.push(MARKDOWN[tag[2]]); out.built.push(raw);
        }
      }
    } else throw fail('The edit could not be read.', 400);
  }
  const result = { source: out.source.join(''), built: out.built.join('') };
  // The new Markdown must read as the page will show it: formatting whole, not nested, not empty, around whole words.
  const check = alignMarkdown(result.source, result.built), open = [];
  if (!check) throw fail('This formatting cannot be written in this field. Bold, italic and code cover whole words, one at a time.', 400);
  const word = /[\p{L}\p{N}_*]/u;
  for (const [k, token] of check.built.entries()) {
    if (token.kind === 'open' && token.name !== 'a') {
      if (open.length || check.built[k + 1]?.kind === 'close') throw fail('Bold, italic and code cover whole words, one at a time, and are not empty.', 400);
      open.push(token.name);
    } else if (token.kind === 'close' && token.name !== 'a') open.pop();
  }
  const md = tokenizeMarkdown(result.source);
  for (const token of md) {
    if (token.name !== 'em' && token.name !== 'strong') continue;
    const outside = token.kind === 'open' ? result.source[token.start - 1] : result.source[token.end];
    if (outside && word.test(outside)) throw fail('Bold and italic cover whole words here.', 400);
  }
  return result;
}

export class PageEdits {
  constructor(repo) { this.repo = repo; this.writes = Promise.resolve(); this.undos = new Map(); }

  async #load({ report, source, range, as }) {
    if (typeof report !== 'string' || typeof source !== 'string' || !/^\d{1,9}-\d{1,9}$/.test(range || '') || ![undefined, '', 'text', 'md'].includes(as)) throw fail('Choose text on a page to edit.', 400);
    const mode = as || '', text = mode === 'text', [a, b] = range.split('-').map(Number);
    const files = {};
    for (const [key, relative] of [['report', report], ['source', source]]) {
      const allowed = key === 'report' || !mode ? /\.html?$/i : text ? /\.(?:html?|md)$/i : /\.md$/i;
      if (!allowed.test(relative) || relative.split(/[\\/]/).some(part => part.startsWith('.')) || INSTRUCTIONS.test(path.basename(relative))) throw fail('Only text on an HTML page built from fragments can be edited here.', 400);
      const { file, info } = await realFile(this.repo, relative);
      if (!info.isFile() || info.size > (key === 'report' ? 64 : 4) * 1024 * 1024) throw fail('Only text on an HTML page built from fragments can be edited here.', 400);
      files[key] = file;
    }
    const pageBytes = await readFile(files.report), sourceBytes = await readFile(files.source);
    const page = pageBytes.toString('utf8'), all = marks(page);
    if (b < a || b > sourceBytes.length) throw fail(CHANGED);
    const here = all.filter(mark => mark.range === range && mark.source === source);
    const written = sourceBytes.subarray(a, b).toString('utf8');
    let shown, content, tokens = null, titles = [];
    if (mode === 'md') {
      // A field: its homes and every copy show the same rendering of the same Markdown.
      const key = here[0]?.key;
      if (!here.length || here.some(mark => mark.as !== 'md' || mark.key !== key)) throw fail(CHANGED);
      const members = key ? all.filter(mark => mark.key === key) : here;
      if (members.some(mark => mark.range !== undefined && (mark.range !== range || mark.source !== source))) throw fail(REBUILD);
      shown = members.map(mark => ({ mark, start: mark.end, end: page.indexOf(`</${mark.name}>`, mark.end) }));
      const built = page.slice(shown[0].start, shown[0].end);
      if (shown.some(item => item.end < 0 || page.slice(item.start, item.end) !== built)) throw fail(REBUILD);
      content = { source: written, built };
      tokens = alignMarkdown(written, built);
      if (!tokens) throw fail(REBUILD);
    } else if (!text) {
      if (here.length !== 1 || here[0].as) throw fail(CHANGED);
      const close = page.indexOf(`</${here[0].name}>`, here[0].end);
      if (close < 0) throw fail(CHANGED);
      shown = [{ mark: here[0], start: here[0].end, end: close }];
      content = { source: written, built: page.slice(here[0].end, close) };
      tokens = align(content.source, content.built);
      if (!tokens) throw fail(REBUILD);
    } else {
      // A name: its homes (marked with this range) and every copy that carries their key.
      const key = here[0]?.key;
      if (!here.length || here.some(mark => mark.as !== 'text' || mark.key !== key)) throw fail(CHANGED);
      const members = key ? all.filter(mark => mark.key === key) : here;
      if (members.some(mark => mark.range !== undefined && (mark.range !== range || mark.source !== source))) throw fail(REBUILD);
      if (/[\r\n]/.test(written) || (!/\.md$/i.test(source) && !inComment(sourceBytes.toString('utf8'), written, a))) throw fail(REBUILD);
      shown = members.map(mark => ({ mark, ...textOf(page, mark) }));
      if (shown.some(item => item.start === undefined || decodeText(page.slice(item.start, item.end)) !== written)) throw fail(REBUILD);
      titles = key ? all.filter(mark => mark.titleKey === key) : [];
      if (titles.some(mark => mark.title !== written)) throw fail(REBUILD);
      content = { source: written, built: escapeText(written) };
    }
    const eol = /\r\n/.test(sourceBytes.toString('utf8')) ? '\r\n' : '\n';
    return { files, a, b, page, pageBytes, sourceBytes, all, shown, titles, content, tokens, eol, mode, text, key: here[0].key, source,
      revision: `${hash(sourceBytes)}.${hash(pageBytes)}` };
  }

  /** The content to edit, as the page shows it, and the revision a save must match. */
  async open(request) {
    const { content, revision, mode, shown, tokens } = await this.#load(request);
    if (mode === 'text') return { text: content.source, places: shown.length, revision };
    if (mode === 'md') return { built: content.built, locked: tokens.atoms.map(([j]) => j), places: shown.length, revision };
    return { built: content.built, revision };
  }

  /** Replaces the element's content in its file and in the page (a name: on every copy too). */
  save(request) {
    return this.#queue(async () => {
      const loaded = await this.#load(request);
      if (request.revision !== loaded.revision) throw fail('This page or its source changed on disk. Your text is kept; reload the page to edit it again.');
      let next;
      if (loaded.text) {
        checkName(request.text, path.extname(request.source).toLowerCase());
        next = { source: request.text, built: escapeText(request.text) };
      } else if (loaded.mode === 'md') next = assembleMarkdown(request.parts, loaded.tokens, loaded.content);
      else next = assemble(request.parts, loaded.tokens, loaded.content, loaded.eol);
      if (next.source === loaded.content.source) return { ...this.#reply(loaded, loaded.content), range: request.range, shift: null, undo: null };
      const result = await this.#replace(loaded, next);
      const undo = randomUUID();
      this.undos.set(undo, { report: request.report, source: request.source, as: request.as, range: result.range, before: loaded.content, after: next });
      while (this.undos.size > 20) this.undos.delete(this.undos.keys().next().value);
      return { ...result, undo };
    });
  }

  /** Puts back the content an edit replaced, if nothing changed it since. */
  undo({ id }) {
    return this.#queue(async () => {
      const edit = this.undos.get(id);
      if (!edit) throw fail('There is no edit to undo.', 404);
      const loaded = await this.#load(edit);
      if (loaded.content.source !== edit.after.source || loaded.content.built !== edit.after.built) throw fail('This text changed after the edit, so it was not undone.');
      this.undos.delete(id);
      return { ...await this.#replace(loaded, edit.before), report: edit.report, from: edit.range };
    });
  }

  #queue(run) {
    const operation = this.writes.catch(() => {}).then(run);
    this.writes = operation;
    return operation;
  }

  #reply(loaded, next) {
    if (loaded.text) return { as: 'text', text: next.source, key: loaded.key, places: loaded.shown.length, source: loaded.source };
    if (loaded.mode === 'md') return { as: 'md', built: next.built, key: loaded.key, places: loaded.shown.length, source: loaded.source };
    return { built: next.built, source: loaded.source };
  }

  async #replace(loaded, next) {
    const { files, a, b, page, pageBytes, sourceBytes, all, shown, titles, source } = loaded;
    const length = Buffer.byteLength(next.source), delta = length - (b - a), range = `${a}-${a + length}`;
    const backups = path.join(this.repo, '.mrmak', 'page-edit-backups'), id = `${Date.now()}-${randomUUID()}`;
    await mkdir(backups, { recursive: true });
    await writeFile(path.join(backups, `${id}${path.extname(files.source)}`), sourceBytes, { flag: 'wx' });
    await writeFile(path.join(backups, `${id}.json`), JSON.stringify({ path: files.source, page: files.report, savedAt: new Date().toISOString() }), { flag: 'wx' });
    await replaceFile(files.source, Buffer.concat([sourceBytes.subarray(0, a), Buffer.from(next.source), sourceBytes.subarray(b)]), hash(sourceBytes));
    // The page: the new content in each element, and every mark in the same file after it moved by the change in length.
    const edits = shown.map(item => [item.start, item.end, next.built]);
    for (const mark of titles) edits.push([...mark.titleAt, escapeAttribute(next.source)]);
    const inside = at => shown.some(item => at > item.start && at < item.end);
    for (const mark of all) {
      if (mark.range === undefined || mark.source !== source || inside(mark.start)) continue;
      const [start, end] = mark.range.split('-').map(Number);
      const moved = start === a && end === b ? range : start >= b ? `${start + delta}-${end + delta}` : start <= a && end >= b ? `${start}-${end + delta}` : null;
      if (moved && moved !== mark.range) edits.push([...mark.rangeAt, moved]);
    }
    const out = [];
    let last = 0;
    for (const [start, end, value] of edits.sort((x, y) => x[0] - y[0])) { out.push(page.slice(last, start), value); last = end; }
    out.push(page.slice(last));
    // Edits still to undo in the same file move with it.
    for (const edit of this.undos.values()) {
      const [start, end] = edit.range.split('-').map(Number);
      if (edit.source === source && start >= b) edit.range = `${start + delta}-${end + delta}`;
    }
    try { await replaceFile(files.report, Buffer.from(out.join('')), hash(pageBytes)); }
    catch (error) { throw fail(`Saved in ${path.basename(files.source)}, but the page could not be updated (${error.message}). It shows the change after the next build.`, 500); }
    return { ...this.#reply(loaded, next), range, shift: { after: b, by: delta } };
  }
}

// A name in an HTML file is a value of a comment, such as a wiki fragment's page line.
function inComment(text, written, a) {
  const before = Buffer.from(text).subarray(0, a).toString('utf8');
  const open = before.lastIndexOf('<!--');
  return open >= 0 && before.indexOf('-->', open) < 0 && !written.includes('-->') && text.indexOf('-->', before.length) >= 0;
}

// Atomic replacement; Windows can briefly refuse it while a reader holds the file.
async function replaceFile(file, data, expected) {
  const temp = path.join(path.dirname(file), `.${path.basename(file)}.${randomUUID()}.tmp`);
  try {
    await writeFile(temp, data, { flag: 'wx' });
    for (let attempt = 0; ; attempt++) {
      if (hash(await readFile(file)) !== expected) throw fail('This page or its source changed on disk. Your text is kept; reload the page to edit it again.');
      try { await rename(temp, file); break; }
      catch (error) { if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || attempt >= 5) throw error; await sleep(50 * 2 ** attempt); }
    }
  } finally { await unlink(temp).catch(() => {}); }
}
