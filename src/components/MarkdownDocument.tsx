import { createContext, createElement, memo, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ClipboardEvent, ComponentProps, DragEvent, FocusEvent, KeyboardEvent, MouseEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import Markdown, { defaultUrlTransform } from 'react-markdown'
import type { Components, ExtraProps } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { api } from '../desktop/client'
import type { Preview } from '../desktop/types'
import { blockSource, remarkSourceRanges, snapshotBlock } from '../lib/inlineMarkdown'
import { hideFrontMatter } from '../lib/frontMatter'
import { openTask, taskLink } from '../desktop/taskStore'
import type { BlockEdit, Snapshot } from '../lib/inlineMarkdown'
import './documents.css'
import { ZoomImage } from './ImagePreview'

const drafts = new Map<string, string>()
function restoreDraft(key: string, fallback: string) {
  if (drafts.has(key)) return drafts.get(key)!
  try { return sessionStorage.getItem(key) ?? fallback } catch { return fallback }
}

export type InlineEdit = BlockEdit & { source: string }
interface Editing { md: string; html: string; x: number; y: number; source: string }
interface View { base?: string; source: string; editing: Editing | null; finish: (edit: BlockEdit | null) => void }
const ViewContext = createContext<View>({ source: '', editing: null, finish: () => {} })

function Link(props: ComponentProps<'a'> & ExtraProps) {
  const { base } = useContext(ViewContext), { href } = props, attributes = { ...props }
  delete attributes.node
  const task = taskLink(href)
  if (task) return <a {...attributes} href={`task:${task}`} className={['task-link', attributes.className].filter(Boolean).join(' ')} onClick={event => { event.preventDefault(); openTask(task) }} />
  return <a {...attributes} href={href?.startsWith('#') ? href : href && base ? new URL(href, base).href : href} target={href?.startsWith('#') ? undefined : '_blank'} rel="noreferrer" />
}

function Image(props: ComponentProps<'img'> & ExtraProps) {
  const { base } = useContext(ViewContext), { src, alt } = props
  const image = <ZoomImage src={typeof src === 'string' ? base ? new URL(src, base).href : src : undefined} alt={alt} />
  // Inside an editable block the picture keeps its place in the source on a wrapper.
  const md = (props as Record<string, unknown>)['data-md']
  return typeof md === 'string' ? <span className="md-picture" data-md={md} data-md-lock="true">{image}</span> : image
}

// Paragraphs, headings and table cells stamped with their source range: the one
// being edited becomes an editable copy of its own markup.
function Block({ node, children, ...props }: { children?: ReactNode } & ExtraProps & Record<string, unknown>) {
  const { editing } = useContext(ViewContext)
  const tag = node?.tagName || 'span'
  if (editing && props['data-md-block'] && editing.md === props['data-md']) return <BlockEditor tag={tag} props={props} editing={editing} />
  return createElement(tag, props as ComponentProps<'span'>, children)
}

const keepTaskLinks = (url: string) => taskLink(url) ? url : defaultUrlTransform(url)
const components: Components = { a: Link, img: Image }
const editableComponents = { ...components, ...Object.fromEntries(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'td', 'th', 'span'].map(tag => [tag, Block])) } as Components

function caretAt(x: number, y: number) {
  const view = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null; caretRangeFromPoint?: (x: number, y: number) => Range | null }
  if (!view.caretPositionFromPoint) return view.caretRangeFromPoint?.(x, y) ?? null
  const position = view.caretPositionFromPoint(x, y)
  if (!position) return null
  const range = document.createRange()
  range.setStart(position.offsetNode, position.offset)
  return range
}

const closestIn = (root: HTMLElement, node: Node | null, selector: string) => {
  const found = (node?.nodeType === 1 ? node as Element : node?.parentElement)?.closest(selector)
  return found && root.contains(found) ? found : null
}

function BlockEditor({ tag, props, editing }: { tag: string; props: Record<string, unknown>; editing: Editing }) {
  const { source, finish } = useContext(ViewContext)
  const element = useRef<HTMLElement>(null), toolbar = useRef<HTMLDivElement>(null)
  const snapshot = useRef<Snapshot | null>(null), done = useRef(false), kept = useRef<Range | null>(null)
  const [link, setLink] = useState<{ href: string; original: string } | null>(null)
  // React 19 resets innerHTML whenever this object changes, which would undo the typing.
  const markup = useMemo(() => ({ __html: editing.html }), [editing])
  const multiline = props['data-md-block'] === 'paragraph'
  useLayoutEffect(() => {
    const block = element.current!
    block.querySelectorAll('[data-md-lock]').forEach(node => node.setAttribute('contenteditable', 'false'))
    snapshot.current = snapshotBlock(block)
    block.focus({ preventScroll: true })
    const selection = getSelection(), caret = caretAt(editing.x, editing.y)
    if (!selection) return
    selection.removeAllRanges()
    if (caret && block.contains(caret.startContainer)) selection.addRange(caret)
    else { const end = document.createRange(); end.selectNodeContents(block); end.collapse(false); selection.addRange(end) }
  }, [editing])
  // The toolbar floats over the block (below it near the top of the window).
  useLayoutEffect(() => {
    const block = element.current!
    const place = () => {
      const box = block.getBoundingClientRect(), bar = toolbar.current
      if (!bar) return
      bar.style.left = `${Math.max(8, Math.min(box.left, window.innerWidth - bar.offsetWidth - 8))}px`
      bar.style.top = `${box.top > bar.offsetHeight + 72 ? box.top - bar.offsetHeight - 10 : box.bottom + 10}px`
    }
    place()
    const resize = new ResizeObserver(place)
    resize.observe(block)
    window.addEventListener('scroll', place, true); window.addEventListener('resize', place)
    return () => { resize.disconnect(); window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place) }
  }, [link])
  const close = (save: boolean) => {
    if (done.current) return
    done.current = true
    finish(save && element.current && snapshot.current ? blockSource(element.current, source, snapshot.current) : null)
  }
  const code = () => {
    const block = element.current!, selection = getSelection()
    if (!selection?.rangeCount) return
    const range = selection.getRangeAt(0), inside = closestIn(block, range.startContainer, 'code')
    if (inside) { inside.replaceWith(document.createTextNode(inside.textContent || '')); return }
    if (range.collapsed || !block.contains(range.commonAncestorContainer)) return
    const node = document.createElement('code')
    node.textContent = range.toString()
    range.deleteContents(); range.insertNode(node)
    selection.removeAllRanges(); const after = document.createRange(); after.setStartAfter(node); selection.addRange(after)
  }
  const openLink = () => {
    const block = element.current!, selection = getSelection()
    if (!selection?.rangeCount || !block.contains(selection.anchorNode)) return
    kept.current = selection.getRangeAt(0).cloneRange()
    const anchor = closestIn(block, selection.anchorNode, 'a'), innerEnd = anchor?.getAttribute('data-md')?.split(',').map(Number)[3]
    // Offer the address as written in the file, not as resolved for the preview.
    const written = innerEnd === undefined ? undefined : /^\]\(\s*<?([^\s>)]*)/.exec(source.slice(innerEnd))?.[1]
    const href = written ?? anchor?.getAttribute('href') ?? ''
    setLink({ href, original: href })
  }
  const applyLink = (href: string) => {
    const block = element.current!, selection = getSelection(), original = link?.original
    setLink(null)
    block.focus({ preventScroll: true })
    if (!selection || !kept.current) return
    selection.removeAllRanges(); selection.addRange(kept.current)
    const anchor = closestIn(block, selection.anchorNode, 'a')
    if (href.trim() === original) return
    if (!href.trim()) document.execCommand('unlink')
    else if (anchor) anchor.setAttribute('href', href.trim())
    else if (!selection.isCollapsed) document.execCommand('createLink', false, href.trim())
  }
  const command = (name: 'bold' | 'italic' | 'code' | 'link') => name === 'code' ? code() : name === 'link' ? openLink() : document.execCommand(name)
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing) return
    const key = event.key.toLowerCase(), shortcut = event.ctrlKey || event.metaKey
    if (key === 'escape') { event.preventDefault(); event.stopPropagation(); close(false) }
    else if (key === 'enter') { event.preventDefault(); if (!event.shiftKey) close(true); else if (multiline) document.execCommand('insertLineBreak') }
    else if (shortcut && (key === 's' || key === 'u')) { event.preventDefault(); if (key === 's') close(true) }
    else if (shortcut && ['b', 'i', 'e', 'k'].includes(key)) { event.preventDefault(); command(({ b: 'bold', i: 'italic', e: 'code', k: 'link' } as const)[key as 'b' | 'i' | 'e' | 'k']) }
  }
  const onBlur = (event: FocusEvent<HTMLElement>) => {
    // Moving to the link field or the toolbar keeps the edit open; anything else saves it.
    if (!toolbar.current?.contains(event.relatedTarget as Node | null)) close(true)
  }
  const onPaste = (event: ClipboardEvent<HTMLElement>) => {
    event.preventDefault()
    document.execCommand('insertText', false, event.clipboardData.getData('text/plain').replace(/\s*\r?\n\s*/g, ' '))
  }
  const kind = props['data-md-block'] === 'cell' ? 'table cell' : String(props['data-md-block'])
  const buttons = [['bold', 'B', 'Bold (Ctrl+B)'], ['italic', 'I', 'Italic (Ctrl+I)'], ['code', '</>', 'Code (Ctrl+E)'], ['link', 'Link', 'Link (Ctrl+K)']] as const
  return <>
    {createElement(tag, {
      ...props, ref: element, className: [props.className, 'md-editing'].filter(Boolean).join(' '),
      contentEditable: true, suppressContentEditableWarning: true, role: 'textbox', 'aria-multiline': multiline, 'aria-label': `Edit ${kind}`,
      dangerouslySetInnerHTML: markup, onKeyDown, onBlur, onPaste,
      onDrop: (event: DragEvent) => event.preventDefault(),
      onClick: (event: MouseEvent) => { if ((event.target as Element).closest('a')) event.preventDefault() },
    })}
    {createPortal(<div ref={toolbar} className="md-edit-toolbar" role="toolbar" aria-label="Formatting" onMouseDown={event => { if (!(event.target as Element).closest('input')) event.preventDefault() }} onBlur={event => { if (!toolbar.current?.contains(event.relatedTarget as Node | null) && event.relatedTarget !== element.current) close(true) }}>
      {link ? <form onSubmit={event => { event.preventDefault(); applyLink(new FormData(event.currentTarget).get('href') as string) }}>
        <input name="href" autoFocus defaultValue={link.href} placeholder="https://… or a path" aria-label="Link address" onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); applyLink(link.original) } }} />
        <button type="submit">Apply</button>
      </form> : <>
        {buttons.map(([name, label, title]) => <button key={name} type="button" className={`md-edit-${name}`} title={title} aria-label={title} onClick={() => command(name)}>{label}</button>)}
        <small>{multiline ? 'Enter saves · Shift+Enter new line · Esc cancels' : 'Enter saves · Esc cancels'}</small>
      </>}
    </div>, document.body)}
  </>
}

export const MarkdownView = memo(function MarkdownView({ text, baseUrl, onEdit }: { text: string; baseUrl?: string; onEdit?: (edit: InlineEdit) => void }) {
  // Browser preview supplies /workspace/...; URL's base must be absolute.
  const base = baseUrl ? new URL(baseUrl, window.location.href).href : undefined
  const [editing, setEditing] = useState<Editing | null>(null)
  const active = editing?.source === text ? editing : null
  const editable = !!onEdit
  const view = useMemo<View>(() => ({ base, source: text, editing: active, finish: edit => { setEditing(null); if (edit) onEdit?.({ ...edit, source: text }) } }), [base, text, active, onEdit])
  const content = useMemo(() => <Markdown remarkPlugins={editable ? [remarkGfm, remarkSourceRanges] : [remarkGfm]} components={editable ? editableComponents : components} urlTransform={keepTaskLinks}>{hideFrontMatter(text)}</Markdown>, [text, editable])
  const start = (event: MouseEvent<HTMLElement>) => {
    // An open edit closes on blur first; a click never replaces it unsaved.
    if (!editable || active || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    const target = event.target as Element
    if (target.closest('a, img, button, input, textarea, select, summary, [data-md-lock], .md-editing')) return
    const block = target.closest('[data-md-block]')
    // A drag that selected text is for copying, not editing.
    if (!block || !event.currentTarget.contains(block) || getSelection()?.isCollapsed === false) return
    setEditing({ md: block.getAttribute('data-md') || '', html: block.innerHTML, x: event.clientX, y: event.clientY, source: text })
  }
  return <ViewContext.Provider value={view}><article className={`mak-markdown${editable ? ' inline-edit' : ''}`} onClick={start}>{content}</article></ViewContext.Provider>
})

export default function MarkdownDocument({ file }: { file: Preview }) {
  const draftKey = `mrmak.md-draft.${file.path}`
  const [saved, setSaved] = useState(file.text || '')
  const [draft, setDraft] = useState(() => restoreDraft(draftKey, file.text || ''))
  const [undo, setUndo] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const revision = useRef(file.revision), writes = useRef(Promise.resolve())
  const dirty = draft !== saved
  useEffect(() => {
    if (dirty) drafts.set(draftKey, draft); else drafts.delete(draftKey)
    try { if (dirty) sessionStorage.setItem(draftKey, draft); else sessionStorage.removeItem(draftKey) } catch { /* In-memory drafts still survive file switching when browser storage is full. */ }
    const warn = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, draft, draftKey])
  // Saves run one after another, so quick inline edits each build on the last revision.
  const save = (text: string) => {
    writes.current = writes.current.then(async () => {
      setBusy(true); setStatus('Saving…')
      try {
        const result = await api<Preview>('/files/markdown', { path: file.path, text, revision: revision.current })
        revision.current = result.revision
        setSaved(result.text || ''); setDraft(current => current === text ? result.text || '' : current); setStatus('Saved')
      } catch (error) { setStatus(error instanceof Error ? error.message : String(error)) }
      finally { setBusy(false) }
    })
  }
  const inlineEdit = (edit: InlineEdit) => {
    if (edit.source !== draft) { setStatus('The page changed while you were editing. Edit that text again.'); return }
    const next = draft.slice(0, edit.start) + edit.text + draft.slice(edit.end)
    setUndo(draft); setDraft(next); save(next)
  }
  return <section className="markdown-document">
    <div className="document-toolbar"><div className="document-modes" aria-label="Markdown mode"><button aria-pressed={!editing} onClick={() => setEditing(false)}>Preview</button><button aria-pressed={editing} onClick={() => setEditing(true)}>Edit</button></div>
      <span className="document-status" role="status">{status || (dirty ? 'Unsaved draft' : editing ? 'Markdown' : 'Click text to edit it')}</span>
      {undo !== null && !dirty && !busy && <button onClick={() => { const before = undo; setUndo(null); setDraft(before); save(before) }}>Undo edit</button>}
      {dirty && <button disabled={busy} onClick={() => { setDraft(saved); setUndo(null); setStatus('Draft discarded') }}>Discard</button>}
      <button className="document-save" disabled={!dirty || busy} onClick={() => save(draft)}>Save</button>
    </div>
    {editing ? <textarea className="markdown-editor" aria-label={`Edit ${file.name}`} spellCheck={false} value={draft} onChange={event => { setDraft(event.target.value); setUndo(null); setStatus('') }} onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); if (dirty && !busy) save(draft) } }} /> : <div className="markdown-reader"><MarkdownView text={draft} baseUrl={file.url} onEdit={inlineEdit} /></div>}
  </section>
}
