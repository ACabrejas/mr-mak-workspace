import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../desktop/client'
import { isReportOrigin } from '../lib/report-origin'

// In-place editing on HTML tabs built from fragments: the page layer
// (desktop/service/page-edit-layer.mjs) asks, the service (page-edit.mjs) checks and
// writes. Only the tab's own frame, at its report folder's origin, is answered, and the
// app adds the tab's file: the page names only the fragment and the place in it.

interface Status { text: string; error: boolean; undo: string | null }
type Reply = Record<string, unknown> & { undo?: string | null }
const message = (error: unknown) => error instanceof Error ? error.message : String(error)
const fileName = (source: unknown) => String(source).split('/').slice(-2).join('/')

export function usePageEdit(url: string, report: string, enabled: boolean) {
  const frame = useRef<HTMLIFrameElement | null>(null)
  // The page says where it runs: its report folder's port, learned from its messages.
  const origin = useRef('')
  const on = useRef(enabled)
  // A status belongs to the page it came from.
  const [shown, setShown] = useState<{ url: string; status: Status } | null>(null)
  const send = useCallback((value: unknown) => {
    if (origin.current) frame.current?.contentWindow?.postMessage(value, origin.current)
  }, [])
  useEffect(() => { on.current = enabled; send({ type: 'mrmak:edit', on: enabled }) }, [send, enabled])
  useEffect(() => {
    const show = (status: Status | null) => setShown(status && { url, status })
    const listener = async (event: MessageEvent) => {
      if (!frame.current || event.source !== frame.current.contentWindow || !isReportOrigin(event.origin)) return
      origin.current = event.origin
      const data = event.data as { type?: string; id?: number; source?: string; range?: string; as?: string; parts?: unknown; text?: unknown; revision?: string; message?: string }
      if (data?.type === 'mrmak:edit-ready') { send({ type: 'mrmak:edit', on: on.current }); return }
      if (data?.type === 'mrmak:edit-problem') { show({ text: String(data.message || ''), error: true, undo: null }); return }
      if (data?.type !== 'mrmak:edit-open' && data?.type !== 'mrmak:edit-save') return
      // The answer goes to the page that asked, even if the frame has moved on since.
      const from = event.origin, target = event.source as Window
      const reply = (value: Record<string, unknown>) => target.postMessage({ type: 'mrmak:edit-reply', id: data.id, ...value }, from)
      try {
        if (data.type === 'mrmak:edit-open') {
          reply(await api<Reply>('/page-edit/open', { report, source: data.source, range: data.range, as: data.as }))
          setShown(current => current?.status.error ? null : current)
          return
        }
        show({ text: 'Saving…', error: false, undo: null })
        const result = await api<Reply>('/page-edit/save', { report, source: data.source, range: data.range, as: data.as, parts: data.parts, text: data.text, revision: data.revision })
        reply(result)
        // A name changes everywhere the page shows it: the status says how many places.
        const places = Number(result.places) > 1 ? ` · ${result.places} places on this page` : ''
        show(result.undo ? { text: `Saved in ${fileName(data.source)}${places}`, error: false, undo: result.undo } : null)
      } catch (error) {
        reply({ error: message(error) })
        show({ text: message(error), error: true, undo: null })
      }
    }
    window.addEventListener('message', listener)
    return () => window.removeEventListener('message', listener)
  }, [url, report, send])
  const status = shown?.url === url ? shown.status : null
  const undo = useCallback(async () => {
    if (!status?.undo) return
    try {
      const result = await api<Reply>('/page-edit/undo', { id: status.undo })
      send({ type: 'mrmak:edit-apply', ...result })
      setShown({ url, status: { text: 'Edit undone', error: false, undo: null } })
    } catch (error) { setShown({ url, status: { text: message(error), error: true, undo: null } }) }
  }, [send, status, url])
  const setFrame = useCallback((element: HTMLIFrameElement | null) => { frame.current = element }, [])
  return { setFrame, status, undo, dismiss: () => setShown(null) }
}
