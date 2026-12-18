import { useEffect, useRef, useState } from 'react'
import { api, desktopState, isDesktop } from '../desktop/client'
import type { Preview } from '../desktop/types'
import MarkdownDocument, { MarkdownView } from './MarkdownDocument'
import { ZoomImage } from './ImagePreview'
import { downloadImage } from '../lib/download'
import ReportFrame, { REPORT_SANDBOX } from './ReportFrame'
import AnnotatePanel from '../annotate/AnnotatePanel'
import { registerFrame, setTarget, useAnnotate } from '../annotate/store'
import { usePageEdit } from './usePageEdit'
import { isReportOrigin } from '../lib/report-origin'

// How long a framed page has to answer a Refresh before the report is opened again.
const RELOAD_ANSWER_MS = 1500

export default function ReportViewer({ url, title, relativePath, card, step, reloads = 0 }: { url: string; title: string; relativePath: string; card?: string; step?: number; /** Counts Refresh presses (App). */ reloads?: number }) {
  const markdown = /\.md$/i.test(relativePath)
  const image = /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(relativePath)
  const [file, setFile] = useState<Preview | null>(null)
  const [error, setError] = useState('')
  const [available, setAvailable] = useState(false)
  const [loaded, setLoaded] = useState(false)
  // Refresh reloads a framed page where it is: the page may have moved on from the address it
  // was opened at (an article of a wiki), which a new frame would lose. The page's own layer
  // (report-chrome.mjs) answers; a page without it, or one that can no longer be read, is
  // opened again: a new frame from the report's address, with a new grant.
  const frame = useRef<HTMLIFrameElement | null>(null)
  const [mount, setMount] = useState(0)
  const seenReload = useRef(reloads)
  useEffect(() => {
    if (seenReload.current === reloads) return
    seenReload.current = reloads
    const target = frame.current?.contentWindow
    const remount = () => { setError(''); setLoaded(false); setMount(count => count + 1) }
    // Without a frame the page could not be opened: try again at once.
    const timer = window.setTimeout(remount, target ? RELOAD_ANSWER_MS : 0)
    if (!target) return () => window.clearTimeout(timer)
    const answer = (event: MessageEvent) => {
      if (event.source !== target || !isReportOrigin(event.origin)) return
      const type = (event.data as { type?: unknown } | null)?.type
      if (type !== 'mrmak:reloading' && type !== 'mrmak:reload-failed') return
      window.clearTimeout(timer)
      if (type === 'mrmak:reload-failed') remount()
    }
    window.addEventListener('message', answer)
    if (new URL(url, location.href).origin === location.origin) {
      // The browser preview serves reports on the UI's origin, without the page layer.
      window.clearTimeout(timer)
      try { target.location.reload() } catch { remount() }
    } else target.postMessage({ type: 'mrmak:reload' }, '*')
    return () => { window.clearTimeout(timer); window.removeEventListener('message', answer) }
  }, [reloads, url])
  // Desktop HTML tabs can be annotated (src/annotate); Markdown tabs follow in stage 2.
  const annotatable = isDesktop && !!card && step !== undefined && /\.html?$/i.test(relativePath)
  const annotate = useAnnotate()
  const annotating = annotatable && annotate.active && annotate.target?.card === card && annotate.target?.step === step
  // Desktop HTML tabs built from fragments can also be edited in place (usePageEdit).
  const edit = usePageEdit(url, relativePath, isDesktop && /\.html?$/i.test(relativePath) && !annotating)
  useEffect(() => {
    if (!annotatable) return
    setTarget({ card: card!, step: step! })
    return () => setTarget(null)
  }, [annotatable, card, step])
  const paint = useRef(0)
  const reveal = () => {
    cancelAnimationFrame(paint.current)
    paint.current = requestAnimationFrame(() => { paint.current = requestAnimationFrame(() => setLoaded(true)) })
  }
  useEffect(() => {
    const controller = new AbortController()
    if (markdown && isDesktop) {
      api<Preview>(`/preview?path=${encodeURIComponent(`${desktopState().repo}/${relativePath}`)}`).then(value => { if (!controller.signal.aborted) setFile(value) }).catch(error => { if (!controller.signal.aborted) setError(String(error.message || error)) })
    } else {
      // A desktop HTML report redirects to its folder's own port; the redirect itself confirms the page exists.
      fetch(url, { method: markdown ? 'GET' : 'HEAD', redirect: markdown ? 'follow' : 'manual', signal: controller.signal }).then(async response => {
        if (!response.ok && response.type !== 'opaqueredirect') throw new Error(`Page unavailable (${response.status}).`)
        if (controller.signal.aborted) return
        setAvailable(true)
        if (markdown) setFile({ name: title, path: relativePath, kind: 'text', size: 0, text: await response.text(), url })
      }).catch(error => { if (!controller.signal.aborted) setError(String(error.message || error)) })
    }
    return () => { controller.abort(); cancelAnimationFrame(paint.current) }
  }, [url, title, relativePath, markdown, mount])
  if (error) return <div className="report-error"><strong>{title}</strong><p>{error}</p><a href={url} target="_blank" rel="noreferrer">Open source file</a></div>
  if (markdown) return file ? isDesktop ? <MarkdownDocument file={file} /> : <div className="markdown-reader"><MarkdownView text={file.text || ''} baseUrl={url} /></div> : <div className="report-loading">Opening document…</div>
  if (image) return <div className="report-image"><nav><span>{title}</span><a href={url} target="_blank" rel="noreferrer">Open original</a><a href={url} onClick={event => { event.preventDefault(); void downloadImage(url).catch(error => setError(error.message)) }}>Download</a></nav><ZoomImage src={reloads ? `${url}${url.includes('?') ? '&' : '?'}reload=${reloads}` : url} alt={title} /></div>
  const ready = available && loaded
  return <div className={`report-document${annotating ? ' annotating' : ''}`} aria-busy={!ready}>
    <ReportFrame key={mount} url={url} title={title} className={`report-frame${ready ? ' loaded' : ''}`} sandbox={isDesktop ? REPORT_SANDBOX : undefined} onLoad={reveal} onError={() => setError('This page could not be loaded.')}  onFrame={element => { frame.current = element; registerFrame(element); edit.setFrame(element) }} />
    {!ready && <div className="report-loading" role="status">Opening report…</div>}
    {annotating && <AnnotatePanel />}
    {edit.status && !annotating && <div className={`page-edit-status${edit.status.error ? ' error' : ''}`} role="status">
      <span>{edit.status.text}</span>
      {edit.status.undo && <button onClick={() => void edit.undo()}>Undo edit</button>}
      <button className="page-edit-dismiss" aria-label="Dismiss" title="Dismiss" onClick={edit.dismiss}>×</button>
    </div>}
  </div>
}
