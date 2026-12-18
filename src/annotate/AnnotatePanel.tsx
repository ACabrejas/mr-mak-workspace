import { useEffect, useRef, useState, type ClipboardEvent } from 'react'
import { contentUrl, transcribeDesktopAudio, useDesktop } from '../desktop/client'
import { Icon } from '../desktop/Icons'
import { useDictation } from '../desktop/useDictation'
import VoiceInput from '../mobile/VoiceInput'
import { addImage, clearDone, removeNote, select, send, setActive, setMode, updateNote, useAnnotate, type Mode, type Review, type ReviewNote } from './store'
import './annotate.css'

// The review panel beside an annotated report: how to point, the tab's notes
// (screenshot, text with dictation, pasted images, links, state) and Send,
// which types the open notes into the selected chat without sending them.

const MODES: { id: Mode; label: string; hint: string; path: string }[] = [
  { id: 'element', label: 'Element', hint: 'Click a paragraph, picture, row or card.', path: 'M4 4h16v16H4z M8 9h8M8 13h5' },
  { id: 'box', label: 'Box', hint: 'Drag a rectangle over an area.', path: 'M4 4h4M12 4h4M20 4v4M20 12v4M20 20h-4M12 20H8M4 20v-4M4 12V8' },
  { id: 'text', label: 'Text', hint: 'Select the words you mean.', path: 'M5 6h14M12 6v13M9 19h6' },
  { id: 'point', label: 'Point', hint: 'Click a spot: on a picture or a 3D model it keeps the exact point.', path: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 12h.01' },
]
const STATUS = { open: 'Not sent', sent: 'Sent', done: 'Done' }

function where(note: ReviewNote) {
  const a = note.anchor
  const place = [a.pageTitle && a.pageTitle !== a.heading ? a.pageTitle : '', a.heading].filter(Boolean).join(' › ')
  if (note.kind === 'model' && a.model) return `${place ? `${place} · ` : ''}3D: ${a.model.label}`
  if (note.kind === 'image') return `${place ? `${place} · ` : ''}point on a picture`
  const what = note.kind === 'text' ? 'selected text' : note.kind === 'box' ? 'area' : note.kind === 'point' ? 'point' : a.role || 'element'
  return place ? `${place} · ${what}` : what
}

function NoteCard({ note, review, selected, pages, dictation, connected }: {
  note: ReviewNote; review: Review; selected: boolean; pages: { id: string; title: string }[]
  dictation: ReturnType<typeof useDictation>['info']; connected: boolean
}) {
  const [text, setText] = useState(note.text)
  const [linking, setLinking] = useState(false)
  const [link, setLink] = useState('')
  const editing = useRef(false)
  const card = useRef<HTMLElement>(null)
  const editable = note.status === 'open'
  const n = note.id.slice(1)
  useEffect(() => { if (!editing.current) setText(note.text) }, [note.text])
  useEffect(() => { if (selected) card.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [selected])
  const save = (value = text) => { if (value !== note.text) void updateNote(note.id, { text: value }) }
  const paste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const image = [...event.clipboardData.items].find(item => item.type.startsWith('image/'))?.getAsFile()
    if (image) { event.preventDefault(); void addImage(note.id, image) }
  }
  const addLink = () => {
    const value = link.trim()
    if (!value) return
    const page = pages.find(p => p.title.toLowerCase() === value.toLowerCase() || p.id === value)
    const entry = page ? { label: page.title, target: `wiki page "${page.title}" (${page.id})` } : { label: value, target: value }
    void updateNote(note.id, { links: [...note.links, entry] })
    setLink(''); setLinking(false)
  }
  const file = (name: string) => contentUrl(`/${review.folder}${name}`)
  return <article ref={card} className={`annotate-note ${note.status}${selected ? ' selected' : ''}`} onClick={() => select(note.id)}>
    <header>
      <span className="annotate-n">{note.status === 'done' ? `✓${n}` : n}</span>
      <span className="annotate-where" title={note.anchor.quote || ''}>{where(note)}</span>
      <span className={`annotate-status ${note.status}`}>{STATUS[note.status]}</span>
    </header>
    {note.screenshot
      ? <a className="annotate-shot" href={file(note.screenshot)} target="_blank" rel="noreferrer" onClick={event => event.stopPropagation()}><img src={file(note.screenshot)} alt={`Screenshot of note ${n}`} /></a>
      : note.error ? <p className="annotate-warn">No screenshot: {note.error}</p> : <p className="annotate-muted">Taking the screenshot…</p>}
    {editable
      ? <textarea value={text} rows={3} placeholder="What should change here? Type, dictate, or paste an image."
          onFocus={() => { editing.current = true }} onBlur={() => { editing.current = false; save() }}
          onChange={event => setText(event.target.value)} onPaste={paste} />
      : note.text && <p className="annotate-text">{note.text}</p>}
    {(note.images.length > 0) && <div className="annotate-images">{note.images.map(name => <a key={name} href={file(name)} target="_blank" rel="noreferrer"><img src={file(name)} alt="Reference" /></a>)}</div>}
    {note.links.length > 0 && <ul className="annotate-links">{note.links.map((l, i) => <li key={i}>{l.label}{editable && <button type="button" aria-label="Remove link" onClick={() => void updateNote(note.id, { links: note.links.filter((_, k) => k !== i) })}>×</button>}</li>)}</ul>}
    {editable && linking && <div className="annotate-link-form">
      <input autoFocus list="annotate-pages" value={link} placeholder="A wiki page or a file path" onChange={event => setLink(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter') addLink(); if (event.key === 'Escape') setLinking(false) }} />
      <button type="button" onClick={addLink}>Add</button>
    </div>}
    {note.reply && <p className="annotate-reply"><b>Reply</b> {note.reply}</p>}
    {note.status === 'sent' && note.sentTo && <p className="annotate-muted">Sent to {note.sentTo}</p>}
    <footer>
      {editable && <VoiceInput id={`annotate-${review.key}-${note.id}`} connected={connected} disabled={false} config={dictation}
        transcriber={transcribeDesktopAudio} onBusy={() => {}}
        onText={value => { const next = text.trim() ? `${text.trimEnd()} ${value}` : value; setText(next); void updateNote(note.id, { text: next }) }} />}
      {editable && <button type="button" onClick={() => setLinking(v => !v)}>Link</button>}
      {editable && <label className="annotate-file">Image<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={event => { const f = event.target.files?.[0]; if (f) void addImage(note.id, f); event.target.value = '' }} /></label>}
      {note.status === 'sent' && <button type="button" onClick={() => void updateNote(note.id, { status: 'done' })}>Done</button>}
      {note.status !== 'open' && <button type="button" onClick={() => void updateNote(note.id, { status: 'open' })}>Reopen</button>}
      <button type="button" className="annotate-delete" onClick={() => void removeNote(note.id)}>Delete</button>
    </footer>
  </article>
}

export default function AnnotatePanel() {
  const a = useAnnotate()
  const desk = useDesktop()
  const { info: dictation } = useDictation()
  const [choice, setChoice] = useState('')
  const review = a.review
  const notes = review?.notes || []
  const open = notes.filter(n => n.status === 'open')
  const chats = desk.sessions.filter(s => s.open && s.agent !== 'shell' && s.status === 'running')
  const selected = chats.find(s => s.id === desk.selectedId)
  const target = selected?.id || choice || ''
  const mode = MODES.find(m => m.id === a.mode)!
  return <aside className="annotate-panel" aria-label="Review notes">
    <header className="annotate-head">
      <div><b>Review</b><span>{review ? `${review.card.title} › ${review.tab.name}` : 'Loading…'}</span></div>
      <button type="button" aria-label="Stop annotating (Esc)" title="Stop annotating (Esc)" onClick={() => setActive(false)}><Icon name="close" size={16} /></button>
    </header>
    <div className="annotate-modes" role="radiogroup" aria-label="How to point">
      {MODES.map(m => <button key={m.id} type="button" role="radio" aria-checked={m.id === a.mode} onClick={() => setMode(m.id)} title={m.hint}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={m.path} /></svg>{m.label}</button>)}
    </div>
    <p className="annotate-hint">{a.marking ? 'Taking the screenshot…' : mode.hint}</p>
    <datalist id="annotate-pages">{a.pages.map(p => <option key={p.id} value={p.title} />)}</datalist>
    <div className="annotate-notes">
      {review && notes.length === 0 && <p className="annotate-empty">Point at something on the page to add a note. Each note gets a screenshot; you add what should change.</p>}
      {review && notes.map(note => <NoteCard key={note.id} note={note} review={review} selected={note.id === a.selected} pages={a.pages} dictation={dictation} connected={desk.connected} />)}
    </div>
    <footer className="annotate-foot">
      {a.error && <p className="annotate-warn" role="alert">{a.error}</p>}
      {a.message && <p className="annotate-ok" role="status">{a.message}</p>}
      <label className="annotate-to">To
        {selected ? <span title={selected.cwd}>{selected.name}</span>
          : <select value={choice} onChange={event => setChoice(event.target.value)}>
              <option value="">Choose a chat…</option>
              {chats.map(chat => <option key={chat.id} value={chat.id}>{chat.name}</option>)}
              <option value="new">New chat (starts at once)</option>
            </select>}
      </label>
      <button type="button" className="annotate-send" disabled={!open.length || (!selected && !choice)}
        onClick={() => void send(target === 'new' ? null : target)}>
        <Icon name="send" size={15} />Send {open.length || ''} note{open.length === 1 ? '' : 's'}
      </button>
      {notes.some(n => n.status === 'done') && <button type="button" className="annotate-clear" onClick={() => void clearDone()}>Clear done notes</button>}
    </footer>
  </aside>
}
