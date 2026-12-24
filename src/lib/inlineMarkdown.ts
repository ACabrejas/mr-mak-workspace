// Inline editing of rendered Markdown. remarkSourceRanges stamps each paragraph,
// heading and table cell, and the formatting inside it, with its range in the
// file (data-md="start,end[,innerStart,innerEnd]"). blockSource turns an edited
// block back into Markdown for its inner range only. Formatting and text that the
// edit did not touch are copied from the file as written, so a save changes only
// what was edited: line wrapping, markers and custom syntax survive.

export interface MdNode {
  type: string
  children?: MdNode[]
  position?: { start: { offset?: number }; end: { offset?: number } }
  data?: { hName?: string; hProperties?: Record<string, unknown>; hChildren?: unknown[] }
  spread?: boolean | null
  referenceType?: string
}

// Structural subset of a DOM node, so the conversion can be tested without a browser.
export interface DomLike {
  nodeType: number
  nodeName: string
  textContent: string | null
  childNodes: ArrayLike<DomLike>
  getAttribute?(name: string): string | null
}

export interface Snapshot { gaps: Map<string, string>; codes: Map<string, string>; hrefs: Map<string, string | null> }
export interface BlockEdit { start: number; end: number; text: string }

const containers = new Set(['emphasis', 'strong', 'delete', 'link', 'linkReference'])

export function remarkSourceRanges() {
  return (tree: MdNode) => stamp(tree)
}

function offsets(node?: MdNode) {
  const start = node?.position?.start.offset, end = node?.position?.end.offset
  return start === undefined || end === undefined ? null : [start, end] as const
}

function mark(node: MdNode, properties: Record<string, string>) {
  node.data = { ...node.data, hProperties: { ...node.data?.hProperties, ...properties } }
}

// Text that cannot be edited as text: pictures, line breaks, raw HTML, footnotes,
// and references whose label is their text.
function locked(node: MdNode) {
  if (node.type === 'text' || node.type === 'inlineCode') return false
  if (!containers.has(node.type) || !node.children?.length) return true
  return node.type === 'linkReference' && node.referenceType !== 'full'
}

function loose(list?: MdNode) {
  return !!list && (!!list.spread || (list.children || []).some(item => item.spread ?? (item.children || []).length > 1))
}

function stamp(node: MdNode, parent?: MdNode, grandparent?: MdNode, inBlock = false) {
  let inside = inBlock
  if (!inBlock && ['paragraph', 'heading', 'tableCell'].includes(node.type)) inside = stampBlock(node, parent, grandparent)
  else if (inBlock && node.type !== 'text' && !stampInline(node)) return
  for (const child of node.children || []) stamp(child, node, parent, inside)
}

function stampBlock(node: MdNode, parent?: MdNode, grandparent?: MdNode) {
  const kids = node.children || [], range = offsets(node), first = offsets(kids[0]), last = offsets(kids[kids.length - 1])
  // Footnotes render elsewhere, with a back link added to their text.
  if (!range || !first || !last || kids.every(locked) || [parent?.type, grandparent?.type].includes('footnoteDefinition')) return false
  mark(node, { dataMd: `${range[0]},${range[1]},${first[0]},${last[1]}`, dataMdBlock: node.type === 'tableCell' ? 'cell' : node.type })
  // A tight list item shows its paragraph without <p>; a span keeps the stamp.
  if (node.type === 'paragraph' && parent?.type === 'listItem' && !loose(grandparent)) node.data!.hName = 'span'
  return true
}

function stampInline(node: MdNode) {
  const range = offsets(node)
  if (!range) return false
  if (node.type === 'inlineCode') { mark(node, { dataMd: `${range[0]},${range[1]}`, dataMdCode: 'true' }); return false }
  const kids = node.children || [], first = offsets(kids[0]), last = offsets(kids[kids.length - 1])
  if (locked(node) || !first || !last) {
    // Raw HTML renders as nothing, as before, but keeps its place in the block.
    if (node.type === 'html') { node.type = 'sourceHtml'; node.data = { ...node.data, hName: 'span', hChildren: [] } }
    mark(node, { dataMd: `${range[0]},${range[1]}`, dataMdLock: 'true' })
    return false
  }
  mark(node, { dataMd: `${range[0]},${range[1]},${first[0]},${last[1]}` })
  return true
}

const attr = (node: DomLike, name: string) => node.nodeType === 1 && node.getAttribute ? node.getAttribute(name) : null
const parse = (md: string) => md.split(',').map(Number)
const gapKey = (container: string, prev: string, next: string) => `${container}|${prev}|${next}`
const nbsp = String.fromCharCode(160), nbsps = new RegExp(nbsp, 'g')
const flat = (text: string) => text.replace(/\r?\n/g, ' ').replace(nbsps, ' ')

interface Run { nodes: DomLike[]; prev: string; next: string; afterBreak: boolean }
type Segment = { atom: DomLike; md: string } | { run: Run }

// Children of a block or formatting element: stamped elements, and the runs of
// text (and new formatting) between them, named by their neighbours.
function segments(container: DomLike): Segment[] {
  const result: Segment[] = []
  let run: Run = { nodes: [], prev: '^', next: '$', afterBreak: false }
  for (const node of Array.from(container.childNodes)) {
    const md = attr(node, 'data-md')
    if (!md) { run.nodes.push(node); continue }
    run.next = md; result.push({ run }, { atom: node, md })
    run = { nodes: [], prev: md, next: '$', afterBreak: node.nodeName === 'BR' }
  }
  result.push({ run })
  return result
}

const neutral = (node: DomLike) => (node.nodeName === 'SPAN' || node.nodeName === 'FONT') && !markers(node).length

// The text of a run that holds only text, or null when it holds formatting. A
// rendered line break is followed by a line ending the source does not have; a
// task's checkbox is followed by a space.
function plainText(run: Run): string | null {
  let text = '', checkbox = false
  const add = (nodes: DomLike[]): boolean => nodes.every(node => {
    if (node.nodeType === 3) { text += checkbox ? (node.textContent || '').replace(/^ /, '') : node.textContent || ''; checkbox = false; return true }
    if (node.nodeName === 'INPUT') return checkbox = true
    return neutral(node) && add(Array.from(node.childNodes))
  })
  if (!add(run.nodes)) return null
  return flat(run.afterBreak ? text.replace(/^\r?\n/, '') : text)
}

export function snapshotBlock(block: DomLike): Snapshot {
  const snapshot: Snapshot = { gaps: new Map(), codes: new Map(), hrefs: new Map() }
  const walk = (container: DomLike, key: string) => {
    for (const segment of segments(container)) {
      if ('run' in segment) { const text = plainText(segment.run); if (text !== null) snapshot.gaps.set(gapKey(key, segment.run.prev, segment.run.next), text); continue }
      const { atom, md } = segment
      if (attr(atom, 'data-md-lock') !== null) continue
      if (attr(atom, 'data-md-code') !== null) { snapshot.codes.set(md, flat(atom.textContent || '')); continue }
      if (atom.nodeName === 'A') snapshot.hrefs.set(md, attr(atom, 'href'))
      walk(atom, md)
    }
  }
  walk(block, attr(block, 'data-md') || '')
  return snapshot
}

interface Context { source: string; snapshot: Snapshot; nl: string; multiline: boolean; paragraph: boolean; cell: boolean }

// The new source of an edited block's inner range, or null when nothing changed.
export function blockSource(block: DomLike, source: string, snapshot: Snapshot): BlockEdit | null {
  const md = attr(block, 'data-md'), kind = attr(block, 'data-md-block')
  if (!md || !kind) return null
  const [, , start, end] = parse(md)
  const paragraph = kind === 'paragraph', eol = source.includes('\r\n') ? '\r\n' : '\n'
  const context: Context = { source, snapshot, nl: paragraph ? eol + continuation(source, start, end) : ' ', multiline: paragraph, paragraph, cell: kind === 'cell' }
  const text = children(block, md, start, end, context, true).replace(/^[ \t]+/, '').replace(/(?:\\\r?\n[ \t>]*|[ \t\r\n])+$/, '')
  return text === source.slice(start, end) ? null : { start, end, text }
}

// What follows a line break inside the block: the indentation and quote markers
// of its own second line, or those of its first line turned into spaces.
function continuation(source: string, start: number, end: number) {
  const inside = /\r?\n([ \t>]*)/.exec(source.slice(start, end))
  if (inside) return inside[1]
  return source.slice(source.lastIndexOf('\n', start - 1) + 1, start).replace(/[^>\t ]/g, ' ')
}

function children(container: DomLike, key: string | null, start: number, end: number, context: Context, blockStart: boolean) {
  let out = ''
  for (const segment of segments(container)) {
    out += 'atom' in segment ? atomSource(segment.atom, segment.md, context) : runSource(segment.run, key, start, end, context, (blockStart && !out) || segment.run.afterBreak, out.slice(-1))
  }
  return out
}

function atomSource(node: DomLike, md: string, context: Context) {
  const [start, end, innerStart, innerEnd] = parse(md), original = context.source.slice(start, end)
  if (attr(node, 'data-md-lock') !== null) return original
  if (attr(node, 'data-md-code') !== null) {
    const text = flat(node.textContent || '')
    return text === context.snapshot.codes.get(md) ? original : text ? code(text) : ''
  }
  if (innerStart === undefined) return original
  const inner = children(node, md, innerStart, innerEnd, context, false)
  if (!inner.trim()) return inner
  const href = attr(node, 'href')
  if (node.nodeName === 'A' && href && context.snapshot.hrefs.has(md) && context.snapshot.hrefs.get(md) !== href) return `[${inner}](${destination(href)})`
  return context.source.slice(start, innerStart) + inner + context.source.slice(innerEnd, end)
}

function runSource(run: Run, key: string | null, start: number, end: number, context: Context, lineStart: boolean, before: string) {
  const from = run.prev === '^' ? start : parse(run.prev)[1], to = run.next === '$' ? end : parse(run.next)[0]
  const original = key === null ? undefined : context.snapshot.gaps.get(gapKey(key, run.prev, run.next))
  const text = original === undefined ? null : plainText(run)
  if (original !== undefined && text !== null) {
    const slice = context.source.slice(from, to)
    if (text === original) return slice
    const patched = patch(slice, original, text, context, lineStart, before, run.afterBreak)
    if (patched !== null) return patched
  }
  let out = ''
  for (const node of run.nodes) {
    const at = { lineStart: out ? context.multiline && out.endsWith(context.nl) : lineStart, before: out.slice(-1) || before, after: '' }
    out += node.nodeType === 3 ? escape(run.afterBreak && !out ? (node.textContent || '').replace(/^\r?\n/, '') : node.textContent || '', context, at) : elementSource(node, context)
  }
  return out
}

// Keep the source of an unchanged beginning and end of a stretch of plain text
// (its line breaks included) and write only the changed middle.
function patch(slice: string, original: string, text: string, context: Context, lineStart: boolean, before: string, afterBreak: boolean) {
  const map = sourceIndex(slice, original, afterBreak)
  if (!map) return null
  let head = 0, tail = 0
  while (head < original.length && head < text.length && original[head] === text[head]) head++
  while (tail < original.length - head && tail < text.length - head && original[original.length - 1 - tail] === text[text.length - 1 - tail]) tail++
  const middle = text.slice(head, text.length - tail)
  const at = { lineStart: head ? /\n[ \t>]*$/.test(slice.slice(0, map[head])) : lineStart, before: head ? text[head - 1] : before, after: tail ? text[text.length - tail] : '' }
  return slice.slice(0, map[head]) + escape(middle, context, at) + slice.slice(map[original.length - tail])
}

// For each position of a stretch's rendered text (line breaks shown as spaces),
// its position in the source, past escapes and character references; null when
// the two do not line up.
function sourceIndex(slice: string, text: string, afterBreak: boolean) {
  const map: number[] = []
  let j = afterBreak ? (/^[ \t>]*/.exec(slice)?.[0].length ?? 0) : 0
  for (let i = 0; i < text.length; i++) {
    map.push(j)
    const rest = slice.slice(j)
    const lineBreak = text[i] === ' ' ? /^[ \t]*\r?\n[ \t>]*/.exec(rest) : null, reference = /^&(?:#(\d+)|#x([\da-f]+)|([a-z][a-z\d]*));/i.exec(rest)
    if (lineBreak) j += lineBreak[0].length
    else if (rest[0] === '\\' && punctuation.test(rest[1] || '') && rest[1] === text[i]) j += 2
    else if (reference && (reference[3] ? !(reference[3].toLowerCase() in entities) || entities[reference[3].toLowerCase()] === text[i] : String.fromCodePoint(reference[1] ? Number(reference[1]) : parseInt(reference[2], 16)) === text[i])) j += reference[0].length
    else if (rest[0] === text[i]) j++
    else return null
  }
  map.push(j)
  return j === slice.length ? map : null
}

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: nbsp }

function markers(node: DomLike) {
  const style = attr(node, 'style') || '', name = node.nodeName, result: string[] = []
  if (name === 'B' || name === 'STRONG' || /font-weight:\s*(bold|[6-9]00)/.test(style)) result.push('**')
  if (name === 'I' || name === 'EM' || /font-style:\s*italic/.test(style)) result.push('*')
  if (name === 'S' || name === 'STRIKE' || name === 'DEL' || /line-through/.test(style)) result.push('~~')
  return result
}

// Formatting added during the edit.
function elementSource(node: DomLike, context: Context): string {
  const name = node.nodeName
  if (name === 'BR') return context.multiline ? '\\' + context.nl : ' '
  if (name === 'INPUT') return ''
  if (name === 'CODE') { const text = flat(node.textContent || ''); return text ? code(text) : '' }
  let inner = children(node, null, 0, 0, context, false)
  if (name === 'DIV' || name === 'P') return (context.multiline ? '\\' + context.nl : ' ') + inner
  if (name === 'A') { const href = attr(node, 'href'); return href && inner.trim() ? `[${inner}](${destination(href)})` : inner }
  for (const marker of markers(node)) inner = wrap(inner, marker)
  return inner
}

// Emphasis must not start or end with a space: keep spaces outside the markers.
function wrap(inner: string, marker: string) {
  const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner)!
  return core ? lead + marker + core + marker + trail : inner
}

function code(text: string) {
  const ticks = '`'.repeat(Math.max(0, ...(text.match(/`+/g) || []).map(run => run.length)) + 1)
  const pad = text.startsWith('`') || text.endsWith('`') || (text.startsWith(' ') && text.endsWith(' ') && !!text.trim()) ? ' ' : ''
  return ticks + pad + text + pad + ticks
}

const destination = (href: string) => /[\s<>()]/.test(href) ? `<${href.replace(/[<>]/g, encodeURIComponent)}>` : href
const word = (char: string) => /[\p{L}\p{N}]/u.test(char)
const punctuation = /^[!-/:-@[-`{-~]$/
const blockSyntax = /^(?:#{1,6}(?=[ \t]|$)|>|[-+](?=[ \t]|$)|(?:[-_*][ \t]*){3,}$|[=-]+[ \t]*$)/

// New text as Markdown that renders as the same text.
function escape(text: string, context: Context, at: { lineStart: boolean; before: string; after: string }) {
  let out = '', lineStart = at.lineStart
  for (let i = 0; i < text.length; i++) {
    let char = text[i]
    if (char === '\r') continue
    if (char === '\n') {
      out = out.replace(/[ \t]+$/, '') + context.nl; lineStart = context.multiline
      while (text[i + 1] === ' ' || text[i + 1] === '\t') i++
      continue
    }
    if (char === nbsp) char = ' '
    if (lineStart) {
      if (char === ' ' || char === '\t') continue
      lineStart = false
      if (context.paragraph) {
        const line = text.slice(i).split(/\r?\n/, 1)[0], ordered = /^\d{1,9}([.)])(?=[ \t]|$)/.exec(line)
        if (ordered) { out += ordered[0].slice(0, -1) + '\\' + ordered[1]; i += ordered[0].length - 1; continue }
        if (blockSyntax.test(line)) { out += '\\' + char; continue }
      }
    }
    const before = i ? text[i - 1] : at.before, after = i + 1 < text.length ? text[i + 1] : at.after
    if (char === '\\') out += punctuation.test(after) ? '\\\\' : '\\'
    else if ('*`~['.includes(char)) out += '\\' + char
    else if (char === '_') out += word(before) && word(after) ? '_' : '\\_'
    else if (char === '<') out += /[A-Za-z/!?]/.test(after) ? '\\<' : '<'
    else if (char === '&') out += /^&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);/i.test(text.slice(i)) ? '&amp;' : '&'
    else if (char === '|' && context.cell) out += '\\|'
    else out += char
  }
  return out
}
